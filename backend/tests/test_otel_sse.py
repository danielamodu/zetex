from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from app.db import Database
from telemetry.otel import SSEBroker, TelemetryRuntime


@pytest.mark.asyncio
async def test_otel_persists_to_sqlite_and_streams_to_sse(tmp_path: Path) -> None:
    db = Database(tmp_path / "test_zetex.db")
    broker = SSEBroker()
    broker.bind_loop(asyncio.get_running_loop())
    telemetry = TelemetryRuntime(db, broker)

    run_id = "run-otel-001"
    db.create_run(run_id, mode="preset", preset_id="01_date_hardcode")
    q = broker.subscribe(run_id)

    with telemetry.span(run_id, "agent.adversary", {"zetex.agent.role": "adversary"}) as sp:
        sp.add_event("guardrail.test_redaction", {"redacted_files": 1})
        with telemetry.span(run_id, "mcp.run_pytest", {"zetex.sandbox.exit_code": 1}):
            pass

    # Verify SQLite persistence
    spans = db.get_spans(run_id)
    assert len(spans) == 2
    names = [s["name"] for s in spans]
    assert "mcp.run_pytest" in names
    assert "agent.adversary" in names

    # Verify live SSE delivery
    msg1 = await asyncio.wait_for(q.get(), timeout=2.0)
    msg2 = await asyncio.wait_for(q.get(), timeout=2.0)
    assert msg1["event"] == "span"
    assert msg2["event"] == "span"
    broker.unsubscribe(run_id, q)
