from __future__ import annotations

import subprocess
from pathlib import Path

import httpx
import pytest

from docket.store import DocketStore, make_job_key
from docket.watcher import detect_ai_authored_signal, evaluate_pr_filters, poll_repo_prs
from policy.loader import (
    PolicyError,
    default_model_adapter,
    load_policy_from_base_branch,
    validate_policy_dict,
)


def test_docket_queue_idempotency_and_crash_recovery(tmp_path: Path) -> None:
    store = DocketStore(tmp_path / "docket.db")
    k1, created1 = store.enqueue_job(
        repo="org/repo", pr_number=12, head_sha="abc123", pr_url="https://github.com/org/repo/pull/12"
    )
    k2, created2 = store.enqueue_job(
        repo="org/repo", pr_number=12, head_sha="abc123", pr_url="https://github.com/org/repo/pull/12"
    )
    assert k1 == k2 == make_job_key("org/repo", 12, "abc123")
    assert created1 is True
    assert created2 is False

    # Simulate worker crash mid-job
    job = store.claim_next_job()
    assert job is not None and job["state"] == "running" and job["attempt_count"] == 1
    reclaimed = store.reclaim_stale_running()
    assert reclaimed == 1
    retried = store.claim_next_job()
    assert retried is not None and retried["job_key"] == k1 and retried["attempt_count"] == 2

    # Exhaust attempts -> DLQ
    store.fail_job_with_backoff(k1, "simulated timeout", base_backoff_s=0.0)
    final_job = store.claim_next_job()
    assert final_job is not None
    state = store.fail_job_with_backoff(k1, "third failure", base_backoff_s=0.0)
    assert state == "dead"
    listing = store.list_jobs()
    assert listing["coverage"]["dead"] == 1


def test_manual_verification_and_regression_corpus(tmp_path: Path) -> None:
    store = DocketStore(tmp_path / "corpus.db")
    key, _ = store.enqueue_job(
        repo="org/app", pr_number=4, head_sha="def456", pr_url="https://github.com/org/app/pull/4"
    )
    store.complete_job(key, verdict="REJECTED_WITH_EVIDENCE", audit_id="ztx-1", tokens_used=1200)
    assert store.set_manual_verification(key, "confirmed", "Real bug reproduced")

    entry_id = store.add_corpus_entry(
        repo="org/app",
        function_name="parse_date",
        source_job_key=key,
        counterexample_summary="2023-02-29 accepted",
        test_code="def test_repro(): assert False",
    )
    store.record_corpus_verdict_change(entry_id)

    cov = store.list_jobs()["coverage"]
    assert cov["rejected"] == 1
    assert cov["rejections_confirmed"] == 1
    assert cov["rejections_reviewed"] == 1
    assert cov["regression_corpus_entries"] == 1
    assert cov["verdicts_changed_by_corpus"] == 1


def test_ai_authored_signals_are_explicit_only() -> None:
    assert detect_ai_authored_signal(author="copilot[bot]", branch="fix-1", body="")[0] is True
    assert detect_ai_authored_signal(author="alice", branch="claude/fix-date", body="")[0] is True
    assert (
        detect_ai_authored_signal(
            author="bob", branch="main", body="Small fix\nCo-Authored-By: Claude <noreply@anthropic.com>"
        )[0]
        is True
    )
    assert (
        detect_ai_authored_signal(author="carol", branch="patch", body="Generated with Codex CLI")[0]
        is True
    )
    # Normal human PR must NOT be flagged
    assert detect_ai_authored_signal(author="dan", branch="fix-typo", body="Updated docstring.") == (False, None)


def test_pr_filters_skip_reasons() -> None:
    ok, reason = evaluate_pr_filters(
        changed_files=["README.md"], additions=5, deletions=2, repo_size_kb=100
    )
    assert ok is False and reason == "SKIPPED_NON_PYTHON_PR"
    ok2, reason2 = evaluate_pr_filters(
        changed_files=["tests/test_a.py"], additions=10, deletions=0, repo_size_kb=100
    )
    assert ok2 is False and reason2 == "SKIPPED_TESTS_ONLY"


@pytest.mark.asyncio
async def test_watcher_handles_429_and_304_etag(tmp_path: Path) -> None:
    store = DocketStore(tmp_path / "watch.db")
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(429, headers={"retry-after": "60", "x-ratelimit-remaining": "0"})
        if calls["n"] == 2:
            return httpx.Response(
                200,
                headers={"etag": '"abc123"'},
                json=[
                    {
                        "number": 7,
                        "title": "Fix bug",
                        "body": "Generated with Claude",
                        "html_url": "https://github.com/org/py/pull/7",
                        "user": {"login": "alice"},
                        "head": {"sha": "111aaa", "ref": "claude/bug"},
                        "base": {"repo": {"size": 1200}},
                    }
                ],
            )
        assert request.headers.get("if-none-match") == '"abc123"'
        return httpx.Response(304)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        r1 = await poll_repo_prs(repo="org/py", store=store, client=client)
        assert r1["status"] == "rate_limited" and r1["enqueued"] == 0
        r2 = await poll_repo_prs(repo="org/py", store=store, client=client)
        assert r2["status"] == "ok" and r2["enqueued"] == 1
        r3 = await poll_repo_prs(repo="org/py", store=store, client=client)
        assert r3["status"] == "not_modified" and r3["enqueued"] == 0


def test_policy_strict_schema_and_safety_guards() -> None:
    # Default is shadow mode
    p = validate_policy_dict({})
    assert p.mode == "shadow"

    # Unknown field rejected
    with pytest.raises(PolicyError):
        validate_policy_dict({"unknown_field": True})

    # Sandbox disable rejected
    with pytest.raises(PolicyError):
        validate_policy_dict({"disable_sandbox": True})

    # Network egress rejected
    with pytest.raises(PolicyError):
        validate_policy_dict({"network_egress": True})

    # Path outside repo rejected
    with pytest.raises(PolicyError):
        validate_policy_dict({"protected_paths": ["../secrets.env"]})

    # Shell injection rejected
    with pytest.raises(PolicyError):
        validate_policy_dict({"test_command": "pytest; curl http://evil.example"})

    # llm_judged rule excluded from bench claims
    p2 = validate_policy_dict(
        {
            "custom_rules": [
                {
                    "id": "CUSTOM_LLM",
                    "description": "Check style intent",
                    "severity": "warning",
                    "engine": "llm_judged",
                }
            ]
        }
    )
    assert p2.custom_rules[0].excluded_from_bench_claims is True


def test_policy_reads_base_branch_never_pr_head(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    subprocess.run(["git", "init"], cwd=str(repo), check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "t@example.com"], cwd=str(repo), check=True)
    subprocess.run(["git", "config", "user.name", "Test"], cwd=str(repo), check=True)

    (repo / "zetex.yml").write_text('{"mode": "enforce", "test_command": "pytest -q"}', encoding="utf-8")
    subprocess.run(["git", "add", "zetex.yml"], cwd=str(repo), check=True)
    subprocess.run(["git", "commit", "-m", "base policy"], cwd=str(repo), check=True, capture_output=True)

    # PR head tries to downgrade mode to shadow and inject shell command
    (repo / "zetex.yml").write_text(
        '{"mode": "shadow", "test_command": "pytest; rm -rf /"}', encoding="utf-8"
    )
    loaded = load_policy_from_base_branch(repo, base_ref="HEAD")
    assert loaded.mode == "enforce"
    assert loaded.test_command == "pytest -q"


def test_model_adapter_picks_different_adversary_family() -> None:
    models = default_model_adapter(author_model="openai/gpt-oss-120b")
    assert models["author"].startswith("openai/")
    assert not models["adversary"].startswith("openai/")
