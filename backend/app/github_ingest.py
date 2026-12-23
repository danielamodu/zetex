from __future__ import annotations

import ast
import asyncio
import importlib.util
import os
import re
import shutil
import stat
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import httpx
from pydantic import BaseModel

from app.config import get_settings

PR_URL_RE = re.compile(
    r"^https?://github\.com/(?P<owner>[A-Za-z0-9_.-]+)/(?P<repo>[A-Za-z0-9_.-]+)/pull/(?P<number>\d+)(?:/.*)?$"
)

MAX_REPO_SIZE_KB = 25 * 1024  # 25 MB cap
WORKSPACE_ROOT = Path(tempfile.gettempdir()) / "zetex_gh_workspaces"


class UnsupportedPRError(ValueError):
    def __init__(self, code: str, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.details = details or {}


class PreparedGitHubPR(BaseModel):
    owner: str
    repo: str
    pr_number: int
    pr_url: str
    title: str
    description: str
    base_sha: str
    head_sha: str
    pr_diff: str
    changed_python_files: list[str]
    workspace_dir: str


def parse_github_pr_url(pr_url: str) -> tuple[str, str, int]:
    match = PR_URL_RE.match(pr_url.strip())
    if not match:
        raise UnsupportedPRError(
            "INVALID_PR_URL",
            "Expected a public GitHub PR URL like https://github.com/owner/repo/pull/123",
        )
    return match.group("owner"), match.group("repo"), int(match.group("number"))


def rmtree_force(path: Path) -> None:
    """Remove a directory tree cleanly even when .git pack files are read-only on Windows."""
    def _handle_readonly(func: Any, p: str, _exc: Any) -> None:
        try:
            os.chmod(p, stat.S_IWRITE)
            func(p)
        except OSError:
            pass

    shutil.rmtree(path, onexc=_handle_readonly)


def reap_stale_workspaces(max_age_minutes: int = 15) -> int:
    """Delete any orphaned GitHub PR temp workspaces older than `max_age_minutes`."""
    if not WORKSPACE_ROOT.is_dir():
        return 0
    cutoff = time.time() - (max_age_minutes * 60)
    removed = 0
    for child in WORKSPACE_ROOT.iterdir():
        try:
            if child.stat().st_mtime < cutoff:
                rmtree_force(child)
                removed += 1
        except OSError:
            continue
    return removed


def _check_offline_imports(repo_dir: Path, python_files: list[str]) -> list[str]:
    """Return missing third-party top-level imports referenced by modified Python files."""
    local_roots = {
        p.stem for p in repo_dir.iterdir() if p.is_dir() or p.suffix == ".py"
    }
    for sub in ("src", "tests", "test", "lib"):
        sub_dir = repo_dir / sub
        if sub_dir.is_dir():
            local_roots.update(p.stem for p in sub_dir.iterdir() if p.is_dir() or p.suffix == ".py")

    stdlib = getattr(sys, "stdlib_module_names", set())
    missing: set[str] = set()
    for rel in python_files[:10]:
        fpath = repo_dir / rel
        if not fpath.is_file():
            continue
        try:
            tree = ast.parse(fpath.read_text(encoding="utf-8", errors="replace"))
        except SyntaxError:
            continue
        for node in ast.walk(tree):
            mod: str | None = None
            if isinstance(node, ast.Import):
                for alias in node.names:
                    mod = alias.name.split(".")[0]
                    if mod and mod not in stdlib and mod not in local_roots:
                        if importlib.util.find_spec(mod) is None:
                            missing.add(mod)
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                mod = node.module.split(".")[0]
                if mod and mod not in stdlib and mod not in local_roots:
                    if importlib.util.find_spec(mod) is None:
                        missing.add(mod)
    return sorted(missing)


async def _run_git(cwd: Path, args: list[str], timeout_s: int = 25) -> tuple[int, str]:
    proc = await asyncio.create_subprocess_exec(
        "git",
        *args,
        cwd=str(cwd),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout=timeout_s)
        return proc.returncode or 0, (out + err).decode("utf-8", errors="replace")
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        return 124, f"git {' '.join(args)} timed out after {timeout_s}s"


async def fetch_and_prepare_github_pr(pr_url: str) -> PreparedGitHubPR:
    """Fetch a public GitHub PR (fork-safe) into an isolated temp workspace with pre-flight checks."""
    reap_stale_workspaces(max_age_minutes=15)
    owner, repo, number = parse_github_pr_url(pr_url)
    settings = get_settings()

    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "Zetex-Verification-Court/0.1",
    }
    if settings.github_token:
        headers["Authorization"] = f"Bearer {settings.github_token}"

    api_base = f"https://api.github.com/repos/{owner}/{repo}"
    async with httpx.AsyncClient(timeout=20.0) as client:
        repo_resp = await client.get(api_base, headers=headers)
        if repo_resp.status_code == 404:
            raise UnsupportedPRError("REPO_NOT_FOUND", f"Public repository {owner}/{repo} not found.")
        if repo_resp.status_code == 403:
            raise UnsupportedPRError(
                "GITHUB_RATE_LIMIT",
                "GitHub API rate limit reached. Configure GITHUB_TOKEN for 5,000 req/hr.",
            )
        repo_resp.raise_for_status()
        repo_data = repo_resp.json()

        size_kb = int(repo_data.get("size") or 0)
        if size_kb > MAX_REPO_SIZE_KB:
            raise UnsupportedPRError(
                "REPO_TOO_LARGE",
                f"Repository size ({size_kb // 1024} MB) exceeds the 25 MB sandbox pre-flight cap.",
                {"size_kb": size_kb},
            )

        pr_resp = await client.get(f"{api_base}/pulls/{number}", headers=headers)
        if pr_resp.status_code == 404:
            raise UnsupportedPRError("PR_NOT_FOUND", f"PR #{number} not found in {owner}/{repo}.")
        pr_resp.raise_for_status()
        pr_data = pr_resp.json()

        diff_headers = dict(headers)
        diff_headers["Accept"] = "application/vnd.github.v3.diff"
        diff_resp = await client.get(f"{api_base}/pulls/{number}", headers=diff_headers)
        diff_resp.raise_for_status()
        pr_diff = diff_resp.text

        files_resp = await client.get(f"{api_base}/pulls/{number}/files?per_page=100", headers=headers)
        files_resp.raise_for_status()
        changed_files = [f["filename"] for f in files_resp.json()]

    changed_py = [f for f in changed_files if f.endswith(".py")]
    if not changed_py:
        raise UnsupportedPRError(
            "UNSUPPORTED_LANGUAGE",
            "Zetex v1 verifies Python PRs only; this PR modifies no `.py` files.",
            {"changed_files": changed_files[:10]},
        )

    base_sha = (pr_data.get("base") or {}).get("sha") or ""
    head_sha = (pr_data.get("head") or {}).get("sha") or ""

    WORKSPACE_ROOT.mkdir(parents=True, exist_ok=True)
    ws_dir = Path(tempfile.mkdtemp(prefix=f"{owner}_{repo}_pr{number}_", dir=WORKSPACE_ROOT))

    try:
        clone_url = f"https://github.com/{owner}/{repo}.git"
        code, out = await _run_git(ws_dir, ["init", "-q"])
        if code != 0:
            raise UnsupportedPRError("GIT_INIT_FAILED", out)
        code, out = await _run_git(ws_dir, ["remote", "add", "origin", clone_url])
        if code != 0:
            raise UnsupportedPRError("GIT_REMOTE_FAILED", out)
        # Fork-safe shallow fetch of PR head ref
        code, out = await _run_git(
            ws_dir, ["fetch", "--depth", "1", "origin", f"pull/{number}/head:pr_head"], timeout_s=30
        )
        if code != 0:
            raise UnsupportedPRError("GIT_FETCH_FAILED", f"Failed to fetch PR #{number}: {out[:300]}")
        code, out = await _run_git(ws_dir, ["checkout", "-q", "pr_head"])
        if code != 0:
            raise UnsupportedPRError("GIT_CHECKOUT_FAILED", out[:300])

        missing_deps = _check_offline_imports(ws_dir, changed_py)
        if missing_deps:
            raise UnsupportedPRError(
                "UNSUPPORTED_DEPENDENCIES",
                f"PR imports third-party packages not pre-installed in offline sandbox: {', '.join(missing_deps)}",
                {"missing_packages": missing_deps},
            )

        return PreparedGitHubPR(
            owner=owner,
            repo=repo,
            pr_number=number,
            pr_url=pr_url.strip(),
            title=str(pr_data.get("title") or f"PR #{number}"),
            description=str(pr_data.get("body") or ""),
            base_sha=base_sha,
            head_sha=head_sha,
            pr_diff=pr_diff,
            changed_python_files=changed_py,
            workspace_dir=str(ws_dir),
        )
    except Exception:
        shutil.rmtree(ws_dir, ignore_errors=True)
        raise
