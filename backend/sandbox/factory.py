from __future__ import annotations

import shutil
import sys

from app.config import get_settings
from sandbox.base import SandboxRunner
from sandbox.bwrap_runner import BwrapSandboxRunner
from sandbox.docker_runner import DockerSandboxRunner
from sandbox.local_runner import SubprocessSandboxRunner


def get_sandbox_runner(driver: str | None = None) -> SandboxRunner:
    choice = (driver or get_settings().zetex_sandbox_driver).lower()
    if choice == "docker":
        return DockerSandboxRunner()
    if choice == "bwrap":
        return BwrapSandboxRunner()
    if choice == "local":
        return SubprocessSandboxRunner()

    # Auto-detect: prefer hardened Docker/bwrap on Linux, local subprocess on Windows dev
    if sys.platform.startswith("linux"):
        if shutil.which("docker"):
            return DockerSandboxRunner()
        if shutil.which("bwrap"):
            return BwrapSandboxRunner()
    return SubprocessSandboxRunner()
