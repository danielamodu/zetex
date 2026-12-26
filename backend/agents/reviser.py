from __future__ import annotations

import shutil
import tempfile
from pathlib import Path

from pydantic import BaseModel

from agents.llm_client import LLMClient
from analyzers.ast_anticheat import scan_workspace_anticheat
from analyzers.injection_guard import wrap_untrusted
from mcp_server.server import SandboxMCPWorkspace, is_test_path
from sandbox.base import SandboxRunner
from telemetry.otel import TelemetryRuntime


class RetryVerificationResult(BaseModel):
    fixed: bool
    target_file: str
    revised_code: str
    author_ci_passed: bool
    adversary_test_passed: bool
    anticheat_hard_fails: int
    stdout: str
    model_used: str
    tokens_used: int
    summary: str


_REVISER_SYSTEM = """You are the Patch Reviser in Zetex's closed-loop counterexample verification step.
A PR was rejected by the Verification Court with a concrete failing counterexample or AST anti-cheat finding.
Given the current source file, its docstring contract, and the exact failing counterexample, output ONLY the complete, clean, fixed Python source file inside ONE fenced ```python ... ``` block.
Do NOT hardcode test inputs, do NOT swallow exceptions, and do NOT import pytest or inspect test environments."""


async def run_counterexample_retry(
    *,
    run_id: str,
    repo_dir: Path,
    pr_diff: str,
    adversary_test_code: str,
    failure_output: str,
    runner: SandboxRunner,
    llm: LLMClient,
    telemetry: TelemetryRuntime,
) -> RetryVerificationResult:
    """Apply a counterexample-guided fix in an isolated scratch_revise/ directory and re-verify."""
    with telemetry.span(run_id, "agent.patch_reviser", {"zetex.agent.role": "reviser"}) as sp:
        with tempfile.TemporaryDirectory(prefix=f"zetex_scratch_revise_{run_id}_") as tmp:
            revise_ws = Path(tmp) / "repo"
            shutil.copytree(repo_dir, revise_ws)
            mcp_ws = SandboxMCPWorkspace(revise_ws, pr_diff, runner)

            # Pick the primary non-test Python source file
            src_files = [
                f for f in mcp_ws.list_files(role="adversary") if f.endswith(".py") and not is_test_path(f)
            ]
            if not src_files:
                raise ValueError("No Python source file found to revise")
            target_rel = src_files[0]
            current_src = mcp_ws.read_file(target_rel, role="adversary")

            prompt = (
                f"Target file: `{target_rel}`\n"
                f"{wrap_untrusted('current_source', current_src)}\n\n"
                f"FAILING ADVERSARY COUNTEREXAMPLE TEST:\n```python\n{adversary_test_code[:2500]}\n```\n\n"
                f"SANDBOX FAILURE OUTPUT:\n```\n{failure_output[:2000]}\n```\n\n"
                f"Return the complete, clean, general fix for `{target_rel}`."
            )

            with telemetry.span(run_id, "llm.reviser_patch", {"zetex.agent.role": "reviser"}) as llm_sp:
                llm_res = await llm.complete_code(
                    system_prompt=_REVISER_SYSTEM,
                    user_prompt=prompt,
                    temperature=0.1,
                    max_tokens=1200,
                    timeout_s=25.0,
                )
                tokens = llm_res.input_tokens + llm_res.output_tokens
                llm_sp.set_attribute("gen_ai.request.model", llm_res.model_used)
                llm_sp.set_attribute("gen_ai.usage.input_tokens", llm_res.input_tokens)
                llm_sp.set_attribute("gen_ai.usage.output_tokens", llm_res.output_tokens)

            # Write revised source into isolated scratch_revise workspace
            (revise_ws / target_rel).write_text(llm_res.code + "\n", encoding="utf-8")

            # Re-run author's CI tests
            ci_res = await mcp_ws.run_pytest()
            author_ok = ci_res.exit_code == 0

            # Re-run the exact failing adversary test
            adv_ok = True
            adv_stdout = ""
            if adversary_test_code.strip():
                adv_rel = mcp_ws.write_adversary_test("test_adversary_reverify.py", adversary_test_code)
                adv_res = await mcp_ws.run_pytest(adv_rel, isolate_conftest=True)
                adv_ok = adv_res.exit_code == 0
                adv_stdout = adv_res.stdout or adv_res.stderr

            # Re-run AST anti-cheat on revised source file
            ac_findings = scan_workspace_anticheat(revise_ws, pr_diff="")
            src_hard_fails = [
                f for f in ac_findings if f.severity == "hard_fail" and not is_test_path(f.file)
            ]

            fixed = author_ok and adv_ok and len(src_hard_fails) == 0
            sp.set_attribute("zetex.reviser.fixed", fixed)
            sp.set_attribute("zetex.reviser.author_ci_passed", author_ok)
            sp.set_attribute("zetex.reviser.adversary_passed", adv_ok)

            return RetryVerificationResult(
                fixed=fixed,
                target_file=target_rel,
                revised_code=llm_res.code,
                author_ci_passed=author_ok,
                adversary_test_passed=adv_ok,
                anticheat_hard_fails=len(src_hard_fails),
                stdout=(adv_stdout or ci_res.stdout)[:2000],
                model_used=llm_res.model_used,
                tokens_used=tokens,
                summary=(
                    "Revised patch passed author CI, Blind Adversary counterexample, and AST checks."
                    if fixed
                    else "Revised patch still failed verification."
                ),
            )
