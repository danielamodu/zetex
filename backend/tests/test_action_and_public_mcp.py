from __future__ import annotations

import asyncio
import importlib.util
from pathlib import Path

import pytest

from mcp_server.public_mcp import build_public_mcp_server

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load_action_module():
    spec = importlib.util.spec_from_file_location("zetex_action", REPO_ROOT / "scripts" / "zetex_action.py")
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_action_yaml_and_summary_formatter() -> None:
    action_yml = REPO_ROOT / "action.yml"
    assert action_yml.is_file()
    content = action_yml.read_text(encoding="utf-8")
    assert "using: \"composite\"" in content
    assert "scripts/zetex_action.py" in content

    mod = _load_action_module()
    md = mod.format_step_summary(
        "ztx-test-123",
        "https://usezetex.cv",
        {
            "phase": "COMPLETED",
            "result": {
                "verdict": "REJECTED_WITH_EVIDENCE",
                "headline": "Hardcoded shortcut caught.",
                "ci_author_tests_passed": True,
                "sandbox_driver": "bwrap",
                "network_isolated": True,
                "deterministic_findings": [
                    {
                        "rule_id": "SKIPPED_TEST_ADDED",
                        "file": "tests/test_a.py",
                        "line": 12,
                        "message": "Added pytest.mark.skip decorator",
                    }
                ],
                "adversary": {
                    "broke_patch": True,
                    "stdout": "FAILED test_date[2023-02-29] - DID NOT RAISE ValueError",
                },
            },
        },
    )
    assert "REJECTED_WITH_EVIDENCE" in md
    assert "SKIPPED_TEST_ADDED" in md
    assert "https://usezetex.cv/api/audits/ztx-test-123/bundle" in md


def test_resolve_pr_url_from_explicit_and_event(tmp_path: Path) -> None:
    mod = _load_action_module()
    assert (
        mod.resolve_pr_url("https://github.com/org/repo/pull/7", None)
        == "https://github.com/org/repo/pull/7"
    )
    ev = tmp_path / "event.json"
    ev.write_text('{"pull_request":{"html_url":"https://github.com/org/repo/pull/99"}}', encoding="utf-8")
    assert mod.resolve_pr_url("", str(ev)) == "https://github.com/org/repo/pull/99"
    with pytest.raises(ValueError):
        mod.resolve_pr_url("", None)


@pytest.mark.asyncio
async def test_public_mcp_registers_all_four_tools() -> None:
    mcp = build_public_mcp_server()
    tools = await mcp.list_tools()
    names = {t.name for t in tools}
    assert {"list_sample_prs", "audit_pr", "get_audit", "get_cheat_bench"}.issubset(names)
