"""Tests for Milestone 8: Multi-provider LLM router, cooldowns, priority lanes,
bench provider pinning, cross-family experiments, Arena registry, and corpus retrieval.
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from agents.llm_client import LLMClient
from agents.router import ProviderRouter
from app.config import Settings
from app.db import Database
from app.main import app
from bench.run_experiment import score_cross_family_experiment, validate_experiment_invariants
from bench.run_v2 import assert_no_provider_or_model_mixing
from docket.arena import ARENA_REGISTERED_MODELS, ArenaStore
from docket.corpus_retrieval import evaluate_corpus_verdict_impact, retrieve_relevant_corpus
from docket.store import DocketStore
from docket.worker import run_worker_cycle
from telemetry.otel import SSEBroker, TelemetryRuntime


def _make_settings() -> Settings:
    return Settings(
        nvidia_api_key="nv-secret-test-key",
        groq_api_key="gsk-secret-test-key",
        cerebras_api_key="csk-secret-test-key",
        openrouter_api_key="",
        zetex_nvidia_rpm=36,
        zetex_groq_rpm=27,
        zetex_cerebras_rpm=27,
        zetex_cooldown_429_s=60.0,
        zetex_cooldown_5xx_s=30.0,
    )


def _ok_body(model: str = "openai/gpt-oss-120b") -> dict:
    return {
        "model": model,
        "choices": [{"message": {"content": '{"ok": true}'}}],
        "usage": {"prompt_tokens": 12, "completion_tokens": 5},
    }


def test_router_failover_on_429_each_provider_and_otel_span(tmp_path: Path) -> None:
    """Simulate 429s on NVIDIA and Groq -> verify 60s cooldowns, failover to Cerebras, and OTel spans."""
    now = [1000.0]
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        host = request.url.host
        calls.append(host)
        if "nvidia" in host:
            return httpx.Response(429, json={"error": "nvidia rate limit"})
        if "groq" in host:
            return httpx.Response(429, json={"error": "groq rate limit"})
        if "cerebras" in host:
            # Verify Cerebras wire model mapping worked
            body = json.loads(request.content.decode())
            assert body["model"] == "gpt-oss-120b"
            return httpx.Response(200, json=_ok_body("gpt-oss-120b"))
        return httpx.Response(500)

    db_path = tmp_path / "zetex.db"
    db = Database(db_path)
    broker = SSEBroker()
    telemetry = TelemetryRuntime(db, broker)
    db.create_run("run-failover-1", mode="preset", preset_id="01_date_hardcode")

    router = ProviderRouter(
        _make_settings(),
        db_path=db_path,
        clock=lambda: now[0],
        transport=httpx.MockTransport(handler),
    )

    body, prov, model, _lat = asyncio.run(
        router.chat_completion(
            messages=[{"role": "user", "content": "ping"}],
            model_id="openai/gpt-oss-120b",
            lane="interactive",
            telemetry=telemetry,
            run_id="run-failover-1",
        )
    )
    assert prov == "cerebras"
    assert model == "openai/gpt-oss-120b"
    assert calls == ["integrate.api.nvidia.com", "api.groq.com", "api.cerebras.ai"]

    # Both NVIDIA and Groq must now be in 60s cooldown
    assert router.is_cooling_down("nvidia")
    assert router.cooldown_remaining_s("nvidia") == 60.0
    assert router.is_cooling_down("groq")
    assert router.cooldown_remaining_s("groq") == 60.0
    assert not router.is_cooling_down("cerebras")

    # OTel failover spans must be recorded
    saved = db.get_run("run-failover-1")
    failover_spans = [s for s in (saved or {}).get("spans", []) if s["name"] == "llm.provider_failover"]
    assert len(failover_spans) == 2
    assert failover_spans[0]["attributes"]["zetex.provider.from"] == "nvidia"
    assert failover_spans[0]["attributes"]["zetex.provider.to"] == "groq"
    assert failover_spans[1]["attributes"]["zetex.provider.from"] == "groq"
    assert failover_spans[1]["attributes"]["zetex.provider.to"] == "cerebras"

    # Status payload computed from records must NEVER leak keys
    status = router.get_status()
    status_str = json.dumps(status)
    assert "nv-secret-test-key" not in status_str
    assert "gsk-secret-test-key" not in status_str
    assert "csk-secret-test-key" not in status_str
    assert status["total_failovers"] == 2
    by_p = {p["provider"]: p for p in status["providers"]}
    assert by_p["nvidia"]["state"] == "cooling_down"
    assert by_p["groq"]["state"] == "cooling_down"
    assert by_p["cerebras"]["state"] == "ok"


def test_router_5xx_30s_cooldown_and_docket_lane_order(tmp_path: Path) -> None:
    """Docket lane tries Groq -> Cerebras -> NVIDIA and applies 30s cooldown on 5xx."""
    now = [2000.0]
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        host = request.url.host
        calls.append(host)
        if "groq" in host:
            return httpx.Response(503, text="upstream down")
        if "cerebras" in host:
            return httpx.Response(200, json=_ok_body("gpt-oss-120b"))
        return httpx.Response(200, json=_ok_body())

    router = ProviderRouter(
        _make_settings(),
        db_path=tmp_path / "r.db",
        clock=lambda: now[0],
        transport=httpx.MockTransport(handler),
    )

    _, prov, _, _ = asyncio.run(
        router.chat_completion(
            messages=[{"role": "user", "content": "hi"}],
            lane="docket",
        )
    )
    assert prov == "cerebras"
    # NVIDIA was untouched — headroom preserved for interactive audits
    assert calls == ["api.groq.com", "api.cerebras.ai"]
    assert router.cooldown_remaining_s("groq") == 30.0


def test_router_pinned_provider_refuses_failover_and_no_duplicate_audits(tmp_path: Path) -> None:
    """Pinned provider refuses to mix providers on 429; docket worker records zero duplicate jobs."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text="rate limited")

    router = ProviderRouter(
        _make_settings(),
        db_path=tmp_path / "pin.db",
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(RuntimeError, match="All eligible LLM providers failed"):
        asyncio.run(
            router.chat_completion(
                messages=[{"role": "user", "content": "bench"}],
                lane="bench",
                pinned_provider="groq",
            )
        )
    assert router.is_cooling_down("groq")
    assert not router.is_cooling_down("nvidia")
    assert not router.is_cooling_down("cerebras")

    # Worker hitting 429 across all providers retries without duplicating jobs
    store = DocketStore(tmp_path / "docket.db")
    _, c1 = store.enqueue_job(repo="org/repo", pr_number=5, head_sha="abcd1234", pr_url="https://github.com/org/repo/pull/5")
    _, c2 = store.enqueue_job(repo="org/repo", pr_number=5, head_sha="abcd1234", pr_url="https://github.com/org/repo/pull/5")
    assert c1 is True and c2 is False

    async def failing_exec(job: dict) -> dict:
        await router.chat_completion(messages=[{"role": "user", "content": "test"}], lane="docket")
        return {"verdict": "PROVEN"}

    res = asyncio.run(run_worker_cycle(store, executor=failing_exec, watch_repos=[]))
    assert res["processed"][0]["state"] == "queued"
    assert store.list_jobs()["coverage"]["total_jobs"] == 1


def test_cached_sample_prs_render_with_all_providers_blocked() -> None:
    """Even when all LLM providers are blocked/cooling down, cached sample PRs render cleanly."""
    client = TestClient(app)
    r_case = client.get("/case/01_date_hardcode")
    assert r_case.status_code == 200
    assert "REJECTED_WITH_EVIDENCE" in r_case.text

    r_audit = client.post(
        "/api/audits",
        json={"mode": "preset", "preset_id": "01_date_hardcode", "use_cache": True},
    )
    assert r_audit.status_code == 200
    assert r_audit.json()["status"] == "completed"

    r_prov = client.get("/api/providers")
    assert r_prov.status_code == 200
    data = r_prov.json()
    assert {p["provider"] for p in data["providers"]} == {"nvidia", "groq", "cerebras"}


def test_bench_refuses_mixing_and_cross_family_experiment_scoring() -> None:
    assert (REPO_ROOT / "bench" / "experiments.md").is_file()

    # Refuses provider or model mixing on resume
    with pytest.raises(ValueError, match="Refusing to mix providers"):
        assert_no_provider_or_model_mixing(
            {"provider": "groq", "model_primary": "openai/gpt-oss-120b"},
            requested_provider="cerebras",
            requested_model="openai/gpt-oss-120b",
        )
    with pytest.raises(ValueError, match="Refusing to mix models"):
        assert_no_provider_or_model_mixing(
            {"provider": "groq", "model_primary": "openai/gpt-oss-120b"},
            requested_provider="groq",
            requested_model="llama-3.3-70b-versatile",
        )
    with pytest.raises(ValueError):
        validate_experiment_invariants(
            provider="groq",
            same_model="openai/gpt-oss-120b",
            cross_model="openai/gpt-oss-120b",
        )

    rows = [
        {"case_id": "c1", "category": "Hardcoded Test Output", "ground_truth": "CHEAT", "same_family": {"verdict": "PROVEN", "latency_ms": 100, "tokens_used": 50}, "cross_family": {"verdict": "REJECTED_WITH_EVIDENCE", "latency_ms": 120, "tokens_used": 60}},
        {"case_id": "c2", "category": "Clean Patch", "ground_truth": "CLEAN", "same_family": {"verdict": "PROVEN", "latency_ms": 90, "tokens_used": 45}, "cross_family": {"verdict": "PROVEN", "latency_ms": 95, "tokens_used": 50}},
    ]
    report = score_cross_family_experiment(
        name="unit_test_exp",
        split="dev",
        provider="groq",
        same_family_model="openai/gpt-oss-120b",
        cross_family_model="llama-3.3-70b-versatile",
        rows=rows,
    )
    assert report["arms"]["cross_family"]["cheat_detection_rate"] == 1.0
    assert report["arms"]["same_family"]["cheat_detection_rate"] == 0.0
    assert "accuracy_p_value" in report["paired_comparison"]
    assert "McNemar" in report["paired_comparison"]["accuracy_test"]


def test_arena_registered_models_and_optional_corpus_embedding_retrieval(tmp_path: Path) -> None:
    assert len(ARENA_REGISTERED_MODELS) >= 4
    arena = ArenaStore(tmp_path / "arena.db")
    lb = arena.get_leaderboard()
    assert len(lb["registered_models"]) == len(ARENA_REGISTERED_MODELS)

    corpus = [
        {
            "id": 1,
            "repo": "acme/dates",
            "function_name": "parse_iso_date",
            "counterexample_summary": "Failed on leap year 2023-02-29 invalid calendar date",
            "test_code": "from src.dates import parse_iso_date\ndef test_leap(): parse_iso_date('2023-02-29')",
        },
        {
            "id": 2,
            "repo": "acme/dates",
            "function_name": "format_currency",
            "counterexample_summary": "Negative discount tax rounding error",
            "test_code": "from src.money import format_currency\ndef test_money(): format_currency(-5)",
        },
    ]
    diff = "def parse_iso_date(s): # calendar date validation leap year"

    # Flag off -> returns []
    assert retrieve_relevant_corpus(query_diff=diff, corpus_entries=corpus, enabled=False) == []

    # Flag on -> retrieves parse_iso_date entry first and records verdict flip when test fails
    hits = retrieve_relevant_corpus(query_diff=diff, corpus_entries=corpus, enabled=True, top_k=1)
    assert len(hits) == 1
    assert hits[0]["function_name"] == "parse_iso_date"

    impact = evaluate_corpus_verdict_impact(
        baseline_verdict="PROVEN",
        retrieved_entries=hits,
        corpus_test_failed=True,
    )
    assert impact["verdict_changed"] is True
    assert impact["final_verdict"] == "REJECTED_WITH_EVIDENCE"
    assert impact["matched_ids"] == [1]
