from __future__ import annotations

import asyncio
import os
import signal
import sys
import time
from pathlib import Path

from sandbox.base import SandboxResult, truncate_output


class BwrapSandboxRunner:
    """Lightweight Linux Bubblewrap sandbox runner with --unshare-net."""

    driver_name = "bwrap"
    network_isolated = True

    async def run_command(
        self,
        workspace_dir: Path,
        command: list[str],
        timeout_s: int = 20,
        read_only: bool = False,
    ) -> SandboxResult:
        ws = workspace_dir.resolve()
        resolved_cmd = list(command)
        if resolved_cmd and resolved_cmd[0] in ("python", "python3"):
            resolved_cmd[0] = sys.executable

        bind_flag = "--ro-bind" if read_only else "--bind"
        bwrap_cmd = [
            "bwrap",
            "--unshare-net",
            "--unshare-pid",
            "--die-with-parent",
            "--ro-bind",
            "/usr",
            "/usr",
            "--ro-bind",
            "/lib",
            "/lib",
            "--ro-bind",
            "/bin",
            "/bin",
            "--proc",
            "/proc",
            "--dev",
            "/dev",
            "--tmpfs",
            "/tmp",
            bind_flag,
            str(ws),
            "/work",
            "--chdir",
            "/work",
            "--clearenv",
            "--setenv",
            "PATH",
            "/usr/local/bin:/usr/bin:/bin",
            "--setenv",
            "PYTHONPATH",
            "/work:/work/src",
            "--setenv",
            "PYTHONDONTWRITEBYTECODE",
            "1",
            *resolved_cmd,
        ]
        extra_binds: list[str] = []
        if Path("/lib64").exists():
            extra_binds.extend(["--ro-bind", "/lib64", "/lib64"])
        # Bind venv root read-only if running inside a virtualenv under /opt (do not .resolve() symlink!)
        venv_root = Path(sys.executable).parent.parent
        if str(venv_root).startswith("/opt"):
            extra_binds.extend(["--ro-bind", str(venv_root), str(venv_root)])
        bwrap_cmd[3:3] = extra_binds

        started = time.perf_counter()
        proc = await asyncio.create_subprocess_exec(
            *bwrap_cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            start_new_session=(os.name == "posix"),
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
                network_isolated=True,
                driver=self.driver_name,
            )
        except asyncio.TimeoutError:
            try:
                if os.name == "posix":
                    os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                else:
                    proc.kill()
                await proc.wait()
            except (ProcessLookupError, PermissionError, OSError):
                try:
                    proc.kill()
                    await proc.wait()
                except ProcessLookupError:
                    pass
            duration_ms = int((time.perf_counter() - started) * 1000)
            return SandboxResult(
                exit_code=124,
                stdout="",
                stderr=f"Bwrap sandbox timed out after {timeout_s}s",
                duration_ms=duration_ms,
                timed_out=True,
                network_isolated=True,
                driver=self.driver_name,
            )
