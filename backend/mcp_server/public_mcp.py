"""Runnable stdio MCP 2.x server for Zetex.

Allows coding agents (Claude Code, Cursor, Windsurf, etc.) to put pull requests
on trial directly through Zetex's offline adversarial verification court.

Usage:
    zetex-mcp
    # or: python -m mcp_server.public_mcp
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from typing import Any

from mcp.server.mcpserver import MCPServer


def _api_base() -> str:
    return os.environ.get("ZETEX_API_URL", "https://usezetex.cv").rstrip("/")


def _http_json(
    url: str,
    *,
    method: str = "GET",
    body: dict[str, Any] | None = None,
    attempts: int = 3,
    backoff_s: float = 1.5,
) -> Any:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    token = os.environ.get("ZETEX_API_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"

    last_exc: Exception | None = None
    for i in range(attempts):
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code in (429, 502, 503, 504) and i < attempts - 1:
                time.sleep(backoff_s * (i + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError) as exc:
            last_exc = exc
            if i < attempts - 1:
                time.sleep(backoff_s * (i + 1))
                continue
            raise
    if last_exc:
        raise last_exc
    raise RuntimeError("Unexpected HTTP retry termination")


def _safe_call(fn: Any) -> str:
    try:
        return json.dumps(fn(), indent=2)
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:300]
        return json.dumps({"error": f"HTTP {exc.code}", "detail": detail}, indent=2)
    except Exception as exc:
        return json.dumps({"error": type(exc).__name__, "detail": str(exc)}, indent=2)


def build_public_mcp_server() -> MCPServer:
    """Construct the official MCP 2.x server exposing Zetex verification tools."""
    mcp = MCPServer("zetex-verification-court")

    @mcp.tool()
    def list_sample_prs() -> str:
        """List Zetex's 4 pre-warmed sample PR scenarios."""
        return _safe_call(lambda: _http_json(f"{_api_base()}/api/presets"))

    @mcp.tool()
    def audit_pr(pr_url_or_preset: str, use_cache: bool = False) -> str:
        """Queue an ASYNC Zetex adversarial verification audit for a public Python GitHub PR URL or preset ID.

        This call is fire-and-forget: it immediately returns an `audit_id`.
        Poll `get_audit(audit_id)` until `phase` is `VERDICT`, `COMPLETED`, `FAILED`, `ERROR`, or `UNSUPPORTED_ENV`.
        Note: `PROVEN` is only returned when every required verification stage completed cleanly;
        degraded/rate-limited runs return `INCONCLUSIVE`.

        Examples:
            - pr_url_or_preset="https://github.com/pallets/itsdangerous/pull/442"
            - pr_url_or_preset="01_date_hardcode", use_cache=True
        """
        target = pr_url_or_preset.strip()
        if target.startswith("http://") or target.startswith("https://"):
            payload = {"mode": "github_pr", "pr_url": target, "use_cache": use_cache}
        else:
            payload = {"mode": "preset", "preset_id": target, "use_cache": use_cache}

        def _run() -> dict[str, Any]:
            created = _http_json(f"{_api_base()}/api/audits", method="POST", body=payload)
            audit_id = created.get("audit_id")
            return {
                "audit_id": audit_id,
                "async": True,
                "next_step": f"Poll get_audit('{audit_id}') until phase is COMPLETED or UNSUPPORTED_ENV.",
                "status_url": f"{_api_base()}/api/audits/{audit_id}",
                "bundle_url": f"{_api_base()}/api/audits/{audit_id}/bundle",
                "console_url": f"{_api_base()}/console",
            }

        return _safe_call(_run)

    @mcp.tool()
    def get_audit(audit_id: str) -> str:
        """Fetch the current phase, verdict, AST findings, counterexample output, and OTel spans for an audit run."""
        return _safe_call(lambda: _http_json(f"{_api_base()}/api/audits/{audit_id.strip()}"))

    @mcp.tool()
    def get_cheat_bench(include_cases: bool = False) -> str:
        """Return Zetex's latest empirical 30-case Cheat Bench evaluation artifact.

        Set `include_cases=True` to inspect all 30 individual cases including misses.
        """
        def _run() -> Any:
            bench = _http_json(f"{_api_base()}/api/bench/latest")
            return bench if include_cases else (bench.get("summary") or bench)

        return _safe_call(_run)

    return mcp


def main() -> None:
    mcp = build_public_mcp_server()
    mcp.run(transport="stdio")


if __name__ == "__main__":
    main()
