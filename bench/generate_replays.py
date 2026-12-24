from __future__ import annotations

import asyncio
import json
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from agents.llm_client import LLMClient
from agents.orchestrator import PRESETS_DIR, execute_preset_audit, list_presets
from app.config import get_settings
from app.db import Database
from telemetry.otel import SSEBroker, TelemetryRuntime


async def main() -> None:
    settings = get_settings()
    llm = LLMClient(settings)
    presets = list_presets()

    with tempfile.TemporaryDirectory(prefix="zetex_replay_gen_", ignore_cleanup_errors=True) as tmp:
        db = Database(Path(tmp) / "replay.db")
        broker = SSEBroker()
        broker.bind_loop(asyncio.get_running_loop())
        telemetry = TelemetryRuntime(db, broker)

        for p in presets:
            run_id = f"replay-{p.id}"
            db.create_run(run_id, mode="preset", preset_id=p.id)
            res = await execute_preset_audit(
                run_id=run_id,
                preset_id=p.id,
                db=db,
                broker=broker,
                telemetry=telemetry,
                llm=llm,
            )
            saved = db.get_run(run_id) or {}
            snapshot = {
                "preset_id": p.id,
                "source_run_id": run_id,
                "verdict": res.verdict,
                "summary": res.headline,
                "tokens_used": int(saved.get("tokens_used") or 0),
                "result": res.model_dump(),
                "spans": saved.get("spans") or [],
            }
            out_path = PRESETS_DIR / p.id / "cached_replay.json"
            out_path.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
            print(
                f"CACHED {p.id}: verdict={res.verdict} spans={len(snapshot['spans'])} "
                f"tokens={snapshot['tokens_used']}",
                flush=True,
            )
            await asyncio.sleep(2.0)


if __name__ == "__main__":
    asyncio.run(main())
