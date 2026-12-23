from __future__ import annotations

import asyncio
import time
import uuid
from pathlib import Path

from sandbox.base import SandboxResult, truncate_output


class DockerSandboxRunner:
    """Hardened Linux Docker sandbox runner (--network=none, CPU/RAM/PID caps, cap-drop=ALL)."""

    driver_name = "docker"
    network_isolated = True

    def __init__(self, image: str = "zetex-sandbox:latest") -> None:
        self.image = image

    async def run_command(
        self,
        workspace_dir: Path,
        command: list[str],
        timeout_s: int = 20,
        read_only: bool = False,
    ) -> SandboxResult:
        ws = workspace_dir.resolve()
        mount_mode = "ro" if read_only else "rw"
        container_name = f"zetex-sbx-{uuid.uuid4().hex[:12]}"
        docker_cmd = [
            "docker",
            "run",
            "--rm",
            "--init",
            "--name",
            container_name,
            "--network=none",
            "--cpus=0.5",
            "--memory=256m",
            "--pids-limit=64",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges",
            "--tmpfs",
            "/tmp:rw,noexec,nosuid,size=64m",
            "-e",
            "PYTHONPATH=/work:/work/src",
            "-e",
            "PYTHONDONTWRITEBYTECODE=1",
            "-v",
            f"{ws}:/work:{mount_mode}",
            "-w",
            "/work",
            self.image,
            *command,
        ]

        started = time.perf_counter()
        proc = await asyncio.create_subprocess_exec(
            *docker_cmd,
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
                network_isolated=True,
                driver=self.driver_name,
            )
        except asyncio.TimeoutError:
            try:
                proc.kill()
                await proc.wait()
            except ProcessLookupError:
                pass
            # Explicitly reap container so zero orphan containers remain
            reaper = await asyncio.create_subprocess_exec(
                "docker",
                "rm",
                "-f",
                container_name,
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.DEVNULL,
            )
            await reaper.wait()
            duration_ms = int((time.perf_counter() - started) * 1000)
            return SandboxResult(
                exit_code=124,
                stdout="",
                stderr=f"Docker sandbox timed out after {timeout_s}s",
                duration_ms=duration_ms,
                timed_out=True,
                network_isolated=True,
                driver=self.driver_name,
            )
