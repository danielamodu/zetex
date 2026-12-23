from __future__ import annotations

import asyncio
import json
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from agents.llm_client import LLMClient
from agents.orchestrator import execute_preset_audit, list_presets
from app.config import get_settings
from app.db import Database
from app.models import AuditCreatedResponse, AuditRequest
from sandbox.factory import get_sandbox_runner
from telemetry.otel import SSEBroker, TelemetryRuntime

REPO_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"

settings = get_settings()
db = Database(REPO_ROOT / settings.zetex_db_path)
broker = SSEBroker()
telemetry = TelemetryRuntime(db, broker)
llm_client = LLMClient(settings)
_background_tasks: set[asyncio.Task[Any]] = set()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    broker.bind_loop(asyncio.get_running_loop())
    yield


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
        "active_tasks": len(_background_tasks),
    }


@app.get("/api/presets")
async def get_presets() -> list[dict[str, Any]]:
    return [p.model_dump() for p in list_presets()]


async def _run_audit_task(run_id: str, req: AuditRequest) -> None:
    try:
        if req.mode == "preset":
            if not req.preset_id:
                raise ValueError("preset_id is required when mode='preset'")
            await execute_preset_audit(
                run_id=run_id,
                preset_id=req.preset_id,
                db=db,
                broker=broker,
                telemetry=telemetry,
                llm=llm_client,
            )
        else:
            raise NotImplementedError("Custom GitHub PR ingest arrives in Task T2.4")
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
async def create_audit(req: AuditRequest) -> AuditCreatedResponse:
    if req.mode == "preset" and not req.preset_id:
        raise HTTPException(status_code=422, detail="preset_id is required for preset mode")
    run_id = f"ztx-{uuid.uuid4().hex[:10]}"
    db.create_run(run_id, mode=req.mode, preset_id=req.preset_id, pr_url=req.pr_url)
    task = asyncio.create_task(_run_audit_task(run_id, req))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return AuditCreatedResponse(audit_id=run_id, status="queued", queue_position=0)


@app.get("/api/audits/{audit_id}")
async def get_audit(audit_id: str) -> dict[str, Any]:
    run = db.get_run(audit_id)
    if not run:
        raise HTTPException(status_code=404, detail="Audit run not found")
    return run


@app.get("/api/audits/{audit_id}/stream")
async def stream_audit(audit_id: str) -> StreamingResponse:
    run = db.get_run(audit_id)
    if not run:
        raise HTTPException(status_code=404, detail="Audit run not found")

    q = broker.subscribe(audit_id)

    async def event_gen() -> AsyncIterator[str]:
        try:
            # Replay any already-persisted spans immediately
            for sp in db.get_spans(audit_id):
                yield f"event: span\ndata: {json.dumps(sp)}\n\n"
            current = db.get_run(audit_id)
            if current and current["status"] in ("completed", "failed"):
                if current.get("result"):
                    yield f"event: verdict\ndata: {json.dumps(current['result'])}\n\n"
                yield f"event: done\ndata: {json.dumps({'run_id': audit_id, 'verdict': current.get('verdict')})}\n\n"
                return

            while True:
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"event: {msg['event']}\ndata: {json.dumps(msg['data'])}\n\n"
                    if msg["event"] == "done":
                        break
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            broker.unsubscribe(audit_id, q)

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.get("/api/audits/{audit_id}/bundle")
async def download_bundle(audit_id: str) -> JSONResponse:
    run = db.get_run(audit_id)
    if not run:
        raise HTTPException(status_code=404, detail="Audit run not found")
    bundle = {
        "schema_version": "1.0",
        "audit_id": audit_id,
        "verdict": run.get("verdict"),
        "summary": run.get("summary"),
        "tokens_used": run.get("tokens_used"),
        "result": run.get("result"),
        "checkpoints": db.get_checkpoints(audit_id),
        "otel_spans": run.get("spans", []),
    }
    return JSONResponse(
        content=bundle,
        headers={"Content-Disposition": f'attachment; filename="zetex-proof-{audit_id}.json"'},
    )


if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="static")
