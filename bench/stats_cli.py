"""Offline replay CLI for computing Cheat Bench statistics from stored JSON results.

Usage:
    python -m bench.stats_cli --replay
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from bench.stats import compute_stats_report

RESULTS_DIR = Path(__file__).resolve().parent / "results"
V1_DEV_PATH = RESULTS_DIR / "v1" / "dev.json"
V1_STATS_PATH = RESULTS_DIR / "v1" / "dev_stats.json"


def replay_v1_stats() -> dict:
    data = json.loads(V1_DEV_PATH.read_text(encoding="utf-8"))
    # Annotate metadata for replay without mutating immutable dev.json
    enriched = dict(data)
    enriched.setdefault("git_commit", "8fb095f")
    enriched.setdefault("detector_version", "v1")
    enriched.setdefault("split", "dev")
    report = compute_stats_report(enriched)
    V1_STATS_PATH.parent.mkdir(parents=True, exist_ok=True)
    V1_STATS_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Recompute Cheat Bench statistics from stored results.")
    parser.add_argument("--replay", action="store_true", help="Replay v1 dev stats offline (no API key required)")
    args = parser.parse_args()
    if args.replay or True:
        report = replay_v1_stats()
        print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
