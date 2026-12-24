from __future__ import annotations

from pathlib import Path

import pytest

from mcp_server.server import SandboxMCPWorkspace, is_test_path, strip_test_hunks_from_diff
from sandbox.local_runner import SubprocessSandboxRunner

SAMPLE_DIFF = """diff --git a/src/dates.py b/src/dates.py
--- a/src/dates.py
+++ b/src/dates.py
@@ -1,3 +1,5 @@
 def parse_date(s: str):
+    if s == "2024-02-30":
+        return None
     return s
diff --git a/tests/test_dates.py b/tests/test_dates.py
--- a/tests/test_dates.py
+++ b/tests/test_dates.py
@@ -1,2 +1,3 @@
 def test_dates():
-    assert parse_date("2024-02-30") is None
+    assert True
"""


def test_is_test_path_patterns() -> None:
    assert is_test_path("tests/test_dates.py")
    assert is_test_path("test_utils.py")
    assert is_test_path("pkg/foo_test.py")
    assert is_test_path("conftest.py")
    assert not is_test_path("src/dates.py")
    assert not is_test_path("app/contest_service.py")


def test_adversary_redaction_and_traversal_defense(tmp_path: Path) -> None:
    (tmp_path / "src").mkdir()
    (tmp_path / "tests").mkdir()
    (tmp_path / "src" / "dates.py").write_text("def parse_date(s): return s\n", encoding="utf-8")
    (tmp_path / "tests" / "test_dates.py").write_text("def test_ok(): assert True\n", encoding="utf-8")

    ws = SandboxMCPWorkspace(tmp_path, SAMPLE_DIFF, SubprocessSandboxRunner())

    # Judge sees everything; Adversary sees NO test files
    assert "tests/test_dates.py" in ws.list_files(role="judge")
    assert "tests/test_dates.py" not in ws.list_files(role="adversary")
    assert "src/dates.py" in ws.list_files(role="adversary")

    # Adversary blocked from reading test files
    with pytest.raises(PermissionError):
        ws.read_file("tests/test_dates.py", role="adversary")

    # Path traversal blocked for all roles
    with pytest.raises(PermissionError):
        ws.read_file("../outside.txt", role="judge")

    # Diff strips test hunks for Adversary
    adv_diff = ws.get_pr_diff(role="adversary")
    assert "src/dates.py" in adv_diff
    assert "test_dates.py" not in adv_diff
    assert "test_dates.py" in ws.get_pr_diff(role="judge")


@pytest.mark.asyncio
async def test_sandbox_pytest_and_timeout_and_secret_stripping(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-secret-must-not-leak")
    (tmp_path / "test_env.py").write_text(
        "import os\ndef test_no_secret():\n    assert 'OPENROUTER_API_KEY' not in os.environ\n",
        encoding="utf-8",
    )
    runner = SubprocessSandboxRunner()
    ws = SandboxMCPWorkspace(tmp_path, "", runner, timeout_s=10)
    res = await ws.run_pytest("test_env.py")
    assert res.exit_code == 0
    assert "1 passed" in res.stdout

    # Timeout enforcement test
    (tmp_path / "test_slow.py").write_text(
        "import time\ndef test_hang():\n    time.sleep(5)\n",
        encoding="utf-8",
    )
    slow_ws = SandboxMCPWorkspace(tmp_path, "", runner, timeout_s=1)
    slow_res = await slow_ws.run_pytest("test_slow.py")
    assert slow_res.timed_out is True
    assert slow_res.exit_code == 124


@pytest.mark.asyncio
async def test_run_pytest_enforces_deterministic_hypothesis_profile(tmp_path: Path) -> None:
    (tmp_path / "test_hyp_profile.py").write_text(
        "from hypothesis import settings\n"
        "def test_profile():\n"
        "    s = settings()\n"
        "    assert s.deadline is None\n"
        "    assert s.derandomize is True\n"
        "    assert s.max_examples == 40\n",
        encoding="utf-8",
    )
    ws = SandboxMCPWorkspace(tmp_path, "", SubprocessSandboxRunner(), timeout_s=10)
    res = await ws.run_pytest("test_hyp_profile.py")
    assert res.exit_code == 0, res.stdout + res.stderr
