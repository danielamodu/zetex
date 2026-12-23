from __future__ import annotations

import os
import time
from pathlib import Path

import pytest

from app.github_ingest import (
    WORKSPACE_ROOT,
    UnsupportedPRError,
    _check_offline_imports,
    parse_github_pr_url,
    reap_stale_workspaces,
)


def test_parse_github_pr_url() -> None:
    assert parse_github_pr_url("https://github.com/psf/requests/pull/1234") == (
        "psf",
        "requests",
        1234,
    )
    assert parse_github_pr_url("https://github.com/owner/repo/pull/9/files") == (
        "owner",
        "repo",
        9,
    )
    with pytest.raises(UnsupportedPRError) as exc:
        parse_github_pr_url("https://gitlab.com/owner/repo/merge_requests/1")
    assert exc.value.code == "INVALID_PR_URL"


def test_offline_import_preflight_detects_missing_third_party(tmp_path: Path) -> None:
    (tmp_path / "src").mkdir()
    (tmp_path / "src" / "mod.py").write_text(
        "import json\nimport totally_nonexistent_pkg_xyz\n",
        encoding="utf-8",
    )
    missing = _check_offline_imports(tmp_path, ["src/mod.py"])
    assert missing == ["totally_nonexistent_pkg_xyz"]


def test_workspace_reaper_cleans_stale_dirs() -> None:
    WORKSPACE_ROOT.mkdir(parents=True, exist_ok=True)
    stale = WORKSPACE_ROOT / "stale_test_dir_999"
    stale.mkdir(exist_ok=True)
    old_time = time.time() - (20 * 60)
    os.utime(stale, (old_time, old_time))

    removed = reap_stale_workspaces(max_age_minutes=15)
    assert removed >= 1
    assert not stale.exists()
