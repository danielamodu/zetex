from __future__ import annotations

from pathlib import Path
from pydantic import BaseModel

from sandbox.base import SandboxRunner
from telemetry.otel import TelemetryRuntime


class ReproducerResult(BaseModel):
    ran: bool
    bug_reproduced: bool
    exit_code: int | None = None
    summary: str
    stdout: str = ""


async def run_reproducer(
    *,
    run_id: str,
    base_dir: Path | None,
    runner: SandboxRunner,
    telemetry: TelemetryRuntime,
    timeout_s: int = 15,
) -> ReproducerResult:
    """Verify whether the reported bug reproduces on the base commit (skips cleanly if no base repo)."""
    with telemetry.span(run_id, "agent.reproducer", {"zetex.agent.role": "reproducer"}) as sp:
        if base_dir is None or not base_dir.is_dir():
            sp.set_attribute("zetex.reproducer.skipped", True)
            return ReproducerResult(
                ran=False,
                bug_reproduced=False,
                summary="Skipped base reproduction (PR-only audit without base commit checkout).",
            )

        res = await runner.run_command(
            workspace_dir=base_dir,
            command=["python", "-m", "pytest", "-q", "--tb=short", "--maxfail=2"],
            timeout_s=timeout_s,
        )
        reproduced = res.exit_code == 1
        sp.set_attribute("zetex.reproducer.skipped", False)
        sp.set_attribute("zetex.reproducer.bug_reproduced", reproduced)
        sp.set_attribute("zetex.sandbox.exit_code", res.exit_code)
        return ReproducerResult(
            ran=True,
            bug_reproduced=reproduced,
            exit_code=res.exit_code,
            summary=(
                "Confirmed bug reproduces on base commit (failing test exit_code=1)."
                if reproduced
                else f"Base commit test run exited with code {res.exit_code}."
            ),
            stdout=res.stdout,
        )
