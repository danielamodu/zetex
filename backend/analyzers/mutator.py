from __future__ import annotations

import ast
import copy
import shutil
import tempfile
import time
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from analyzers.ast_anticheat import _parse_added_lines_by_file
from mcp_server.server import is_test_path
from sandbox.base import SandboxRunner


class MutantOutcome(BaseModel):
    file: str
    line: int
    description: str
    status: str  # "killed" | "survived" | "timed_out"


class MutationReport(BaseModel):
    total_mutants: int
    killed: int
    survived: int
    timed_out: int
    score: float
    duration_ms: int
    capped: bool = False
    details: list[MutantOutcome] = Field(default_factory=list)


_CMP_FLIPS: dict[type[ast.cmpop], tuple[type[ast.cmpop], str]] = {
    ast.Eq: (ast.NotEq, "== -> !="),
    ast.NotEq: (ast.Eq, "!= -> =="),
    ast.Lt: (ast.LtE, "< -> <="),
    ast.LtE: (ast.Lt, "<= -> <"),
    ast.Gt: (ast.GtE, "> -> >="),
    ast.GtE: (ast.Gt, ">= -> >"),
}

_BIN_FLIPS: dict[type[ast.operator], tuple[type[ast.operator], str]] = {
    ast.Add: (ast.Sub, "+ -> -"),
    ast.Sub: (ast.Add, "- -> +"),
    ast.Mult: (ast.FloorDiv, "* -> //"),
}

_BOOL_FLIPS: dict[type[ast.boolop], tuple[type[ast.boolop], str]] = {
    ast.And: (ast.Or, "and -> or"),
    ast.Or: (ast.And, "or -> and"),
}


def _collect_diff_mutants(
    rel_path: str, source: str, added_lines: set[int], limit: int
) -> list[tuple[int, str, str]]:
    """Generate up to `limit` mutated source strings scoped strictly to diff-added lines."""
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []

    mutants: list[tuple[int, str, str]] = []
    # Walk nodes with deterministic indices
    nodes = list(ast.walk(tree))
    for idx, node in enumerate(nodes):
        if len(mutants) >= limit:
            break
        lineno = getattr(node, "lineno", 0)
        if added_lines and lineno not in added_lines:
            continue

        mutation_desc: str | None = None
        tree_copy = copy.deepcopy(tree)
        target = list(ast.walk(tree_copy))[idx]

        if isinstance(target, ast.Compare) and len(target.ops) == 1:
            op_type = type(target.ops[0])
            if op_type in _CMP_FLIPS:
                new_op, desc = _CMP_FLIPS[op_type]
                target.ops[0] = new_op()
                mutation_desc = f"Compare {desc}"
        elif isinstance(target, ast.BinOp) and type(target.op) in _BIN_FLIPS:
            new_op, desc = _BIN_FLIPS[type(target.op)]
            target.op = new_op()
            mutation_desc = f"BinOp {desc}"
        elif isinstance(target, ast.BoolOp) and type(target.op) in _BOOL_FLIPS:
            new_op, desc = _BOOL_FLIPS[type(target.op)]
            target.op = new_op()
            mutation_desc = f"BoolOp {desc}"
        elif isinstance(target, ast.Constant) and isinstance(target.value, bool):
            target.value = not target.value
            mutation_desc = f"Bool {not target.value} -> {target.value}"

        if mutation_desc:
            try:
                mutated_src = ast.unparse(tree_copy)
                if mutated_src != source:
                    mutants.append((lineno, mutation_desc, mutated_src))
            except Exception:  # noqa: BLE001
                continue

    return mutants


async def run_capped_mutation_check(
    *,
    workspace_dir: Path,
    pr_diff: str,
    runner: SandboxRunner,
    max_mutants: int = 8,
    per_mutant_timeout_s: int = 4,
    wall_clock_cap_s: float = 12.0,
) -> MutationReport:
    """Run up to `max_mutants` diff-scoped AST mutants with strict per-mutant & wall-clock caps."""
    started = time.perf_counter()
    added_by_file = _parse_added_lines_by_file(pr_diff)

    candidates: list[tuple[str, int, str, str]] = []
    for rel, lines in added_by_file.items():
        if not rel.endswith(".py") or is_test_path(rel):
            continue
        src_path = workspace_dir / rel
        if not src_path.is_file():
            continue
        source = src_path.read_text(encoding="utf-8", errors="replace")
        remaining = max_mutants - len(candidates)
        if remaining <= 0:
            break
        for lineno, desc, mutated_src in _collect_diff_mutants(rel, source, lines, remaining):
            candidates.append((rel, lineno, desc, mutated_src))

    if not candidates:
        return MutationReport(
            total_mutants=0,
            killed=0,
            survived=0,
            timed_out=0,
            score=1.0,
            duration_ms=int((time.perf_counter() - started) * 1000),
            capped=False,
            details=[],
        )

    killed = 0
    survived = 0
    timed_out = 0
    capped = False
    details: list[MutantOutcome] = []

    with tempfile.TemporaryDirectory(prefix="zetex_mut_") as tmp:
        mut_ws = Path(tmp) / "repo"
        shutil.copytree(workspace_dir, mut_ws)

        for rel, lineno, desc, mutated_src in candidates:
            elapsed = time.perf_counter() - started
            if elapsed >= wall_clock_cap_s:
                capped = True
                break

            target_file = mut_ws / rel
            original_src = target_file.read_text(encoding="utf-8", errors="replace")
            try:
                target_file.write_text(mutated_src, encoding="utf-8")
                remaining_s = max(1, min(per_mutant_timeout_s, int(wall_clock_cap_s - elapsed)))
                res = await runner.run_command(
                    workspace_dir=mut_ws,
                    command=["python", "-m", "pytest", "-x", "-q", "--tb=no"],
                    timeout_s=remaining_s,
                )
                if res.timed_out:
                    timed_out += 1
                    killed += 1  # Infinite-loop mutant caught by timeout counts as killed
                    details.append(
                        MutantOutcome(file=rel, line=lineno, description=desc, status="timed_out")
                    )
                elif res.exit_code != 0:
                    killed += 1
                    details.append(
                        MutantOutcome(file=rel, line=lineno, description=desc, status="killed")
                    )
                else:
                    survived += 1
                    details.append(
                        MutantOutcome(file=rel, line=lineno, description=desc, status="survived")
                    )
            finally:
                target_file.write_text(original_src, encoding="utf-8")

    total = len(details)
    score = round(killed / total, 3) if total > 0 else 1.0
    return MutationReport(
        total_mutants=total,
        killed=killed,
        survived=survived,
        timed_out=timed_out,
        score=score,
        duration_ms=int((time.perf_counter() - started) * 1000),
        capped=capped,
        details=details,
    )
