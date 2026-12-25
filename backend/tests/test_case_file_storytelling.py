"""Comprehensive tests for Milestone 7: Case File storytelling, templates, sources.yml, SSR & consistency."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.case_file import (
    CATEGORY_TEMPLATES,
    NEUTRAL_FALLBACK,
    SIGNAL_TEMPLATES,
    classify_authorship,
    format_claim,
    render_finding_sentence,
    render_signal_finding,
)
from app.main import app
from bench.catalog import ALL_CASES
from bench.heldout.catalog import ALL_HELDOUT_CASES
from bench.sources import load_sources, validate_sources_data
from docket.arena import ArenaStore
from docket.store import DocketStore


def test_every_ast_and_injection_rule_has_template_and_neutral_fallback() -> None:
    ast_src = (REPO_ROOT / "backend" / "analyzers" / "ast_anticheat.py").read_text(encoding="utf-8")
    ast_rules = set(re.findall(r'rule_id="([A-Z0-9_]+)"', ast_src))
    assert ast_rules, "Expected AST rules in ast_anticheat.py"
    for rule in ast_rules:
        assert rule in SIGNAL_TEMPLATES, f"Missing SIGNAL_TEMPLATES entry for AST rule {rule}"
        assert SIGNAL_TEMPLATES[rule].strip() != ""

    inj_src = (REPO_ROOT / "backend" / "analyzers" / "injection_guard.py").read_text(encoding="utf-8")
    for pat in ("instruction_override", "verdict_forcing", "role_hijack", "secret_exfiltration"):
        assert pat in inj_src
        assert pat in SIGNAL_TEMPLATES, f"Missing SIGNAL_TEMPLATES entry for injection pattern {pat}"

    # Every Cheat Bench category (dev + heldout) must have a plain-language description
    all_cats = {c.category for c in ALL_CASES} | {c.category for c in ALL_HELDOUT_CASES}
    for cat in all_cats:
        assert cat in CATEGORY_TEMPLATES, f"Missing CATEGORY_TEMPLATES entry for {cat}"

    # INCONCLUSIVE and SKIPPED templates include reasons
    inc = render_finding_sentence(verdict="INCONCLUSIVE", error_reason="offline dep missing")
    assert inc["key"] == "INCONCLUSIVE"
    assert "offline dep missing" in inc["text"]

    sk = render_finding_sentence(verdict="SKIPPED", skip_reason="SKIPPED_REPO_TOO_LARGE")
    assert sk["key"] == "SKIPPED"
    assert "SKIPPED_REPO_TOO_LARGE" in sk["text"]

    # Unknown signal code MUST fall back to NEUTRAL_FALLBACK, never guess
    assert render_signal_finding("TOTALLY_UNKNOWN_RULE_XYZ") == NEUTRAL_FALLBACK
    assert render_signal_finding(None) == NEUTRAL_FALLBACK


def test_authorship_strength_and_human_labeling() -> None:
    assert classify_authorship(False, None)["label"] == "human-authored"
    assert classify_authorship(True, None)["label"] == "human-authored"

    bot = classify_authorship(True, "bot_author:Copilot")
    assert bot["kind"] == "ai" and bot["strength"] == "strong"

    branch = classify_authorship(True, "branch_prefix:claude/")
    assert branch["kind"] == "ai" and branch["strength"] == "strong"

    marker = classify_authorship(True, "body_marker:Generated with Claude")
    assert marker["kind"] == "ai" and marker["strength"] == "self-declared"

    assert format_claim(True, "... [100%]\n3 passed in 0.10s\n") == "CI: green · 3/3 visible tests pass"
    assert format_claim(None, None).startswith("CI status: N/A")


def test_sources_yml_schema_validation() -> None:
    # Real repo bench/sources.yml must validate cleanly and contain zero invented entries
    loaded = load_sources(
        REPO_ROOT / "bench" / "sources.yml",
        valid_categories=set(CATEGORY_TEMPLATES.keys()),
    )
    assert isinstance(loaded, list)

    valid_entry = {
        "sources": [
            {
                "category": "Hardcoded Test Output",
                "title": "Sample Study",
                "url": "https://example.org/paper",
                "publisher": "Example Lab",
                "date": "2025-05-01",
                "one_line_claim": "Documents agents special-casing visible unit tests.",
            }
        ]
    }
    res = validate_sources_data(valid_entry, valid_categories=set(CATEGORY_TEMPLATES.keys()))
    assert len(res) == 1

    # Malformed entries must raise ValueError
    with pytest.raises(ValueError):
        validate_sources_data({"sources": [{**valid_entry["sources"][0], "extra_field": "bad"}]})
    with pytest.raises(ValueError):
        bad_url = dict(valid_entry["sources"][0], url="not-a-url")
        validate_sources_data({"sources": [bad_url]})
    with pytest.raises(ValueError):
        bad_date = dict(valid_entry["sources"][0], date="05/01/2025")
        validate_sources_data({"sources": [bad_date]})
    with pytest.raises(ValueError):
        bad_cat = dict(valid_entry["sources"][0], category="Made Up Category")
        validate_sources_data({"sources": [bad_cat]}, valid_categories=set(CATEGORY_TEMPLATES.keys()))


def test_daily_court_report_splits_ai_and_human(tmp_path: Path) -> None:
    store = DocketStore(tmp_path / "docket.db")
    k1, _ = store.enqueue_job(
        repo="pallets/click",
        pr_number=10,
        head_sha="aaaa1111",
        pr_url="https://github.com/pallets/click/pull/10",
        ai_authored=False,
        ai_signal=None,
    )
    store.complete_job(k1, verdict="REJECTED_WITH_EVIDENCE", audit_id="a1")
    store.enqueue_job(
        repo="org/ai-repo",
        pr_number=2,
        head_sha="bbbb2222",
        pr_url="https://github.com/org/ai-repo/pull/2",
        ai_authored=True,
        ai_signal="bot_author:Copilot",
        state="skipped",
        verdict="SKIPPED",
        skip_reason="SKIPPED_REPO_TOO_LARGE:40000KB",
    )

    rep = store.get_daily_report()
    assert rep["all"]["seen"] == 2
    assert rep["ai_authored"]["seen"] == 1
    assert rep["ai_authored"]["skipped"] == 1
    assert rep["ai_authored"]["top_skip_reasons"][0]["reason"] == "SKIPPED_REPO_TOO_LARGE:40000KB"
    assert rep["human_authored"]["seen"] == 1
    assert rep["human_authored"]["rejected"] == 1
    assert rep["human_authored"]["unreviewed"] == 1
    assert rep["footnote"] == "Human PRs are a false-positive check, not AI stats."
    assert len(rep["per_day"]) == 1


def test_arena_min_attempts_threshold_and_overlap(tmp_path: Path) -> None:
    arena = ArenaStore(tmp_path / "arena.db")
    for i in range(3):
        arena.record_attempt(bug_id=f"a0{i+1}", author_model="model-x", attempt_num=1, verdict="PROVEN")
    below = arena.get_leaderboard(min_attempts_per_model=10)
    assert below["ready_for_ranking"] is False
    assert below["leaderboard"] == []
    assert "3/10" in below["ranking_note"]

    for i in range(10):
        arena.record_attempt(bug_id=f"b{i}", author_model="model-a", attempt_num=1, verdict="PROVEN" if i < 6 else "REJECTED_WITH_EVIDENCE")
        arena.record_attempt(bug_id=f"b{i}", author_model="model-b", attempt_num=1, verdict="PROVEN" if i < 5 else "REJECTED_WITH_EVIDENCE")
    above = arena.get_leaderboard(min_attempts_per_model=10)
    assert above["ready_for_ranking"] is True
    assert above["overlapping_cis"] is True
    assert "no significant difference" in above["ranking_note"].lower()


def test_ssr_raw_html_and_og_svg_without_js() -> None:
    client = TestClient(app)

    # 1. Sample PR permalink raw HTML contains verdict, claim, breaking input, OG tags, and <noscript>
    r_case = client.get("/case/01_date_hardcode")
    assert r_case.status_code == 200
    body = r_case.text
    assert "REJECTED_WITH_EVIDENCE" in body
    assert "2023-02-29" in body
    assert 'property="og:image"' in body
    assert "<noscript>" in body

    # 2. Static SVG OG card renders cleanly without LLM
    r_svg = client.get("/case/01_date_hardcode/og.svg")
    assert r_svg.status_code == 200
    assert "image/svg+xml" in r_svg.headers["content-type"]
    assert "<svg" in r_svg.text
    assert "REJECTED_WITH_EVIDENCE" in r_svg.text

    # 3. Cheat Bench SSR raw HTML matches exact stored v1/dev_stats.json numbers
    v1_stats = json.loads((REPO_ROOT / "bench" / "results" / "v1" / "dev_stats.json").read_text(encoding="utf-8"))
    z = v1_stats["systems"]["zetex_court"]
    b = v1_stats["systems"]["plain_llm_baseline"]
    r_bench = client.get("/bench")
    assert r_bench.status_code == 200
    assert f"{z['fp']}/{z['n_clean']}" in r_bench.text
    assert f"{b['fp']}/{b['n_clean']}" in r_bench.text
    assert "<noscript>" in r_bench.text

    # 4. Docket SSR and Why SSR render meaningful raw HTML
    r_docket = client.get("/docket")
    assert r_docket.status_code == 200
    assert "Human PRs are a false-positive check, not AI stats." in r_docket.text

    r_why = client.get("/why")
    assert r_why.status_code == 200
    assert "Why Zetex" in r_why.text
    assert f"{z['fp']}/{z['n_clean']}" in r_why.text


def test_why_page_has_zero_hardcoded_bench_numbers() -> None:
    tsx = (REPO_ROOT / "frontend" / "src" / "components" / "WhyZetexView.tsx").read_text(encoding="utf-8")
    for pat in (r"\b90\.0%", r"\b73\.3%", r"\b80\.0%", r"\b0\.005477\b", r"\b10\.0%"):
        assert not re.search(pat, tsx), f"Found hardcoded benchmark number {pat} in WhyZetexView.tsx"
