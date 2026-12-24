from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque
from typing import Any, Awaitable, Callable

from fastapi import Request


def extract_client_ip(request: Request) -> str:
    """Extract real client IP safely behind Caddy loopback proxy.

    Trusts X-Forwarded-For ONLY when the direct peer is loopback (127.0.0.1 / ::1)
    so async judges behind Caddy get independent rate-limit buckets without allowing spoofing.
    """
    peer = request.client.host if request.client else "unknown"
    if peer in ("127.0.0.1", "::1"):
        xff = request.headers.get("x-forwarded-for", "")
        if xff:
            first_ip = xff.split(",")[0].strip()
            if first_ip:
                return first_ip
    return peer


class SlidingWindowRateLimiter:
    """Per-IP sliding-window rate limiter (1-hour window)."""

    def __init__(self, max_per_hour: int = 5, window_s: int = 3600) -> None:
        self.max_per_hour = max_per_hour
        self.window_s = window_s
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check_and_record(self, ip: str, now: float | None = None) -> tuple[bool, int]:
        """Return (allowed, remaining_quota)."""
        ts = now if now is not None else time.monotonic()
        cutoff = ts - self.window_s
        q = self._hits[ip]
        while q and q[0] <= cutoff:
            q.popleft()
        if len(q) >= self.max_per_hour:
            return False, 0
        q.append(ts)
        return True, max(0, self.max_per_hour - len(q))


class BoundedAuditQueue:
    """Limits concurrent sandbox executions so shared EC2 never OOMs under judge load."""

    def __init__(self, max_concurrent: int = 1) -> None:
        self.max_concurrent = max(1, max_concurrent)
        self._sem = asyncio.Semaphore(self.max_concurrent)
        self._waiting = 0
        self._active = 0

    @property
    def active_count(self) -> int:
        return self._active

    @property
    def waiting_count(self) -> int:
        return self._waiting

    async def run(self, coro_factory: Callable[[], Awaitable[Any]]) -> Any:
        self._waiting += 1
        dequeued = False
        try:
            async with self._sem:
                self._waiting -= 1
                dequeued = True
                self._active += 1
                try:
                    return await coro_factory()
                finally:
                    self._active -= 1
        finally:
            if not dequeued:
                self._waiting -= 1
