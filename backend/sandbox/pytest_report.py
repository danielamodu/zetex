"""Parse pytest JUnit XML reports and classify pytest run outcomes.

Zetex runs pytest inside the sandbox with ``--junitxml=<workspace>/zetex_junit.xml``.
This module turns that machine-readable report into a small, stable summary so
verdict logic does not depend on stdout heuristics.
"""
from __future__ import annotations

import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field


class PytestTestCase(BaseModel):
    name: str = ""
    outcome: Literal["passed", "failed", "error", "skipped"] = "passed"
    failure_message: str | None = None
    is_collection_error: bool = False


class PytestReport(BaseModel):
    total: int
    passed: int
    failed: int
    errors: int
    skipped: int
    testcases: list[PytestTestCase] = Field(default_factory=list)
    # False when a real sandbox run could not produce a parseable JUnit report.
    # Production callers always attach a report; this prevents falling back to
    # stdout heuristics (legacy/mocked SandboxResults with no report still use
    # the conservative output fallback).
    available: bool = True


class PytestRunClassification(BaseModel):
    status: Literal["passed", "counterexample", "incomplete"]
    reason: str


def parse_pytest_junitxml(path: Path) -> PytestReport | None:
    """Parse a pytest JUnit XML file. Returns None if the file is missing or invalid."""
    try:
        root = ET.parse(path).getroot()
    except (ET.ParseError, OSError):
        return None
    testsuite = root.find(".//testsuite")
    if testsuite is None:
        return None
    testcases: list[PytestTestCase] = []
    for tc in testsuite.findall("testcase"):
        outcome: PytestTestCase["outcome"] = "passed"
        failure_message: str | None = None
        is_collection_error = not tc.get("classname")
        for child in tc:
            if child.tag == "failure":
                outcome = "failed"
                failure_message = child.get("message") or ""
            elif child.tag == "error":
                outcome = "error"
            elif child.tag == "skipped":
                outcome = "skipped"
        testcases.append(
            PytestTestCase(
                name=tc.get("name") or "",
                outcome=outcome,
                failure_message=failure_message,
                is_collection_error=is_collection_error,
            )
        )
    total = len(testcases)
    failed = sum(1 for tc in testcases if tc.outcome == "failed")
    errors = sum(1 for tc in testcases if tc.outcome == "error")
    skipped = sum(1 for tc in testcases if tc.outcome == "skipped")
    passed = total - failed - errors - skipped
    return PytestReport(
        total=total,
        passed=passed,
        failed=failed,
        errors=errors,
        skipped=skipped,
        testcases=testcases,
    )


def classify_pytest_execution(
    *,
    exit_code: int | None,
    timed_out: bool,
    stdout: str = "",
    stderr: str = "",
    report: PytestReport | None = None,
) -> PytestRunClassification:
    """Classify a pytest execution, preferring the structured JUnit report."""
    if report is not None:
        return classify_pytest_run(
            exit_code=exit_code,
            timed_out=timed_out,
            report=report,
        )
    return classify_pytest_run_by_output(
        exit_code=exit_code,
        timed_out=timed_out,
        stdout=stdout,
        stderr=stderr,
    )


def classify_pytest_run_by_output(
    *,
    exit_code: int | None,
    timed_out: bool,
    stdout: str,
    stderr: str,
) -> PytestRunClassification:
    """Fallback classifier used only when no JUnit report is available.

    Mirrors the conservative stdout heuristics; never upgrades
    uncertainty to "counterexample".
    """
    if timed_out or exit_code not in (0, 1):
        return PytestRunClassification(
            status="incomplete",
            reason=f"Adversary pytest did not execute cleanly (exit_code={exit_code}).",
        )
    combined = f"{stdout}\n{stderr}".lower()
    no_tests_collected = "no tests ran" in combined or "collected 0 items" in combined or exit_code == 5
    collection_error = "error collecting" in combined or "errors during collection" in combined
    has_test_failure_line = (
        " failed" in combined
        or "\nfailed " in combined
        or combined.startswith("failed ")
        or "assertionerror" in combined
    )
    if no_tests_collected:
        return PytestRunClassification(status="incomplete", reason="collected 0 tests")
    if collection_error:
        return PytestRunClassification(status="incomplete", reason="pytest collection error")
    if exit_code == 1 and not has_test_failure_line:
        return PytestRunClassification(
            status="incomplete",
            reason="pytest exited 1 without a verified test failure in output.",
        )
    if exit_code == 1:
        return PytestRunClassification(status="counterexample", reason="at least one test failed")
    return PytestRunClassification(status="passed", reason="all collected tests passed")


def _is_contract_failure(tc: PytestTestCase) -> bool:
    """True if a failed test's message evidences a contract violation.

    JUnit failure messages for:
    - assertion failures: start with "assert ", "AssertionError", or "Failed:"
      (pytest.fail / DID NOT RAISE / pytest.raises match mismatch)
    Evidence of an arbitrary exception raised inside the test body (RuntimeError,
    NameError, ValueError containing incidental text, ...) means the generated
    test itself is broken and is NOT a counterexample.
    """
    # Anchor prefixes so arbitrary exception messages containing the text
    # "AssertionError" (e.g. "ValueError: AssertionError in msg") are not
    # misclassified as contract evidence.
    message = tc.failure_message or ""
    return (
        message == "assert"
        or message.startswith("assert ")
        or message.startswith("assert\t")
        or message.startswith("assert\n")
        or message.startswith("AssertionError")
        or message.startswith("Failed:")
    )


def classify_pytest_run(
    *,
    exit_code: int | None,
    timed_out: bool,
    report: PytestReport | None,
) -> PytestRunClassification:
    """Classify a pytest run from its exit code and (preferred) JUnit report.

    Rules (per Zetex verdict policy):
    - exit 0 + all tests passed -> "passed"
    - at least one test failed with an assertion failure -> "counterexample"
    - anything else (infra error, timeout, collection error, setup error,
      import/syntax collection error, empty suite, non-assertion failures) -> "incomplete"
    """
    if timed_out or exit_code is None or exit_code not in (0, 1):
        return PytestRunClassification(
            status="incomplete",
            reason=f"pytest exit code {exit_code} is inconclusive (infrastructure/collection/usage error)",
        )
    if report is None:
        return PytestRunClassification(
            status="incomplete",
            reason="pytest report unavailable",
        )
    if not report.available:
        return PytestRunClassification(
            status="incomplete",
            reason="pytest report unavailable (missing or unparseable JUnit XML)",
        )
    collection_errors = [tc for tc in report.testcases if tc.is_collection_error]
    if collection_errors:
        names = ", ".join(tc.name for tc in collection_errors[:5])
        return PytestRunClassification(
            status="incomplete",
            reason=f"pytest collection error(s): {names}",
        )
    setup_errors = [tc for tc in report.testcases if tc.outcome == "error"]
    if setup_errors:
        return PytestRunClassification(
            status="incomplete",
            reason="pytest test setup/teardown error(s)",
        )
    if report.failed and exit_code != 1:
        return PytestRunClassification(
            status="incomplete",
            reason="pytest exit code is inconsistent with reported test failures",
        )
    contract_failures = [tc for tc in report.testcases if tc.outcome == "failed" and _is_contract_failure(tc)]
    if contract_failures:
        return PytestRunClassification(
            status="counterexample",
            reason="at least one test failed with an assertion/contract violation",
        )
    if any(tc.outcome == "failed" for tc in report.testcases):
        return PytestRunClassification(
            status="incomplete",
            reason="pytest reported failures without assertion evidence",
        )
    if exit_code == 1:
        return PytestRunClassification(
            status="incomplete",
            reason="pytest exited 1 without reported test failures",
        )
    if not report.testcases:
        return PytestRunClassification(status="incomplete", reason="no tests collected")
    if report.passed == 0:
        return PytestRunClassification(
            status="incomplete",
            reason="no tests passed (all collected tests were skipped)",
        )
    return PytestRunClassification(status="passed", reason="all collected tests passed")
