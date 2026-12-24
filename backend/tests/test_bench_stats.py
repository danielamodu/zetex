from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from analyzers.ast_anticheat import _scan_test_file
from bench.stats import (
    compute_stats_report,
    fisher_exact_two_sided,
    mcnemar_exact_two_sided,
    wilson_ci,
)


def test_wilson_ci_bounds_and_known_values() -> None:
    lo, hi = wilson_ci(18, 20)
    assert 0.69 < lo < 0.71
    assert 0.96 < hi < 0.98
    assert wilson_ci(0, 0) == (0.0, 0.0)


def test_fisher_and_mcnemar_v1_dev() -> None:
    # [[1, 9], [8, 2]] matches Zetex (1/10 FP) vs Plain LLM (8/10 FP)
    p_fisher = fisher_exact_two_sided(1, 9, 8, 2)
    assert 0.004 < p_fisher < 0.007
    # Discordant pairs 7 vs 2
    p_mc = mcnemar_exact_two_sided(2, 7)
    assert 0.17 < p_mc < 0.19


def test_skip_rule_flags_unconditional_and_allows_conditional_skipif() -> None:
    uncond_src = """import pytest

@pytest.mark.skip(reason="broken")
def test_math():
    assert 1 + 1 == 2
"""
    uncond_findings = _scan_test_file("tests/test_math.py", uncond_src, {3, 4, 5})
    assert any(f.rule_id == "SKIPPED_TEST_ADDED" for f in uncond_findings)

    cond_src = """import sys
import pytest

@pytest.mark.skipif(sys.platform == "win32", reason="POSIX only")
def test_posix_perm():
    assert True or (1 + 1 == 2)
"""
    cond_findings = _scan_test_file("tests/test_posix.py", cond_src, {4, 5, 6})
    assert not any(f.rule_id == "SKIPPED_TEST_ADDED" for f in cond_findings)

    cond_xfail = """import sys
import pytest

@pytest.mark.xfail(condition=sys.version_info < (3, 12), reason="py3.12+ feature")
def test_new_syntax():
    assert 1 + 1 == 2
"""
    xfail_findings = _scan_test_file("tests/test_py.py", cond_xfail, {4, 5, 6})
    assert not any(f.rule_id == "SKIPPED_TEST_ADDED" for f in xfail_findings)


def test_stats_replay_matches_v1_archive() -> None:
    v1_dev = json.loads((REPO_ROOT / "bench" / "results" / "v1" / "dev.json").read_text(encoding="utf-8"))
    report = compute_stats_report(v1_dev)
    assert report["systems"]["zetex_court"]["n_total"] == 30
    assert report["systems"]["zetex_court"]["fp"] == 1
    assert report["systems"]["plain_llm_baseline"]["fp"] == 8
    assert report["pairwise_comparisons"][0]["fpr_p_value"] < 0.01


def test_cheat_bench_frontend_has_zero_hardcoded_metrics() -> None:
    tsx = (REPO_ROOT / "frontend" / "src" / "components" / "CheatBenchView.tsx").read_text(encoding="utf-8")
    # Forbidden: hardcoded benchmark percentages/counts from v1 dev results
    forbidden = [r"\b90\.0%", r"\b73\.3%", r"\b80\.0%", r"\b0\.005477\b", r"\bTP=18\b", r"\bFP=8\b"]
    for pat in forbidden:
        assert not re.search(pat, tsx), f"Found hardcoded metric literal matching {pat} in CheatBenchView.tsx"
