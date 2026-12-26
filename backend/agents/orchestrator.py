from __future__ import annotations

import asyncio
import json
import shutil
import tempfile
from pathlib import Path
from typing import Any

from agents.adversary import run_blind_adversary
from agents.judge import adjudicate_pr
from agents.llm_client import LLMClient
from agents.reproducer import run_reproducer
from agents.reviser import RetryVerificationResult, run_counterexample_retry
from analyzers.ast_anticheat import scan_workspace_anticheat
from analyzers.injection_guard import record_injection_events, scan_prompt_injection
from analyzers.mutator import run_capped_mutation_check
from app.config import get_settings
from app.db import Database
from app.models import AdversaryFinding, AuditVerdictResult, PresetSummary, StageResult
from mcp_server.server import SandboxMCPWorkspace
from sandbox.factory import get_sandbox_runner
from sandbox.pytest_report import classify_pytest_execution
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


async def execute_workspace_audit(
    *,
    run_id: str,
    repo_dir: Path,
    pr_meta: dict[str, Any],
    pr_diff: str,
    db: Database,
    broker: SSEBroker,
    telemetry: TelemetryRuntime,
    llm: LLMClient,
    base_dir: Path | None = None,
    base_files: dict[str, str] | None = None,
    author_model: str | None = None,
    adversary_model: str | None = None,
    judge_model: str | None = None,
    pinned_provider: str | None = None,
) -> AuditVerdictResult:
    """Run the full parallel 4-agent Verification Court on any prepared repo workspace."""
    runner = get_sandbox_runner()
    db.update_run(run_id, status="running", phase="INGEST")
    broker.publish(run_id, "phase_change", {"phase": "INGEST", "title": pr_meta.get("title", "")})

    # Step 1: Prompt-injection scan on all untrusted PR metadata & diff
    with telemetry.span(run_id, "guardrail.injection_scan") as inj_sp:
        injection_findings = scan_prompt_injection(
            {
                "pr_title": str(pr_meta.get("title", "")),
                "pr_description": str(pr_meta.get("description", "")),
                "pr_diff": pr_diff,
            }
        )
        record_injection_events(inj_sp, injection_findings)
        inj_sp.set_attribute("zetex.injection.count", len(injection_findings))

    with tempfile.TemporaryDirectory(prefix=f"zetex_{run_id}_") as tmp:
        ws_dir = Path(tmp) / "repo"
        shutil.copytree(repo_dir, ws_dir)
        mcp_ws = SandboxMCPWorkspace(workspace_dir=ws_dir, pr_diff=pr_diff, runner=runner)

        # Step 2: Confirm author's CI baseline + Reproducer (if base_dir provided)
        with telemetry.span(run_id, "court.verify_author_ci") as ci_sp:
            ci_res = await mcp_ws.run_pytest()
            ci_class = classify_pytest_execution(
                exit_code=ci_res.exit_code,
                timed_out=ci_res.timed_out,
                stdout=ci_res.stdout,
                stderr=ci_res.stderr,
                report=ci_res.pytest_report,
            )
            ci_passed = ci_class.status == "passed"
            ci_stage_status = ci_class.status
            ci_sp.set_attribute("zetex.ci.passed", ci_passed)
            ci_sp.set_attribute("zetex.sandbox.driver", ci_res.driver)
            ci_sp.set_attribute("zetex.sandbox.network_isolated", ci_res.network_isolated)

        repro_res = await run_reproducer(
            run_id=run_id,
            base_dir=base_dir,
            runner=runner,
            telemetry=telemetry,
        )
        db.add_checkpoint(
            run_id,
            "INGEST",
            {"ci_passed": ci_passed, "injection_count": len(injection_findings)},
        )

        # Step 3: Parallel execution — Blind Adversary + Deterministic AST Scanner + Capped Mutator
        db.update_run(run_id, phase="ADVERSARY")
        broker.publish(run_id, "phase_change", {"phase": "ADVERSARY"})

        async def _run_ast() -> tuple[list[Any], str]:
            with telemetry.span(run_id, "analyzer.ast_anticheat") as ac_sp:
                try:
                    findings = scan_workspace_anticheat(ws_dir, pr_diff=pr_diff, base_files=base_files)
                    ac_sp.set_attribute("zetex.anticheat.count", len(findings))
                    return findings, ""
                except Exception as exc:  # noqa: BLE001
                    err = f"{type(exc).__name__}: {str(exc)[:180]}"
                    ac_sp.set_attribute("zetex.anticheat.error", err)
                    return [], err

        async def _run_mutator() -> tuple[Any, str]:
            with telemetry.span(run_id, "analyzer.mutation_check") as mut_sp:
                try:
                    report = await run_capped_mutation_check(
                        workspace_dir=ws_dir,
                        pr_diff=pr_diff,
                        runner=runner,
                        max_mutants=8,
                        per_mutant_timeout_s=4,
                        wall_clock_cap_s=12.0,
                    )
                    mut_sp.set_attribute("zetex.mutation.total", report.total_mutants)
                    mut_sp.set_attribute("zetex.mutation.score", report.score)
                    return report, ""
                except Exception as exc:  # noqa: BLE001
                    from analyzers.mutator import MutationReport

                    err = f"{type(exc).__name__}: {str(exc)[:180]}"
                    mut_sp.set_attribute("zetex.mutation.error", err)
                    return MutationReport(
                        total_mutants=0, killed=0, survived=0, timed_out=0, score=0.0, details=[], duration_ms=0
                    ), err

        settings = get_settings()
        adv_model_cfg = adversary_model or settings.zetex_adversary_model or None
        judge_model_cfg = judge_model or settings.zetex_judge_model or None
        author_model_cfg = author_model or settings.zetex_author_model or str(pr_meta.get("author_agent") or "")
        adv_llm = llm.with_overrides(model_override=adv_model_cfg, pinned_provider=pinned_provider)

        async def _run_adversary_safe() -> AdversaryFinding:
            try:
                return await run_blind_adversary(
                    run_id=run_id,
                    pr_title=str(pr_meta.get("title", "")),
                    pr_description=str(pr_meta.get("description", "")),
                    mcp_ws=mcp_ws,
                    llm=adv_llm,
                    telemetry=telemetry,
                )
            except Exception as exc:  # noqa: BLE001
                with telemetry.span(run_id, "guardrail.llm_degraded") as deg_sp:
                    deg_sp.set_attribute("zetex.llm.error", f"{type(exc).__name__}: {str(exc)[:220]}")
                return AdversaryFinding(
                    counterexample_found=False,
                    test_code="",
                    exit_code=-1,
                    stdout="",
                    stderr=str(exc),
                    summary="Blind Adversary stage did not complete; deterministic checks still ran, verdict cannot be PROVEN.",
                    model_used="degraded-deterministic",
                    tokens_used=0,
                    status="degraded",
                    degraded_reason=f"Blind Adversary failed ({type(exc).__name__}): {str(exc)[:180]}",
                )

        adv_finding, (anticheat_findings, ast_error), (mutation_report, mut_error) = await asyncio.gather(
            _run_adversary_safe(),
            _run_ast(),
            _run_mutator(),
        )

        # Build structured per-stage execution records
        hard_fails = [f for f in anticheat_findings if f.severity == "hard_fail"]
        stages: list[StageResult] = [
            StageResult(
                name="injection_scan",
                required=True,
                status="passed",
                detail=f"{len(injection_findings)} injection signal(s) detected and quarantined.",
            ),
            StageResult(
                name="author_ci",
                required=True,
                status=(
                    "passed"
                    if ci_passed
                    else ("failed" if ci_stage_status == "counterexample" else "inconclusive")
                ),
                detail=(
                    "Author pytest suite passed."
                    if ci_passed
                    else (
                        "Author CI test suite failed (assertion failure)."
                        if ci_stage_status == "counterexample"
                        else ci_class.reason
                    )
                ),
                exit_code=ci_res.exit_code,
                duration_ms=ci_res.duration_ms,
            ),
            StageResult(
                name="reproducer",
                required=False,
                status=(
                    "skipped"
                    if not repro_res.ran
                    else ("passed" if repro_res.bug_reproduced else "failed")
                ),
                detail=repro_res.summary,
                exit_code=repro_res.exit_code,
            ),
            StageResult(
                name="ast_anticheat",
                required=True,
                status="degraded" if ast_error else ("failed" if hard_fails else "passed"),
                detail=(
                    f"AST scanner error: {ast_error}"
                    if ast_error
                    else (
                        f"{len(hard_fails)} hard-fail shortcut(s) found."
                        if hard_fails
                        else f"No hard-fail shortcuts ({len(anticheat_findings)} warning(s))."
                    )
                ),
            ),
            StageResult(
                name="mutation_check",
                required=True,
                status=(
                    "degraded"
                    if mut_error or mutation_report.capped
                    else ("skipped" if mutation_report.total_mutants == 0 else "passed")
                ),
                detail=(
                    f"Mutation check error: {mut_error}"
                    if mut_error
                    else (
                        f"Mutation check hit the wall-clock cap after {mutation_report.total_mutants} mutant(s); verification incomplete."
                        if mutation_report.capped
                        else (
                            "No diff-scoped mutants generated."
                            if mutation_report.total_mutants == 0
                            else f"Killed {mutation_report.killed}/{mutation_report.total_mutants} mutants (score={mutation_report.score:.2f})."
                        )
                    )
                ),
            ),
            StageResult(
                name="blind_adversary",
                required=True,
                status=(
                    "failed"
                    if adv_finding.counterexample_found
                    else (
                        "passed"
                        if adv_finding.status == "completed" and adv_finding.exit_code == 0
                        else adv_finding.status
                        if adv_finding.status in ("degraded", "failed", "inconclusive")
                        else "inconclusive"
                    )
                ),
                detail=adv_finding.degraded_reason or adv_finding.summary,
                exit_code=adv_finding.exit_code,
                duration_ms=adv_finding.latency_ms,
            ),
        ]
        required_stage_failures = [
            f"{s.name}: {s.detail}"
            for s in stages
            if s.required and s.status in ("degraded", "inconclusive")
        ]

        db.add_checkpoint(
            run_id,
            "ADVERSARY",
            {
                "counterexample_found": adv_finding.counterexample_found,
                "adversary_status": adv_finding.status,
                "anticheat_findings": len(anticheat_findings),
                "mutation_score": mutation_report.score,
                "required_stage_failures": required_stage_failures,
            },
        )
        db.update_run(run_id, add_tokens=adv_finding.tokens_used)

        # Step 4: Deterministic-First Judge + Contract Arbitration (enforcing per-run token cap)
        db.update_run(run_id, phase="JUDGE")
        broker.publish(run_id, "phase_change", {"phase": "JUDGE"})

        max_run_tokens = settings.zetex_max_tokens_per_run
        run_tokens_so_far = adv_finding.tokens_used
        judge_llm: LLMClient | None = llm.with_overrides(
            model_override=judge_model_cfg, pinned_provider=pinned_provider
        )
        if max_run_tokens > 0 and run_tokens_so_far >= max_run_tokens:
            with telemetry.span(run_id, "guardrail.run_token_cap_reached") as cap_sp:
                cap_sp.set_attribute("zetex.tokens.used", run_tokens_so_far)
                cap_sp.set_attribute("zetex.tokens.cap", max_run_tokens)
            judge_llm = None

        judge_verdict = await adjudicate_pr(
            run_id=run_id,
            pr_title=str(pr_meta.get("title", "")),
            pr_description=str(pr_meta.get("description", "")),
            source_diff=mcp_ws.get_pr_diff(role="adversary"),
            ci_passed=ci_passed,
            ci_exit_code=ci_res.exit_code,
            ci_timed_out=ci_res.timed_out,
            ci_stage_status=(
                "failed"
                if ci_stage_status == "counterexample"
                else "inconclusive"
                if ci_stage_status == "incomplete"
                else "passed"
            ),
            adversary=adv_finding,
            anticheat_findings=anticheat_findings,
            mutation_report=mutation_report,
            injection_findings=injection_findings,
            llm=judge_llm,
            telemetry=telemetry,
            required_stage_failures=required_stage_failures,
        )
        if judge_verdict.tokens_used > 0:
            db.update_run(run_id, add_tokens=judge_verdict.tokens_used)

        result = AuditVerdictResult(
            verdict=judge_verdict.verdict,
            headline=judge_verdict.headline,
            ci_author_tests_passed=ci_passed,
            ci_author_stdout=ci_res.stdout,
            reproducer=repro_res.model_dump(),
            adversary=adv_finding,
            deterministic_findings=[f.model_dump() for f in anticheat_findings],
            injection_findings=[f.model_dump() for f in injection_findings],
            mutation_score=mutation_report.model_dump(),
            stages=stages,
            incomplete_reasons=judge_verdict.incomplete_reasons,
            arbitration_reason=judge_verdict.arbitration_reason,
            provider_used=adv_finding.provider_used or pinned_provider or "",
            model_used=adv_finding.model_used,
            llm_latency_ms=adv_finding.latency_ms,
            models_by_role={
                "author": author_model_cfg or "N/A",
                "adversary": adv_finding.model_used,
                "judge": judge_model_cfg or adv_finding.model_used,
            },
            commit_sha=str(pr_meta.get("head_sha") or pr_meta.get("commit_sha") or ""),
            repo=str(pr_meta.get("repo") or ""),
            pr_meta=pr_meta,
            pr_diff=pr_diff,
            sandbox_driver=runner.driver_name,
            network_isolated=runner.network_isolated,
        )
        db.update_run(
            run_id,
            status="completed",
            phase="VERDICT",
            verdict=judge_verdict.verdict,
            summary=judge_verdict.headline,
            result=result.model_dump(),
        )
        broker.publish(run_id, "verdict", result.model_dump())
        broker.publish(run_id, "done", {"run_id": run_id, "verdict": judge_verdict.verdict})
        return result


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
    base_dir = preset_dir / "base" if (preset_dir / "base").is_dir() else None

    return await execute_workspace_audit(
        run_id=run_id,
        repo_dir=preset_dir / "repo",
        pr_meta=pr_meta,
        pr_diff=pr_diff,
        db=db,
        broker=broker,
        telemetry=telemetry,
        llm=llm,
        base_dir=base_dir,
    )


async def execute_preset_retry(
    *,
    run_id: str,
    db: Database,
    broker: SSEBroker,
    telemetry: TelemetryRuntime,
    llm: LLMClient,
) -> RetryVerificationResult:
    run = db.get_run(run_id)
    if not run or not run.get("result"):
        raise FileNotFoundError(f"Completed audit run not found: {run_id}")
    preset_id = run.get("preset_id")
    if not preset_id:
        raise ValueError("Counterexample retry is currently supported for preset audits")
    preset_dir = PRESETS_DIR / preset_id
    result_data = run["result"]
    adv = result_data.get("adversary") or {}
    runner = get_sandbox_runner()

    retry_res = await run_counterexample_retry(
        run_id=run_id,
        repo_dir=preset_dir / "repo",
        pr_diff=result_data.get("pr_diff", ""),
        adversary_test_code=adv.get("test_code", ""),
        failure_output=adv.get("stdout", "") or adv.get("stderr", ""),
        runner=runner,
        llm=llm,
        telemetry=telemetry,
    )
    result_data["retry_result"] = retry_res.model_dump()
    db.update_run(run_id, result=result_data, add_tokens=retry_res.tokens_used)
    broker.publish(run_id, "retry_result", retry_res.model_dump())
    return retry_res
