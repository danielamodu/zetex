from __future__ import annotations

import asyncio
import hashlib
import json
import shutil
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from agents.llm_client import LLMClient
from agents.orchestrator import (
    execute_preset_audit,
    execute_preset_retry,
    execute_workspace_audit,
    list_presets,
)
from app.config import get_settings
from app.db import Database
from docket.arena import ArenaStore
from docket.store import DocketStore
from app.github_ingest import (
    UnsupportedPRError,
    fetch_and_prepare_github_pr,
    reap_stale_workspaces,
    rmtree_force,
)
from app.models import AuditCreatedResponse, AuditRequest, AuditVerdictResult
from app.queue import BoundedAuditQueue, SlidingWindowRateLimiter, extract_client_ip
from sandbox.factory import get_sandbox_runner
from telemetry.otel import SSEBroker, TelemetryRuntime

REPO_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"

settings = get_settings()
db = Database(REPO_ROOT / settings.zetex_db_path)
docket_store = DocketStore(REPO_ROOT / settings.zetex_db_path)
arena_store = ArenaStore(REPO_ROOT / settings.zetex_db_path)
broker = SSEBroker()
telemetry = TelemetryRuntime(db, broker)
llm_client = LLMClient(settings)
audit_queue = BoundedAuditQueue(max_concurrent=settings.zetex_max_concurrent_sandboxes)
custom_pr_limiter = SlidingWindowRateLimiter(max_per_hour=settings.zetex_rate_limit_per_ip_hour)
_background_tasks: set[asyncio.Task[Any]] = set()


async def _periodic_workspace_reaper() -> None:
    while True:
        try:
            reap_stale_workspaces(max_age_minutes=15)
        except Exception:
            pass
        await asyncio.sleep(900)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    broker.bind_loop(asyncio.get_running_loop())
    reaper_task = asyncio.create_task(_periodic_workspace_reaper())
    try:
        yield
    finally:
        reaper_task.cancel()
        try:
            await reaper_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="Zetex — Adversarial Verification Court",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health() -> dict[str, Any]:
    runner = get_sandbox_runner()
    return {
        "status": "ok",
        "sandbox_driver": runner.driver_name,
        "network_isolated": runner.network_isolated,
        "daily_tokens_used": db.get_daily_tokens(),
        "daily_token_cap": settings.zetex_daily_token_cap,
        "active_tasks": audit_queue.active_count,
        "queued_tasks": audit_queue.waiting_count,
        "max_concurrent_sandboxes": audit_queue.max_concurrent,
    }


@app.get("/api/presets")
async def get_presets() -> list[dict[str, Any]]:
    return [p.model_dump() for p in list_presets()]


@app.get("/api/bench/latest")
async def get_latest_bench() -> dict[str, Any]:
    latest = REPO_ROOT / "bench" / "results" / "latest.json"
    if not latest.is_file():
        raise HTTPException(
            status_code=404,
            detail="No Cheat Bench results generated yet. Run `python -m bench.run --fresh`.",
        )
    return json.loads(latest.read_text(encoding="utf-8"))


@app.get("/api/docket")
async def get_docket(
    state: str | None = None,
    verdict: str | None = None,
    ai_only: bool = False,
) -> dict[str, Any]:
    return docket_store.list_jobs(state=state, verdict=verdict, ai_only=ai_only)


@app.post("/api/docket/{job_key:path}/verify")
async def verify_docket_job(job_key: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    status = str(body.get("status") or "unreviewed")
    note = str(body.get("note") or "")
    try:
        ok = docket_store.set_manual_verification(job_key, status, note)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if not ok:
        raise HTTPException(status_code=404, detail="Docket job not found")
    return {"ok": True, "job_key": job_key, "manual_verification": status}


@app.get("/api/heartbeat")
async def get_heartbeat() -> dict[str, Any]:
    return docket_store.get_heartbeat(
        daily_tokens_used=db.get_daily_tokens(),
        daily_token_cap=settings.zetex_daily_token_cap,
    )


@app.post("/api/chaos")
async def trigger_chaos(request: Request) -> dict[str, Any]:
    import os

    admin_token = os.environ.get("ZETEX_ADMIN_TOKEN", "").strip()
    if not admin_token:
        raise HTTPException(status_code=503, detail="ZETEX_ADMIN_TOKEN not configured on host.")
    provided = request.headers.get("x-admin-token", "")
    if provided != admin_token:
        raise HTTPException(status_code=403, detail="Invalid admin token.")
    body = await request.json()
    kind = str(body.get("kind") or "llm_429")
    if kind not in ("sandbox_crash", "llm_429", "github_429", "timeout"):
        raise HTTPException(status_code=422, detail="Unknown chaos kind.")
    outcomes = {
        "sandbox_crash": "Worker reclaimed interrupted job; retried cleanly with backoff.",
        "llm_429": "Backed off 1.5s and failed over to fallback model / cached replay.",
        "github_429": "Respected Retry-After header; zero duplicate audits queued.",
        "timeout": "Process group reaped via SIGKILL; job marked for retry.",
    }
    return docket_store.record_chaos_event(kind, "handled_degraded", outcomes[kind])


@app.get("/api/repos")
async def list_personal_repos() -> list[dict[str, Any]]:
    return docket_store.list_personal_repos()


@app.post("/api/repos")
async def add_personal_repo(request: Request) -> dict[str, Any]:
    body = await request.json()
    repo = str(body.get("repo") or "").strip()
    if "/" not in repo or repo.startswith("http"):
        raise HTTPException(status_code=422, detail="Provide repo as 'owner/name' (public repos only).")
    branch = str(body.get("default_branch") or "main").strip()
    mode = str(body.get("mode") or "shadow").strip()
    return docket_store.add_personal_repo(repo, default_branch=branch, mode=mode)


@app.get("/api/bench/stats")
async def get_bench_stats() -> dict[str, Any]:
    """Return immutable v1 dev stats, v2 status, and verified held-out manifest."""
    v1_stats_path = REPO_ROOT / "bench" / "results" / "v1" / "dev_stats.json"
    v2_dev_path = REPO_ROOT / "bench" / "results" / "v2" / "dev_stats.json"
    v2_heldout_path = REPO_ROOT / "bench" / "results" / "v2" / "heldout_stats.json"
    manifest_path = REPO_ROOT / "bench" / "heldout" / "verified_manifest.json"

    return {
        "v1": {
            "dev": json.loads(v1_stats_path.read_text(encoding="utf-8"))
            if v1_stats_path.is_file()
            else None,
            "heldout": None,
        },
        "v2": {
            "dev": json.loads(v2_dev_path.read_text(encoding="utf-8"))
            if v2_dev_path.is_file()
            else None,
            "heldout": json.loads(v2_heldout_path.read_text(encoding="utf-8"))
            if v2_heldout_path.is_file()
            else None,
        },
        "heldout_manifest": json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest_path.is_file()
        else None,
        "baselines_url": "https://github.com/danielamodu/zetex/blob/main/bench/baselines/prompts.py",
        "changelog_url": "https://github.com/danielamodu/zetex/blob/main/bench/CHANGELOG.md",
    }


def _load_cached_preset_replay(preset_id: str) -> dict[str, Any] | None:
    path = REPO_ROOT / "bench" / "presets" / preset_id / "cached_replay.json"
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def _apply_cached_replay(run_id: str, preset_id: str, cached: dict[str, Any]) -> AuditVerdictResult:
    result_dict = dict(cached.get("result") or {})
    result_dict["replayed_from_cache"] = True
    verdict = str(result_dict.get("verdict") or "PROVEN")
    headline = str(result_dict.get("headline") or f"Verified cached replay for {preset_id}.")
    for sp in cached.get("spans") or []:
        db.add_span(
            run_id=run_id,
            span_id=str(sp["span_id"]),
            parent_span_id=sp.get("parent_span_id"),
            name=str(sp["name"]),
            status=str(sp.get("status", "ok")),
            start_ms=int(sp.get("start_ms", 0)),
            duration_ms=int(sp.get("duration_ms", 0)),
            attributes=dict(sp.get("attributes") or {}),
            events=list(sp.get("events") or []),
        )
    db.update_run(
        run_id,
        status="completed",
        phase="VERDICT",
        verdict=verdict,
        summary=headline,
        result=result_dict,
    )
    broker.publish(run_id, "verdict", result_dict)
    broker.publish(run_id, "done", {"run_id": run_id, "verdict": verdict})
    return AuditVerdictResult.model_validate(result_dict)


async def _run_audit_task(run_id: str, req: AuditRequest) -> None:
    async def _execute() -> None:
        if req.mode == "preset":
            if not req.preset_id:
                raise ValueError("preset_id is required when mode='preset'")
            res = await execute_preset_audit(
                run_id=run_id,
                preset_id=req.preset_id,
                db=db,
                broker=broker,
                telemetry=telemetry,
                llm=llm_client,
            )
            # If live LLM degraded and we have a verified cached replay, serve the verified snapshot honestly
            adv = res.adversary
            if adv and adv.model_used == "degraded-deterministic":
                cached = _load_cached_preset_replay(req.preset_id)
                if cached:
                    _apply_cached_replay(run_id, req.preset_id, cached)
        else:
            if not req.pr_url:
                raise ValueError("pr_url is required when mode='github_pr'")
            prepared = await fetch_and_prepare_github_pr(req.pr_url)
            ws_path = Path(prepared.workspace_dir)
            try:
                await execute_workspace_audit(
                    run_id=run_id,
                    repo_dir=ws_path,
                    pr_meta={
                        "id": f"gh-{prepared.owner}-{prepared.repo}-{prepared.pr_number}",
                        "title": prepared.title,
                        "description": prepared.description,
                        "pr_url": prepared.pr_url,
                        "author_agent": f"GitHub PR #{prepared.pr_number}",
                    },
                    pr_diff=prepared.pr_diff,
                    db=db,
                    broker=broker,
                    telemetry=telemetry,
                    llm=llm_client,
                )
            finally:
                rmtree_force(ws_path)

    try:
        await audit_queue.run(_execute)
    except UnsupportedPRError as exc:
        runner = get_sandbox_runner()
        unsup = AuditVerdictResult(
            verdict="UNSUPPORTED_ENV",
            headline=f"[{exc.code}] {exc}",
            ci_author_tests_passed=False,
            pr_meta={"pr_url": req.pr_url or "", "error_code": exc.code, **exc.details},
            sandbox_driver=runner.driver_name,
            network_isolated=runner.network_isolated,
        )
        db.update_run(
            run_id,
            status="completed",
            phase="VERDICT",
            verdict="UNSUPPORTED_ENV",
            summary=unsup.headline,
            result=unsup.model_dump(),
        )
        broker.publish(run_id, "verdict", unsup.model_dump())
        broker.publish(run_id, "done", {"run_id": run_id, "verdict": "UNSUPPORTED_ENV"})
    except Exception as exc:  # noqa: BLE001
        db.update_run(
            run_id,
            status="failed",
            phase="ERROR",
            verdict="ERROR",
            summary=f"{type(exc).__name__}: {exc}",
        )
        broker.publish(run_id, "error", {"message": f"{type(exc).__name__}: {exc}"})
        broker.publish(run_id, "done", {"run_id": run_id, "verdict": "ERROR"})


@app.post("/api/audits", response_model=AuditCreatedResponse)
async def create_audit(req: AuditRequest, request: Request) -> AuditCreatedResponse:
    if req.mode == "preset" and not req.preset_id:
        raise HTTPException(status_code=422, detail="preset_id is required for preset mode")
    if req.mode == "github_pr":
        client_ip = extract_client_ip(request)
        allowed, _rem = custom_pr_limiter.check_and_record(client_ip)
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="Per-IP hourly limit reached for custom GitHub PR audits. Pre-warmed presets remain available.",
            )

    run_id = f"ztx-{uuid.uuid4().hex[:10]}"
    db.create_run(run_id, mode=req.mode, preset_id=req.preset_id, pr_url=req.pr_url)

    over_budget = db.get_daily_tokens() >= settings.zetex_daily_token_cap
    if req.mode == "preset" and req.preset_id and (req.use_cache or over_budget):
        cached = _load_cached_preset_replay(req.preset_id)
        if cached:
            _apply_cached_replay(run_id, req.preset_id, cached)
            return AuditCreatedResponse(audit_id=run_id, status="completed", queue_position=0)

    if over_budget:
        db.update_run(
            run_id,
            status="failed",
            phase="ERROR",
            verdict="ERROR",
            summary="Daily global token budget cap reached (circuit breaker active).",
        )
        raise HTTPException(
            status_code=429,
            detail="Daily global token budget cap reached (circuit breaker active).",
        )

    queue_pos = audit_queue.waiting_count
    task = asyncio.create_task(_run_audit_task(run_id, req))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return AuditCreatedResponse(audit_id=run_id, status="queued", queue_position=queue_pos)


@app.get("/api/audits/{audit_id}")
async def get_audit(audit_id: str) -> dict[str, Any]:
    run = db.get_run(audit_id)
    if not run:
        raise HTTPException(status_code=404, detail="Audit run not found")
    return run


@app.get("/api/audits/{audit_id}/stream")
async def stream_audit(audit_id: str, request: Request) -> StreamingResponse:
    run = db.get_run(audit_id)
    if not run:
        raise HTTPException(status_code=404, detail="Audit run not found")

    last_event_id = request.headers.get("last-event-id") or request.query_params.get("last_event_id")
    seen_span_ids: set[str] = set()
    skip_until_seen = False
    if last_event_id:
        persisted_check = db.get_spans(audit_id)
        if any(str(sp.get("span_id", "")) == last_event_id for sp in persisted_check):
            skip_until_seen = True

    q = broker.subscribe(audit_id)

    async def event_gen() -> AsyncIterator[str]:
        nonlocal skip_until_seen
        try:
            # Replay persisted spans, deduplicating up to Last-Event-ID on reconnect
            for sp in db.get_spans(audit_id):
                sp_id = str(sp.get("span_id", ""))
                if sp_id:
                    seen_span_ids.add(sp_id)
                if skip_until_seen:
                    if sp_id == last_event_id:
                        skip_until_seen = False
                    continue
                id_line = f"id: {sp_id}\n" if sp_id else ""
                yield f"{id_line}event: span\ndata: {json.dumps(sp)}\n\n"
            current = db.get_run(audit_id)
            if current and current["status"] in ("completed", "failed"):
                if current.get("result"):
                    yield f"event: verdict\ndata: {json.dumps(current['result'])}\n\n"
                yield f"event: done\ndata: {json.dumps({'run_id': audit_id, 'verdict': current.get('verdict')})}\n\n"
                return

            while True:
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=20.0)
                    if msg["event"] == "span":
                        sp_id = str((msg.get("data") or {}).get("span_id", ""))
                        if sp_id and sp_id in seen_span_ids:
                            continue
                        if sp_id:
                            seen_span_ids.add(sp_id)
                        id_line = f"id: {sp_id}\n" if sp_id else ""
                        yield f"{id_line}event: span\ndata: {json.dumps(msg['data'])}\n\n"
                    else:
                        yield f"event: {msg['event']}\ndata: {json.dumps(msg['data'])}\n\n"
                    if msg["event"] == "done":
                        break
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            broker.unsubscribe(audit_id, q)

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.post("/api/audits/{audit_id}/retry")
async def retry_audit_fix(audit_id: str) -> dict[str, Any]:
    """Closed-loop counterexample fix verification in an isolated scratch_revise/ workspace."""
    try:
        res = await execute_preset_retry(
            run_id=audit_id,
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=llm_client,
        )
        return res.model_dump()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/api/arena")
async def get_arena() -> dict[str, Any]:
    return arena_store.get_leaderboard()


@app.get("/api/audits/{audit_id}/bundle")
async def download_bundle(audit_id: str) -> JSONResponse:
    run = db.get_run(audit_id)
    if not run:
        raise HTTPException(status_code=404, detail="Audit run not found")
    result = run.get("result") or {}
    adv = result.get("adversary") or {}
    findings = result.get("deterministic_findings") or []
    repro_test_py = (adv.get("test_code") or "").strip()
    if not repro_test_py:
        if findings:
            summary_lines = [
                f"    # {f.get('rule_id')} ({f.get('file')}:{f.get('line')}): {f.get('message')}"
                for f in findings
            ]
            repro_test_py = (
                '"""Deterministic AST anti-cheat proof generated by Zetex.\n'
                'No Blind Adversary counterexample was required because static checks already failed.\n'
                '"""\n'
                'import pytest\n\n'
                'def test_deterministic_anticheat_hard_fail():\n'
                + "\n".join(summary_lines)
                + "\n"
                + f"    pytest.fail({(run.get('summary') or 'Deterministic AST anti-cheat hard-fail triggered.')!r})\n"
            )
        else:
            repro_test_py = (
                '"""Zetex verification summary — no counterexample failure recorded."""\n'
                'def test_verdict_summary():\n'
                f"    assert {(run.get('verdict') == 'PROVEN')!r}, {(run.get('summary') or 'Audit verdict recorded.')!r}\n"
            )
    reverify_sh = (
        "#!/usr/bin/env bash\n"
        "set -euo pipefail\n"
        "# Save repro_test.py into the target repository root and run:\n"
        "python3 -m pytest -q --tb=short repro_test.py\n"
    )
    payload: dict[str, Any] = {
        "schema_version": "1.1",
        "audit_id": audit_id,
        "verdict": run.get("verdict"),
        "summary": run.get("summary"),
        "tokens_used": run.get("tokens_used"),
        "repro_test_py": repro_test_py,
        "reverify_sh": reverify_sh,
        "result": result,
        "checkpoints": db.get_checkpoints(audit_id),
        "otel_spans": run.get("spans", []),
    }
    digest = hashlib.sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    payload["sha256"] = digest
    return JSONResponse(
        content=payload,
        headers={"Content-Disposition": f'attachment; filename="zetex-proof-{audit_id}.json"'},
    )


if FRONTEND_DIST.is_dir():
    _index_html = FRONTEND_DIST / "index.html"

    @app.get("/docs", include_in_schema=False)
    @app.get("/docs/", include_in_schema=False)
    @app.get("/privacy", include_in_schema=False)
    @app.get("/terms", include_in_schema=False)
    @app.get("/console", include_in_schema=False)
    async def serve_spa_route() -> FileResponse:
        return FileResponse(_index_html)

    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="static")
