from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app, db


def test_cached_preset_replay_returns_real_verified_snapshot(tmp_path: Path) -> None:
    client = TestClient(app)
    resp = client.post(
        "/api/audits",
        json={"mode": "preset", "preset_id": "01_date_hardcode", "use_cache": True},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "completed"
    audit_id = body["audit_id"]

    run = client.get(f"/api/audits/{audit_id}")
    assert run.status_code == 200
    data = run.json()
    assert data["verdict"] == "REJECTED_WITH_EVIDENCE"
    assert data["result"]["replayed_from_cache"] is True
    assert len(data["spans"]) >= 4
