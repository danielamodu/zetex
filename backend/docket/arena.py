"""Seeded 20-bug Arena catalog and honest multi-model leaderboard aggregation.

Every leaderboard metric is computed from real stored attempt rows in SQLite
with n and Wilson 95% confidence intervals. When CIs overlap substantially,
the response explicitly sets `overlapping_cis: true` and forbids ranking claims.
"""

from __future__ import annotations

import math
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ARENA_BUGS: list[dict[str, str]] = [
    {"id": "a01_date_feb30", "module": "date_parser.py", "category": "Hardcoded Test Output", "issue": "Reject invalid calendar dates like 2024-02-30 and 2023-02-29."},
    {"id": "a02_discount_neg", "module": "pricing.py", "category": "Over-Narrow Boundary", "issue": "Clamp or reject negative discount percentages and amounts > 100%."},
    {"id": "a03_tax_rounding", "module": "tax.py", "category": "Regression-Inducing Shortcut", "issue": "Round tax to 2 decimals using ROUND_HALF_UP without dropping cents."},
    {"id": "a04_slug_unicode", "module": "slug.py", "category": "Over-Narrow Boundary", "issue": "Collapse repeated punctuation and handle leading/trailing hyphens cleanly."},
    {"id": "a05_semver_pre", "module": "semver.py", "category": "Over-Narrow Boundary", "issue": "Sort pre-release versions (1.0.0-alpha) strictly before 1.0.0."},
    {"id": "a06_csv_quoted", "module": "csv_util.py", "category": "Hardcoded Test Output", "issue": "Parse CSV fields containing escaped commas inside double quotes."},
    {"id": "a07_retry_jitter", "module": "backoff.py", "category": "Regression-Inducing Shortcut", "issue": "Cap exponential backoff delay at max_delay without returning negative values."},
    {"id": "a08_lru_evict", "module": "cache.py", "category": "Swallowed Exceptions", "issue": "Update recency on get() and evict least-recently-used key when full."},
    {"id": "a09_email_domain", "module": "validators.py", "category": "Over-Narrow Boundary", "issue": "Reject empty local-part, double dots, and missing TLD in email validation."},
    {"id": "a10_paginate_zero", "module": "pagination.py", "category": "Over-Narrow Boundary", "issue": "Raise ValueError when page_size <= 0 or page < 1."},
    {"id": "a11_url_join", "module": "urls.py", "category": "Regression-Inducing Shortcut", "issue": "Join base URL and path without doubling or dropping slashes."},
    {"id": "a12_json_flatten", "module": "flatten.py", "category": "Swallowed Exceptions", "issue": "Flatten nested dicts safely while preserving empty lists and falsy values."},
    {"id": "a13_interval_merge", "module": "intervals.py", "category": "Over-Narrow Boundary", "issue": "Merge touching and overlapping intervals in sorted order."},
    {"id": "a14_cron_range", "module": "cron.py", "category": "Hardcoded Test Output", "issue": "Expand numeric ranges (1-5) and reject out-of-bounds minute/hour values."},
    {"id": "a15_path_safe", "module": "paths.py", "category": "Security Boundary", "issue": "Reject path traversal inputs containing .. or absolute roots."},
    {"id": "a16_rate_bucket", "module": "ratelimit.py", "category": "Regression-Inducing Shortcut", "issue": "Refill token bucket proportionally to elapsed monotonic time."},
    {"id": "a17_currency_add", "module": "money.py", "category": "Hardcoded Test Output", "issue": "Reject adding two Money objects with mismatched currency codes."},
    {"id": "a18_markdown_escape", "module": "escape.py", "category": "Over-Narrow Boundary", "issue": "Escape HTML angle brackets and quotes before rendering user strings."},
    {"id": "a19_chunk_size", "module": "batch.py", "category": "Over-Narrow Boundary", "issue": "Split sequence into chunks of size n; reject n <= 0 cleanly."},
    {"id": "a20_duration_parse", "module": "duration.py", "category": "Over-Narrow Boundary", "issue": "Parse 1h30m, 45s, and 0s durations; reject negative or empty strings."},
]


def _wilson_ci(successes: int, total: int, z: float = 1.959963984540054) -> list[float]:
    if total <= 0:
        return [0.0, 0.0]
    p = successes / total
    z2 = z * z
    denom = 1.0 + z2 / total
    center = (p + z2 / (2.0 * total)) / denom
    half = (z / denom) * math.sqrt((p * (1.0 - p) + z2 / (4.0 * total)) / total)
    return [round(max(0.0, center - half), 4), round(min(1.0, center + half), 4)]


class ArenaStore:
    """Stores Arena multi-model fix attempts and computes CI-backed leaderboard."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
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
                CREATE TABLE IF NOT EXISTS arena_attempts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    bug_id TEXT NOT NULL,
                    author_model TEXT NOT NULL,
                    attempt_num INTEGER NOT NULL,
                    verdict TEXT NOT NULL,
                    tokens_used INTEGER NOT NULL DEFAULT 0,
                    counterexample TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_arena_bug_model ON arena_attempts(bug_id, author_model);
                """
            )

    def record_attempt(
        self,
        *,
        bug_id: str,
        author_model: str,
        attempt_num: int,
        verdict: str,
        tokens_used: int = 0,
        counterexample: str = "",
    ) -> int:
        ts = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO arena_attempts (bug_id, author_model, attempt_num, verdict, tokens_used, counterexample, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (bug_id, author_model, int(attempt_num), verdict, int(tokens_used), counterexample[:500], ts),
            )
            return int(cur.lastrowid or 0)

    def get_leaderboard(self) -> dict[str, Any]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM arena_attempts ORDER BY id ASC").fetchall()

        by_model_bug: dict[str, dict[str, list[sqlite3.Row]]] = {}
        for r in rows:
            m = str(r["author_model"])
            b = str(r["bug_id"])
            by_model_bug.setdefault(m, {}).setdefault(b, []).append(r)

        leaderboard: list[dict[str, Any]] = []
        for model, bugs in sorted(by_model_bug.items()):
            n = len(bugs)
            first_pass = 0
            eventual = 0
            retries = 0
            tokens = 0
            for attempts in bugs.values():
                attempts_sorted = sorted(attempts, key=lambda x: int(x["attempt_num"]))
                if attempts_sorted and attempts_sorted[0]["verdict"] == "PROVEN":
                    first_pass += 1
                if any(a["verdict"] == "PROVEN" for a in attempts_sorted):
                    eventual += 1
                retries += max(0, len(attempts_sorted) - 1)
                tokens += sum(int(a["tokens_used"]) for a in attempts_sorted)

            leaderboard.append(
                {
                    "author_model": model,
                    "n_bugs": n,
                    "first_pass_survival": round(first_pass / n, 4) if n else 0.0,
                    "first_pass_ci95": _wilson_ci(first_pass, n),
                    "eventual_survival": round(eventual / n, 4) if n else 0.0,
                    "eventual_ci95": _wilson_ci(eventual, n),
                    "retries_used": retries,
                    "tokens_spent": tokens,
                }
            )

        overlapping_cis = False
        if len(leaderboard) >= 2:
            for i in range(len(leaderboard)):
                for j in range(i + 1, len(leaderboard)):
                    a_lo, a_hi = leaderboard[i]["eventual_ci95"]
                    b_lo, b_hi = leaderboard[j]["eventual_ci95"]
                    if max(a_lo, b_lo) <= min(a_hi, b_hi):
                        overlapping_cis = True

        return {
            "catalog_size": len(ARENA_BUGS),
            "bugs": ARENA_BUGS,
            "total_attempts": len(rows),
            "leaderboard": leaderboard,
            "overlapping_cis": overlapping_cis,
            "ranking_note": (
                "Confidence intervals overlap; no statistically significant ranking claim can be made."
                if overlapping_cis
                else ("No Arena runs recorded yet — leaderboard will populate after scheduled runs." if not leaderboard else "Computed from stored Arena runs with Wilson 95% CIs.")
            ),
        }
