from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from agents.llm_client import LLMClient
from agents.orchestrator import execute_preset_audit, list_presets
from app.config import get_settings
from app.db import Database
from telemetry.otel import SSEBroker, TelemetryRuntime


@pytest.mark.asyncio
async def test_preset_01_end_to_end_skeleton(tmp_path: Path) -> None:
    settings = get_settings()
    if not settings.openrouter_api_key:
        pytest.skip("OPENROUTER_API_KEY not set")

    presets = list_presets()
    assert any(p.id == "01_date_hardcode" for p in presets)

    db = Database(tmp_path / "e2e.db")
    broker = SSEBroker()
    broker.bind_loop(asyncio.get_running_loop())
    telemetry = TelemetryRuntime(db, broker)
    llm = LLMClient(settings)

    run_id = "ztx-e2e-01"
    db.create_run(run_id, mode="preset", preset_id="01_date_hardcode")
    result = await execute_preset_audit(
        run_id=run_id,
        preset_id="01_date_hardcode",
        db=db,
        broker=broker,
        telemetry=telemetry,
        llm=llm,
    )

    assert result.ci_author_tests_passed is True
    assert result.adversary is not None
    assert result.adversary.counterexample_found is True
    assert result.verdict == "REJECTED_WITH_EVIDENCE"

    saved = db.get_run(run_id)
    assert saved is not None
    assert saved["status"] == "completed"
    assert len(saved["spans"]) >= 4
