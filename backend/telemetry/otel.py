from __future__ import annotations

import asyncio
from collections import defaultdict
from contextlib import contextmanager
from typing import Any, Iterator, Sequence

from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor, SpanExporter, SpanExportResult
from opentelemetry.trace import StatusCode, Tracer

from app.db import Database


class SSEBroker:
    """Fan-out in-memory pub/sub broker pushing live run & OTel span events to SSE clients."""

    def __init__(self) -> None:
        self._subscribers: dict[str, list[asyncio.Queue[dict[str, Any]]]] = defaultdict(list)
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self, run_id: str) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=256)
        self._subscribers[run_id].append(q)
        return q

    def unsubscribe(self, run_id: str, q: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._subscribers.get(run_id)
        if subs and q in subs:
            subs.remove(q)
        if subs == []:
            self._subscribers.pop(run_id, None)

    def publish(self, run_id: str, event_type: str, data: dict[str, Any]) -> None:
        subs = list(self._subscribers.get(run_id, []))
        if not subs:
            return
        msg = {"event": event_type, "data": data}
        for q in subs:
            try:
                if self._loop and self._loop.is_running():
                    self._loop.call_soon_threadsafe(self._safe_put, q, msg)
                else:
                    self._safe_put(q, msg)
            except RuntimeError:
                pass

    @staticmethod
    def _safe_put(q: asyncio.Queue[dict[str, Any]], msg: dict[str, Any]) -> None:
        try:
            q.put_nowait(msg)
        except asyncio.QueueFull:
            pass


class SQLiteAndSSESpanExporter(SpanExporter):
    """Exports OpenTelemetry spans into SQLite WAL and streams them live to SSE subscribers."""

    def __init__(self, db: Database, broker: SSEBroker) -> None:
        self.db = db
        self.broker = broker

    def export(self, spans: Sequence[ReadableSpan]) -> SpanExportResult:
        for span in spans:
            attrs = dict(span.attributes or {})
            run_id = str(attrs.get("zetex.run_id") or "")
            if not run_id:
                continue

            span_ctx = span.get_span_context()
            span_id = format(span_ctx.span_id, "016x")
            parent_span_id = (
                format(span.parent.span_id, "016x") if span.parent is not None else None
            )
            start_ms = int((span.start_time or 0) / 1_000_000)
            end_ms = int((span.end_time or span.start_time or 0) / 1_000_000)
            duration_ms = max(0, end_ms - start_ms)
            status = "error" if span.status.status_code == StatusCode.ERROR else "ok"

            clean_attrs = {k: _json_safe(v) for k, v in attrs.items()}
            events = [
                {
                    "name": ev.name,
                    "timestamp_ms": int((ev.timestamp or 0) / 1_000_000),
                    "attributes": {k: _json_safe(v) for k, v in (ev.attributes or {}).items()},
                }
                for ev in span.events
            ]

            self.db.add_span(
                run_id=run_id,
                span_id=span_id,
                parent_span_id=parent_span_id,
                name=span.name,
                status=status,
                start_ms=start_ms,
                duration_ms=duration_ms,
                attributes=clean_attrs,
                events=events,
            )
            self.broker.publish(
                run_id,
                "span",
                {
                    "span_id": span_id,
                    "parent_span_id": parent_span_id,
                    "name": span.name,
                    "status": status,
                    "start_ms": start_ms,
                    "duration_ms": duration_ms,
                    "attributes": clean_attrs,
                    "events": events,
                },
            )
        return SpanExportResult.SUCCESS

    def shutdown(self) -> None:
        return None


def _json_safe(value: Any) -> Any:
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    return str(value)


class TelemetryRuntime:
    """Owns the OpenTelemetry TracerProvider bound to a Database + SSEBroker."""

    def __init__(self, db: Database, broker: SSEBroker) -> None:
        self.db = db
        self.broker = broker
        resource = Resource.create({"service.name": "zetex-verification-court"})
        self.provider = TracerProvider(resource=resource)
        self.exporter = SQLiteAndSSESpanExporter(db, broker)
        self.provider.add_span_processor(SimpleSpanProcessor(self.exporter))
        self.tracer: Tracer = self.provider.get_tracer("zetex")

    @contextmanager
    def span(
        self,
        run_id: str,
        name: str,
        attributes: dict[str, Any] | None = None,
    ) -> Iterator[Any]:
        merged = {"zetex.run_id": run_id}
        if attributes:
            merged.update(attributes)
        with self.tracer.start_as_current_span(name, attributes=merged) as sp:
            yield sp
