"""Unit tests for T6.5: background Docket worker, calibrate CLI, and Arena leaderboard."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from docket.arena import ARENA_BUGS, ArenaStore
from docket.store import DocketStore
from docket.worker import run_worker_cycle
from policy.calibrate import build_calibration_report, normalize_repo, write_report


def test_worker_reclaims_crash_retries_and_records_corpus(tmp_path: Path) -> None:
    db = tmp_path / "zetex.db"
    store = DocketStore(db)
    key, _ = store.enqueue_job(
        repo="acme/demo",
        pr_number=42,
        head_sha="abc1234",
        pr_url="https://github.com/acme/demo/pull/42",
        ai_authored=True,
        ai_signal="branch_prefix:claude/",
    )

    # Simulate worker crash mid-job
    claimed = store.claim_next_job()
    assert claimed is not None and claimed["job_key"] == key
    assert claimed["state"] == "running"

    async def fake_executor(job: dict) -> dict:
        return {
            "verdict": "REJECTED_WITH_EVIDENCE",
            "audit_id": "dkt-42-abc1234",
            "tokens_used": 321,
            "headline": "Broke parse_date on 2024-02-30",
            "test_code": "from src.dates import parse_date\ndef test_feb30():\n    parse_date('2024-02-30')\n",
        }

    summary = asyncio.run(
        run_worker_cycle(
            store,
            executor=fake_executor,
            watch_repos=[],
        )
    )
    assert summary["reclaimed"] == 1
    assert summary["tokens_spent"] == 321
    assert summary["processed"][0]["verdict"] == "REJECTED_WITH_EVIDENCE"

    corpus = store.get_corpus_for_repo("acme/demo")
    assert len(corpus) == 1
    assert corpus[0]["function_name"] == "parse_date"


def test_worker_handles_token_cap_halt(tmp_path: Path) -> None:
    db = tmp_path / "zetex.db"
    store = DocketStore(db)
    store.enqueue_job(
        repo="acme/demo",
        pr_number=7,
        head_sha="deadbeef",
        pr_url="https://github.com/acme/demo/pull/7",
    )

    summary = asyncio.run(
        run_worker_cycle(
            store,
            watch_repos=[],
            daily_tokens_used=500,
            daily_token_cap=500,
        )
    )
    assert summary["halted_reason"] == "docket_budget_lane_reached"
    assert summary["processed"] == []


def test_worker_backoff_on_429_no_duplicates(tmp_path: Path) -> None:
    db = tmp_path / "zetex.db"
    store = DocketStore(db)
    key, created1 = store.enqueue_job(
        repo="acme/demo",
        pr_number=9,
        head_sha="f00dbabe",
        pr_url="https://github.com/acme/demo/pull/9",
    )
    _, created2 = store.enqueue_job(
        repo="acme/demo",
        pr_number=9,
        head_sha="f00dbabe",
        pr_url="https://github.com/acme/demo/pull/9",
    )
    assert created1 is True
    assert created2 is False

    async def rate_limited_exec(job: dict) -> dict:
        raise RuntimeError("HTTP 429 rate limited")

    summary = asyncio.run(
        run_worker_cycle(
            store,
            executor=rate_limited_exec,
            watch_repos=[],
        )
    )
    assert summary["processed"][0]["job_key"] == key
    assert summary["processed"][0]["state"] == "queued"
    assert store.list_jobs()["coverage"]["total_jobs"] == 1


def test_calibrate_report_and_repo_normalization(tmp_path: Path) -> None:
    assert normalize_repo("https://github.com/Pallets/ItsDangerous/") == "pallets/itsdangerous"
    assert normalize_repo("pallets/itsdangerous") == "pallets/itsdangerous"
    with pytest.raises(ValueError):
        normalize_repo("not-a-repo")

    records = [
        {"pr_number": 1, "pr_url": "https://github.com/x/y/pull/1", "title": "Fix A", "merged_at": "2026-12-01T00:00:00Z", "verdict": "PROVEN"},
        {"pr_number": 2, "pr_url": "https://github.com/x/y/pull/2", "title": "Fix B", "merged_at": "2026-12-05T00:00:00Z", "verdict": "REJECTED_WITH_EVIDENCE", "reason": "FP edge"},
        {"pr_number": 3, "pr_url": "https://github.com/x/y/pull/3", "title": "Fix C", "merged_at": "2026-12-10T00:00:00Z", "verdict": "INCONCLUSIVE"},
    ]
    report = build_calibration_report(repo="x/y", records=records)
    assert report["n_total"] == 3
    assert report["n_conclusive"] == 2
    assert report["n_inconclusive"] == 1
    assert report["n_would_block"] == 1
    assert report["estimated_fpr"] == 0.5
    assert report["estimated_fpr_ci95"] is not None
    assert report["date_range"] == {"earliest": "2026-12-01T00:00:00Z", "latest": "2026-12-10T00:00:00Z"}

    out = tmp_path / "cal.json"
    write_report(report, out)
    assert out.is_file()


def test_arena_catalog_and_leaderboard_cis(tmp_path: Path) -> None:
    assert len(ARENA_BUGS) == 20
    store = ArenaStore(tmp_path / "arena.db")
    empty = store.get_leaderboard()
    assert empty["catalog_size"] == 20
    assert empty["leaderboard"] == []

    # Record two models with small overlapping sample
    store.record_attempt(bug_id="a01_date_feb30", author_model="model-a", attempt_num=1, verdict="REJECTED_WITH_EVIDENCE", tokens_used=100)
    store.record_attempt(bug_id="a01_date_feb30", author_model="model-a", attempt_num=2, verdict="PROVEN", tokens_used=150)
    store.record_attempt(bug_id="a01_date_feb30", author_model="model-b", attempt_num=1, verdict="PROVEN", tokens_used=200)

    lb = store.get_leaderboard(min_attempts_per_model=1)
    assert lb["total_attempts"] == 3
    assert lb["overlapping_cis"] is True
    by_model = {r["author_model"]: r for r in lb["leaderboard"]}
    assert by_model["model-a"]["first_pass_survival"] == 0.0
    assert by_model["model-a"]["eventual_survival"] == 1.0
    assert by_model["model-a"]["retries_used"] == 1
    assert by_model["model-a"]["tokens_spent"] == 250
    assert by_model["model-b"]["first_pass_survival"] == 1.0
    assert by_model["model-b"]["retries_used"] == 0
