from __future__ import annotations

import asyncio
from types import SimpleNamespace

import pytest

from app.queue import BoundedAuditQueue, SlidingWindowRateLimiter, extract_client_ip


def _fake_request(peer_host: str, xff: str | None = None):
    headers = {"x-forwarded-for": xff} if xff else {}
    return SimpleNamespace(client=SimpleNamespace(host=peer_host), headers=headers)


def test_caddy_real_ip_extraction_and_spoof_protection() -> None:
    # Behind Caddy loopback: distinct X-Forwarded-For IPs get distinct buckets
    r1 = _fake_request("127.0.0.1", "203.0.113.10, 10.0.0.1")
    r2 = _fake_request("127.0.0.1", "198.51.100.42")
    assert extract_client_ip(r1) == "203.0.113.10"
    assert extract_client_ip(r2) == "198.51.100.42"

    # Direct non-loopback peer CANNOT spoof X-Forwarded-For
    spoof = _fake_request("203.0.113.99", "1.2.3.4")
    assert extract_client_ip(spoof) == "203.0.113.99"

    limiter = SlidingWindowRateLimiter(max_per_hour=2)
    assert limiter.check_and_record(extract_client_ip(r1))[0] is True
    assert limiter.check_and_record(extract_client_ip(r1))[0] is True
    assert limiter.check_and_record(extract_client_ip(r1))[0] is False
    # Judge 2 behind same Caddy loopback is completely unaffected!
    assert limiter.check_and_record(extract_client_ip(r2))[0] is True


@pytest.mark.asyncio
async def test_bounded_audit_queue_enforces_concurrency() -> None:
    q = BoundedAuditQueue(max_concurrent=2)
    peak = 0
    current = 0

    async def worker() -> int:
        nonlocal peak, current
        current += 1
        peak = max(peak, current)
        await asyncio.sleep(0.05)
        current -= 1
        return 1

    results = await asyncio.gather(*(q.run(worker) for _ in range(6)))
    assert sum(results) == 6
    assert peak <= 2
    assert q.active_count == 0
    assert q.waiting_count == 0


@pytest.mark.asyncio
async def test_bounded_audit_queue_no_double_decrement_on_error() -> None:
    q = BoundedAuditQueue(max_concurrent=1)

    async def failing() -> None:
        raise RuntimeError("boom")

    with pytest.raises(RuntimeError, match="boom"):
        await q.run(failing)

    assert q.active_count == 0
    assert q.waiting_count == 0

    # A second run should still keep waiting_count accurate (never negative)
    async def ok() -> str:
        return "ok"

    assert await q.run(ok) == "ok"
    assert q.waiting_count == 0
