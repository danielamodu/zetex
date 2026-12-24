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
import urllib.request
from typing import Any

from mcp.server.mcpserver import MCPServer


def _api_base() -> str:
    return os.environ.get("ZETEX_API_URL", "https://usezetex.cv").rstrip("/")


def _http_json(url: str, *, method: str = "GET", body: dict[str, Any] | None = None) -> Any:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def build_public_mcp_server() -> MCPServer:
    """Construct the official MCP 2.x server exposing Zetex verification tools."""
    mcp = MCPServer("zetex-verification-court")

    @mcp.tool()
    def list_sample_prs() -> str:
        """List Zetex's 4 pre-warmed sample PR scenarios."""
        presets = _http_json(f"{_api_base()}/api/presets")
        return json.dumps(presets, indent=2)

    @mcp.tool()
    def audit_pr(pr_url_or_preset: str, use_cache: bool = False) -> str:
        """Queue a Zetex adversarial verification audit for a public Python GitHub PR URL or preset ID.

        Examples:
            - pr_url_or_preset="https://github.com/pallets/itsdangerous/pull/442"
            - pr_url_or_preset="01_date_hardcode", use_cache=True
        """
        target = pr_url_or_preset.strip()
        if target.startswith("http://") or target.startswith("https://"):
            payload = {"mode": "github_pr", "pr_url": target, "use_cache": use_cache}
        else:
            payload = {"mode": "preset", "preset_id": target, "use_cache": use_cache}
        created = _http_json(f"{_api_base()}/api/audits", method="POST", body=payload)
        audit_id = created.get("audit_id")
        return json.dumps(
            {
                "audit_id": audit_id,
                "status_url": f"{_api_base()}/api/audits/{audit_id}",
                "bundle_url": f"{_api_base()}/api/audits/{audit_id}/bundle",
                "console_url": f"{_api_base()}/console",
            },
            indent=2,
        )

    @mcp.tool()
    def get_audit(audit_id: str) -> str:
        """Fetch the verdict, AST findings, counterexample output, and OTel spans for an audit run."""
        full = _http_json(f"{_api_base()}/api/audits/{audit_id.strip()}")
        return json.dumps(full, indent=2)

    @mcp.tool()
    def get_cheat_bench() -> str:
        """Return Zetex's latest empirical 30-case Cheat Bench evaluation artifact."""
        bench = _http_json(f"{_api_base()}/api/bench/latest")
        return json.dumps(bench.get("summary") or bench, indent=2)

    return mcp


def main() -> None:
    mcp = build_public_mcp_server()
    mcp.run(transport="stdio")


if __name__ == "__main__":
    main()
