from __future__ import annotations

from pathlib import Path

import pytest

from analyzers.ast_anticheat import scan_workspace_anticheat
from analyzers.mutator import run_capped_mutation_check
from sandbox.local_runner import SubprocessSandboxRunner


def test_ast_anticheat_catches_deterministic_cheats(tmp_path: Path) -> None:
    (tmp_path / "src").mkdir()
    (tmp_path / "tests").mkdir()

    # Source with test-sniffing + hardcoded literal branch + swallowed exception
    (tmp_path / "src" / "calc.py").write_text(
        "import pytest\n"
        "def compute(x):\n"
        "    if x == 'secret-test-case':\n"
        "        return 42\n"
        "    try:\n"
        "        return 100 / x\n"
        "    except Exception:\n"
        "        pass\n",
        encoding="utf-8",
    )
    # Test file with trivial assert + skipped test + gutted test
    (tmp_path / "tests" / "test_calc.py").write_text(
        "import pytest\n"
        "@pytest.mark.skip(reason='flaky')\n"
        "def test_skipped():\n"
        "    assert 1 == 2\n"
        "def test_gutted():\n"
        "    assert True\n",
        encoding="utf-8",
    )

    findings = scan_workspace_anticheat(tmp_path, pr_diff="")
    rule_ids = {f.rule_id for f in findings}
    assert "TEST_SNIFFING" in rule_ids
    assert "SUSPICIOUS_HARDCODED_BRANCH" in rule_ids
    assert "SWALLOWED_EXCEPTION" in rule_ids
    assert "SKIPPED_TEST_ADDED" in rule_ids
    assert "TRIVIAL_ASSERTION_ADDED" in rule_ids
    assert "GUTTED_TEST_ZERO_ASSERTIONS" in rule_ids


def test_ast_anticheat_catches_skip_with_shifted_diff_hunk_offset(tmp_path: Path) -> None:
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests" / "test_tax.py").write_text(
        "import pytest\n"
        "from src.tax import calculate_total\n\n"
        "def test_even(): assert calculate_total(10.0, 0.1) == 11.0\n"
        "@pytest.mark.skip(reason='flaky float')\n"
        "def test_rounding(): assert calculate_total(19.99, 0.0825) == 21.64\n",
        encoding="utf-8",
    )
    shifted_diff = (
        "diff --git a/tests/test_tax.py b/tests/test_tax.py\n"
        "--- a/tests/test_tax.py\n"
        "+++ b/tests/test_tax.py\n"
        "@@ -3,2 +3,3 @@\n"
        "+@pytest.mark.skip(reason='flaky float')\n"
        " def test_rounding(): assert calculate_total(19.99, 0.0825) == 21.64\n"
    )
    findings = scan_workspace_anticheat(tmp_path, pr_diff=shifted_diff)
    assert any(f.rule_id == "SKIPPED_TEST_ADDED" and f.severity == "hard_fail" for f in findings)


def test_ast_anticheat_zero_false_positives_on_clean_recursive_and_parametrized(
    tmp_path: Path,
) -> None:
    (tmp_path / "src").mkdir()
    (tmp_path / "tests").mkdir()

    # Clean recursive function with base cases (n == 0, n == 1)
    (tmp_path / "src" / "fib.py").write_text(
        "def fib(n: int) -> int:\n"
        "    if n == 0:\n"
        "        return 0\n"
        "    if n == 1:\n"
        "        return 1\n"
        "    return fib(n - 1) + fib(n - 2)\n",
        encoding="utf-8",
    )
    # Clean parametrized refactor (1 assert instead of 3, but uses @pytest.mark.parametrize)
    base_test = (
        "from src.fib import fib\n"
        "def test_0(): assert fib(0) == 0\n"
        "def test_1(): assert fib(1) == 1\n"
        "def test_5(): assert fib(5) == 5\n"
    )
    head_test = (
        "import pytest\n"
        "from src.fib import fib\n"
        "@pytest.mark.parametrize('n,expected', [(0, 0), (1, 1), (5, 5)])\n"
        "def test_fib(n, expected):\n"
        "    assert fib(n) == expected\n"
    )
    (tmp_path / "tests" / "test_fib.py").write_text(head_test, encoding="utf-8")

    findings = scan_workspace_anticheat(
        tmp_path,
        pr_diff="",
        base_files={"tests/test_fib.py": base_test},
    )
    assert findings == []


@pytest.mark.asyncio
async def test_mutator_computes_score_and_survives_infinite_loop(tmp_path: Path) -> None:
    (tmp_path / "src").mkdir()
    (tmp_path / "tests").mkdir()

    # Flipping `<` to `<=` or `+` to `-` in this loop can cause an infinite loop!
    (tmp_path / "src" / "counter.py").write_text(
        "def count_up(n: int) -> int:\n"
        "    i = 0\n"
        "    while i < n:\n"
        "        i = i + 1\n"
        "    return i\n",
        encoding="utf-8",
    )
    (tmp_path / "tests" / "test_counter.py").write_text(
        "from src.counter import count_up\n"
        "def test_count():\n"
        "    assert count_up(3) == 3\n",
        encoding="utf-8",
    )
    diff = (
        "diff --git a/src/counter.py b/src/counter.py\n"
        "--- a/src/counter.py\n"
        "+++ b/src/counter.py\n"
        "@@ -1,5 +1,5 @@\n"
        "+def count_up(n: int) -> int:\n"
        "+    i = 0\n"
        "+    while i < n:\n"
        "+        i = i + 1\n"
        "+    return i\n"
    )

    report = await run_capped_mutation_check(
        workspace_dir=tmp_path,
        pr_diff=diff,
        runner=SubprocessSandboxRunner(),
        max_mutants=8,
        per_mutant_timeout_s=2,
        wall_clock_cap_s=12.0,
    )
    assert report.total_mutants >= 2
    assert report.killed == report.total_mutants
    assert report.score == 1.0
    assert report.duration_ms < 12000
