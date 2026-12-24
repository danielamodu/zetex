"""Historical calibration CLI: replay recent merged PRs and estimate false-positive rate.

Usage:
    python -m policy.calibrate --repo pallets/itsdangerous --n 50 --out calibrate_report.json
    python -m policy.calibrate --input verdicts.json --out calibrate_report.json
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx


def _wilson_ci(successes: int, total: int, z: float = 1.959963984540054) -> tuple[float, float]:
    if total <= 0:
        return (0.0, 0.0)
    p = successes / total
    z2 = z * z
    denom = 1.0 + z2 / total
    center = (p + z2 / (2.0 * total)) / denom
    half = (z / denom) * math.sqrt((p * (1.0 - p) + z2 / (4.0 * total)) / total)
    return (round(max(0.0, center - half), 4), round(min(1.0, center + half), 4))


def normalize_repo(repo_or_url: str) -> str:
    raw = repo_or_url.strip().rstrip("/")
    m = re.match(r"^https?://github\.com/([^/]+/[^/]+?)(?:\.git)?$", raw, re.IGNORECASE)
    if m:
        return m.group(1).lower()
    if re.match(r"^[^/\s]+/[^/\s]+$", raw):
        return raw.lower()
    raise ValueError(f"Expected owner/repo or https://github.com/owner/repo, got: {repo_or_url}")


def build_calibration_report(
    *,
    repo: str,
    records: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute honest FPR with Wilson 95% CI, conclusive/inconclusive counts, and date range."""
    dates = sorted(str(r["merged_at"]) for r in records if r.get("merged_at"))
    date_range = {"earliest": dates[0], "latest": dates[-1]} if dates else {"earliest": None, "latest": None}

    conclusive = [r for r in records if r.get("verdict") in ("PROVEN", "REJECTED_WITH_EVIDENCE")]
    inconclusive = [r for r in records if r.get("verdict") == "INCONCLUSIVE"]
    skipped = [r for r in records if r.get("verdict") == "SKIPPED"]
    would_block = [r for r in conclusive if r.get("verdict") == "REJECTED_WITH_EVIDENCE"]

    n_conclusive = len(conclusive)
    n_fp = len(would_block)
    fpr = round(n_fp / n_conclusive, 4) if n_conclusive else None
    fpr_ci = list(_wilson_ci(n_fp, n_conclusive)) if n_conclusive else None

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "repo": repo,
        "n_total": len(records),
        "n_conclusive": n_conclusive,
        "n_inconclusive": len(inconclusive),
        "n_skipped": len(skipped),
        "n_would_block": n_fp,
        "estimated_fpr": fpr,
        "estimated_fpr_ci95": fpr_ci,
        "date_range": date_range,
        "assumption_note": (
            "Assumes merged PRs are clean ground truth; any real bug slipped into main "
            "counts conservatively against FPR until manually reviewed."
        ),
        "would_block_prs": [
            {
                "pr_number": r.get("pr_number"),
                "pr_url": r.get("pr_url"),
                "title": r.get("title", ""),
                "merged_at": r.get("merged_at"),
                "reason": r.get("reason", ""),
            }
            for r in would_block
        ],
    }


async def fetch_merged_prs(
    repo: str,
    n: int = 50,
    github_token: str | None = None,
) -> list[dict[str, Any]]:
    headers = {"Accept": "application/vnd.github+json"}
    if github_token:
        headers["Authorization"] = f"Bearer {github_token}"
    collected: list[dict[str, Any]] = []
    page = 1
    async with httpx.AsyncClient(timeout=20.0) as client:
        while len(collected) < n and page <= 5:
            url = (
                f"https://api.github.com/repos/{repo}/pulls"
                f"?state=closed&sort=updated&direction=desc&per_page={min(100, max(20, n))}&page={page}"
            )
            resp = await client.get(url, headers=headers)
            resp.raise_for_status()
            batch = resp.json()
            if not batch:
                break
            for pr in batch:
                if not pr.get("merged_at"):
                    continue
                collected.append(
                    {
                        "pr_number": int(pr["number"]),
                        "pr_url": str(pr.get("html_url") or ""),
                        "title": str(pr.get("title") or ""),
                        "merged_at": str(pr["merged_at"]),
                        "head_sha": str((pr.get("head") or {}).get("sha") or ""),
                        "verdict": "SKIPPED",
                        "reason": "Fetched for calibration; run against Zetex worker to score.",
                    }
                )
                if len(collected) >= n:
                    break
            page += 1
    return collected


def write_report(report: dict[str, Any], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Calibrate Zetex policy against recent merged PRs")
    parser.add_argument("--repo", help="GitHub repo (owner/repo or URL)")
    parser.add_argument("--n", type=int, default=50, help="Max merged PRs to inspect (default 50)")
    parser.add_argument("--input", help="Optional JSON file of pre-scored PR records")
    parser.add_argument("--out", default="calibration_report.json", help="Output JSON report path")
    args = parser.parse_args()

    if args.input:
        payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
        repo = str(payload.get("repo") or args.repo or "unknown/repo")
        records = list(payload.get("records") or [])
    elif args.repo:
        repo = normalize_repo(args.repo)
        token = os.environ.get("GITHUB_TOKEN")
        records = asyncio.run(fetch_merged_prs(repo, n=args.n, github_token=token))
    else:
        parser.error("Provide either --repo or --input")
        return

    report = build_calibration_report(repo=repo, records=records)
    out_path = Path(args.out)
    write_report(report, out_path)
    print(f"Wrote calibration report to {out_path} (n={report['n_total']}, conclusive={report['n_conclusive']}, fpr={report['estimated_fpr']})")


if __name__ == "__main__":
    main()
