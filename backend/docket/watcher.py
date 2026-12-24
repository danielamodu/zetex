"""Autonomous GitHub PR Watcher with explicit AI-authored signal detection and ETag caching.

Strict read-only policy on third-party repos: never posts comments or opens PRs.
"""

from __future__ import annotations

import re
from typing import Any

import httpx

from docket.store import DocketStore

AI_BRANCH_PREFIXES = ("copilot/", "claude/", "codex/", "devin/", "aider/", "cursor/")
AI_BOT_NAMES = ("copilot", "dependabot", "renovate", "devin", "codex", "claude", "sweep-ai")
CO_AUTHOR_RE = re.compile(
    r"Co-Authored-By:\s*[^\n]*(copilot|claude|codex|devin|openai|anthropic|cursor|aider)",
    re.IGNORECASE,
)
GENERATED_WITH_RE = re.compile(
    r"generated\s+with\s+(claude|copilot|codex|devin|cursor|aider)",
    re.IGNORECASE,
)


def detect_ai_authored_signal(
    *,
    author: str,
    branch: str,
    body: str,
    commit_messages: list[str] | None = None,
) -> tuple[bool, str | None]:
    """Return (is_ai_authored, exact_signal) ONLY on explicit signals. Never guess."""
    a_low = (author or "").strip().lower()
    if a_low == "copilot" or (a_low.endswith("[bot]") and any(tok in a_low for tok in AI_BOT_NAMES)):
        return True, f"bot_author:{author}"

    b_low = (branch or "").strip().lower()
    for prefix in AI_BRANCH_PREFIXES:
        if b_low.startswith(prefix):
            return True, f"branch_prefix:{prefix}"

    combined_text = "\n".join([body or "", *(commit_messages or [])])
    m = CO_AUTHOR_RE.search(combined_text)
    if m:
        return True, f"co_authored_by:{m.group(0).strip()[:120]}"

    m2 = GENERATED_WITH_RE.search(combined_text)
    if m2:
        return True, f"body_marker:{m2.group(0).strip()[:120]}"

    return False, None


def evaluate_pr_filters(
    *,
    changed_files: list[str],
    additions: int,
    deletions: int,
    repo_size_kb: int,
    max_diff_lines: int = 800,
    max_repo_size_kb: int = 25000,
) -> tuple[bool, str | None]:
    """Return (accepted, skip_reason)."""
    if repo_size_kb > max_repo_size_kb:
        return False, f"SKIPPED_REPO_TOO_LARGE:{repo_size_kb}KB>{max_repo_size_kb}KB"
    if (additions + deletions) > max_diff_lines:
        return False, f"SKIPPED_DIFF_TOO_LARGE:{additions + deletions}>{max_diff_lines}"
    py_files = [f for f in changed_files if f.endswith(".py")]
    if not py_files:
        return False, "SKIPPED_NON_PYTHON_PR"
    has_src = any(not f.startswith(("tests/", "test/")) and not f.split("/")[-1].startswith("test_") for f in py_files)
    if not has_src:
        return False, "SKIPPED_TESTS_ONLY"
    return True, None


async def poll_repo_prs(
    *,
    repo: str,
    store: DocketStore,
    github_token: str | None = None,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Poll open PRs for one public Python repo using conditional ETag requests."""
    url = f"https://api.github.com/repos/{repo}/pulls?state=open&per_page=10"
    headers = {"Accept": "application/vnd.github+json"}
    if github_token:
        headers["Authorization"] = f"Bearer {github_token}"
    etag = store.get_etag(url)
    if etag:
        headers["If-None-Match"] = etag

    owns_client = client is None
    if client is None:
        client = httpx.AsyncClient(timeout=20.0)
    try:
        resp = await client.get(url, headers=headers)
        if resp.status_code == 304:
            return {"repo": repo, "status": "not_modified", "enqueued": 0, "skipped": 0}
        if resp.status_code in (403, 429):
            return {
                "repo": repo,
                "status": "rate_limited",
                "http_status": resp.status_code,
                "retry_after": resp.headers.get("retry-after"),
                "remaining": resp.headers.get("x-ratelimit-remaining"),
                "enqueued": 0,
                "skipped": 0,
            }
        resp.raise_for_status()
        new_etag = resp.headers.get("etag")
        if new_etag:
            store.set_etag(url, new_etag)

        prs = resp.json()
        enqueued = 0
        skipped = 0
        for pr in prs:
            pr_num = int(pr["number"])
            head_sha = str((pr.get("head") or {}).get("sha") or "")
            if not head_sha:
                continue
            author = str((pr.get("user") or {}).get("login") or "")
            branch = str((pr.get("head") or {}).get("ref") or "")
            body = str(pr.get("body") or "")
            title = str(pr.get("title") or "")
            html_url = str(pr.get("html_url") or "")
            ai_flag, ai_signal = detect_ai_authored_signal(author=author, branch=branch, body=body)
            repo_size_kb = int(((pr.get("base") or {}).get("repo") or {}).get("size") or 0)
            if repo_size_kb > 25000:
                store.enqueue_job(
                    repo=repo,
                    pr_number=pr_num,
                    head_sha=head_sha,
                    pr_url=html_url,
                    title=title,
                    author=author,
                    ai_authored=ai_flag,
                    ai_signal=ai_signal,
                    state="skipped",
                    verdict="SKIPPED",
                    skip_reason=f"SKIPPED_REPO_TOO_LARGE:{repo_size_kb}KB",
                )
                skipped += 1
                continue
            _, created = store.enqueue_job(
                repo=repo,
                pr_number=pr_num,
                head_sha=head_sha,
                pr_url=html_url,
                title=title,
                author=author,
                ai_authored=ai_flag,
                ai_signal=ai_signal,
                state="queued",
            )
            if created:
                enqueued += 1
        return {"repo": repo, "status": "ok", "enqueued": enqueued, "skipped": skipped}
    finally:
        if owns_client:
            await client.aclose()
