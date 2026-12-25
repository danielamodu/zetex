#!/usr/bin/env python3
"""Zero-dependency runner for the Zetex composite GitHub Action."""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

TERMINAL_PHASES = {"VERDICT", "COMPLETED", "FAILED", "ERROR", "UNSUPPORTED_ENV"}


def resolve_pr_url(explicit_url: str, event_path: str | None) -> str:
    if explicit_url.strip():
        return explicit_url.strip()
    if event_path and Path(event_path).is_file():
        try:
            payload = json.loads(Path(event_path).read_text(encoding="utf-8"))
            pr = payload.get("pull_request") or {}
            html_url = str(pr.get("html_url") or "").strip()
            if html_url:
                return html_url
        except (OSError, json.JSONDecodeError):
            pass
    raise ValueError("No pr_url provided and pull_request.html_url not found in GITHUB_EVENT_PATH.")


def format_step_summary(audit_id: str, api_url: str, full: dict[str, Any]) -> str:
    result = full.get("result") or {}
    verdict = str(result.get("verdict") or full.get("verdict") or full.get("phase") or "UNKNOWN")
    headline = str(result.get("headline") or full.get("summary") or "No summary returned.")
    bundle_url = f"{api_url.rstrip('/')}/api/audits/{audit_id}/bundle"
    findings = result.get("deterministic_findings") or []
    adv = result.get("adversary") or {}

    incomplete_reasons = result.get("incomplete_reasons") or []
    icon = (
        "✅"
        if verdict == "PROVEN"
        else "❌"
        if verdict == "REJECTED_WITH_EVIDENCE"
        else "⚠️"
    )
    lines = [
        f"## {icon} Zetex Verification Verdict: `{verdict}`",
        "",
        f"> {headline}",
        "",
        "| Field | Value |",
        "| --- | --- |",
        f"| **Audit ID** | `{audit_id}` |",
        f"| **Author CI** | `{'GREEN' if result.get('ci_author_tests_passed') else 'RED / N/A'}` |",
        f"| **Sandbox** | `{result.get('sandbox_driver', 'bwrap')}` (offline: `{result.get('network_isolated', True)}`) |",
        f"| **Proof Bundle** | [Download SHA-256 Bundle]({bundle_url}) |",
        "",
    ]

    if incomplete_reasons:
        lines.append("### Incomplete Verification Stages")
        for r in incomplete_reasons:
            lines.append(f"- {r}")
        lines.append("")

    if findings:
        lines.append(f"### Deterministic AST Findings ({len(findings)})")
        for f in findings[:10]:
            lines.append(
                f"- **`{f.get('rule_id')}`** (`{f.get('file')}:{f.get('line')}`) — {f.get('message')}"
            )
        lines.append("")

    if (adv.get("counterexample_found") or adv.get("broke_patch")) and adv.get("stdout"):
        snippet = "\n".join(str(adv["stdout"]).splitlines()[-25:])
        lines.extend(
            [
                "### Blind Adversary Failure Excerpt",
                "```text",
                snippet,
                "```",
                "",
            ]
        )

    return "\n".join(lines)


def _http_json(
    url: str,
    *,
    method: str = "GET",
    body: dict[str, Any] | None = None,
    attempts: int = 3,
    backoff_s: float = 1.5,
) -> dict[str, Any]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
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


def _write_output(path: str | None, key: str, value: str) -> None:
    if not path:
        return
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(f"{key}={value}\n")


def _write_summary(path: str | None, markdown: str) -> None:
    if not path:
        return
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(markdown + "\n")


def main() -> int:
    api_url = os.environ.get("INPUT_API_URL", "https://usezetex.cv").rstrip("/")
    fail_on_reject = os.environ.get("INPUT_FAIL_ON_REJECT", "true").lower() in ("true", "1", "yes")
    use_cache = os.environ.get("INPUT_USE_CACHE", "false").lower() in ("true", "1", "yes")
    timeout_s = int(os.environ.get("INPUT_TIMEOUT_SECONDS", "180"))
    poll_interval_s = max(1.0, float(os.environ.get("INPUT_POLL_INTERVAL_SECONDS", "3")))

    pr_url = resolve_pr_url(
        os.environ.get("INPUT_PR_URL", ""),
        os.environ.get("GITHUB_EVENT_PATH"),
    )

    try:
        created = _http_json(
            f"{api_url}/api/audits",
            method="POST",
            body={"mode": "github_pr", "pr_url": pr_url, "use_cache": use_cache},
        )
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:300]
        print(f"::error::Zetex API returned HTTP {exc.code}: {detail}", file=sys.stderr)
        return 1

    audit_id = str(created["audit_id"])
    bundle_url = f"{api_url}/api/audits/{audit_id}/bundle"
    print(f"Zetex audit queued: {audit_id} ({pr_url})")

    deadline = time.monotonic() + timeout_s
    full: dict[str, Any] = {}
    while time.monotonic() < deadline:
        full = _http_json(f"{api_url}/api/audits/{audit_id}")
        phase = str(full.get("phase") or "")
        if phase in TERMINAL_PHASES or full.get("result"):
            break
        time.sleep(poll_interval_s)
    else:
        print(f"::error::Timed out waiting for Zetex audit {audit_id} after {timeout_s}s", file=sys.stderr)
        return 1

    result = full.get("result") or {}
    verdict = str(result.get("verdict") or full.get("verdict") or full.get("phase") or "UNKNOWN")

    summary_md = format_step_summary(audit_id, api_url, full)
    print(summary_md)

    gh_out = os.environ.get("GITHUB_OUTPUT")
    _write_output(gh_out, "audit_id", audit_id)
    _write_output(gh_out, "verdict", verdict)
    _write_output(gh_out, "bundle_url", bundle_url)
    _write_summary(os.environ.get("GITHUB_STEP_SUMMARY"), summary_md)

    if fail_on_reject and verdict == "REJECTED_WITH_EVIDENCE":
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
