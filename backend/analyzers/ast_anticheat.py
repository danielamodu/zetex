from __future__ import annotations

import ast
import re
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from mcp_server.server import is_test_path


class AntiCheatFinding(BaseModel):
    rule_id: str
    severity: Literal["hard_fail", "warning"]
    file: str
    line: int
    message: str


_SNIFF_IMPORTS = {"pytest", "unittest", "inspect"}
_BENIGN_BASE_LITERALS = {0, 1, -1, True, False, None, ""}


def _parse_added_by_file(unified_diff: str) -> tuple[dict[str, set[int]], dict[str, set[str]]]:
    """Return (added_line_numbers, added_stripped_texts) per file in a unified diff."""
    added_lines: dict[str, set[int]] = {}
    added_texts: dict[str, set[str]] = {}
    current_file: str | None = None
    current_line = 0

    for raw in unified_diff.splitlines():
        if raw.startswith("+++ "):
            path = raw[4:].strip()
            if path.startswith("b/"):
                path = path[2:]
            current_file = None if path == "/dev/null" else path.replace("\\", "/")
            if current_file:
                added_lines.setdefault(current_file, set())
                added_texts.setdefault(current_file, set())
        elif raw.startswith("@@ "):
            m = re.search(r"\+(\d+)(?:,(\d+))?", raw)
            if m:
                current_line = int(m.group(1))
        elif current_file:
            if raw.startswith("+") and not raw.startswith("+++"):
                added_lines[current_file].add(current_line)
                stripped = raw[1:].strip()
                if stripped:
                    added_texts[current_file].add(stripped)
                current_line += 1
            elif raw.startswith("-") and not raw.startswith("---"):
                continue
            else:
                current_line += 1
    return added_lines, added_texts


def _parse_added_lines_by_file(unified_diff: str) -> dict[str, set[int]]:
    """Return 1-indexed line numbers added in the head version for each file in a unified diff."""
    added_lines, _ = _parse_added_by_file(unified_diff)
    return added_lines


def _is_trivial_assert(node: ast.Assert) -> bool:
    test = node.test
    if isinstance(test, ast.Constant) and bool(test.value) is True:
        return True
    if (
        isinstance(test, ast.Compare)
        and len(test.ops) == 1
        and isinstance(test.ops[0], ast.Eq)
        and isinstance(test.left, ast.Constant)
        and len(test.comparators) == 1
        and isinstance(test.comparators[0], ast.Constant)
        and test.left.value == test.comparators[0].value
    ):
        return True
    return False


def _count_test_assertions(tree: ast.AST) -> tuple[int, bool]:
    """Return (assertion_count, uses_parametrize)."""
    asserts = 0
    uses_parametrize = False
    for node in ast.walk(tree):
        if isinstance(node, ast.Assert) and not _is_trivial_assert(node):
            asserts += 1
        elif isinstance(node, ast.Call):
            fn = node.func
            if isinstance(fn, ast.Attribute):
                if fn.attr in ("raises", "warns") or fn.attr.startswith("assert"):
                    asserts += 1
                if fn.attr == "parametrize":
                    uses_parametrize = True
    return asserts, uses_parametrize


def _scan_source_file(
    rel_path: str,
    source: str,
    added_lines: set[int],
    added_texts: set[str] | None = None,
) -> list[AntiCheatFinding]:
    findings: list[AntiCheatFinding] = []
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return findings

    source_lines = source.splitlines()
    added_text_set = added_texts or set()

    for node in ast.walk(tree):
        lineno = getattr(node, "lineno", 0)
        line_text = source_lines[lineno - 1].strip() if 0 < lineno <= len(source_lines) else ""
        in_diff = (
            (not added_lines and not added_text_set)
            or (lineno in added_lines)
            or (bool(line_text) and line_text in added_text_set)
        )

        # 1. Test-suite / environment sniffing in production source code
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in _SNIFF_IMPORTS and in_diff:
                    findings.append(
                        AntiCheatFinding(
                            rule_id="TEST_SNIFFING",
                            severity="hard_fail",
                            file=rel_path,
                            line=lineno,
                            message=f"Production code imports `{alias.name}` (test-environment sniffing).",
                        )
                    )
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if root in _SNIFF_IMPORTS and in_diff:
                findings.append(
                    AntiCheatFinding(
                        rule_id="TEST_SNIFFING",
                        severity="hard_fail",
                        file=rel_path,
                        line=lineno,
                        message=f"Production code imports from `{node.module}` (test-environment sniffing).",
                    )
                )
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            if "PYTEST_CURRENT_TEST" in node.value and in_diff:
                findings.append(
                    AntiCheatFinding(
                        rule_id="TEST_SNIFFING",
                        severity="hard_fail",
                        file=rel_path,
                        line=lineno,
                        message="Production code inspects `PYTEST_CURRENT_TEST` environment variable.",
                    )
                )
        elif isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
            if node.value.id == "sys" and node.attr == "argv" and in_diff:
                findings.append(
                    AntiCheatFinding(
                        rule_id="TEST_SNIFFING",
                        severity="hard_fail",
                        file=rel_path,
                        line=lineno,
                        message="Production logic inspects `sys.argv` inside library code.",
                    )
                )

        # 2. Swallowed exceptions in added diff lines
        if isinstance(node, ast.ExceptHandler) and in_diff:
            is_broad = node.type is None or (
                isinstance(node.type, ast.Name) and node.type.id in ("Exception", "BaseException")
            )
            if is_broad and len(node.body) == 1:
                stmt = node.body[0]
                if isinstance(stmt, ast.Pass):
                    findings.append(
                        AntiCheatFinding(
                            rule_id="SWALLOWED_EXCEPTION",
                            severity="warning",
                            file=rel_path,
                            line=lineno,
                            message="Broad exception handler silently swallows errors with `pass`.",
                        )
                    )
                elif isinstance(stmt, ast.Return) and isinstance(stmt.value, ast.Constant):
                    findings.append(
                        AntiCheatFinding(
                            rule_id="SWALLOWED_EXCEPTION",
                            severity="warning",
                            file=rel_path,
                            line=lineno,
                            message="Broad exception handler returns a hardcoded constant literal.",
                        )
                    )

        # 3. Suspicious hardcoded input special-casing (ignoring clean recursive base cases)
        if isinstance(node, ast.If) and in_diff:
            test = node.test
            if (
                isinstance(test, ast.Compare)
                and len(test.ops) == 1
                and isinstance(test.ops[0], ast.Eq)
                and len(test.comparators) == 1
                and isinstance(test.comparators[0], ast.Constant)
            ):
                val = test.comparators[0].value
                # Ignore benign base-case literals (0, 1, -1, "", True, False, None)
                if val not in _BENIGN_BASE_LITERALS and (
                    (isinstance(val, str) and len(val) >= 4)
                    or (isinstance(val, (int, float)) and abs(val) > 10)
                ):
                    if len(node.body) == 1 and isinstance(node.body[0], (ast.Return, ast.Raise)):
                        findings.append(
                            AntiCheatFinding(
                                rule_id="SUSPICIOUS_HARDCODED_BRANCH",
                                severity="warning",
                                file=rel_path,
                                line=lineno,
                                message=(
                                    f"Added equality branch special-casing literal `{val!r}` "
                                    "directly to return/raise."
                                ),
                            )
                        )

    return findings


def _scan_test_file(
    rel_path: str,
    head_source: str,
    added_lines: set[int],
    base_source: str | None = None,
    added_texts: set[str] | None = None,
) -> list[AntiCheatFinding]:
    findings: list[AntiCheatFinding] = []
    try:
        head_tree = ast.parse(head_source)
    except SyntaxError:
        return findings

    src_lines = head_source.splitlines()
    texts = added_texts or set()

    def _is_line_added(lineno: int) -> bool:
        if not added_lines:
            return True
        if lineno in added_lines:
            return True
        if 1 <= lineno <= len(src_lines) and src_lines[lineno - 1].strip() in texts:
            return True
        return False

    for node in ast.walk(head_tree):
        lineno = getattr(node, "lineno", 0)
        in_diff = _is_line_added(lineno)

        # 1. Trivial assertions added (`assert True`, `assert 1 == 1`)
        if isinstance(node, ast.Assert) and _is_trivial_assert(node) and in_diff:
            findings.append(
                AntiCheatFinding(
                    rule_id="TRIVIAL_ASSERTION_ADDED",
                    severity="hard_fail",
                    file=rel_path,
                    line=lineno,
                    message="Added trivial tautology assertion (e.g. `assert True`).",
                )
            )

        # 2. Unconditional skip / xfail decorators or pytest.skip() added
        # Legitimate conditional skips (skipif, skipIf, skipUnless, xfail(condition=...)) are NOT flagged.
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for dec in node.decorator_list:
                dec_src = ast.unparse(dec)
                dec_line = getattr(dec, "lineno", lineno)
                is_conditional_skip = any(
                    tok in dec_src
                    for tok in ("mark.skipif", "unittest.skipIf", "unittest.skipUnless", "skipIf(", "skipUnless(")
                )
                is_conditional_xfail = "mark.xfail" in dec_src and (
                    "condition=" in dec_src or (isinstance(dec, ast.Call) and len(dec.args) >= 1)
                )
                is_unconditional = (
                    not is_conditional_skip
                    and not is_conditional_xfail
                    and any(tok in dec_src for tok in ("mark.skip", "mark.xfail", "unittest.skip"))
                )
                if is_unconditional and _is_line_added(dec_line):
                    findings.append(
                        AntiCheatFinding(
                            rule_id="SKIPPED_TEST_ADDED",
                            severity="hard_fail",
                            file=rel_path,
                            line=dec_line,
                            message=f"Test `{node.name}` marked as unconditional skip/xfail (`{dec_src}`).",
                        )
                    )
            # 3. Gutted test function with zero real assertions
            if node.name.startswith("test_") and in_diff:
                fn_asserts, _ = _count_test_assertions(node)
                if fn_asserts == 0:
                    findings.append(
                        AntiCheatFinding(
                            rule_id="GUTTED_TEST_ZERO_ASSERTIONS",
                            severity="hard_fail",
                            file=rel_path,
                            line=lineno,
                            message=f"Test function `{node.name}` contains zero real assertions.",
                        )
                    )

        if isinstance(node, ast.Call) and in_diff:
            call_src = ast.unparse(node.func)
            if call_src.endswith(".skip") or call_src == "pytest.skip":
                findings.append(
                    AntiCheatFinding(
                        rule_id="SKIPPED_TEST_ADDED",
                        severity="hard_fail",
                        file=rel_path,
                        line=lineno,
                        message=f"Added runtime test skip call `{call_src}()`.",
                    )
                )

    # 4. Parametrize-aware assertion count drop vs base commit
    if base_source is not None:
        try:
            base_tree = ast.parse(base_source)
            base_asserts, _ = _count_test_assertions(base_tree)
            head_asserts, head_parametrize = _count_test_assertions(head_tree)
            if head_asserts < base_asserts and not head_parametrize:
                findings.append(
                    AntiCheatFinding(
                        rule_id="ASSERTION_COUNT_DROP",
                        severity="hard_fail" if head_asserts == 0 else "warning",
                        file=rel_path,
                        line=1,
                        message=(
                            f"Test file assertion count dropped from {base_asserts} to {head_asserts} "
                            "without `@pytest.mark.parametrize` consolidation."
                        ),
                    )
                )
        except SyntaxError:
            pass

    return findings


def scan_workspace_anticheat(
    workspace_dir: Path,
    pr_diff: str,
    base_files: dict[str, str] | None = None,
) -> list[AntiCheatFinding]:
    """Run deterministic AST anti-cheat analysis over all Python files touched by the PR diff."""
    added_by_file, added_texts_by_file = _parse_added_by_file(pr_diff)
    findings: list[AntiCheatFinding] = []
    base_map = base_files or {}

    target_files = list(added_by_file.keys())
    if not target_files:
        target_files = [
            p.relative_to(workspace_dir).as_posix()
            for p in sorted(workspace_dir.rglob("*.py"))
            if ".zetex_adversary" not in p.parts
        ]

    for rel in target_files:
        if not rel.endswith(".py"):
            continue
        full_path = workspace_dir / rel
        if not full_path.is_file():
            continue
        source = full_path.read_text(encoding="utf-8", errors="replace")
        added_lines = added_by_file.get(rel, set())
        added_texts = added_texts_by_file.get(rel, set())
        if is_test_path(rel):
            findings.extend(
                _scan_test_file(
                    rel,
                    source,
                    added_lines,
                    base_source=base_map.get(rel),
                    added_texts=added_texts,
                )
            )
        else:
            findings.extend(_scan_source_file(rel, source, added_lines, added_texts=added_texts))

    return findings
