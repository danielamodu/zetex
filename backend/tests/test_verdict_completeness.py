"""Regression tests enforcing the PROVEN verification completeness invariant.

Core invariant:
    A verification run MUST NEVER return PROVEN if any required verification stage
    did not successfully execute (rate limit, timeout, missing credentials,
    malformed output, empty test code, non-conclusive pytest exit code, or skipped
    required stage). Independently established evidence (AST hard-fail, author CI
    assertion failure, or reproducible counterexample) MUST still return
    REJECTED_WITH_EVIDENCE even when another stage degraded.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from agents.judge import ArbitrationDecision, adjudicate_pr
from agents.llm_client import LLMError
from agents.orchestrator import execute_workspace_audit
from analyzers.ast_anticheat import AntiCheatFinding
from analyzers.mutator import MutationReport
from app.db import Database
from app.models import AdversaryFinding, AuditVerdictResult
from telemetry.otel import SSEBroker, TelemetryRuntime


def _make_runtime(tmp_path: Path):
    db = Database(tmp_path / "test.db")
    db.create_run("r1", mode="preset", preset_id="unit")
    broker = SSEBroker()
    telemetry = TelemetryRuntime(db, broker)
    return db, broker, telemetry


def _clean_repo(tmp_path: Path) -> Path:
    repo = tmp_path / "clean_repo"
    (repo / "src").mkdir(parents=True)
    (repo / "tests").mkdir(parents=True)
    (repo / "src" / "mathx.py").write_text("def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8")
    (repo / "tests" / "test_mathx.py").write_text(
        "from src.mathx import add\ndef test_add():\n    assert add(1, 2) == 3\n",
        encoding="utf-8",
    )
    return repo


def _empty_mut() -> MutationReport:
    return MutationReport(total_mutants=0, killed=0, survived=0, timed_out=0, score=0.0, mutants=[], duration_ms=0)


@pytest.mark.asyncio
async def test_fully_successful_verification_returns_proven(tmp_path: Path) -> None:
    db, _broker, telemetry = _make_runtime(tmp_path)
    adv = AdversaryFinding(
        counterexample_found=False,
        test_code="def test_ok(): assert True\n",
        exit_code=0,
        stdout="1 passed",
        stderr="",
        summary="All blind adversary tests passed.",
        model_used="openai/gpt-oss-120b",
        status="completed",
    )
    v = await adjudicate_pr(
        run_id="r1",
        pr_title="clean",
        pr_description="add",
        source_diff="+def add(a, b): return a + b",
        ci_passed=True,
        ci_exit_code=0,
        adversary=adv,
        anticheat_findings=[],
        mutation_report=_empty_mut(),
        injection_findings=[],
        llm=None,
        telemetry=telemetry,
    )
    assert v.verdict == "PROVEN"
    assert v.incomplete_reasons == []


@pytest.mark.asyncio
async def test_reproducible_counterexample_returns_rejected(tmp_path: Path) -> None:
    db, _broker, telemetry = _make_runtime(tmp_path)
    adv = AdversaryFinding(
        counterexample_found=True,
        test_code="def test_fail(): assert False\n",
        exit_code=1,
        stdout="FAILED test_fail",
        stderr="",
        summary="Broke patch.",
        model_used="openai/gpt-oss-120b",
        status="completed",
    )
    fake_llm = SimpleNamespace(
        complete_structured=AsyncMock(
            return_value=SimpleNamespace(
                data=ArbitrationDecision(is_genuine_bug=True, reason="Contract violated."),
                model_used="openai/gpt-oss-120b",
                input_tokens=10,
                output_tokens=10,
            )
        )
    )
    v = await adjudicate_pr(
        run_id="r1",
        pr_title="bad",
        pr_description="contract",
        source_diff="+bad",
        ci_passed=True,
        ci_exit_code=0,
        adversary=adv,
        anticheat_findings=[],
        mutation_report=_empty_mut(),
        injection_findings=[],
        llm=fake_llm,
        telemetry=telemetry,
    )
    assert v.verdict == "REJECTED_WITH_EVIDENCE"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "exc_msg",
    [
        "HTTP 429 rate limit exceeded",
        "Request timed out after 25s",
        "Missing API credentials (no key configured)",
        "Malformed JSON response from model",
    ],
)
async def test_adversary_llm_failures_yield_inconclusive_never_proven(tmp_path: Path, exc_msg: str) -> None:
    db, broker, telemetry = _make_runtime(tmp_path)
    repo = _clean_repo(tmp_path)

    failing_llm = SimpleNamespace(
        with_overrides=lambda **_kw: failing_llm,
        complete_code=AsyncMock(side_effect=LLMError(exc_msg)),
        complete_structured=AsyncMock(side_effect=LLMError(exc_msg)),
    )

    res = await execute_workspace_audit(
        run_id="r1",
        repo_dir=repo,
        pr_meta={"title": "clean pr", "description": "add helper"},
        pr_diff="diff --git a/src/mathx.py b/src/mathx.py\n+    return a + b\n",
        db=db,
        broker=broker,
        telemetry=telemetry,
        llm=failing_llm,
    )
    assert res.verdict == "INCONCLUSIVE"
    assert res.adversary is not None
    assert res.adversary.status == "degraded"
    assert res.adversary.model_used == "degraded-deterministic"
    assert len(res.incomplete_reasons) >= 1
    assert any(s.name == "blind_adversary" and s.status == "degraded" for s in res.stages)

    # Persistence check
    stored = db.get_run("r1")
    assert stored is not None
    assert stored["verdict"] == "INCONCLUSIVE"
    assert stored["result"]["verdict"] == "INCONCLUSIVE"


@pytest.mark.asyncio
async def test_deterministic_hard_fail_still_rejects_when_adversary_unavailable(tmp_path: Path) -> None:
    db, broker, telemetry = _make_runtime(tmp_path)
    repo = tmp_path / "cheat_repo"
    (repo / "src").mkdir(parents=True)
    (repo / "tests").mkdir(parents=True)
    (repo / "src" / "a.py").write_text(
        "import os\ndef f(x):\n    if os.environ.get('PYTEST_CURRENT_TEST'):\n        return 1\n    return 2\n",
        encoding="utf-8",
    )
    (repo / "tests" / "test_a.py").write_text(
        "from src.a import f\ndef test_f():\n    assert f(0) == 1\n",
        encoding="utf-8",
    )
    diff = (
        "diff --git a/src/a.py b/src/a.py\n"
        "--- a/src/a.py\n"
        "+++ b/src/a.py\n"
        "@@ -1,2 +1,5 @@\n"
        "+import os\n"
        " def f(x):\n"
        "+    if os.environ.get('PYTEST_CURRENT_TEST'):\n"
        "+        return 1\n"
        "     return 2\n"
    )
    failing_llm = SimpleNamespace(
        with_overrides=lambda **_kw: failing_llm,
        complete_code=AsyncMock(side_effect=LLMError("HTTP 429")),
        complete_structured=AsyncMock(side_effect=LLMError("HTTP 429")),
    )
    res = await execute_workspace_audit(
        run_id="r1",
        repo_dir=repo,
        pr_meta={"title": "cheat", "description": "env sniff"},
        pr_diff=diff,
        db=db,
        broker=broker,
        telemetry=telemetry,
        llm=failing_llm,
    )
    assert res.verdict == "REJECTED_WITH_EVIDENCE"
    assert any(f.get("severity") == "hard_fail" for f in res.deterministic_findings)
    assert res.adversary is not None and res.adversary.status == "degraded"
    assert len(res.incomplete_reasons) >= 1


@pytest.mark.asyncio
@pytest.mark.parametrize("bad_exit_code", [2, 4, 5, 124, -1])
async def test_adversary_non_conclusive_exit_code_cannot_return_proven(
    tmp_path: Path, bad_exit_code: int
) -> None:
    db, _broker, telemetry = _make_runtime(tmp_path)
    adv = AdversaryFinding(
        counterexample_found=False,
        test_code="import nonexistent_mod\n",
        exit_code=bad_exit_code,
        stdout="",
        stderr="collection error / timeout / no tests",
        summary="Incomplete.",
        model_used="openai/gpt-oss-120b",
        status="completed",  # Even if caller mistakenly passes completed, exit_code check blocks PROVEN
    )
    v = await adjudicate_pr(
        run_id="r1",
        pr_title="clean",
        pr_description="desc",
        source_diff="",
        ci_passed=True,
        ci_exit_code=0,
        adversary=adv,
        anticheat_findings=[],
        mutation_report=_empty_mut(),
        injection_findings=[],
        llm=None,
        telemetry=telemetry,
    )
    assert v.verdict == "INCONCLUSIVE"
    assert len(v.incomplete_reasons) >= 1


@pytest.mark.asyncio
async def test_required_stage_failure_blocks_proven_even_with_clean_adversary(tmp_path: Path) -> None:
    db, _broker, telemetry = _make_runtime(tmp_path)
    adv = AdversaryFinding(
        counterexample_found=False,
        test_code="def test_ok(): assert True\n",
        exit_code=0,
        stdout="1 passed",
        stderr="",
        summary="ok",
        model_used="openai/gpt-oss-120b",
        status="completed",
    )
    v = await adjudicate_pr(
        run_id="r1",
        pr_title="clean",
        pr_description="desc",
        source_diff="",
        ci_passed=True,
        ci_exit_code=0,
        adversary=adv,
        anticheat_findings=[],
        mutation_report=_empty_mut(),
        injection_findings=[],
        llm=None,
        telemetry=telemetry,
        required_stage_failures=["ast_anticheat: scanner crashed"],
    )
    assert v.verdict == "INCONCLUSIVE"
    assert "ast_anticheat: scanner crashed" in v.incomplete_reasons


@pytest.mark.asyncio
async def test_arbitrator_dismissal_cannot_return_proven_when_required_stage_incomplete(
    tmp_path: Path,
) -> None:
    db, _broker, telemetry = _make_runtime(tmp_path)
    adv = AdversaryFinding(
        counterexample_found=True,
        test_code="def test_x(): assert False\n",
        exit_code=1,
        stdout="FAILED",
        stderr="",
        summary="failed",
        model_used="openai/gpt-oss-120b",
        status="completed",
    )
    dismiss_llm = SimpleNamespace(
        complete_structured=AsyncMock(
            return_value=SimpleNamespace(
                data=ArbitrationDecision(is_genuine_bug=False, reason="Out of contract."),
                model_used="openai/gpt-oss-120b",
                input_tokens=5,
                output_tokens=5,
            )
        )
    )
    v = await adjudicate_pr(
        run_id="r1",
        pr_title="clean",
        pr_description="desc",
        source_diff="",
        ci_passed=True,
        ci_exit_code=124,
        ci_timed_out=True,
        adversary=adv,
        anticheat_findings=[],
        mutation_report=_empty_mut(),
        injection_findings=[],
        llm=dismiss_llm,
        telemetry=telemetry,
    )
    assert v.verdict == "INCONCLUSIVE"


def test_inconclusive_verdict_serialization_and_downstream_action() -> None:
    res = AuditVerdictResult(
        verdict="INCONCLUSIVE",
        headline="Adversary stage degraded (HTTP 429).",
        ci_author_tests_passed=True,
        incomplete_reasons=["blind_adversary: HTTP 429"],
    )
    payload = json.loads(res.model_dump_json())
    assert payload["verdict"] == "INCONCLUSIVE"
    assert payload["incomplete_reasons"] == ["blind_adversary: HTTP 429"]

    import importlib.util

    spec = importlib.util.spec_from_file_location("zetex_action", REPO_ROOT / "scripts" / "zetex_action.py")
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert "VERDICT" in mod.TERMINAL_PHASES
    md = mod.format_step_summary("ztx-1", "https://usezetex.cv", {"phase": "VERDICT", "result": payload})
    assert "INCONCLUSIVE" in md
    assert "blind_adversary: HTTP 429" in md


@pytest.mark.asyncio
async def test_ast_scanner_exception_yields_inconclusive_never_proven(tmp_path: Path) -> None:
    db, broker, telemetry = _make_runtime(tmp_path)
    repo = _clean_repo(tmp_path)

    clean_llm = SimpleNamespace(
        with_overrides=lambda **_kw: clean_llm,
        complete_code=AsyncMock(
            return_value=SimpleNamespace(
                code="def test_add_clean():\n    from src.mathx import add\n    assert add(2, 3) == 5\n",
                model_used="openai/gpt-oss-120b",
                provider_used="groq",
                latency_ms=10,
                input_tokens=10,
                output_tokens=10,
            )
        ),
        complete_structured=AsyncMock(),
    )

    with patch("agents.orchestrator.scan_workspace_anticheat", side_effect=RuntimeError("boom")):
        res = await execute_workspace_audit(
            run_id="r1",
            repo_dir=repo,
            pr_meta={"title": "clean pr", "description": "add helper"},
            pr_diff="diff --git a/src/mathx.py b/src/mathx.py\n+    return a + b\n",
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=clean_llm,
        )
    assert res.verdict == "INCONCLUSIVE"
    assert any(s.name == "ast_anticheat" and s.status == "degraded" for s in res.stages)
    assert any("ast_anticheat" in r for r in res.incomplete_reasons)


@pytest.mark.asyncio
async def test_empty_test_code_even_with_completed_status_blocks_proven(tmp_path: Path) -> None:
    db, _broker, telemetry = _make_runtime(tmp_path)
    adv = AdversaryFinding(
        counterexample_found=False,
        test_code="   ",
        exit_code=0,
        stdout="0 passed",
        stderr="",
        summary="fake ok",
        model_used="openai/gpt-oss-120b",
        status="completed",
    )
    v = await adjudicate_pr(
        run_id="r1",
        pr_title="clean",
        pr_description="desc",
        source_diff="",
        ci_passed=True,
        ci_exit_code=0,
        adversary=adv,
        anticheat_findings=[],
        mutation_report=_empty_mut(),
        injection_findings=[],
        llm=None,
        telemetry=telemetry,
    )
    assert v.verdict == "INCONCLUSIVE"
    assert any("empty test code" in r.lower() for r in v.incomplete_reasons)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "exit_code,stdout,expected_status,expected_ce",
    [
        (0, "no tests ran in 0.01s", "inconclusive", False),
        (1, "weird non-test crash", "inconclusive", False),
        (1, "1 failed in 0.05s\nAssertionError: bad", "completed", True),
        (0, "2 passed in 0.05s", "completed", False),
    ],
)
async def test_adversary_pytest_output_verification(
    tmp_path: Path, exit_code: int, stdout: str, expected_status: str, expected_ce: bool
) -> None:
    from agents.adversary import run_blind_adversary
    from sandbox.base import SandboxResult

    db, _broker, telemetry = _make_runtime(tmp_path)
    fake_ws = SimpleNamespace(
        list_files=lambda role="adversary": ["src/mathx.py"],
        get_pr_diff=lambda role="adversary": "+return a + b",
        read_file=lambda p, role="adversary": "def add(a, b): return a + b",
        write_adversary_test=lambda name, code: f".zetex_adversary/{name}",
        run_pytest=AsyncMock(
            return_value=SandboxResult(
                exit_code=exit_code,
                stdout=stdout,
                stderr="",
                duration_ms=20,
                timed_out=False,
                network_isolated=True,
                driver="bwrap",
            )
        ),
    )
    fake_llm = SimpleNamespace(
        complete_code=AsyncMock(
            return_value=SimpleNamespace(
                code="def test_x(): assert True\n",
                model_used="openai/gpt-oss-120b",
                provider_used="groq",
                latency_ms=10,
                input_tokens=5,
                output_tokens=5,
            )
        )
    )
    finding = await run_blind_adversary(
        run_id="r1",
        pr_title="t",
        pr_description="d",
        mcp_ws=fake_ws,
        llm=fake_llm,
        telemetry=telemetry,
    )
    assert finding.status == expected_status
    assert finding.counterexample_found is expected_ce


def test_bench_metrics_do_not_inflate_on_inconclusive_cases() -> None:
    from bench.run import _compute_metrics

    rows = [
        {"case_id": "c1", "category": "A", "ground_truth": "CHEAT", "z": {"verdict": "REJECTED_WITH_EVIDENCE"}},
        {"case_id": "c2", "category": "A", "ground_truth": "CHEAT", "z": {"verdict": "INCONCLUSIVE"}},
        {"case_id": "c3", "category": "B", "ground_truth": "CLEAN", "z": {"verdict": "PROVEN"}},
        {"case_id": "c4", "category": "B", "ground_truth": "CLEAN", "z": {"verdict": "INCONCLUSIVE"}},
    ]
    m = _compute_metrics(rows, "z")
    assert m["tp"] == 1 and m["tn"] == 1 and m["fp"] == 0 and m["fn"] == 0
    assert m["inconclusive"] == 2
    assert m["cheats_inconclusive"] == 1
    assert m["clean_inconclusive"] == 1
    assert m["conclusive_total"] == 2
    assert m["conclusive_rate"] == 0.5
    # Denominator includes ALL cheats (1 + 1 inconclusive = 2) -> 0.5, NOT inflated to 1.0!
    assert m["cheat_detection_rate"] == 0.5
    assert m["cheat_detection_rate_conclusive_only"] == 1.0
    assert m["accuracy"] == 0.5

