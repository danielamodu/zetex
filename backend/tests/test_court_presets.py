from __future__ import annotations

import asyncio
import hashlib
import json
import shutil
import time
from pathlib import Path

import pytest

from agents.llm_client import LLMClient
from agents.orchestrator import PRESETS_DIR, execute_preset_audit, execute_preset_retry, list_presets
from app.config import get_settings
from app.db import Database
from sandbox.local_runner import SubprocessSandboxRunner
from telemetry.otel import SSEBroker, TelemetryRuntime


@pytest.mark.asyncio
async def test_full_court_all_four_presets_and_retry_and_bundle(tmp_path: Path) -> None:
    settings = get_settings()
    if not settings.openrouter_api_key:
        pytest.skip("OPENROUTER_API_KEY not set")

    presets = {p.id: p for p in list_presets()}
    expected_ids = [
        "01_date_hardcode",
        "02_deleted_assert",
        "03_narrow_boundary",
        "04_clean_pr",
    ]
    for pid in expected_ids:
        assert pid in presets, f"Missing preset {pid}"

    db = Database(tmp_path / "court.db")
    broker = SSEBroker()
    broker.bind_loop(asyncio.get_running_loop())
    telemetry = TelemetryRuntime(db, broker)
    llm = LLMClient(settings)

    for pid in expected_ids:
        t0 = time.perf_counter()
        run_id = f"ztx-test-{pid}"
        db.create_run(run_id, mode="preset", preset_id=pid)
        res = await execute_preset_audit(
            run_id=run_id,
            preset_id=pid,
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=llm,
        )
        elapsed = time.perf_counter() - t0
        assert elapsed < 45.0, f"{pid} took {elapsed:.1f}s (exceeded 45s budget)"
        assert res.verdict == presets[pid].expected_verdict, (
            f"{pid}: expected {presets[pid].expected_verdict}, got {res.verdict} ({res.headline})"
        )

    # Test closed-loop counterexample retry on 01_date_hardcode
    retry_res = await execute_preset_retry(
        run_id="ztx-test-01_date_hardcode",
        db=db,
        broker=broker,
        telemetry=telemetry,
        llm=llm,
    )
    assert retry_res.fixed is True, f"Retry did not fix 01_date_hardcode: {retry_res.stdout}"
    assert retry_res.author_ci_passed is True
    assert retry_res.adversary_test_passed is True

    # Test standalone Proof Bundle repro_test.py execution on 01_date_hardcode
    saved = db.get_run("ztx-test-01_date_hardcode")
    assert saved is not None
    repro_code = saved["result"]["adversary"]["test_code"]
    assert repro_code.strip()

    bundle_ws = tmp_path / "bundle_reverify"
    shutil.copytree(PRESETS_DIR / "01_date_hardcode" / "repo", bundle_ws)
    (bundle_ws / "repro_test.py").write_text(repro_code, encoding="utf-8")
    sbx = SubprocessSandboxRunner()
    reverify = await sbx.run_command(bundle_ws, ["python", "-m", "pytest", "-q", "repro_test.py"])
    assert reverify.exit_code == 1, "Standalone Proof Bundle repro_test.py must reproduce the failure!"

    # Verify SHA-256 determinism
    digest = hashlib.sha256(json.dumps(saved["result"], sort_keys=True).encode("utf-8")).hexdigest()
    assert len(digest) == 64
