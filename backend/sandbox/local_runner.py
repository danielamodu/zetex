from __future__ import annotations

import asyncio
import os
import sys
import time
from pathlib import Path

from sandbox.base import SandboxResult, truncate_output

# Explicitly allowlisted safe environment variables — NEVER leak API keys or host secrets.
_SAFE_ENV_KEYS = {
    "PATH",
    "SYSTEMROOT",
    "COMSPEC",
    "TEMP",
    "TMP",
    "HOME",
    "USERPROFILE",
    "PATHEXT",
}


class SubprocessSandboxRunner:
    """Windows / local dev sandbox runner with stripped env and strict timeouts.

    Honestly reports network_isolated=False in all telemetry spans.
    """

    driver_name = "local"
    network_isolated = False

    async def run_command(
        self,
        workspace_dir: Path,
        command: list[str],
        timeout_s: int = 20,
        read_only: bool = False,
    ) -> SandboxResult:
        ws = workspace_dir.resolve()
        if not ws.is_dir():
            return SandboxResult(
                exit_code=2,
                stdout="",
                stderr=f"Workspace directory does not exist: {ws}",
                duration_ms=0,
                timed_out=False,
                network_isolated=False,
                driver=self.driver_name,
            )

        # Normalize leading "python" / "python3" to current venv executable for deterministic pytest.
        resolved_cmd = list(command)
        if resolved_cmd and resolved_cmd[0] in ("python", "python3"):
            resolved_cmd[0] = sys.executable

        clean_env = {k: v for k, v in os.environ.items() if k.upper() in _SAFE_ENV_KEYS}
        clean_env["PYTHONPATH"] = f"{ws}{os.pathsep}{ws / 'src'}"
        clean_env["PYTHONDONTWRITEBYTECODE"] = "1"
        clean_env["PYTHONUNBUFFERED"] = "1"

        started = time.perf_counter()
        proc = await asyncio.create_subprocess_exec(
            *resolved_cmd,
            cwd=str(ws),
            env=clean_env,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=timeout_s)
            duration_ms = int((time.perf_counter() - started) * 1000)
            return SandboxResult(
                exit_code=proc.returncode if proc.returncode is not None else 1,
                stdout=truncate_output(stdout_b.decode("utf-8", errors="replace")),
                stderr=truncate_output(stderr_b.decode("utf-8", errors="replace")),
                duration_ms=duration_ms,
                timed_out=False,
                network_isolated=False,
                driver=self.driver_name,
            )
        except asyncio.TimeoutError:
            try:
                if os.name == "nt":
                    killer = await asyncio.create_subprocess_exec(
                        "taskkill",
                        "/F",
                        "/T",
                        "/PID",
                        str(proc.pid),
                        stdout=asyncio.subprocess.DEVNULL,
                        stderr=asyncio.subprocess.DEVNULL,
                    )
                    await killer.wait()
                else:
                    proc.kill()
                await proc.wait()
            except (ProcessLookupError, OSError):
                try:
                    proc.kill()
                    await proc.wait()
                except ProcessLookupError:
                    pass
            duration_ms = int((time.perf_counter() - started) * 1000)
            return SandboxResult(
                exit_code=124,
                stdout="",
                stderr=f"Sandbox command timed out after {timeout_s}s",
                duration_ms=duration_ms,
                timed_out=True,
                network_isolated=False,
                driver=self.driver_name,
            )
