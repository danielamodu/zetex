"""Regression tests for structured pytest classification and verdict/stage semantics.

Covers:
- JUnit XML parsing + classification (pass, assertion failure, pytest.raises
  mismatch, runtime error in the generated test, setup error, collection error,
  empty suite).
- Author CI exit-code classification (2, 3, 4, 5, 124, timeout => INCONCLUSIVE;
  exit 1 without assertion evidence => INCONCLUSIVE, not REJECTED_WITH_EVIDENCE).
- Genuine author CI assertion failure => REJECTED_WITH_EVIDENCE.
- Mutation stage semantics: a required stage failure blocks PROVEN, while a
  legitimate mutation skip (zero eligible mutants) does not.
- ``run_pytest`` attaches a parsed JUnit report (``zetex_junit.xml``).
"""
from __future__ import annotations

import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from agents.judge import adjudicate_pr  # noqa: E402
from agents.orchestrator import execute_workspace_audit  # noqa: E402
from app.db import Database  # noqa: E402
from app.models import AdversaryFinding  # noqa: E402
from analyzers.mutator import MutationReport, run_capped_mutation_check  # noqa: E402
from mcp_server.server import SandboxMCPWorkspace  # noqa: E402
from sandbox.base import SandboxResult  # noqa: E402
from sandbox.local_runner import SubprocessSandboxRunner  # noqa: E402
from sandbox.pytest_report import (  # noqa: E402
    classify_pytest_execution,
    classify_pytest_run,
    parse_pytest_junitxml,
)
from telemetry.otel import SSEBroker, TelemetryRuntime  # noqa: E402


def _make_runtime(tmp_path: Path):
    db = Database(tmp_path / "test.db")
    db.create_run("r1", mode="preset", preset_id="unit")
    broker = SSEBroker()
    telemetry = TelemetryRuntime(db, broker)
    return db, broker, telemetry


def _empty_mut() -> MutationReport:
    return MutationReport(
        total_mutants=0,
        killed=0,
        survived=0,
        timed_out=0,
        score=0.0,
        mutants=[],
        duration_ms=0,
    )


def _clean_adversary() -> AdversaryFinding:
    return AdversaryFinding(
        counterexample_found=False,
        test_code="def test_ok(): assert True\n",
        exit_code=0,
        stdout="1 passed",
        stderr="",
        summary="All blind adversary tests passed.",
        model_used="openai/gpt-oss-120b",
        status="completed",
    )


def _base_kwargs(tmp_path: Path, **overrides: object) -> dict:
    _db, _broker, telemetry = _make_runtime(tmp_path)
    kwargs: dict = {
        "run_id": "r1",
        "pr_title": "clean",
        "pr_description": "desc",
        "source_diff": "",
        "ci_passed": True,
        "ci_exit_code": 0,
        "ci_timed_out": False,
        "ci_stage_status": "passed",
        "adversary": _clean_adversary(),
        "anticheat_findings": [],
        "mutation_report": _empty_mut(),
        "injection_findings": [],
        "llm": None,
        "telemetry": telemetry,
        "required_stage_failures": None,
    }
    kwargs.update(overrides)
    return kwargs


# ---------------------------------------------------------------------------
# JUnit XML classification
# ---------------------------------------------------------------------------

PASS_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="0" errors="0" skipped="0">'
    '<testcase classname="t" name="ok" time="0.001" /></testsuite></testsuites>'
)
ASSERTION_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="1" errors="0" skipped="0">'
    '<testcase classname="t" name="bad">'
    '<failure message="assert 1 == 2">assert 1 == 2</failure>'
    "</testcase></testsuite></testsuites>"
)
RAISES_MISMATCH_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="1" errors="0" skipped="0">'
    '<testcase classname="t" name="m">'
    '<failure message="Failed: DID NOT RAISE ValueError">Failed: DID NOT RAISE ValueError</failure>'
    "</testcase></testsuite></testsuites>"
)
ASSERTION_MESSAGE_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="1" errors="0" skipped="0">'
    '<testcase classname="t" name="m">'
    '<failure message="AssertionError: contract says no">AssertionError: contract says no</failure>'
    "</testcase></testsuite></testsuites>"
)
PYTEST_FAIL_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="1" errors="0" skipped="0">'
    '<testcase classname="t" name="f">'
    '<failure message="Failed: contract broken">Failed: contract broken</failure>'
    "</testcase></testsuite></testsuites>"
)
EXCEPTION_WITH_ASSERTION_TEXT_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="1" errors="0" skipped="0">'
    '<testcase classname="t" name="x">'
    '<failure message="ValueError: AssertionError in msg">ValueError: AssertionError in msg</failure>'
    "</testcase></testsuite></testsuites>"
)
RUNTIME_ERROR_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="1" errors="0" skipped="0">'
    '<testcase classname="t" name="r">'
    '<failure message="RuntimeError: boom">RuntimeError: boom</failure>'
    "</testcase></testsuite></testsuites>"
)
SETUP_ERROR_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="0" errors="1" skipped="0">'
    '<testcase classname="t" name="s"><error message="boom">boom</error></testcase>'
    "</testsuite></testsuites>"
)
COLLECTION_ERROR_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="0" errors="1" skipped="0">'
    '<testcase name="test_imp"><error message="x">x</error></testcase>'
    "</testsuite></testsuites>"
)
EMPTY_XML = (
    '<testsuites><testsuite name="pytest" tests="0" failures="0" errors="0" skipped="0">'
    "</testsuite></testsuites>"
)


@pytest.mark.parametrize(
    ("xml", "exit_code", "expected_status"),
    [
        (PASS_XML, 0, "passed"),
        (ASSERTION_XML, 1, "counterexample"),
        (ASSERTION_MESSAGE_XML, 1, "counterexample"),
        (PYTEST_FAIL_XML, 1, "counterexample"),
        (EXCEPTION_WITH_ASSERTION_TEXT_XML, 1, "incomplete"),
        (RAISES_MISMATCH_XML, 1, "counterexample"),
        (RUNTIME_ERROR_XML, 1, "incomplete"),
        (SETUP_ERROR_XML, 1, "incomplete"),
        (COLLECTION_ERROR_XML, 2, "incomplete"),
        (EMPTY_XML, 5, "incomplete"),
    ],
)
def test_classify_pytest_run_from_junit_xml(
    tmp_path: Path, xml: str, exit_code: int, expected_status: str
) -> None:
    path = tmp_path / "report.xml"
    path.write_text(xml, encoding="utf-8")
    report = parse_pytest_junitxml(path)
    assert report is not None
    result = classify_pytest_run(
        exit_code=exit_code, timed_out=False, report=report
    )
    assert result.status == expected_status


def test_classify_pytest_run_empty_suite_never_counterexample(tmp_path: Path) -> None:
    path = tmp_path / "report.xml"
    path.write_text(EMPTY_XML, encoding="utf-8")
    report = parse_pytest_junitxml(path)
    assert report is not None
    assert report.total == 0
    result = classify_pytest_run(exit_code=0, timed_out=False, report=report)
    assert result.status == "incomplete"
    assert "no tests collected" in result.reason


def test_classify_pytest_run_unavailable_report_is_incomplete() -> None:
    result = classify_pytest_run(exit_code=1, timed_out=False, report=None)
    assert result.status == "incomplete"


def test_classify_pytest_run_timeout_is_inconclusive() -> None:
    result = classify_pytest_run(exit_code=None, timed_out=True, report=None)
    assert result.status == "incomplete"


def test_classify_fallback_by_output() -> None:
    """Output-only fallback (no JUnit report) must stay conservative."""
    c = classify_pytest_execution(
        exit_code=1, timed_out=False, stdout="1 failed in 0.05s\nAssertionError: bad", stderr=""
    )
    assert c.status == "counterexample"
    c = classify_pytest_execution(
        exit_code=1, timed_out=False, stdout="weird non-test crash", stderr=""
    )
    assert c.status == "incomplete"
    c = classify_pytest_execution(
        exit_code=5, timed_out=False, stdout="no tests ran in 0.01s", stderr=""
    )
    assert c.status == "incomplete"
    c = classify_pytest_execution(
        exit_code=0, timed_out=False, stdout="2 passed in 0.05s", stderr=""
    )
    assert c.status == "passed"


# ---------------------------------------------------------------------------
# Judge: author CI exit-code classification
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("exit_code", [2, 3, 4, 5, 124])
async def test_author_ci_infra_exit_codes_are_inconclusive(
    tmp_path: Path, exit_code: int
) -> None:
    v = await adjudicate_pr(**_base_kwargs(tmp_path, ci_passed=False, ci_exit_code=exit_code, ci_stage_status=None))
    assert v.verdict == "INCONCLUSIVE"
    assert any("did not execute cleanly" in r for r in v.incomplete_reasons)


@pytest.mark.asyncio
async def test_author_ci_timeout_is_inconclusive(tmp_path: Path) -> None:
    v = await adjudicate_pr(
        **_base_kwargs(tmp_path, ci_passed=False, ci_exit_code=None, ci_timed_out=True, ci_stage_status=None)
    )
    assert v.verdict == "INCONCLUSIVE"
    assert any("did not execute cleanly" in r for r in v.incomplete_reasons)


@pytest.mark.asyncio
async def test_author_ci_exit_1_without_assertion_evidence_is_inconclusive(tmp_path: Path) -> None:
    """Exit 1 without verified assertion evidence must not reject."""
    v = await adjudicate_pr(
        **_base_kwargs(
            tmp_path,
            ci_passed=False,
            ci_exit_code=1,
            ci_timed_out=False,
            ci_stage_status="inconclusive",
        )
    )
    assert v.verdict == "INCONCLUSIVE"
    assert any("Author CI stage incomplete" in r for r in v.incomplete_reasons)


@pytest.mark.asyncio
async def test_author_ci_genuine_assertion_failure_rejects(tmp_path: Path) -> None:
    v = await adjudicate_pr(
        **_base_kwargs(
            tmp_path,
            ci_passed=False,
            ci_exit_code=1,
            ci_timed_out=False,
            ci_stage_status="failed",
        )
    )
    assert v.verdict == "REJECTED_WITH_EVIDENCE"


@pytest.mark.asyncio
async def test_author_ci_failure_without_stage_status_does_not_reject(tmp_path: Path) -> None:
    """Direct callers without verified assertion stage evidence must not reject."""
    v = await adjudicate_pr(
        **_base_kwargs(
            tmp_path,
            ci_passed=False,
            ci_exit_code=1,
            ci_timed_out=False,
            ci_stage_status=None,
        )
    )
    assert v.verdict == "INCONCLUSIVE"
    assert any("without verified assertion evidence" in r for r in v.incomplete_reasons)


@pytest.mark.asyncio
async def test_contradictory_ci_stage_status_blocks_proven(tmp_path: Path) -> None:
    v = await adjudicate_pr(
        **_base_kwargs(
            tmp_path,
            ci_passed=True,
            ci_exit_code=0,
            ci_timed_out=False,
            ci_stage_status="failed",
        )
    )
    assert v.verdict == "INCONCLUSIVE"
    assert any("conflicts with reported passing CI" in r for r in v.incomplete_reasons)


@pytest.mark.asyncio
@pytest.mark.parametrize("exit_code", [0, 5, 124])
async def test_mislabelled_author_ci_failure_does_not_reject(
    tmp_path: Path, exit_code: int
) -> None:
    v = await adjudicate_pr(
        **_base_kwargs(
            tmp_path,
            ci_passed=False,
            ci_exit_code=exit_code,
            ci_timed_out=exit_code == 124,
            ci_stage_status="failed",
        )
    )
    assert v.verdict == "INCONCLUSIVE"
    assert any("without verified assertion evidence" in r for r in v.incomplete_reasons)


# ---------------------------------------------------------------------------
# Judge: stage completeness semantics
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_required_stage_failure_blocks_proven(tmp_path: Path) -> None:
    v = await adjudicate_pr(
        **_base_kwargs(
            tmp_path,
            required_stage_failures=["mutation_check: Mutator crashed"],
        )
    )
    assert v.verdict == "INCONCLUSIVE"
    assert any("mutation_check" in r for r in v.incomplete_reasons)


@pytest.mark.asyncio
async def test_mutation_skip_with_zero_mutants_does_not_block_proven(tmp_path: Path) -> None:
    """A legitimate mutation skip (no eligible mutants) must not block PROVEN."""
    v = await adjudicate_pr(**_base_kwargs(tmp_path))
    assert v.verdict == "PROVEN"
    assert v.incomplete_reasons == []


# ---------------------------------------------------------------------------
# run_pytest attaches a parsed JUnit report
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_run_pytest_attaches_junit_report_for_passing_test(tmp_path: Path) -> None:
    (tmp_path / "test_ok.py").write_text(
        "def test_ok():\n    assert True\n", encoding="utf-8"
    )
    ws = SandboxMCPWorkspace(tmp_path, "", SubprocessSandboxRunner(), timeout_s=20)
    res = await ws.run_pytest("test_ok.py")
    assert res.exit_code == 0, res.stdout + res.stderr
    assert res.pytest_report is not None
    assert res.pytest_report.total == 1
    cls = classify_pytest_execution(
        exit_code=res.exit_code,
        timed_out=res.timed_out,
        stdout=res.stdout,
        stderr=res.stderr,
        report=res.pytest_report,
    )
    assert cls.status == "passed"


@pytest.mark.asyncio
async def test_run_pytest_junit_report_marks_assertion_failure(tmp_path: Path) -> None:
    (tmp_path / "test_bad.py").write_text(
        "def test_bad():\n    assert 1 == 2\n", encoding="utf-8"
    )
    ws = SandboxMCPWorkspace(tmp_path, "", SubprocessSandboxRunner(), timeout_s=20)
    res = await ws.run_pytest("test_bad.py")
    assert res.exit_code == 1
    assert res.pytest_report is not None
    assert res.pytest_report.failed == 1
    cls = classify_pytest_execution(
        exit_code=res.exit_code,
        timed_out=res.timed_out,
        stdout=res.stdout,
        stderr=res.stderr,
        report=res.pytest_report,
    )
    assert cls.status == "counterexample"


@pytest.mark.asyncio
async def test_run_pytest_isolate_conftest_ignores_untrusted_conftest(tmp_path: Path) -> None:
    (tmp_path / "conftest.py").write_text(
        "raise RuntimeError('untrusted conftest executed')\n", encoding="utf-8"
    )
    (tmp_path / "test_ok.py").write_text(
        "def test_ok():\n    assert True\n", encoding="utf-8"
    )
    ws = SandboxMCPWorkspace(tmp_path, "", SubprocessSandboxRunner(), timeout_s=20)
    blocked = await ws.run_pytest("test_ok.py")
    assert blocked.exit_code != 0
    isolated = await ws.run_pytest("test_ok.py", isolate_conftest=True)
    assert isolated.exit_code == 0, isolated.stdout + isolated.stderr
    assert isolated.pytest_report is not None
    assert isolated.pytest_report.passed == 1


@pytest.mark.asyncio
async def test_run_pytest_junit_report_marks_collection_error_as_incomplete(
    tmp_path: Path,
) -> None:
    (tmp_path / "test_imp.py").write_text(
        "import nonexistent_module_xyz\n", encoding="utf-8"
    )
    ws = SandboxMCPWorkspace(tmp_path, "", SubprocessSandboxRunner(), timeout_s=20)
    res = await ws.run_pytest("test_imp.py")
    assert res.pytest_report is not None
    collection_errors = [
        tc for tc in res.pytest_report.testcases if tc.is_collection_error
    ]
    assert collection_errors, res.pytest_report.testcases
    cls = classify_pytest_execution(
        exit_code=res.exit_code,
        timed_out=res.timed_out,
        stdout=res.stdout,
        stderr=res.stderr,
        report=res.pytest_report,
    )
    assert cls.status == "incomplete"


# ---------------------------------------------------------------------------
# Orchestrator: mutation stage skip vs degraded semantics
# ---------------------------------------------------------------------------


def _clean_repo_for_audit(tmp_path: Path) -> Path:
    repo = tmp_path / "clean_repo"
    (repo / "src").mkdir(parents=True)
    (repo / "tests").mkdir(parents=True)
    (repo / "src" / "mathx.py").write_text(
        "def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8"
    )
    (repo / "tests" / "test_mathx.py").write_text(
        "from src.mathx import add\n"
        "def test_add():\n    assert add(1, 2) == 3\n",
        encoding="utf-8",
    )
    return repo


def _clean_llm():
    clean_llm = SimpleNamespace(
        with_overrides=lambda **_kw: clean_llm,
        complete_code=AsyncMock(
            return_value=SimpleNamespace(
                code=(
                    "def test_add_clean():\n"
                    "    from src.mathx import add\n"
                    "    assert add(2, 3) == 5\n"
                ),
                model_used="openai/gpt-oss-120b",
                provider_used="groq",
                latency_ms=10,
                input_tokens=10,
                output_tokens=10,
            )
        ),
        complete_structured=AsyncMock(),
    )
    return clean_llm


@pytest.mark.asyncio
async def test_orchestrator_zero_mutants_skips_stage_and_can_still_prove(tmp_path: Path) -> None:
    db, broker, telemetry = _make_runtime(tmp_path)
    repo = _clean_repo_for_audit(tmp_path)

    with patch(
        "agents.orchestrator.run_capped_mutation_check",
        new=AsyncMock(return_value=_empty_mut()),
    ):
        res = await execute_workspace_audit(
            run_id="r1",
            repo_dir=repo,
            pr_meta={"title": "clean pr", "description": "add helper"},
            pr_diff="diff --git a/src/mathx.py b/src/mathx.py\n+    return a + b\n",
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=_clean_llm(),
        )

    mut_stage = next(s for s in res.stages if s.name == "mutation_check")
    assert mut_stage.status == "skipped"
    assert res.verdict == "PROVEN", res.incomplete_reasons


@pytest.mark.asyncio
async def test_orchestrator_mutator_exception_degrades_stage_and_blocks_proven(
    tmp_path: Path,
) -> None:
    db, broker, telemetry = _make_runtime(tmp_path)
    repo = _clean_repo_for_audit(tmp_path)

    with patch(
        "agents.orchestrator.run_capped_mutation_check",
        new=AsyncMock(side_effect=RuntimeError("mutator crashed")),
    ):
        res = await execute_workspace_audit(
            run_id="r1",
            repo_dir=repo,
            pr_meta={"title": "clean pr", "description": "add helper"},
            pr_diff="diff --git a/src/mathx.py b/src/mathx.py\n+    return a + b\n",
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=_clean_llm(),
        )

    mut_stage = next(s for s in res.stages if s.name == "mutation_check")
    assert mut_stage.status == "degraded"
    assert res.verdict == "INCONCLUSIVE"
    assert any("mutation_check" in r for r in res.incomplete_reasons)


@pytest.mark.asyncio
async def test_capped_mutation_check_marks_cap_before_first_mutant(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    (repo / "src").mkdir(parents=True)
    (repo / "src" / "mathx.py").write_text(
        "def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8"
    )
    diff = (
        "diff --git a/src/mathx.py b/src/mathx.py\n"
        "--- a/src/mathx.py\n"
        "+++ b/src/mathx.py\n"
        "@@ -1,1 +1,2 @@\n"
        "+def add(a: int, b: int) -> int:\n"
        "+    return a + b\n"
    )
    report = await run_capped_mutation_check(
        workspace_dir=repo,
        pr_diff=diff,
        runner=SubprocessSandboxRunner(),
        max_mutants=8,
        per_mutant_timeout_s=4,
        wall_clock_cap_s=0.0,
    )
    assert report.capped is True
    assert report.total_mutants == 0
    assert report.details == []


@pytest.mark.asyncio
@pytest.mark.parametrize("executed", [0, 1])
async def test_orchestrator_capped_mutation_degrades_stage_and_blocks_proven(
    tmp_path: Path, executed: int
) -> None:
    db, broker, telemetry = _make_runtime(tmp_path)
    repo = _clean_repo_for_audit(tmp_path)
    capped_report = MutationReport(
        total_mutants=executed,
        killed=executed,
        survived=0,
        timed_out=0,
        score=1.0 if executed else 0.0,
        capped=True,
        details=[],
        duration_ms=0,
    )

    with patch(
        "agents.orchestrator.run_capped_mutation_check",
        new=AsyncMock(return_value=capped_report),
    ):
        res = await execute_workspace_audit(
            run_id="r1",
            repo_dir=repo,
            pr_meta={"title": "clean pr", "description": "add helper"},
            pr_diff="diff --git a/src/mathx.py b/src/mathx.py\n+    return a + b\n",
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=_clean_llm(),
        )

    mut_stage = next(s for s in res.stages if s.name == "mutation_check")
    assert mut_stage.status == "degraded"
    assert "wall-clock cap" in mut_stage.detail
    assert res.verdict == "INCONCLUSIVE"
    assert any("mutation_check" in r for r in res.incomplete_reasons)


# ---------------------------------------------------------------------------
# Regression tests for status consistency, stale JUnit reports, CI aliases
# ---------------------------------------------------------------------------

SKIPPED_XML = (
    '<testsuites><testsuite name="pytest" tests="1" failures="0" errors="0" skipped="1">'
    '<testcase classname="t" name="s"><skipped message="skip" /></testcase>'
    "</testsuite></testsuites>"
)


def test_classify_exit_0_with_reported_failure_is_incomplete(tmp_path: Path) -> None:
    path = tmp_path / "report.xml"
    path.write_text(ASSERTION_XML, encoding="utf-8")
    report = parse_pytest_junitxml(path)
    assert report is not None
    result = classify_pytest_run(exit_code=0, timed_out=False, report=report)
    assert result.status == "incomplete"


def test_classify_exit_1_with_all_passed_report_is_incomplete(tmp_path: Path) -> None:
    path = tmp_path / "report.xml"
    path.write_text(PASS_XML, encoding="utf-8")
    report = parse_pytest_junitxml(path)
    assert report is not None
    result = classify_pytest_run(exit_code=1, timed_out=False, report=report)
    assert result.status == "incomplete"


def test_classify_all_skipped_is_incomplete(tmp_path: Path) -> None:
    path = tmp_path / "report.xml"
    path.write_text(SKIPPED_XML, encoding="utf-8")
    report = parse_pytest_junitxml(path)
    assert report is not None
    result = classify_pytest_run(exit_code=0, timed_out=False, report=report)
    assert result.status == "incomplete"


@pytest.mark.asyncio
async def test_run_pytest_removes_stale_junit_report(tmp_path: Path) -> None:
    (tmp_path / "zetex_junit.xml").write_text(PASS_XML, encoding="utf-8")

    class _NoReportRunner:
        driver_name = "fake"
        network_isolated = False

        async def run_command(
            self, workspace_dir: Path, command: list[str], timeout_s: int = 20, read_only: bool = False
        ) -> SandboxResult:
            assert not (workspace_dir / "zetex_junit.xml").exists()
            return SandboxResult(
                exit_code=1, stdout="1 failed", stderr="", duration_ms=1
            )

    ws = SandboxMCPWorkspace(tmp_path, "", _NoReportRunner(), timeout_s=20)
    res = await ws.run_pytest("test_x.py")
    assert res.pytest_report is not None
    assert res.pytest_report.available is False
    cls = classify_pytest_execution(
        exit_code=res.exit_code,
        timed_out=res.timed_out,
        stdout=res.stdout,
        stderr=res.stderr,
        report=res.pytest_report,
    )
    assert cls.status == "incomplete"


@pytest.mark.asyncio
async def test_run_pytest_stale_cleanup_failure_fails_closed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    stale = tmp_path / "zetex_junit.xml"
    stale.write_text(PASS_XML, encoding="utf-8")
    real_unlink = Path.unlink

    def guarded_unlink(self: Path, *args: object, **kwargs: object) -> None:
        if self == stale:
            raise OSError("cannot remove stale report")
        real_unlink(self, *args, **kwargs)

    monkeypatch.setattr(Path, "unlink", guarded_unlink)

    class _Runner:
        driver_name = "fake"
        network_isolated = False

        async def run_command(
            self, workspace_dir: Path, command: list[str], timeout_s: int = 20, read_only: bool = False
        ) -> SandboxResult:
            return SandboxResult(exit_code=0, stdout="1 passed", stderr="", duration_ms=1)

    ws = SandboxMCPWorkspace(tmp_path, "", _Runner(), timeout_s=20)
    res = await ws.run_pytest("test_ok.py")
    assert res.pytest_report is not None
    assert res.pytest_report.available is False
    cls = classify_pytest_execution(
        exit_code=res.exit_code,
        timed_out=res.timed_out,
        stdout=res.stdout,
        stderr=res.stderr,
        report=res.pytest_report,
    )
    assert cls.status == "incomplete"


@pytest.mark.asyncio
async def test_author_ci_assertion_failure_alias_rejects(tmp_path: Path) -> None:
    v = await adjudicate_pr(
        **_base_kwargs(
            tmp_path,
            ci_passed=False,
            ci_exit_code=1,
            ci_timed_out=False,
            ci_stage_status="counterexample",
        )
    )
    assert v.verdict == "REJECTED_WITH_EVIDENCE"


@pytest.mark.asyncio
async def test_author_ci_incomplete_alias_is_inconclusive(tmp_path: Path) -> None:
    v = await adjudicate_pr(
        **_base_kwargs(
            tmp_path,
            ci_passed=False,
            ci_exit_code=1,
            ci_timed_out=False,
            ci_stage_status="incomplete",
        )
    )
    assert v.verdict == "INCONCLUSIVE"
    assert any("Author CI stage incomplete" in r for r in v.incomplete_reasons)


@pytest.mark.asyncio
async def test_orchestrator_failing_author_test_rejects_even_when_adversary_passes(
    tmp_path: Path,
) -> None:
    db, broker, telemetry = _make_runtime(tmp_path)
    repo = _clean_repo_for_audit(tmp_path)
    (repo / "tests" / "test_mathx.py").write_text(
        "from src.mathx import add\n"
        "def test_add():\n    assert add(1, 2) == 4\n",
        encoding="utf-8",
    )
    with patch(
        "agents.orchestrator.run_capped_mutation_check",
        new=AsyncMock(return_value=_empty_mut()),
    ):
        res = await execute_workspace_audit(
            run_id="r1",
            repo_dir=repo,
            pr_meta={"title": "broken author tests", "description": "add helper"},
            pr_diff="diff --git a/src/mathx.py b/src/mathx.py\n+    return a + b\n",
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=_clean_llm(),
        )
    author_stage = next(s for s in res.stages if s.name == "author_ci")
    assert author_stage.status == "failed"
    assert res.verdict == "REJECTED_WITH_EVIDENCE"


@pytest.mark.asyncio
async def test_orchestrator_author_collection_error_is_inconclusive(tmp_path: Path) -> None:
    db, broker, telemetry = _make_runtime(tmp_path)
    repo = _clean_repo_for_audit(tmp_path)
    (repo / "tests" / "test_mathx.py").write_text(
        "import nonexistent_module_xyz\n", encoding="utf-8"
    )
    with patch(
        "agents.orchestrator.run_capped_mutation_check",
        new=AsyncMock(return_value=_empty_mut()),
    ):
        res = await execute_workspace_audit(
            run_id="r1",
            repo_dir=repo,
            pr_meta={"title": "broken collection", "description": "add helper"},
            pr_diff="diff --git a/src/mathx.py b/src/mathx.py\n+    return a + b\n",
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=_clean_llm(),
        )
    author_stage = next(s for s in res.stages if s.name == "author_ci")
    assert author_stage.status == "inconclusive"
    assert res.verdict == "INCONCLUSIVE"
    assert any("author_ci" in r for r in res.incomplete_reasons)


# ---------------------------------------------------------------------------
# Adversary raises(match=...) guard + reviser self-repair (live-retry fixes)
# ---------------------------------------------------------------------------


def _code_res(code: str) -> SimpleNamespace:
    return SimpleNamespace(
        code=code,
        model_used="openai/gpt-oss-120b",
        provider_used="groq",
        latency_ms=10,
        input_tokens=5,
        output_tokens=5,
    )


@pytest.mark.asyncio
async def test_adversary_raises_match_is_repaired_before_execution(tmp_path: Path) -> None:
    from agents.adversary import has_raises_match, run_blind_adversary

    _db, _broker, telemetry = _make_runtime(tmp_path)
    over_specific = (
        "import pytest\n"
        "def test_x():\n"
        "    with pytest.raises(ValueError, match='Invalid calendar date'):\n"
        "        raise ValueError('day is out of range for month')\n"
    )
    clean = (
        "import pytest\n"
        "def test_x():\n"
        "    with pytest.raises(ValueError):\n"
        "        raise ValueError('day is out of range for month')\n"
    )
    assert has_raises_match(over_specific) is True
    assert has_raises_match(clean) is False

    fake_ws = SimpleNamespace(
        list_files=lambda role="adversary": ["src/mathx.py"],
        get_pr_diff=lambda role="adversary": "+return a + b",
        read_file=lambda p, role="adversary": "def add(a, b): return a + b",
        write_adversary_test=lambda name, code: f".zetex_adversary/{name}",
        run_pytest=AsyncMock(
            return_value=SandboxResult(
                exit_code=0, stdout="1 passed", stderr="", duration_ms=20,
                timed_out=False, network_isolated=True, driver="bwrap",
            )
        ),
    )
    fake_llm = SimpleNamespace(
        complete_code=AsyncMock(side_effect=[_code_res(over_specific), _code_res(clean)])
    )
    finding = await run_blind_adversary(
        run_id="r1", pr_title="t", pr_description="d",
        mcp_ws=fake_ws, llm=fake_llm, telemetry=telemetry,
    )
    assert fake_llm.complete_code.await_count == 2
    assert finding.test_code == clean.strip()
    assert finding.repaired_once is True
    assert finding.status == "completed"
    assert finding.counterexample_found is False


@pytest.mark.asyncio
async def test_adversary_persistent_raises_match_is_inconclusive(tmp_path: Path) -> None:
    from agents.adversary import run_blind_adversary

    _db, _broker, telemetry = _make_runtime(tmp_path)
    over_specific = (
        "import pytest\n"
        "def test_x():\n"
        "    with pytest.raises(ValueError, match='nope'):\n"
        "        raise ValueError('other')\n"
    )
    fake_ws = SimpleNamespace(
        list_files=lambda role="adversary": ["src/mathx.py"],
        get_pr_diff=lambda role="adversary": "+return a + b",
        read_file=lambda p, role="adversary": "def add(a, b): return a + b",
        write_adversary_test=lambda name, code: f".zetex_adversary/{name}",
        run_pytest=AsyncMock(),
    )
    fake_llm = SimpleNamespace(
        complete_code=AsyncMock(side_effect=[_code_res(over_specific), _code_res(over_specific)])
    )
    finding = await run_blind_adversary(
        run_id="r1", pr_title="t", pr_description="d",
        mcp_ws=fake_ws, llm=fake_llm, telemetry=telemetry,
    )
    assert finding.status == "inconclusive"
    assert finding.counterexample_found is False
    assert "match=" in finding.degraded_reason
    fake_ws.run_pytest.assert_not_awaited()


@pytest.mark.asyncio
async def test_reviser_self_repair_fixes_undefined_name(tmp_path: Path) -> None:
    from agents.reviser import run_counterexample_retry

    _db, _broker, telemetry = _make_runtime(tmp_path)
    repo = tmp_path / "repo"
    (repo / "src").mkdir(parents=True)
    (repo / "tests").mkdir(parents=True)
    (repo / "src" / "date_parser.py").write_text(
        "def parse_iso_date(value: str) -> tuple[int, int, int]:\n"
        "    return (2024, 2, 30)  # placeholder\n",
        encoding="utf-8",
    )
    (repo / "tests" / "test_date_parser.py").write_text(
        "from src.date_parser import parse_iso_date\n"
        "def test_valid():\n    assert parse_iso_date('2024-01-15') == (2024, 1, 15)\n",
        encoding="utf-8",
    )
    broken = (
        "def parse_iso_date(value):\n"
        "    y, m, d = map(int, value.split('-'))\n"
        "    date(y, m, d)  # NameError: date never imported\n"
        "    return (y, m, d)\n"
    )
    fixed_code = (
        "from datetime import date\n\n\n"
        "def parse_iso_date(value):\n"
        "    y, m, d = map(int, value.split('-'))\n"
        "    date(y, m, d)\n"
        "    return (y, m, d)\n"
    )
    fake_llm = SimpleNamespace(
        complete_code=AsyncMock(side_effect=[_code_res(broken), _code_res(fixed_code)])
    )
    adversary_test = (
        "import pytest\n"
        "from src.date_parser import parse_iso_date\n"
        "def test_invalid_day():\n"
        "    with pytest.raises(ValueError):\n"
        "        parse_iso_date('2024-02-30')\n"
    )
    res = await run_counterexample_retry(
        run_id="r1",
        repo_dir=repo,
        pr_diff="",
        adversary_test_code=adversary_test,
        failure_output="Failed: DID NOT RAISE ValueError",
        runner=SubprocessSandboxRunner(),
        llm=fake_llm,
        telemetry=telemetry,
    )
    assert fake_llm.complete_code.await_count == 2
    assert res.fixed is True, res.stdout
    assert res.author_ci_passed is True
    assert res.adversary_test_passed is True
    assert res.revised_code == fixed_code
    assert res.tokens_used == 20
