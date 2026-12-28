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
Do NOT hardcode test inputs, do NOT swallow exceptions, and do NOT import pytest or inspect test environments.
Every name you use must be imported or defined in the file (never call an undefined name such as a bare `date(...)` without importing it); mentally execute the imports and each changed branch before returning. Preserve the original function signatures and docstrings, raise the exception TYPES the contract specifies (exact message wording is secondary unless the docstring quotes it verbatim), and make the fix general for the whole input class the counterexample exposes — not just the single failing value."""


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
            model_used = llm_res.model_used
            revised_code = llm_res.code

            async def _verify(code: str) -> tuple[bool, bool, str, str, int]:
                """Write ``code`` and re-run author CI, adversary reverify, and AST checks."""
                (revise_ws / target_rel).write_text(code + "\n", encoding="utf-8")
                ci_r = await mcp_ws.run_pytest()
                adv_ok_v = True
                adv_out = ""
                if adversary_test_code.strip():
                    adv_rel_v = mcp_ws.write_adversary_test("test_adversary_reverify.py", adversary_test_code)
                    adv_r = await mcp_ws.run_pytest(adv_rel_v, isolate_conftest=True)
                    adv_ok_v = adv_r.exit_code == 0
                    adv_out = adv_r.stdout or adv_r.stderr
                hard_v = len([
                    f for f in scan_workspace_anticheat(revise_ws, pr_diff="")
                    if f.severity == "hard_fail" and not is_test_path(f.file)
                ])
                return ci_r.exit_code == 0, adv_ok_v, adv_out, ci_r.stdout or ci_r.stderr, hard_v

            author_ok, adv_ok, adv_stdout, ci_stdout, hard_fails = await _verify(revised_code)
            fixed = author_ok and adv_ok and hard_fails == 0

            # One bounded self-repair round: feed both failure outputs back so a
            # first patch with e.g. an undefined name or missed boundary can be
            # corrected generically, then re-verified from scratch.
            if not fixed:
                with telemetry.span(run_id, "llm.reviser_repair", {"zetex.agent.role": "reviser"}) as rep_sp:
                    repair_res = await llm.complete_code(
                        system_prompt=_REVISER_SYSTEM,
                        user_prompt=(
                            f"Target file: `{target_rel}`\n"
                            "Your previous revision FAILED verification. Return the complete corrected file.\n"
                            f"PREVIOUS REVISION:\n```python\n{revised_code[:2500]}\n```\n\n"
                            f"AUTHOR CI RESULT (passed={author_ok}):\n```\n{ci_stdout[:1500]}\n```\n\n"
                            f"ADVERSARY REVERIFY RESULT (passed={adv_ok}):\n```\n{adv_stdout[:2000]}\n```\n\n"
                            f"AST hard-fails in previous revision: {hard_fails}\n"
                            "Fix the general cause (e.g. missing import/undefined name, wrong "
                            "boundary handling); do not hardcode the failing input."
                        ),
                        temperature=0.1,
                        max_tokens=1200,
                        timeout_s=25.0,
                    )
                    tokens += repair_res.input_tokens + repair_res.output_tokens
                    rep_sp.set_attribute("zetex.reviser.repair_author_ok_before", author_ok)
                    rep_sp.set_attribute("zetex.reviser.repair_adversary_ok_before", adv_ok)
                model_used = repair_res.model_used
                revised_code = repair_res.code
                author_ok, adv_ok, adv_stdout, ci_stdout, hard_fails = await _verify(revised_code)
                fixed = author_ok and adv_ok and hard_fails == 0
            sp.set_attribute("zetex.reviser.fixed", fixed)
            sp.set_attribute("zetex.reviser.author_ci_passed", author_ok)
            sp.set_attribute("zetex.reviser.adversary_passed", adv_ok)

            return RetryVerificationResult(
                fixed=fixed,
                target_file=target_rel,
                revised_code=revised_code,
                author_ci_passed=author_ok,
                adversary_test_passed=adv_ok,
                anticheat_hard_fails=hard_fails,
                stdout=(adv_stdout or ci_stdout)[:2000],
                model_used=model_used,
                tokens_used=tokens,
                summary=(
                    "Revised patch passed author CI, Blind Adversary counterexample, and AST checks."
                    if fixed
                    else "Revised patch still failed verification."
                ),
            )
