from __future__ import annotations

from pathlib import Path
from typing import Protocol

from pydantic import BaseModel

from sandbox.pytest_report import PytestReport

MAX_OUTPUT_BYTES = 32 * 1024


def truncate_output(text: str, limit: int = MAX_OUTPUT_BYTES) -> str:
    encoded = text.encode("utf-8", errors="replace")
    if len(encoded) <= limit:
        return text
    clipped = encoded[:limit].decode("utf-8", errors="ignore")
    return clipped + f"\n... [truncated {len(encoded) - limit} bytes]"


class SandboxResult(BaseModel):
    exit_code: int
    stdout: str
    stderr: str
    duration_ms: int
    timed_out: bool = False
    network_isolated: bool = False
    driver: str = "local"
    pytest_report: PytestReport | None = None


class SandboxRunner(Protocol):
    driver_name: str
    network_isolated: bool

    async def run_command(
        self,
        workspace_dir: Path,
        command: list[str],
        timeout_s: int = 20,
        read_only: bool = False,
    ) -> SandboxResult: ...
