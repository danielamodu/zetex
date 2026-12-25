"""Multi-provider OpenAI-compatible LLM Router (NVIDIA, Groq, Cerebras).

Design guarantees:
- Strictly ONE API key per provider loaded from environment only (never exposed to client/repo).
- Per-provider token-bucket limiter defaulted to ~90% of documented RPM with priority queues:
  interactive (priority 0) preempts docket (priority 10) and bench (priority 20).
- Lane preference:
  - interactive: NVIDIA -> Groq -> Cerebras (reserves NVIDIA headroom for live users/judges)
  - docket/bench: Groq -> Cerebras -> NVIDIA
  - pinned_provider (--provider): strictly ONE provider; refuses to mix providers.
- Automatic cooldowns: 60s on HTTP 429, 30s on 5xx / timeout; fails over to next provider
  and emits OpenTelemetry failover spans + persisted SQLite provider_events records.
"""

from __future__ import annotations

import asyncio
import itertools
import sqlite3
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Literal

import httpx

from app.config import Settings, get_settings

LaneName = Literal["interactive", "docket", "bench"]
LANE_PRIORITY: dict[str, int] = {"interactive": 0, "docket": 10, "bench": 20}

PROVIDER_SPECS: dict[str, dict[str, Any]] = {
    "nvidia": {
        "base_url": "https://integrate.api.nvidia.com/v1",
        "documented_rpm": 40,
        # Note: NVIDIA retired openai/gpt-oss-120b (HTTP 410 on 2026-09-03);
        # verified active models on build.nvidia.com include nvidia/nemotron-3.5-lightning-30b-a3b and qwen/qwen4-35b-a3b.
        "default_model": "nvidia/nemotron-3.5-lightning-30b-a3b",
        "wire_model_map": {},
        "eol_models": {"openai/gpt-oss-120b"},
    },
    "groq": {
        "base_url": "https://api.groq.com/openai/v1",
        "documented_rpm": 30,
        "default_model": "openai/gpt-oss-120b",
        "wire_model_map": {"openai/gpt-oss-120b": "openai/gpt-oss-120b"},
        "eol_models": set(),
    },
    "cerebras": {
        "base_url": "https://api.cerebras.ai/v1",
        "documented_rpm": 30,
        "default_model": "openai/gpt-oss-120b",
        "wire_model_map": {"openai/gpt-oss-120b": "gpt-oss-120b"},
        "eol_models": set(),
    },
}


class ProviderRateLimitError(RuntimeError):
    """Raised when a provider returns HTTP 429."""


class ProviderServerError(RuntimeError):
    """Raised when a provider returns HTTP 5xx or times out."""


@dataclass
class ProviderConfig:
    name: str
    base_url: str
    api_key: str
    documented_rpm: int
    effective_rpm: int
    default_model: str
    wire_model_map: dict[str, str] = field(default_factory=dict)

    @property
    def configured(self) -> bool:
        return bool(self.api_key.strip())

    def to_wire_model(self, model_id: str) -> str:
        return self.wire_model_map.get(model_id, model_id)


class PriorityTokenBucket:
    """Per-provider token-bucket RPM limiter with interactive-first priority queue."""

    def __init__(self, rpm: int, clock: Callable[[], float] = time.monotonic) -> None:
        self.rpm = max(1, int(rpm))
        self.capacity = float(self.rpm)
        self.refill_per_sec = self.capacity / 60.0
        self._clock = clock
        self._tokens = self.capacity
        self._last_refill = clock()
        self._recent_ts: deque[float] = deque()
        self._waiters: list[tuple[int, int, asyncio.Future[None]]] = []
        self._seq = itertools.count()
        self._lock = asyncio.Lock()

    def _refill(self) -> None:
        now = self._clock()
        elapsed = max(0.0, now - self._last_refill)
        self._tokens = min(self.capacity, self._tokens + elapsed * self.refill_per_sec)
        self._last_refill = now
        cutoff = now - 60.0
        while self._recent_ts and self._recent_ts[0] < cutoff:
            self._recent_ts.popleft()

    @property
    def current_rpm(self) -> int:
        self._refill()
        return len(self._recent_ts)

    async def acquire(self, lane: LaneName = "interactive", timeout_s: float = 15.0) -> bool:
        """Acquire 1 request token respecting lane priority (interactive preempts docket/bench)."""
        prio = LANE_PRIORITY.get(lane, 10)
        deadline = self._clock() + timeout_s

        while True:
            async with self._lock:
                self._refill()
                # Grant immediately if token available and no higher-priority waiter is ahead
                higher_waiting = any(w[0] < prio and not w[2].done() for w in self._waiters)
                if self._tokens >= 1.0 and not higher_waiting:
                    self._tokens -= 1.0
                    self._recent_ts.append(self._clock())
                    return True
                wait_for = max(0.02, (1.0 - self._tokens) / self.refill_per_sec) if self._tokens < 1.0 else 0.05
                remaining = deadline - self._clock()
                if remaining <= 0:
                    return False
                fut: asyncio.Future[None] = asyncio.get_running_loop().create_future()
                entry = (prio, next(self._seq), fut)
                self._waiters.append(entry)
                self._waiters.sort(key=lambda x: (x[0], x[1]))

            try:
                await asyncio.sleep(min(wait_for, remaining))
            finally:
                async with self._lock:
                    if not fut.done():
                        fut.set_result(None)
                    self._waiters = [w for w in self._waiters if w[2] is not fut]


class ProviderEventStore:
    """SQLite WAL ledger for provider requests, cooldowns, and failovers (zero secrets)."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path) if db_path else None
        if self.db_path is not None:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            self._migrate()

    def _connect(self) -> sqlite3.Connection:
        assert self.db_path is not None
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        return conn

    def _migrate(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS provider_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    provider TEXT NOT NULL,
                    event_kind TEXT NOT NULL,
                    lane TEXT NOT NULL DEFAULT 'interactive',
                    model_id TEXT NOT NULL DEFAULT '',
                    status_code INTEGER,
                    latency_ms INTEGER NOT NULL DEFAULT 0,
                    detail TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_provider_events_ts ON provider_events(provider, created_at DESC);
                """
            )

    def record(
        self,
        *,
        provider: str,
        event_kind: str,
        lane: str = "interactive",
        model_id: str = "",
        status_code: int | None = None,
        latency_ms: int = 0,
        detail: str = "",
    ) -> None:
        if self.db_path is None:
            return
        ts = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO provider_events (provider, event_kind, lane, model_id, status_code, latency_ms, detail, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (provider, event_kind, lane, model_id, status_code, int(latency_ms), detail[:300], ts),
            )

    def get_counts(self, provider: str) -> dict[str, int]:
        if self.db_path is None:
            return {"requests_ok": 0, "requests_429": 0, "requests_5xx": 0, "failover_count": 0}
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT event_kind, COUNT(*) AS c FROM provider_events WHERE provider = ? GROUP BY event_kind",
                (provider,),
            ).fetchall()
        counts = {str(r["event_kind"]): int(r["c"]) for r in rows}
        return {
            "requests_ok": counts.get("ok", 0),
            "requests_429": counts.get("http_429", 0),
            "requests_5xx": counts.get("http_5xx", 0),
            "failover_count": counts.get("failover_from", 0),
        }


class ProviderRouter:
    """Multi-provider router managing NVIDIA, Groq, and Cerebras with 90% RPM buckets & cooldowns."""

    def __init__(
        self,
        settings: Settings | None = None,
        *,
        db_path: str | Path | None = None,
        clock: Callable[[], float] = time.monotonic,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self._clock = clock
        self._transport = transport
        self.event_store = ProviderEventStore(db_path)

        # Resolve single key per provider strictly from env/settings (never duplicate keys)
        groq_key = self.settings.groq_api_key.strip()
        if not groq_key and self.settings.openrouter_api_key.strip() and "groq.com" in self.settings.llm_base_url.lower():
            groq_key = self.settings.openrouter_api_key.strip()

        self.providers: dict[str, ProviderConfig] = {
            "nvidia": ProviderConfig(
                name="nvidia",
                base_url=PROVIDER_SPECS["nvidia"]["base_url"],
                api_key=self.settings.nvidia_api_key.strip(),
                documented_rpm=PROVIDER_SPECS["nvidia"]["documented_rpm"],
                effective_rpm=max(1, int(self.settings.zetex_nvidia_rpm)),
                default_model=PROVIDER_SPECS["nvidia"]["default_model"],
                wire_model_map=dict(PROVIDER_SPECS["nvidia"]["wire_model_map"]),
            ),
            "groq": ProviderConfig(
                name="groq",
                base_url=PROVIDER_SPECS["groq"]["base_url"],
                api_key=groq_key,
                documented_rpm=PROVIDER_SPECS["groq"]["documented_rpm"],
                effective_rpm=max(1, int(self.settings.zetex_groq_rpm)),
                default_model=PROVIDER_SPECS["groq"]["default_model"],
                wire_model_map=dict(PROVIDER_SPECS["groq"]["wire_model_map"]),
            ),
            "cerebras": ProviderConfig(
                name="cerebras",
                base_url=PROVIDER_SPECS["cerebras"]["base_url"],
                api_key=self.settings.cerebras_api_key.strip(),
                documented_rpm=PROVIDER_SPECS["cerebras"]["documented_rpm"],
                effective_rpm=max(1, int(self.settings.zetex_cerebras_rpm)),
                default_model=PROVIDER_SPECS["cerebras"]["default_model"],
                wire_model_map=dict(PROVIDER_SPECS["cerebras"]["wire_model_map"]),
            ),
        }

        # Optional legacy openrouter fallback ONLY if configured with non-groq OpenRouter base URL
        if (
            self.settings.openrouter_api_key.strip()
            and "openrouter.ai" in self.settings.llm_base_url.lower()
        ):
            self.providers["openrouter"] = ProviderConfig(
                name="openrouter",
                base_url=self.settings.llm_base_url.rstrip("/"),
                api_key=self.settings.openrouter_api_key.strip(),
                documented_rpm=20,
                effective_rpm=18,
                default_model=self.settings.llm_primary_model,
            )

        self.limiters: dict[str, PriorityTokenBucket] = {
            name: PriorityTokenBucket(cfg.effective_rpm, clock=clock)
            for name, cfg in self.providers.items()
        }
        self._cooldown_until: dict[str, float] = {name: 0.0 for name in self.providers}
        self._cooldown_reason: dict[str, str] = {name: "" for name in self.providers}
        self._mem_counts: dict[str, dict[str, int]] = {
            name: {"requests_ok": 0, "requests_429": 0, "requests_5xx": 0, "failover_count": 0}
            for name in self.providers
        }

    def lane_order(self, lane: LaneName, pinned_provider: str | None = None) -> list[str]:
        if pinned_provider:
            p = pinned_provider.strip().lower()
            if p not in self.providers:
                raise ValueError(f"Unknown provider '{pinned_provider}'. Valid: {sorted(self.providers)}")
            return [p]
        if lane == "interactive":
            order = ["nvidia", "groq", "cerebras"]
        else:
            # docket and bench prefer Groq/Cerebras first to leave NVIDIA headroom for interactive
            order = ["groq", "cerebras", "nvidia"]
        if "openrouter" in self.providers:
            order.append("openrouter")
        return [p for p in order if p in self.providers]

    def is_cooling_down(self, provider: str) -> bool:
        return self._clock() < self._cooldown_until.get(provider, 0.0)

    def cooldown_remaining_s(self, provider: str) -> float:
        return round(max(0.0, self._cooldown_until.get(provider, 0.0) - self._clock()), 1)

    def trigger_cooldown(self, provider: str, *, reason: str, duration_s: float) -> None:
        self._cooldown_until[provider] = self._clock() + max(1.0, duration_s)
        self._cooldown_reason[provider] = reason

    def _record_event(
        self,
        *,
        provider: str,
        event_kind: str,
        lane: str,
        model_id: str,
        status_code: int | None = None,
        latency_ms: int = 0,
        detail: str = "",
    ) -> None:
        mc = self._mem_counts.setdefault(
            provider, {"requests_ok": 0, "requests_429": 0, "requests_5xx": 0, "failover_count": 0}
        )
        if event_kind == "ok":
            mc["requests_ok"] += 1
        elif event_kind == "http_429":
            mc["requests_429"] += 1
        elif event_kind == "http_5xx":
            mc["requests_5xx"] += 1
        elif event_kind == "failover_from":
            mc["failover_count"] += 1
        self.event_store.record(
            provider=provider,
            event_kind=event_kind,
            lane=lane,
            model_id=model_id,
            status_code=status_code,
            latency_ms=latency_ms,
            detail=detail,
        )

    def get_status(self) -> dict[str, Any]:
        """Return safe per-provider status computed strictly from records (zero API keys)."""
        out: list[dict[str, Any]] = []
        total_failovers = 0
        for name in ("nvidia", "groq", "cerebras"):
            cfg = self.providers[name]
            db_counts = self.event_store.get_counts(name)
            mem_counts = self._mem_counts.get(name, {})
            # Prefer persisted SQLite counts when backed by DB, else in-memory counts
            counts = db_counts if self.event_store.db_path is not None else mem_counts
            cooling = self.is_cooling_down(name)
            state = "unconfigured" if not cfg.configured else ("cooling_down" if cooling else "ok")
            failovers = int(counts.get("failover_count", 0))
            total_failovers += failovers
            out.append(
                {
                    "provider": name,
                    "state": state,
                    "configured": cfg.configured,
                    "default_model": cfg.default_model,
                    "documented_rpm": cfg.documented_rpm,
                    "effective_rpm": cfg.effective_rpm,
                    "current_rpm": self.limiters[name].current_rpm,
                    "cooldown_remaining_s": self.cooldown_remaining_s(name) if cooling else 0.0,
                    "cooldown_reason": self._cooldown_reason.get(name, "") if cooling else "",
                    "failover_count": failovers,
                    "requests_ok": int(counts.get("requests_ok", 0)),
                    "requests_429": int(counts.get("requests_429", 0)),
                    "requests_5xx": int(counts.get("requests_5xx", 0)),
                }
            )
        return {
            "providers": out,
            "total_failovers": total_failovers,
            "priority_lanes": {
                "interactive": self.lane_order("interactive"),
                "docket": self.lane_order("docket"),
                "bench": self.lane_order("bench"),
            },
            "cooldown_policy": {
                "http_429_s": self.settings.zetex_cooldown_429_s,
                "http_5xx_or_timeout_s": self.settings.zetex_cooldown_5xx_s,
            },
        }

    async def chat_completion(
        self,
        *,
        messages: list[dict[str, str]],
        model_id: str | None = None,
        temperature: float = 0.1,
        max_tokens: int = 2048,
        timeout_s: float = 25.0,
        lane: LaneName = "interactive",
        pinned_provider: str | None = None,
        telemetry: Any | None = None,
        run_id: str | None = None,
    ) -> tuple[dict[str, Any], str, str, int]:
        """Execute chat completion across eligible providers with cooldown + failover spans.

        Returns (response_json, provider_used, canonical_model_id, latency_ms).
        """
        candidates = self.lane_order(lane, pinned_provider=pinned_provider)
        configured_candidates = [p for p in candidates if self.providers[p].configured]
        if not configured_candidates:
            raise RuntimeError(
                f"No configured API key for providers {candidates}. Set NVIDIA_API_KEY, GROQ_API_KEY, or CEREBRAS_API_KEY."
            )

        errors: list[str] = []
        client_kwargs: dict[str, Any] = {"timeout": timeout_s}
        if self._transport is not None:
            client_kwargs["transport"] = self._transport

        async with httpx.AsyncClient(**client_kwargs) as client:
            for idx, prov_name in enumerate(configured_candidates):
                cfg = self.providers[prov_name]
                if self.is_cooling_down(prov_name):
                    rem = self.cooldown_remaining_s(prov_name)
                    errors.append(f"{prov_name}: cooling down ({rem}s remaining)")
                    continue

                acquired = await self.limiters[prov_name].acquire(lane=lane, timeout_s=min(10.0, timeout_s))
                if not acquired:
                    errors.append(f"{prov_name}: local RPM bucket saturated ({cfg.effective_rpm} RPM)")
                    continue

                canonical_model = (model_id or cfg.default_model).strip()
                # On interactive/docket non-pinned lanes, if a provider retired the requested model (e.g. NVIDIA EOL),
                # use that provider's verified active default model and tag the exact model returned (never in pinned bench runs).
                eol_set = PROVIDER_SPECS.get(prov_name, {}).get("eol_models", set())
                if canonical_model in eol_set and pinned_provider is None and lane != "bench":
                    canonical_model = cfg.default_model
                wire_model = cfg.to_wire_model(canonical_model)
                headers = {
                    "Authorization": f"Bearer {cfg.api_key}",
                    "Content-Type": "application/json",
                }
                if prov_name == "openrouter":
                    headers["HTTP-Referer"] = "https://usezetex.cv"
                    headers["X-Title"] = "Zetex Verification Court"

                payload: dict[str, Any] = {
                    "model": wire_model,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "messages": messages,
                }
                if prov_name == "openrouter":
                    payload["reasoning"] = {"enabled": False}
                elif prov_name == "nvidia":
                    payload["chat_template_kwargs"] = {"enable_thinking": False}

                url = f"{cfg.base_url.rstrip('/')}/chat/completions"
                started = self._clock()
                try:
                    resp = await client.post(url, headers=headers, json=payload)
                    latency_ms = int((self._clock() - started) * 1000)

                    if resp.status_code == 429:
                        cd = float(self.settings.zetex_cooldown_429_s)
                        self.trigger_cooldown(prov_name, reason="HTTP 429", duration_s=cd)
                        self._record_event(
                            provider=prov_name,
                            event_kind="http_429",
                            lane=lane,
                            model_id=canonical_model,
                            status_code=429,
                            latency_ms=latency_ms,
                            detail="HTTP 429 rate limited",
                        )
                        next_prov = configured_candidates[idx + 1] if idx + 1 < len(configured_candidates) else None
                        if next_prov:
                            self._emit_failover(
                                from_prov=prov_name,
                                to_prov=next_prov,
                                reason="HTTP 429",
                                cooldown_s=cd,
                                lane=lane,
                                model_id=canonical_model,
                                telemetry=telemetry,
                                run_id=run_id,
                            )
                        errors.append(f"{prov_name}: HTTP 429 (cooled down {cd:.0f}s)")
                        continue

                    if resp.status_code >= 500:
                        cd = float(self.settings.zetex_cooldown_5xx_s)
                        self.trigger_cooldown(prov_name, reason=f"HTTP {resp.status_code}", duration_s=cd)
                        self._record_event(
                            provider=prov_name,
                            event_kind="http_5xx",
                            lane=lane,
                            model_id=canonical_model,
                            status_code=resp.status_code,
                            latency_ms=latency_ms,
                            detail=f"HTTP {resp.status_code}",
                        )
                        next_prov = configured_candidates[idx + 1] if idx + 1 < len(configured_candidates) else None
                        if next_prov:
                            self._emit_failover(
                                from_prov=prov_name,
                                to_prov=next_prov,
                                reason=f"HTTP {resp.status_code}",
                                cooldown_s=cd,
                                lane=lane,
                                model_id=canonical_model,
                                telemetry=telemetry,
                                run_id=run_id,
                            )
                        errors.append(f"{prov_name}: HTTP {resp.status_code} (cooled down {cd:.0f}s)")
                        continue

                    if resp.status_code >= 400:
                        errors.append(f"{prov_name}: HTTP {resp.status_code}: {resp.text[:160]}")
                        continue

                    body = resp.json()
                    self._record_event(
                        provider=prov_name,
                        event_kind="ok",
                        lane=lane,
                        model_id=canonical_model,
                        status_code=resp.status_code,
                        latency_ms=latency_ms,
                    )
                    returned_model = canonical_model if wire_model != canonical_model else (body.get("model") or canonical_model)
                    return body, prov_name, str(returned_model), latency_ms

                except (httpx.TimeoutException, httpx.TransportError) as exc:
                    latency_ms = int((self._clock() - started) * 1000)
                    cd = float(self.settings.zetex_cooldown_5xx_s)
                    self.trigger_cooldown(prov_name, reason=type(exc).__name__, duration_s=cd)
                    self._record_event(
                        provider=prov_name,
                        event_kind="http_5xx",
                        lane=lane,
                        model_id=canonical_model,
                        status_code=None,
                        latency_ms=latency_ms,
                        detail=type(exc).__name__,
                    )
                    next_prov = configured_candidates[idx + 1] if idx + 1 < len(configured_candidates) else None
                    if next_prov:
                        self._emit_failover(
                            from_prov=prov_name,
                            to_prov=next_prov,
                            reason=type(exc).__name__,
                            cooldown_s=cd,
                            lane=lane,
                            model_id=canonical_model,
                            telemetry=telemetry,
                            run_id=run_id,
                        )
                    errors.append(f"{prov_name}: {type(exc).__name__} (cooled down {cd:.0f}s)")
                    continue

        raise RuntimeError("All eligible LLM providers failed:\n" + "\n".join(errors))

    def _emit_failover(
        self,
        *,
        from_prov: str,
        to_prov: str,
        reason: str,
        cooldown_s: float,
        lane: str,
        model_id: str,
        telemetry: Any | None,
        run_id: str | None,
    ) -> None:
        self._record_event(
            provider=from_prov,
            event_kind="failover_from",
            lane=lane,
            model_id=model_id,
            detail=f"{from_prov} -> {to_prov} ({reason}, cooldown={cooldown_s:.0f}s)",
        )
        if telemetry is not None and run_id:
            try:
                with telemetry.span(
                    run_id,
                    "llm.provider_failover",
                    {
                        "zetex.provider.from": from_prov,
                        "zetex.provider.to": to_prov,
                        "zetex.failover.reason": reason,
                        "zetex.cooldown_s": cooldown_s,
                        "zetex.lane": lane,
                    },
                ):
                    pass
            except Exception:
                pass
