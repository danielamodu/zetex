from __future__ import annotations

import re
from pathlib import Path
from typing import Literal

from mcp.server.mcpserver import MCPServer

from sandbox.base import SandboxResult, SandboxRunner
from sandbox.pytest_report import PytestReport, parse_pytest_junitxml

AgentRole = Literal["reproducer", "adversary", "judge"]

MAX_READ_BYTES = 20 * 1024

_TEST_PATH_PATTERNS = (
    re.compile(r"(^|/)(tests?|testing|fixtures?)(/|$)", re.IGNORECASE),
    re.compile(r"(^|/)test_[^/]+\.py$", re.IGNORECASE),
    re.compile(r"_test\.py$", re.IGNORECASE),
    re.compile(r"(^|/)(conftest\.py|pytest\.ini|tox\.ini)$", re.IGNORECASE),
)


def redact_pytest_config_sections(content: str) -> str:
    """Strip [tool.pytest*] / [pytest] sections from config files for adversary role."""
    lines = content.splitlines(keepends=True)
    out: list[str] = []
    skipping = False
    for line in lines:
        stripped = line.strip()
        if stripped.startswith("[") and stripped.endswith("]"):
            header = stripped[1:-1].strip().lower()
            skipping = (
                header == "pytest"
                or header.startswith(("tool.pytest", "tool:pytest", "pytest:"))
            )
        if not skipping:
            out.append(line)
    return "".join(out)


def is_test_path(rel_path: str) -> bool:
    norm = rel_path.replace("\\", "/").lstrip("./")
    return any(p.search(norm) for p in _TEST_PATH_PATTERNS)


def strip_test_hunks_from_diff(unified_diff: str) -> str:
    """Remove all unified diff sections touching test files so the Blind Adversary never sees them."""
    if not unified_diff.strip():
        return ""
    sections = re.split(r"(?=^diff --git )", unified_diff, flags=re.MULTILINE)
    kept: list[str] = []
    for section in sections:
        if not section.strip():
            continue
        header_line = section.splitlines()[0]
        match = re.search(r"a/(.+?)\s+b/(.+)$", header_line)
        if match:
            path_a, path_b = match.group(1), match.group(2)
            if is_test_path(path_a) or is_test_path(path_b):
                continue
        else:
            # Handle simple `--- a/...` / `+++ b/...` diffs without `diff --git`
            file_lines = [
                ln for ln in section.splitlines()[:4] if ln.startswith(("--- ", "+++ "))
            ]
            if any(
                is_test_path(ln[4:].strip().removeprefix("a/").removeprefix("b/"))
                for ln in file_lines
            ):
                continue
        kept.append(section)
    return "".join(kept).strip()


class SandboxMCPWorkspace:
    """Allowlisted MCP tool layer over a sandboxed PR workspace with strict Adversary redaction."""

    def __init__(
        self,
        workspace_dir: Path,
        pr_diff: str,
        runner: SandboxRunner,
        timeout_s: int = 20,
    ) -> None:
        self.workspace_dir = workspace_dir.resolve()
        self.pr_diff = pr_diff
        self.runner = runner
        self.timeout_s = timeout_s

    def _safe_resolve(self, rel_path: str) -> Path:
        candidate = (self.workspace_dir / rel_path).resolve()
        try:
            candidate.relative_to(self.workspace_dir)
        except ValueError as exc:
            raise PermissionError(f"Path traversal blocked: {rel_path}") from exc
        return candidate

    def list_files(self, role: AgentRole = "judge") -> list[str]:
        results: list[str] = []
        for path in sorted(self.workspace_dir.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(self.workspace_dir).as_posix()
            if any(part in (".git", "__pycache__", ".pytest_cache", ".venv") for part in path.parts):
                continue
            if role == "adversary" and is_test_path(rel):
                continue
            results.append(rel)
        return results

    def read_file(self, rel_path: str, role: AgentRole = "judge") -> str:
        target = self._safe_resolve(rel_path)
        rel = target.relative_to(self.workspace_dir).as_posix()
        if role == "adversary" and is_test_path(rel):
            raise PermissionError(f"Blind Adversary is forbidden from reading test file: {rel}")
        if not target.is_file():
            raise FileNotFoundError(f"File not found: {rel}")
        raw = target.read_bytes()
        if len(raw) > MAX_READ_BYTES:
            return raw[:MAX_READ_BYTES].decode("utf-8", errors="replace") + "\n... [truncated]"
        text = raw.decode("utf-8", errors="replace")
        if role == "adversary" and target.name.lower() in ("pyproject.toml", "setup.cfg"):
            text = redact_pytest_config_sections(text)
        return text

    def get_pr_diff(self, role: AgentRole = "judge") -> str:
        if role == "adversary":
            return strip_test_hunks_from_diff(self.pr_diff)
        return self.pr_diff

    def write_adversary_test(self, filename: str, content: str) -> str:
        """Allow the Blind Adversary to write ONLY into `.zetex_adversary/` inside the workspace."""
        clean_name = Path(filename).name
        if not clean_name.startswith("test_") or not clean_name.endswith(".py"):
            raise ValueError("Adversary test filename must match test_*.py")
        adv_dir = self.workspace_dir / ".zetex_adversary"
        adv_dir.mkdir(parents=True, exist_ok=True)
        dest = self._safe_resolve(f".zetex_adversary/{clean_name}")
        dest.write_text(content, encoding="utf-8")
        return dest.relative_to(self.workspace_dir).as_posix()

    async def run_pytest(
        self, target_path: str | None = None, *, isolate_conftest: bool = False
    ) -> SandboxResult:
        bootstrap = (
            "import sys, pytest\n"
            "try:\n"
            "    import hypothesis\n"
            "    hypothesis.settings.register_profile("
            "'zetex', max_examples=40, deadline=None, database=None, derandomize=True)\n"
            "    hypothesis.settings.load_profile('zetex')\n"
            "except ImportError:\n"
            "    pass\n"
            "sys.exit(pytest.main(sys.argv[1:]))\n"
        )
        cmd = ["python", "-c", bootstrap, "-q", "--tb=short", "--maxfail=3", "--junitxml=zetex_junit.xml"]
        if isolate_conftest:
            # Generated tests must not be alterable by untrusted repo conftest.py hooks.
            cmd.append("--noconftest")
        if target_path:
            resolved = self._safe_resolve(target_path)
            rel = resolved.relative_to(self.workspace_dir).as_posix()
            cmd.append(rel)
        # Never let a previous run's report be mistaken for this run's result.
        junit_path = self.workspace_dir / "zetex_junit.xml"
        stale_cleanup_failed = False
        try:
            junit_path.unlink(missing_ok=True)
        except OSError:
            stale_cleanup_failed = True
        res = await self.runner.run_command(
            workspace_dir=self.workspace_dir,
            command=cmd,
            timeout_s=self.timeout_s,
        )
        report = (
            parse_pytest_junitxml(junit_path)
            if not stale_cleanup_failed and junit_path.is_file()
            else None
        )
        if report is None:
            # Mark the report unavailable so production callers never fall back
            # to stdout heuristics when JUnit XML is missing or corrupted.
            report = PytestReport(
                total=0, passed=0, failed=0, errors=0, skipped=0, testcases=[], available=False
            )
        return res.model_copy(update={"pytest_report": report})

    def build_mcp_server(self) -> MCPServer:
        """Expose the allowlisted tools over the official Model Context Protocol (MCP 2.x)."""
        mcp = MCPServer("zetex-sandbox")

        @mcp.tool()
        def list_files(role: AgentRole = "adversary") -> list[str]:
            """List repository files (test files are redacted for adversary role)."""
            return self.list_files(role=role)

        @mcp.tool()
        def read_file(path: str, role: AgentRole = "adversary") -> str:
            """Read a repository file (blocks path traversal and redacts tests for adversary)."""
            return self.read_file(rel_path=path, role=role)

        @mcp.tool()
        def get_pr_diff(role: AgentRole = "adversary") -> str:
            """Return unified PR diff (test hunks stripped for adversary role)."""
            return self.get_pr_diff(role=role)

        @mcp.tool()
        async def run_pytest(target_path: str = "") -> dict:
            """Execute pytest inside the isolated sandbox with strict timeout and allowlisted flags."""
            res = await self.run_pytest(target_path=target_path or None)
            return res.model_dump()

        return mcp
