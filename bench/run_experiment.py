"""Pre-registered Same-Family vs Cross-Family experiment runner.

Guarantees:
- Never modifies bench/results/v1/ or bench/results/v2/.
- Requires explicit single --provider and refuses to mix providers or models within a run.
- Reports Detection (TPR), False Positives (FPR), Accuracy, Wilson 95% CIs,
  and exact two-sided McNemar's paired test p-value.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(REPO_ROOT / "backend") not in sys.path:
    sys.path.insert(0, str(REPO_ROOT / "backend"))

from bench.stats import compare_pair, summarize_system

EXPERIMENTS_DIR = REPO_ROOT / "bench" / "results" / "experiments"


def validate_experiment_invariants(
    *,
    provider: str,
    same_model: str,
    cross_model: str,
    existing_payload: dict[str, Any] | None = None,
) -> None:
    """Enforce single provider and no model mixing within an experiment run."""
    if not provider or provider.strip().lower() not in ("nvidia", "groq", "cerebras", "openrouter"):
        raise ValueError(f"Explicit single --provider is required, got: {provider!r}")
    if same_model.strip() == cross_model.strip():
        raise ValueError("Cross-family experiment requires different same_model and cross_model IDs.")
    if existing_payload:
        if existing_payload.get("provider") != provider:
            raise ValueError(
                f"Refusing to mix providers: existing={existing_payload.get('provider')} vs {provider}"
            )
        if (
            existing_payload.get("same_family_model") != same_model
            or existing_payload.get("cross_family_model") != cross_model
        ):
            raise ValueError("Refusing to mix models inside an existing experiment run.")


def score_cross_family_experiment(
    *,
    name: str,
    split: str,
    provider: str,
    same_family_model: str,
    cross_family_model: str,
    rows: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute Wilson 95% CIs and paired McNemar's test from stored per-case arm outputs."""
    validate_experiment_invariants(
        provider=provider,
        same_model=same_family_model,
        cross_model=cross_family_model,
    )
    same_summary = summarize_system(rows, "same_family")
    cross_summary = summarize_system(rows, "cross_family")
    paired = compare_pair(rows, "cross_family", "same_family")
    return {
        "experiment_name": name,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "split": split,
        "provider": provider,
        "same_family_model": same_family_model,
        "cross_family_model": cross_family_model,
        "n_total": len(rows),
        "arms": {
            "same_family": same_summary,
            "cross_family": cross_summary,
        },
        "paired_comparison": paired,
        "cases": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Score or validate a pre-registered cross-family experiment")
    parser.add_argument("--name", required=True)
    parser.add_argument("--split", choices=["dev", "heldout"], required=True)
    parser.add_argument("--provider", choices=["nvidia", "groq", "cerebras", "openrouter"], required=True)
    parser.add_argument("--same-model", default="openai/gpt-oss-120b")
    parser.add_argument("--cross-model", required=True)
    parser.add_argument("--input", required=True, help="JSON file containing recorded per-case arm rows")
    args = parser.parse_args()

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    rows = list(payload.get("cases") or [])
    report = score_cross_family_experiment(
        name=args.name,
        split=args.split,
        provider=args.provider,
        same_family_model=args.same_model,
        cross_family_model=args.cross_model,
        rows=rows,
    )
    EXPERIMENTS_DIR.mkdir(parents=True, exist_ok=True)
    out = EXPERIMENTS_DIR / f"{args.name}.json"
    out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Wrote experiment report -> {out} (McNemar p={report['paired_comparison']['accuracy_p_value']})")


if __name__ == "__main__":
    main()
