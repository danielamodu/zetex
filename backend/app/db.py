from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _utc_day() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


class Database:
    """Lightweight SQLite WAL store for audit runs, checkpoints, OTel spans, and daily token caps."""

    def __init__(self, db_path: str | Path = "zetex.db") -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS runs (
                    id TEXT PRIMARY KEY,
                    mode TEXT NOT NULL,
                    preset_id TEXT,
                    pr_url TEXT,
                    status TEXT NOT NULL,
                    phase TEXT NOT NULL,
                    verdict TEXT,
                    summary TEXT,
                    result_json TEXT,
                    tokens_used INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS checkpoints (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id TEXT NOT NULL,
                    phase TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS spans (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id TEXT NOT NULL,
                    span_id TEXT NOT NULL,
                    parent_span_id TEXT,
                    name TEXT NOT NULL,
                    status TEXT NOT NULL,
                    start_ms INTEGER NOT NULL,
                    duration_ms INTEGER NOT NULL,
                    attributes_json TEXT NOT NULL,
                    events_json TEXT NOT NULL,
                    FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS daily_usage (
                    day TEXT PRIMARY KEY,
                    tokens_used INTEGER NOT NULL DEFAULT 0
                );

                CREATE INDEX IF NOT EXISTS idx_spans_run_id ON spans(run_id);
                CREATE INDEX IF NOT EXISTS idx_checkpoints_run_id ON checkpoints(run_id);
                """
            )

    def create_run(
        self,
        run_id: str,
        mode: str,
        preset_id: str | None = None,
        pr_url: str | None = None,
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO runs (id, mode, preset_id, pr_url, status, phase, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'queued', 'QUEUED', ?, ?)
                """,
                (run_id, mode, preset_id, pr_url, now, now),
            )
        return self.get_run(run_id)  # type: ignore[return-value]

    def update_run(
        self,
        run_id: str,
        *,
        status: str | None = None,
        phase: str | None = None,
        verdict: str | None = None,
        summary: str | None = None,
        result: dict[str, Any] | None = None,
        add_tokens: int = 0,
    ) -> None:
        fields: list[str] = ["updated_at = ?"]
        values: list[Any] = [_utc_now()]
        if status is not None:
            fields.append("status = ?")
            values.append(status)
        if phase is not None:
            fields.append("phase = ?")
            values.append(phase)
        if verdict is not None:
            fields.append("verdict = ?")
            values.append(verdict)
        if summary is not None:
            fields.append("summary = ?")
            values.append(summary)
        if result is not None:
            fields.append("result_json = ?")
            values.append(json.dumps(result))
        if add_tokens > 0:
            fields.append("tokens_used = tokens_used + ?")
            values.append(add_tokens)

        values.append(run_id)
        with self._connect() as conn:
            conn.execute(f"UPDATE runs SET {', '.join(fields)} WHERE id = ?", values)
            if add_tokens > 0:
                day = _utc_day()
                conn.execute(
                    """
                    INSERT INTO daily_usage (day, tokens_used) VALUES (?, ?)
                    ON CONFLICT(day) DO UPDATE SET tokens_used = tokens_used + excluded.tokens_used
                    """,
                    (day, add_tokens),
                )

    def add_checkpoint(self, run_id: str, phase: str, payload: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO checkpoints (run_id, phase, payload_json, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (run_id, phase, json.dumps(payload), _utc_now()),
            )

    def add_span(
        self,
        *,
        run_id: str,
        span_id: str,
        parent_span_id: str | None,
        name: str,
        status: str,
        start_ms: int,
        duration_ms: int,
        attributes: dict[str, Any],
        events: list[dict[str, Any]],
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO spans (
                    run_id, span_id, parent_span_id, name, status,
                    start_ms, duration_ms, attributes_json, events_json
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    span_id,
                    parent_span_id,
                    name,
                    status,
                    start_ms,
                    duration_ms,
                    json.dumps(attributes),
                    json.dumps(events),
                ),
            )

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
            if not row:
                return None
            item = dict(row)
            item["result"] = json.loads(item["result_json"]) if item.get("result_json") else None
            item.pop("result_json", None)
            item["spans"] = self.get_spans(run_id)
            return item

    def get_spans(self, run_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM spans WHERE run_id = ? ORDER BY start_ms ASC, id ASC",
                (run_id,),
            ).fetchall()
        spans: list[dict[str, Any]] = []
        for row in rows:
            d = dict(row)
            d["attributes"] = json.loads(d.pop("attributes_json"))
            d["events"] = json.loads(d.pop("events_json"))
            spans.append(d)
        return spans

    def get_checkpoints(self, run_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM checkpoints WHERE run_id = ? ORDER BY id ASC",
                (run_id,),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "phase": r["phase"],
                "payload": json.loads(r["payload_json"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    def get_daily_tokens(self) -> int:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT tokens_used FROM daily_usage WHERE day = ?", (_utc_day(),)
            ).fetchone()
            return int(row["tokens_used"]) if row else 0
