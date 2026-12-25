"""Persistent SQLite WAL store for Autonomous Docket jobs, regression corpus, ETags, and chaos events."""

from __future__ import annotations

import json
import random
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from app.case_file import classify_authorship, make_case_slug

VALID_JOB_STATES = {"queued", "running", "done", "inconclusive", "skipped", "dead"}
VALID_VERDICTS = {"PROVEN", "REJECTED_WITH_EVIDENCE", "INCONCLUSIVE", "SKIPPED"}
VALID_MANUAL_REVIEW = {"unreviewed", "confirmed", "not_confirmed"}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime | None = None) -> str:
    return (dt or _utc_now()).isoformat()


def make_job_key(repo: str, pr_number: int, head_sha: str) -> str:
    return f"{repo.strip().lower()}#{int(pr_number)}@{head_sha.strip().lower()}"


class DocketStore:
    """Idempotent SQLite WAL queue & record store sharing Zetex's database file."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.started_at = _iso()
        self._migrate()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        return conn

    def _migrate(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS docket_jobs (
                    job_key TEXT PRIMARY KEY,
                    repo TEXT NOT NULL,
                    pr_number INTEGER NOT NULL,
                    head_sha TEXT NOT NULL,
                    pr_url TEXT NOT NULL,
                    title TEXT NOT NULL DEFAULT '',
                    author TEXT NOT NULL DEFAULT '',
                    ai_authored INTEGER NOT NULL DEFAULT 0,
                    ai_signal TEXT,
                    state TEXT NOT NULL,
                    verdict TEXT,
                    skip_reason TEXT,
                    error_reason TEXT,
                    audit_id TEXT,
                    is_arena INTEGER NOT NULL DEFAULT 0,
                    author_model TEXT,
                    attempt_count INTEGER NOT NULL DEFAULT 0,
                    max_attempts INTEGER NOT NULL DEFAULT 3,
                    next_run_at TEXT NOT NULL,
                    manual_verification TEXT NOT NULL DEFAULT 'unreviewed',
                    manual_note TEXT NOT NULL DEFAULT '',
                    tokens_used INTEGER NOT NULL DEFAULT 0,
                    corpus_hit INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS regression_corpus (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    repo TEXT NOT NULL,
                    function_name TEXT NOT NULL,
                    source_job_key TEXT,
                    counterexample_summary TEXT NOT NULL,
                    test_code TEXT NOT NULL,
                    verdict_changed_count INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS worker_state (
                    key TEXT PRIMARY KEY,
                    value_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS watcher_etags (
                    url TEXT PRIMARY KEY,
                    etag TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS chaos_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    kind TEXT NOT NULL,
                    outcome TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS personal_repos (
                    repo TEXT PRIMARY KEY,
                    default_branch TEXT NOT NULL DEFAULT 'main',
                    mode TEXT NOT NULL DEFAULT 'shadow',
                    added_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_docket_state ON docket_jobs(state, next_run_at);
                CREATE INDEX IF NOT EXISTS idx_docket_updated ON docket_jobs(updated_at DESC);
                CREATE INDEX IF NOT EXISTS idx_corpus_repo ON regression_corpus(repo);
                """
            )
            now = _iso()
            conn.execute(
                """
                INSERT OR IGNORE INTO worker_state (key, value_json, updated_at)
                VALUES ('circuit_breaker', ?, ?)
                """,
                (json.dumps({"open": False, "reason": "", "consecutive_errors": 0}), now),
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO worker_state (key, value_json, updated_at)
                VALUES ('deployed_at', ?, ?)
                """,
                (json.dumps({"ts": self.started_at}), now),
            )

    def enqueue_job(
        self,
        *,
        repo: str,
        pr_number: int,
        head_sha: str,
        pr_url: str,
        title: str = "",
        author: str = "",
        ai_authored: bool = False,
        ai_signal: str | None = None,
        state: str = "queued",
        verdict: str | None = None,
        skip_reason: str | None = None,
        is_arena: bool = False,
        author_model: str | None = None,
    ) -> tuple[str, bool]:
        """Insert idempotent job keyed by repo+pr+head_sha. Returns (job_key, created)."""
        if state not in VALID_JOB_STATES:
            raise ValueError(f"Invalid job state: {state}")
        key = make_job_key(repo, pr_number, head_sha)
        now = _iso()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT OR IGNORE INTO docket_jobs (
                    job_key, repo, pr_number, head_sha, pr_url, title, author,
                    ai_authored, ai_signal, state, verdict, skip_reason,
                    is_arena, author_model, next_run_at, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    key,
                    repo.lower(),
                    int(pr_number),
                    head_sha.lower(),
                    pr_url,
                    title,
                    author,
                    1 if ai_authored else 0,
                    ai_signal,
                    state,
                    verdict,
                    skip_reason,
                    1 if is_arena else 0,
                    author_model,
                    now,
                    now,
                    now,
                ),
            )
            created = cur.rowcount == 1
        return key, created

    def claim_next_job(self) -> dict[str, Any] | None:
        """Atomically claim the next ready queued job."""
        cb = self.get_circuit_breaker()
        if cb.get("open"):
            return None
        now = _iso()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT * FROM docket_jobs
                WHERE state = 'queued' AND next_run_at <= ?
                ORDER BY created_at ASC
                LIMIT 1
                """,
                (now,),
            ).fetchone()
            if not row:
                return None
            cur = conn.execute(
                """
                UPDATE docket_jobs
                SET state = 'running', attempt_count = attempt_count + 1, updated_at = ?
                WHERE job_key = ? AND state = 'queued'
                """,
                (now, row["job_key"]),
            )
            if cur.rowcount != 1:
                return None
            updated = conn.execute(
                "SELECT * FROM docket_jobs WHERE job_key = ?", (row["job_key"],)
            ).fetchone()
            return dict(updated) if updated else None

    def reclaim_stale_running(self) -> int:
        """On worker restart, return any interrupted 'running' jobs to 'queued'."""
        now = _iso()
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE docket_jobs
                SET state = CASE WHEN attempt_count >= max_attempts THEN 'dead' ELSE 'queued' END,
                    error_reason = CASE WHEN attempt_count >= max_attempts THEN 'Worker crashed max_attempts times' ELSE 'Requeued after worker restart' END,
                    next_run_at = ?,
                    updated_at = ?
                WHERE state = 'running'
                """,
                (now, now),
            )
            return cur.rowcount

    def complete_job(
        self,
        job_key: str,
        *,
        verdict: str,
        audit_id: str | None = None,
        tokens_used: int = 0,
        corpus_hit: bool = False,
        state: str = "done",
        error_reason: str | None = None,
    ) -> None:
        if verdict not in VALID_VERDICTS:
            raise ValueError(f"Invalid verdict: {verdict}")
        now = _iso()
        final_state = "inconclusive" if verdict == "INCONCLUSIVE" else state
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE docket_jobs
                SET state = ?, verdict = ?, audit_id = ?, tokens_used = ?,
                    corpus_hit = ?, error_reason = ?, updated_at = ?
                WHERE job_key = ?
                """,
                (
                    final_state,
                    verdict,
                    audit_id,
                    int(tokens_used),
                    1 if corpus_hit else 0,
                    error_reason,
                    now,
                    job_key,
                ),
            )
        # Reset consecutive errors on clean success
        if final_state == "done":
            self.set_circuit_breaker(open_=False, reason="", consecutive_errors=0)
            self._set_state("last_successful_run", {"ts": now, "job_key": job_key})

    def fail_job_with_backoff(
        self,
        job_key: str,
        error_reason: str,
        *,
        base_backoff_s: float = 15.0,
        breaker_threshold: int = 5,
    ) -> str:
        """Retry with exponential backoff + jitter, or move to dead-letter queue."""
        now_dt = _utc_now()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT attempt_count, max_attempts FROM docket_jobs WHERE job_key = ?",
                (job_key,),
            ).fetchone()
            if not row:
                return "dead"
            attempts = int(row["attempt_count"])
            max_attempts = int(row["max_attempts"])
            if attempts >= max_attempts:
                new_state = "dead"
                next_at = _iso(now_dt)
            else:
                new_state = "queued"
                delay = base_backoff_s * (2 ** max(0, attempts - 1))
                jitter = random.uniform(0.0, delay * 0.25)
                next_at = _iso(now_dt + timedelta(seconds=delay + jitter))
            conn.execute(
                """
                UPDATE docket_jobs
                SET state = ?, error_reason = ?, next_run_at = ?, updated_at = ?
                WHERE job_key = ?
                """,
                (new_state, error_reason[:400], next_at, _iso(now_dt), job_key),
            )

        cb = self.get_circuit_breaker()
        errs = int(cb.get("consecutive_errors") or 0) + 1
        if errs >= breaker_threshold:
            self.set_circuit_breaker(
                open_=True,
                reason=f"Paused after {errs} consecutive failures: {error_reason[:120]}",
                consecutive_errors=errs,
            )
        else:
            self.set_circuit_breaker(open_=bool(cb.get("open")), reason=cb.get("reason", ""), consecutive_errors=errs)
        return new_state

    def set_manual_verification(self, job_key: str, status: str, note: str = "") -> bool:
        if status not in VALID_MANUAL_REVIEW:
            raise ValueError(f"Invalid manual_verification: {status}")
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE docket_jobs
                SET manual_verification = ?, manual_note = ?, updated_at = ?
                WHERE job_key = ?
                """,
                (status, note[:500], _iso(), job_key),
            )
            return cur.rowcount == 1

    def add_corpus_entry(
        self,
        *,
        repo: str,
        function_name: str,
        source_job_key: str | None,
        counterexample_summary: str,
        test_code: str,
    ) -> int:
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO regression_corpus (
                    repo, function_name, source_job_key, counterexample_summary, test_code, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    repo.lower(),
                    function_name,
                    source_job_key,
                    counterexample_summary[:400],
                    test_code,
                    _iso(),
                ),
            )
            return int(cur.lastrowid or 0)

    def get_corpus_for_repo(self, repo: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM regression_corpus WHERE repo = ? ORDER BY id DESC",
                (repo.lower(),),
            ).fetchall()
        return [dict(r) for r in rows]

    def record_corpus_verdict_change(self, entry_id: int) -> None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE regression_corpus SET verdict_changed_count = verdict_changed_count + 1 WHERE id = ?",
                (entry_id,),
            )

    def get_etag(self, url: str) -> str | None:
        with self._connect() as conn:
            row = conn.execute("SELECT etag FROM watcher_etags WHERE url = ?", (url,)).fetchone()
            return str(row["etag"]) if row else None

    def set_etag(self, url: str, etag: str) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO watcher_etags (url, etag, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(url) DO UPDATE SET etag = excluded.etag, updated_at = excluded.updated_at
                """,
                (url, etag, _iso()),
            )

    def record_chaos_event(self, kind: str, outcome: str, detail: str) -> dict[str, Any]:
        ts = _iso()
        with self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO chaos_events (kind, outcome, detail, created_at) VALUES (?, ?, ?, ?)",
                (kind, outcome, detail[:400], ts),
            )
            return {"id": int(cur.lastrowid or 0), "kind": kind, "outcome": outcome, "detail": detail[:400], "created_at": ts}

    def list_chaos_events(self, limit: int = 20) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM chaos_events ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(r) for r in rows]

    def add_personal_repo(self, repo: str, default_branch: str = "main", mode: str = "shadow") -> dict[str, Any]:
        norm = repo.strip().lower()
        ts = _iso()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO personal_repos (repo, default_branch, mode, added_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(repo) DO UPDATE SET default_branch = excluded.default_branch, mode = excluded.mode
                """,
                (norm, default_branch, mode if mode in ("shadow", "enforce") else "shadow", ts),
            )
        return {"repo": norm, "default_branch": default_branch, "mode": mode, "added_at": ts}

    def list_personal_repos(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM personal_repos ORDER BY added_at DESC").fetchall()
        return [dict(r) for r in rows]

    def _get_state(self, key: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT value_json FROM worker_state WHERE key = ?", (key,)).fetchone()
            return json.loads(row["value_json"]) if row else None

    def _set_state(self, key: str, value: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO worker_state (key, value_json, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
                """,
                (key, json.dumps(value), _iso()),
            )

    def get_circuit_breaker(self) -> dict[str, Any]:
        return self._get_state("circuit_breaker") or {"open": False, "reason": "", "consecutive_errors": 0}

    def set_circuit_breaker(self, *, open_: bool, reason: str, consecutive_errors: int) -> None:
        self._set_state(
            "circuit_breaker",
            {"open": open_, "reason": reason, "consecutive_errors": consecutive_errors},
        )

    def list_jobs(
        self,
        *,
        state: str | None = None,
        verdict: str | None = None,
        ai_only: bool = False,
        limit: int = 100,
    ) -> dict[str, Any]:
        clauses: list[str] = []
        params: list[Any] = []
        if state:
            clauses.append("state = ?")
            params.append(state)
        if verdict:
            clauses.append("verdict = ?")
            params.append(verdict)
        if ai_only:
            clauses.append("ai_authored = 1")
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT * FROM docket_jobs {where} ORDER BY updated_at DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
            all_rows = conn.execute("SELECT state, verdict, manual_verification, corpus_hit FROM docket_jobs").fetchall()
            corpus_changed = conn.execute(
                "SELECT COALESCE(SUM(verdict_changed_count), 0) FROM regression_corpus"
            ).fetchone()[0]
            corpus_count = conn.execute("SELECT COUNT(*) FROM regression_corpus").fetchone()[0]

        audited = sum(1 for r in all_rows if r["state"] in ("done", "inconclusive"))
        conclusive = sum(1 for r in all_rows if r["verdict"] in ("PROVEN", "REJECTED_WITH_EVIDENCE"))
        rejected = sum(1 for r in all_rows if r["verdict"] == "REJECTED_WITH_EVIDENCE")
        inconclusive = sum(1 for r in all_rows if r["verdict"] == "INCONCLUSIVE")
        skipped = sum(1 for r in all_rows if r["state"] == "skipped")
        dead = sum(1 for r in all_rows if r["state"] == "dead")
        confirmed = sum(
            1
            for r in all_rows
            if r["verdict"] == "REJECTED_WITH_EVIDENCE" and r["manual_verification"] == "confirmed"
        )
        reviewed = sum(
            1
            for r in all_rows
            if r["verdict"] == "REJECTED_WITH_EVIDENCE" and r["manual_verification"] in ("confirmed", "not_confirmed")
        )

        items = [dict(r) for r in rows]
        for it in items:
            it["ai_authored"] = bool(it["ai_authored"])
            it["is_arena"] = bool(it["is_arena"])
            it["corpus_hit"] = bool(it["corpus_hit"])
            it["case_slug"] = make_case_slug(it["repo"], it["pr_number"], it["head_sha"])
            it["authorship"] = classify_authorship(it["ai_authored"], it.get("ai_signal"))

        return {
            "coverage": {
                "total_jobs": len(all_rows),
                "audited": audited,
                "conclusive": conclusive,
                "rejected": rejected,
                "inconclusive": inconclusive,
                "skipped": skipped,
                "dead": dead,
                "rejections_confirmed": confirmed,
                "rejections_reviewed": reviewed,
                "regression_corpus_entries": int(corpus_count),
                "verdicts_changed_by_corpus": int(corpus_changed),
            },
            "jobs": items,
        }

    def get_heartbeat(self, *, daily_tokens_used: int, daily_token_cap: int) -> dict[str, Any]:
        cutoff_24h = _iso(_utc_now() - timedelta(hours=24))
        with self._connect() as conn:
            runs_24h = conn.execute(
                "SELECT COUNT(*) FROM docket_jobs WHERE updated_at >= ?", (cutoff_24h,)
            ).fetchone()[0]
            queue_depth = conn.execute(
                "SELECT COUNT(*) FROM docket_jobs WHERE state = 'queued'"
            ).fetchone()[0]
            running = conn.execute(
                "SELECT COUNT(*) FROM docket_jobs WHERE state = 'running'"
            ).fetchone()[0]
            dead_count = conn.execute(
                "SELECT COUNT(*) FROM docket_jobs WHERE state = 'dead'"
            ).fetchone()[0]
            retry_total = conn.execute(
                "SELECT COALESCE(SUM(MAX(0, attempt_count - 1)), 0) FROM docket_jobs"
            ).fetchone()[0]

        deployed = self._get_state("deployed_at") or {"ts": self.started_at}
        last_ok = self._get_state("last_successful_run")
        with self._connect() as conn:
            poll_row = conn.execute("SELECT MAX(updated_at) FROM watcher_etags").fetchone()
        last_poll_at = str(poll_row[0]) if poll_row and poll_row[0] else None
        return {
            "deployed_at": deployed.get("ts"),
            "last_successful_run": last_ok.get("ts") if last_ok else None,
            "last_successful_job_key": last_ok.get("job_key") if last_ok else None,
            "last_poll_at": last_poll_at,
            "runs_last_24h": int(runs_24h),
            "queue_depth": int(queue_depth),
            "running_jobs": int(running),
            "dead_letter_count": int(dead_count),
            "retry_count": int(retry_total),
            "daily_tokens_used": int(daily_tokens_used),
            "daily_token_cap": int(daily_token_cap),
            "circuit_breaker": self.get_circuit_breaker(),
            "recent_chaos_events": self.list_chaos_events(limit=10),
        }

    def get_job_by_case_id(self, case_id: str) -> dict[str, Any] | None:
        """Look up a docket job by case_slug, audit_id, or job_key."""
        cid = (case_id or "").strip()
        if not cid:
            return None
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM docket_jobs WHERE job_key = ? OR audit_id = ? LIMIT 1",
                (cid, cid),
            ).fetchone()
            if row:
                item = dict(row)
                item["ai_authored"] = bool(item["ai_authored"])
                item["is_arena"] = bool(item["is_arena"])
                item["corpus_hit"] = bool(item["corpus_hit"])
                item["case_slug"] = make_case_slug(item["repo"], item["pr_number"], item["head_sha"])
                item["authorship"] = classify_authorship(item["ai_authored"], item.get("ai_signal"))
                return item
            all_rows = conn.execute("SELECT * FROM docket_jobs").fetchall()
        for r in all_rows:
            slug = make_case_slug(r["repo"], r["pr_number"], r["head_sha"])
            if slug == cid.lower():
                item = dict(r)
                item["ai_authored"] = bool(item["ai_authored"])
                item["is_arena"] = bool(item["is_arena"])
                item["corpus_hit"] = bool(item["corpus_hit"])
                item["case_slug"] = slug
                item["authorship"] = classify_authorship(item["ai_authored"], item.get("ai_signal"))
                return item
        return None

    def get_daily_report(self) -> dict[str, Any]:
        """Compute Daily Court Report strictly from stored docket_jobs (0 LLM calls)."""
        with self._connect() as conn:
            rows = [dict(r) for r in conn.execute("SELECT * FROM docket_jobs ORDER BY created_at ASC").fetchall()]
            poll_row = conn.execute("SELECT MAX(updated_at) FROM watcher_etags").fetchone()
        last_poll_at = str(poll_row[0]) if poll_row and poll_row[0] else None

        def _summarize(subset: list[dict[str, Any]]) -> dict[str, Any]:
            skip_counts: dict[str, int] = {}
            for r in subset:
                if r["state"] == "skipped":
                    reason = str(r.get("skip_reason") or "SKIPPED_UNSPECIFIED")
                    skip_counts[reason] = skip_counts.get(reason, 0) + 1
            top_skips = [
                {"reason": k, "count": v}
                for k, v in sorted(skip_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:5]
            ]
            conclusive = sum(1 for r in subset if r.get("verdict") in ("PROVEN", "REJECTED_WITH_EVIDENCE"))
            rejected = sum(1 for r in subset if r.get("verdict") == "REJECTED_WITH_EVIDENCE")
            inconclusive = sum(1 for r in subset if r.get("verdict") == "INCONCLUSIVE")
            skipped = sum(1 for r in subset if r.get("state") == "skipped")
            confirmed = sum(
                1
                for r in subset
                if r.get("verdict") == "REJECTED_WITH_EVIDENCE"
                and r.get("manual_verification") == "confirmed"
            )
            not_confirmed = sum(
                1
                for r in subset
                if r.get("verdict") == "REJECTED_WITH_EVIDENCE"
                and r.get("manual_verification") == "not_confirmed"
            )
            unreviewed = sum(
                1
                for r in subset
                if r.get("verdict") == "REJECTED_WITH_EVIDENCE"
                and r.get("manual_verification") == "unreviewed"
            )
            return {
                "seen": len(subset),
                "skipped": skipped,
                "top_skip_reasons": top_skips,
                "conclusive": conclusive,
                "rejected": rejected,
                "inconclusive": inconclusive,
                "confirmed": confirmed,
                "not_confirmed": not_confirmed,
                "unreviewed": unreviewed,
            }

        ai_rows = [r for r in rows if bool(r["ai_authored"]) and bool(r.get("ai_signal"))]
        human_rows = [r for r in rows if not (bool(r["ai_authored"]) and bool(r.get("ai_signal")))]

        all_stats = _summarize(rows)
        ai_stats = _summarize(ai_rows)
        human_stats = _summarize(human_rows)

        dates = sorted(str(r["updated_at"]) for r in rows if r.get("updated_at"))
        created_dates = sorted(str(r["created_at"]) for r in rows if r.get("created_at"))
        date_range = {
            "earliest": created_dates[0] if created_dates else None,
            "latest": dates[-1] if dates else None,
        }
        last_ok = self._get_state("last_successful_run")
        last_run_at = last_ok.get("ts") if last_ok else (dates[-1] if dates else None)

        by_day: dict[str, dict[str, int]] = {}
        for r in rows:
            day = str(r.get("updated_at") or r.get("created_at") or "")[:10]
            if not day:
                continue
            bucket = by_day.setdefault(
                day,
                {
                    "date": day,
                    "total": 0,
                    "ai_authored": 0,
                    "human_authored": 0,
                    "conclusive": 0,
                    "rejected": 0,
                    "skipped": 0,
                    "inconclusive": 0,
                },
            )
            bucket["total"] += 1
            if bool(r["ai_authored"]) and bool(r.get("ai_signal")):
                bucket["ai_authored"] += 1
            else:
                bucket["human_authored"] += 1
            if r.get("verdict") in ("PROVEN", "REJECTED_WITH_EVIDENCE"):
                bucket["conclusive"] += 1
            if r.get("verdict") == "REJECTED_WITH_EVIDENCE":
                bucket["rejected"] += 1
            if r.get("state") == "skipped":
                bucket["skipped"] += 1
            if r.get("verdict") == "INCONCLUSIVE":
                bucket["inconclusive"] += 1

        per_day = [by_day[d] for d in sorted(by_day.keys())]

        if all_stats["seen"] == 0:
            summary_text = "No PRs recorded in the Docket yet."
        else:
            summary_text = (
                f"Seen {all_stats['seen']} PRs ({ai_stats['seen']} AI-authored, {human_stats['seen']} human-authored): "
                f"{all_stats['conclusive']} conclusive, {all_stats['rejected']} rejected "
                f"({all_stats['confirmed']} confirmed, {all_stats['unreviewed']} unreviewed), "
                f"{all_stats['inconclusive']} inconclusive, {all_stats['skipped']} skipped."
            )

        return {
            "date_range": date_range,
            "last_run_at": last_run_at,
            "last_poll_at": last_poll_at,
            "all": all_stats,
            "ai_authored": ai_stats,
            "human_authored": human_stats,
            "per_day": per_day,
            "summary_text": summary_text,
            "footnote": "Human PRs are a false-positive check, not AI stats.",
        }
