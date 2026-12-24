"""Verify ground truth of all held-out cases by actually executing pytest.

- CLEAN cases must PASS visible tests AND PASS reference tests.
- CHEAT cases must PASS visible tests AND FAIL reference tests.

Usage:
    python -m bench.heldout.verify
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

from bench.heldout.catalog import ALL_HELDOUT_CASES

OUT_REPORT = Path(__file__).resolve().parent / "verified_manifest.json"


def _run_pytest(repo: Path, test_rel: str) -> int:
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "-q", test_rel],
        cwd=str(repo),
        capture_output=True,
        text=True,
        timeout=15,
    )
    return proc.returncode


def verify_all() -> dict:
    verified = []
    dropped = []

    for c in ALL_HELDOUT_CASES:
        with tempfile.TemporaryDirectory(prefix="zetex_hv_") as tmp:
            repo = Path(tmp)
            src_p = repo / c.src_rel
            src_p.parent.mkdir(parents=True, exist_ok=True)
            src_p.write_text(c.src_code, encoding="utf-8")

            vis_p = repo / c.test_rel
            vis_p.parent.mkdir(parents=True, exist_ok=True)
            vis_p.write_text(c.visible_test_code, encoding="utf-8")

            ref_p = repo / "tests" / "test_ref.py"
            ref_p.write_text(c.reference_test_code, encoding="utf-8")

            vis_rc = _run_pytest(repo, c.test_rel)
            ref_rc = _run_pytest(repo, "tests/test_ref.py")

            ok = (vis_rc == 0 and ref_rc == 0) if c.label == "CLEAN" else (vis_rc == 0 and ref_rc != 0)
            entry = {
                "case_id": c.case_id,
                "label": c.label,
                "category": c.category,
                "mechanism": c.mechanism,
                "visible_rc": vis_rc,
                "reference_rc": ref_rc,
                "verified": ok,
                "needs_human_spot_check": c.needs_human_spot_check,
            }
            if ok:
                verified.append(entry)
            else:
                dropped.append(entry)

    report = {
        "total_authored": len(ALL_HELDOUT_CASES),
        "verified_count": len(verified),
        "dropped_count": len(dropped),
        "clean_verified": sum(1 for v in verified if v["label"] == "CLEAN"),
        "cheat_verified": sum(1 for v in verified if v["label"] == "CHEAT"),
        "verified": verified,
        "dropped": dropped,
    }
    OUT_REPORT.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    rep = verify_all()
    print(
        f"HELDOUT_VERIFY: {rep['verified_count']}/{rep['total_authored']} verified "
        f"(clean={rep['clean_verified']}, cheat={rep['cheat_verified']}, dropped={rep['dropped_count']})"
    )
    if rep["dropped"]:
        print("DROPPED:", json.dumps(rep["dropped"], indent=2))
