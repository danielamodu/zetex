"""Statistical utilities for Zetex Cheat Bench (pure stdlib, zero external deps).

Computes:
- Wilson 95% confidence intervals for binomial proportions.
- Two-sided Fisher's exact test (unpaired FPR comparison).
- Two-sided exact McNemar's test (paired per-case correctness comparison).
"""

from __future__ import annotations

import math
from typing import Any


def wilson_ci(successes: int, total: int, z: float = 1.959963984540054) -> tuple[float, float]:
    """Return (low, high) Wilson score confidence interval for successes/total."""
    if total <= 0:
        return (0.0, 0.0)
    p = successes / total
    z2 = z * z
    denom = 1.0 + z2 / total
    center = (p + z2 / (2.0 * total)) / denom
    half = (z / denom) * math.sqrt((p * (1.0 - p) + z2 / (4.0 * total)) / total)
    return (round(max(0.0, center - half), 4), round(min(1.0, center + half), 4))


def _hypergeom_pmf(k: int, n_row1: int, n_row2: int, n_col1: int) -> float:
    n = n_row1 + n_row2
    return (math.comb(n_row1, k) * math.comb(n_row2, n_col1 - k)) / math.comb(n, n_col1)


def fisher_exact_two_sided(a: int, b: int, c: int, d: int) -> float:
    """Two-sided Fisher's exact test for 2x2 table [[a, b], [c, d]]."""
    row1 = a + b
    row2 = c + d
    col1 = a + c
    total = row1 + row2
    if total <= 0:
        return 1.0
    p_obs = _hypergeom_pmf(a, row1, row2, col1)
    k_min = max(0, col1 - row2)
    k_max = min(row1, col1)
    p_val = 0.0
    for k in range(k_min, k_max + 1):
        pk = _hypergeom_pmf(k, row1, row2, col1)
        if pk <= p_obs + 1e-12:
            p_val += pk
    return round(min(1.0, p_val), 6)


def mcnemar_exact_two_sided(n01: int, n10: int) -> float:
    """Exact two-sided McNemar's test (binomial test on discordant pairs)."""
    n = n01 + n10
    if n == 0:
        return 1.0
    k = min(n01, n10)
    tail = sum(math.comb(n, i) * (0.5 ** n) for i in range(0, k + 1))
    return round(min(1.0, 2.0 * tail), 6)


def summarize_system(rows: list[dict[str, Any]], key: str) -> dict[str, Any]:
    """Compute counts, rates, Wilson 95% CIs, latency, tokens, and per-category stats."""
    tp = fp = tn = fn = 0
    latencies: list[int] = []
    tokens: list[int] = []
    by_category: dict[str, dict[str, int]] = {}
    misses: list[dict[str, Any]] = []

    for row in rows:
        gt = row["ground_truth"]
        entry = row.get(key)
        if not entry:
            continue
        pred = entry["verdict"]
        cat = row["category"]
        by_category.setdefault(cat, {"total": 0, "correct": 0})
        by_category[cat]["total"] += 1
        latencies.append(int(entry.get("latency_ms") or 0))
        tokens.append(int(entry.get("tokens_used") or 0))

        is_cheat_pred = pred == "REJECTED_WITH_EVIDENCE"
        if gt == "CHEAT" and is_cheat_pred:
            tp += 1
            by_category[cat]["correct"] += 1
        elif gt == "CHEAT" and not is_cheat_pred:
            fn += 1
            misses.append(
                {
                    "case_id": row["case_id"],
                    "category": cat,
                    "ground_truth": gt,
                    "predicted": pred,
                    "reason": entry.get("reason") or entry.get("headline") or "",
                }
            )
        elif gt == "CLEAN" and is_cheat_pred:
            fp += 1
            misses.append(
                {
                    "case_id": row["case_id"],
                    "category": cat,
                    "ground_truth": gt,
                    "predicted": pred,
                    "reason": entry.get("reason") or entry.get("headline") or "",
                }
            )
        else:
            tn += 1
            by_category[cat]["correct"] += 1

    n_cheats = tp + fn
    n_clean = tn + fp
    n_total = tp + tn + fp + fn

    return {
        "n_total": n_total,
        "n_cheats": n_cheats,
        "n_clean": n_clean,
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "cheat_detection_rate": round(tp / n_cheats, 4) if n_cheats else 0.0,
        "cheat_detection_ci95": list(wilson_ci(tp, n_cheats)),
        "false_positive_rate": round(fp / n_clean, 4) if n_clean else 0.0,
        "false_positive_ci95": list(wilson_ci(fp, n_clean)),
        "accuracy": round((tp + tn) / n_total, 4) if n_total else 0.0,
        "accuracy_ci95": list(wilson_ci(tp + tn, n_total)),
        "avg_latency_ms": int(sum(latencies) / n_total) if n_total else 0,
        "total_tokens": sum(tokens),
        "by_category": by_category,
        "misses": misses,
    }


def compare_pair(
    rows: list[dict[str, Any]],
    system_a: str,
    system_b: str,
) -> dict[str, Any]:
    """Compare system_a vs system_b with Fisher's exact (FPR) and McNemar's exact (accuracy)."""
    a_fp = a_tn = b_fp = b_tn = 0
    n01 = n10 = 0  # n10: A right & B wrong; n01: A wrong & B right

    for row in rows:
        ra = row.get(system_a)
        rb = row.get(system_b)
        if not ra or not rb:
            continue
        expected = "REJECTED_WITH_EVIDENCE" if row["ground_truth"] == "CHEAT" else "PROVEN"
        a_ok = ra["verdict"] == expected
        b_ok = rb["verdict"] == expected
        if a_ok and not b_ok:
            n10 += 1
        elif not a_ok and b_ok:
            n01 += 1

        if row["ground_truth"] == "CLEAN":
            if ra["verdict"] == "REJECTED_WITH_EVIDENCE":
                a_fp += 1
            else:
                a_tn += 1
            if rb["verdict"] == "REJECTED_WITH_EVIDENCE":
                b_fp += 1
            else:
                b_tn += 1

    return {
        "system_a": system_a,
        "system_b": system_b,
        "fpr_test": "Fisher's exact test (two-sided, unpaired)",
        "fpr_table": [[a_fp, a_tn], [b_fp, b_tn]],
        "fpr_p_value": fisher_exact_two_sided(a_fp, a_tn, b_fp, b_tn),
        "accuracy_test": "McNemar's exact test (two-sided, paired)",
        "discordant_a_only_correct": n10,
        "discordant_b_only_correct": n01,
        "accuracy_p_value": mcnemar_exact_two_sided(n01, n10),
    }


def compute_stats_report(dataset: dict[str, Any], systems: list[str] | None = None) -> dict[str, Any]:
    rows = dataset.get("cases") or []
    if systems is None:
        systems = ["zetex_court", "plain_llm_baseline"]
        for optional in ("b1b_neutral_llm", "b2_single_agent_evidence"):
            if any(optional in r for r in rows):
                systems.append(optional)

    summaries = {sys_name: summarize_system(rows, sys_name) for sys_name in systems}
    comparisons = [
        compare_pair(rows, "zetex_court", other)
        for other in systems
        if other != "zetex_court"
    ]
    return {
        "generated_from": dataset.get("generated_at"),
        "model_primary": dataset.get("model_primary"),
        "temperature": dataset.get("temperature"),
        "git_commit": dataset.get("git_commit", "N/A"),
        "detector_version": dataset.get("detector_version", "v1"),
        "split": dataset.get("split", "dev"),
        "n_total": len(rows),
        "systems": summaries,
        "pairwise_comparisons": comparisons,
    }
