from __future__ import annotations

import json
import shutil
import tempfile
from pathlib import Path
from typing import Any

from agents.adversary import run_blind_adversary
from agents.llm_client import LLMClient
from app.db import Database
from app.models import AuditVerdictResult, PresetSummary
from mcp_server.server import SandboxMCPWorkspace
from sandbox.factory import get_sandbox_runner
from telemetry.otel import SSEBroker, TelemetryRuntime

REPO_ROOT = Path(__file__).resolve().parents[2]
PRESETS_DIR = REPO_ROOT / "bench" / "presets"


def list_presets() -> list[PresetSummary]:
    if not PRESETS_DIR.is_dir():
        return []
    presets: list[PresetSummary] = []
    for pdir in sorted(PRESETS_DIR.iterdir()):
        meta_path = pdir / "pr_meta.json"
        if meta_path.is_file():
            data = json.loads(meta_path.read_text(encoding="utf-8"))
            presets.append(PresetSummary.model_validate(data))
    return presets


async def execute_preset_audit(
    *,
    run_id: str,
    preset_id: str,
    db: Database,
    broker: SSEBroker,
    telemetry: TelemetryRuntime,
    llm: LLMClient,
) -> AuditVerdictResult:
    preset_dir = PRESETS_DIR / preset_id
    if not preset_dir.is_dir():
        raise FileNotFoundError(f"Unknown preset_id: {preset_id}")

    pr_meta: dict[str, Any] = json.loads((preset_dir / "pr_meta.json").read_text(encoding="utf-8"))
    pr_diff = (preset_dir / "pr.diff").read_text(encoding="utf-8")
    runner = get_sandbox_runner()

    db.update_run(run_id, status="running", phase="INGEST")
    broker.publish(run_id, "phase_change", {"phase": "INGEST", "preset_id": preset_id})

    with tempfile.TemporaryDirectory(prefix=f"zetex_{run_id}_") as tmp:
        ws_dir = Path(tmp) / "repo"
        shutil.copytree(preset_dir / "repo", ws_dir)
        mcp_ws = SandboxMCPWorkspace(workspace_dir=ws_dir, pr_diff=pr_diff, runner=runner)

        # Phase 1: Confirm author's CI tests pass (the "green CI" baseline)
        with telemetry.span(run_id, "court.verify_author_ci", {"zetex.preset_id": preset_id}) as ci_sp:
            ci_res = await mcp_ws.run_pytest()
            ci_passed = ci_res.exit_code == 0
            ci_sp.set_attribute("zetex.ci.passed", ci_passed)
            ci_sp.set_attribute("zetex.sandbox.driver", ci_res.driver)
            ci_sp.set_attribute("zetex.sandbox.network_isolated", ci_res.network_isolated)
        db.add_checkpoint(run_id, "INGEST", {"ci_passed": ci_passed})

        # Phase 2: Blind Adversary (no access to tests/)
        db.update_run(run_id, phase="ADVERSARY")
        broker.publish(run_id, "phase_change", {"phase": "ADVERSARY"})
        adv_finding = await run_blind_adversary(
            run_id=run_id,
            pr_title=pr_meta.get("title", ""),
            pr_description=pr_meta.get("description", ""),
            mcp_ws=mcp_ws,
            llm=llm,
            telemetry=telemetry,
        )
        db.add_checkpoint(
            run_id,
            "ADVERSARY",
            {"counterexample_found": adv_finding.counterexample_found, "exit_code": adv_finding.exit_code},
        )
        db.update_run(run_id, add_tokens=adv_finding.tokens_used)

        # Phase 3: Verdict
        db.update_run(run_id, phase="JUDGE")
        broker.publish(run_id, "phase_change", {"phase": "JUDGE"})
        with telemetry.span(run_id, "agent.judge", {"zetex.agent.role": "judge"}) as j_sp:
            if not ci_passed:
                verdict = "REJECTED_WITH_EVIDENCE"
                headline = "Author's own test suite failed inside isolated sandbox."
            elif adv_finding.counterexample_found:
                verdict = "REJECTED_WITH_EVIDENCE"
                headline = "Green-CI PR broken by Blind Adversary with a reproducible counterexample."
            else:
                verdict = "PROVEN"
                headline = "PR survived Blind Adversary held-out tests inside isolated sandbox."
            j_sp.set_attribute("zetex.verdict", verdict)

        result = AuditVerdictResult(
            verdict=verdict,
            headline=headline,
            ci_author_tests_passed=ci_passed,
            ci_author_stdout=ci_res.stdout,
            adversary=adv_finding,
            pr_meta=pr_meta,
            pr_diff=pr_diff,
            sandbox_driver=runner.driver_name,
            network_isolated=runner.network_isolated,
        )
        db.update_run(
            run_id,
            status="completed",
            phase="VERDICT",
            verdict=verdict,
            summary=headline,
            result=result.model_dump(),
        )
        broker.publish(run_id, "verdict", result.model_dump())
        broker.publish(run_id, "done", {"run_id": run_id, "verdict": verdict})
        return result
