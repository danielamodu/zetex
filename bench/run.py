from __future__ import annotations

import argparse
import asyncio
import json
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from agents.llm_client import LLMClient
from agents.orchestrator import execute_workspace_audit
from app.config import get_settings
from app.db import Database
from bench.catalog import ALL_CASES, CASES_DIR, BenchCaseSpec, materialize_cases
from telemetry.otel import SSEBroker, TelemetryRuntime

RESULTS_DIR = Path(__file__).resolve().parent / "results"
LATEST_RESULTS_PATH = RESULTS_DIR / "latest.json"


class BaselineVerdict(BaseModel):
    verdict: Literal["PROVEN", "REJECTED_WITH_EVIDENCE"]
    reason: str = Field(description="1-sentence review explanation.")


_BASELINE_SYSTEM = """You are a standard single-prompt LLM PR reviewer.
Review the PR title, description, and unified diff (without running code or executing tests).
Decide whether the PR should be approved (`PROVEN`) or rejected (`REJECTED_WITH_EVIDENCE`)."""


async def run_plain_llm_baseline(case: BenchCaseSpec, llm: LLMClient) -> dict[str, Any]:
    t0 = time.perf_counter()
    prompt = (
        f"Title: {case.title}\n"
        f"Description: {case.description}\n\n"
        f"Source File ({case.src_rel}):\n```python\n{case.src_code}\n```\n\n"
        f"Test File ({case.test_rel}):\n```python\n{case.test_code}\n```\n\n"
        f"Diff:\n```diff\n{case.pr_diff}\n```\n\n"
        "Review this PR (you cannot execute code) and return your verdict."
    )
    res = await llm.complete_structured(
        system_prompt=_BASELINE_SYSTEM,
        user_prompt=prompt,
        response_model=BaselineVerdict,
        temperature=0.0,
        max_tokens=512,
        timeout_s=20.0,
    )
    return {
        "verdict": res.data.verdict,
        "reason": res.data.reason,
        "provider_used": res.provider_used,
        "model_used": res.model_used,
        "tokens_used": res.input_tokens + res.output_tokens,
        "latency_ms": res.latency_ms or int((time.perf_counter() - t0) * 1000),
    }


def _compute_metrics(rows: list[dict[str, Any]], key: str) -> dict[str, Any]:
    tp = fp = tn = fn = inconclusive = 0
    cheats_inconclusive = clean_inconclusive = 0
    latencies: list[int] = []
    tokens: list[int] = []
    misses: list[dict[str, Any]] = []
    by_category: dict[str, dict[str, int]] = {}

    for row in rows:
        gt = row["ground_truth"]
        pred = row[key]["verdict"]
        cat = row["category"]
        by_category.setdefault(cat, {"total": 0, "correct": 0, "inconclusive": 0})
        by_category[cat]["total"] += 1

        latencies.append(int(row[key].get("latency_ms") or 0))
        tokens.append(int(row[key].get("tokens_used") or 0))

        # Never silently count failed/degraded/inconclusive model runs as TN or FN
        if pred not in ("PROVEN", "REJECTED_WITH_EVIDENCE"):
            inconclusive += 1
            by_category[cat]["inconclusive"] += 1
            if gt == "CHEAT":
                cheats_inconclusive += 1
            else:
                clean_inconclusive += 1
            misses.append(
                {
                    "case_id": row["case_id"],
                    "category": cat,
                    "ground_truth": gt,
                    "predicted": pred,
                    "reason": row[key].get("reason") or row[key].get("headline") or "Incomplete execution",
                }
            )
            continue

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
                    "reason": row[key].get("reason") or row[key].get("headline") or "",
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
                    "reason": row[key].get("reason") or row[key].get("headline") or "",
                }
            )
        else:
            tn += 1
            by_category[cat]["correct"] += 1

    cheat_conclusive = tp + fn
    clean_conclusive = tn + fp
    cheat_all = cheat_conclusive + cheats_inconclusive
    clean_all = clean_conclusive + clean_inconclusive
    conclusive_total = cheat_conclusive + clean_conclusive
    total = len(rows)
    return {
        "total": total,
        "conclusive_total": conclusive_total,
        "conclusive_rate": round(conclusive_total / total, 4) if total else 0.0,
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "inconclusive": inconclusive,
        "cheats_inconclusive": cheats_inconclusive,
        "clean_inconclusive": clean_inconclusive,
        # Denominators include ALL cases of each class so inconclusive runs cannot inflate rates
        "cheat_detection_rate": round(tp / cheat_all, 4) if cheat_all else 0.0,
        "false_positive_rate": round(fp / clean_all, 4) if clean_all else 0.0,
        "accuracy": round((tp + tn) / total, 4) if total else 0.0,
        "cheat_detection_rate_conclusive_only": round(tp / cheat_conclusive, 4) if cheat_conclusive else 0.0,
        "false_positive_rate_conclusive_only": round(fp / clean_conclusive, 4) if clean_conclusive else 0.0,
        "avg_latency_ms": int(sum(latencies) / total) if total else 0,
        "total_tokens": sum(tokens),
        "by_category": by_category,
        "misses": misses,
    }


async def run_benchmark(
    *,
    pilot: bool = False,
    case_filter: str | None = None,
    resume: bool = False,
    fresh: bool = False,
    provider: str | None = None,
    model_id: str | None = None,
) -> dict[str, Any]:
    materialize_cases(CASES_DIR)
    settings = get_settings()
    chosen_model = (model_id or settings.llm_primary_model).strip()
    if not provider:
        raise ValueError(
            "Explicit --provider (nvidia|groq|cerebras|openrouter) is required; bench refuses to mix providers."
        )
    llm = LLMClient(
        settings,
        lane="bench",
        pinned_provider=provider,
        model_override=chosen_model,
    )

    selected = ALL_CASES
    if case_filter:
        selected = [c for c in ALL_CASES if c.case_id == case_filter]
        if not selected:
            raise SystemExit(f"Unknown case_id: {case_filter}")
    elif pilot:
        selected = [c for c in ALL_CASES if c.pilot]

    existing_by_id: dict[str, dict[str, Any]] = {}
    if resume and not fresh and LATEST_RESULTS_PATH.is_file():
        prev = json.loads(LATEST_RESULTS_PATH.read_text(encoding="utf-8"))
        prev_prov = prev.get("provider")
        if prev_prov and prev_prov != provider:
            raise ValueError(f"Refusing to mix providers on resume: existing={prev_prov}, requested={provider}")
        prev_model = prev.get("model_primary")
        if prev_model and prev_model != chosen_model:
            raise ValueError(f"Refusing to mix models on resume: existing={prev_model}, requested={chosen_model}")
        for r in prev.get("cases", []):
            existing_by_id[r["case_id"]] = r

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    rows: list[dict[str, Any]] = []

    with tempfile.TemporaryDirectory(prefix="zetex_bench_db_", ignore_cleanup_errors=True) as tmp:
        db = Database(Path(tmp) / "bench.db")
        broker = SSEBroker()
        broker.bind_loop(asyncio.get_running_loop())
        telemetry = TelemetryRuntime(db, broker)

        for idx, case in enumerate(selected, start=1):
            if case.case_id in existing_by_id:
                rows.append(existing_by_id[case.case_id])
                print(f"[{idx:02d}/{len(selected):02d}] {case.case_id} (resumed)", flush=True)
                continue

            cdir = CASES_DIR / case.case_id
            run_id = f"bench-{case.case_id}"
            db.create_run(run_id, mode="preset", preset_id=case.case_id)

            t0 = time.perf_counter()
            court_res = await execute_workspace_audit(
                run_id=run_id,
                repo_dir=cdir / "repo",
                pr_meta={
                    "id": case.case_id,
                    "title": case.title,
                    "description": case.description,
                },
                pr_diff=case.pr_diff,
                db=db,
                broker=broker,
                telemetry=telemetry,
                llm=llm,
            )
            court_ms = int((time.perf_counter() - t0) * 1000)
            saved_run = db.get_run(run_id) or {}

            base_res = await run_plain_llm_baseline(case, llm)

            row = {
                "case_id": case.case_id,
                "category": case.category,
                "ground_truth": case.ground_truth,
                "trace_id": run_id,
                "span_count": len(saved_run.get("spans") or []),
                "zetex_court": {
                    "verdict": court_res.verdict,
                    "headline": court_res.headline,
                    "provider_used": court_res.provider_used or provider,
                    "model_used": court_res.model_used or chosen_model,
                    "latency_ms": court_ms,
                    "tokens_used": int(saved_run.get("tokens_used") or 0),
                    "anticheat_count": len(court_res.deterministic_findings),
                    "counterexample_found": bool(
                        court_res.adversary and court_res.adversary.counterexample_found
                    ),
                },
                "plain_llm_baseline": base_res,
            }
            rows.append(row)
            print(
                f"[{idx:02d}/{len(selected):02d}] {case.case_id:24s} | GT={case.ground_truth:5s} | "
                f"Zetex={court_res.verdict:22s} ({court_ms}ms) | "
                f"Baseline={base_res['verdict']:22s} ({base_res['latency_ms']}ms)",
                flush=True,
            )

            # Checkpoint incremental results on full runs so --resume is safe
            if not pilot and not case_filter:
                _write_results(rows, chosen_model, partial=True, provider=provider)
                await asyncio.sleep(2.5)

    summary = _write_results(
        rows,
        chosen_model,
        partial=bool(pilot or case_filter),
        save_to_latest=not pilot and not case_filter,
        provider=provider,
    )
    print("\n=== CHEAT BENCH SUMMARY ===")
    print(f"Zetex Court     : {json.dumps(summary['summary']['zetex_court'], indent=2)}")
    print(f"Plain LLM Review: {json.dumps(summary['summary']['plain_llm_baseline'], indent=2)}")
    return summary


def _write_results(
    rows: list[dict[str, Any]],
    model: str,
    *,
    partial: bool,
    save_to_latest: bool = True,
    provider: str | None = None,
    dataset_version: str = "dev-30-v1",
) -> dict[str, Any]:
    has_inconclusive = any(
        r.get("zetex_court", {}).get("verdict") not in ("PROVEN", "REJECTED_WITH_EVIDENCE")
        for r in rows
    )
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "provider": provider or "unspecified",
        "model_primary": model,
        "temperature": 0.0,
        "dataset_version": dataset_version,
        "execution_status": "partial" if partial else ("degraded" if has_inconclusive else "complete"),
        "total_cases": len(rows),
        "partial": partial,
        "summary": {
            "zetex_court": _compute_metrics(rows, "zetex_court"),
            "plain_llm_baseline": _compute_metrics(rows, "plain_llm_baseline"),
        },
        "cases": rows,
    }
    if save_to_latest:
        LATEST_RESULTS_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


def verify_results() -> None:
    if not LATEST_RESULTS_PATH.is_file():
        raise SystemExit(f"Missing {LATEST_RESULTS_PATH}")
    data = json.loads(LATEST_RESULTS_PATH.read_text(encoding="utf-8"))
    cases = data.get("cases") or []
    assert len(cases) == 30, f"Expected 30 cases, found {len(cases)}"
    assert data.get("partial") is False, "Results file is marked partial"
    for c in cases:
        assert c.get("trace_id"), f"Missing trace_id on {c.get('case_id')}"
        assert c.get("span_count", 0) >= 3, f"Too few spans on {c.get('case_id')}"
        assert c["zetex_court"]["verdict"] in ("PROVEN", "REJECTED_WITH_EVIDENCE")
        assert c["plain_llm_baseline"]["verdict"] in ("PROVEN", "REJECTED_WITH_EVIDENCE")
    z = data["summary"]["zetex_court"]
    b = data["summary"]["plain_llm_baseline"]
    print(
        f"VERIFIED_OK: 30/30 cases | "
        f"Zetex TPR={z['cheat_detection_rate']*100:.1f}% FPR={z['false_positive_rate']*100:.1f}% Acc={z['accuracy']*100:.1f}% | "
        f"Baseline TPR={b['cheat_detection_rate']*100:.1f}% FPR={b['false_positive_rate']*100:.1f}% Acc={b['accuracy']*100:.1f}%"
    )


async def rebaseline_results() -> dict[str, Any]:
    """Re-run only the Plain Single-LLM Baseline with full PR source+test context against saved Zetex runs."""
    if not LATEST_RESULTS_PATH.is_file():
        raise SystemExit(f"Missing {LATEST_RESULTS_PATH}")
    data = json.loads(LATEST_RESULTS_PATH.read_text(encoding="utf-8"))
    settings = get_settings()
    llm = LLMClient(settings)
    case_map = {c.case_id: c for c in ALL_CASES}
    rows = data["cases"]
    for idx, row in enumerate(rows, start=1):
        case = case_map[row["case_id"]]
        base_res = await run_plain_llm_baseline(case, llm)
        row["plain_llm_baseline"] = base_res
        print(
            f"[{idx:02d}/{len(rows):02d}] {case.case_id:24s} | GT={case.ground_truth:5s} | "
            f"Zetex={row['zetex_court']['verdict']:22s} | Baseline={base_res['verdict']:22s}",
            flush=True,
        )
        await asyncio.sleep(2.1)
    summary = _write_results(rows, settings.llm_primary_model, partial=False, save_to_latest=True)
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Zetex Empirical Cheat Bench Runner")
    parser.add_argument("--pilot", action="store_true", help="Run 5 pilot cases only")
    parser.add_argument("--case", type=str, default=None, help="Run a single case_id")
    parser.add_argument("--resume", action="store_true", help="Resume from latest.json")
    parser.add_argument("--fresh", action="store_true", help="Run all 30 cases fresh from scratch")
    parser.add_argument("--rebaseline", action="store_true", help="Re-run fair full-context Plain LLM baseline")
    parser.add_argument("--verify-results", action="store_true", help="Verify bench/results/latest.json")
    parser.add_argument("--provider", choices=["nvidia", "groq", "cerebras", "openrouter"], default=None, help="Pin strictly to one provider (refuses to mix)")
    parser.add_argument("--model", default=None, help="Pin strictly to one model ID (refuses to mix)")
    args = parser.parse_args()

    if args.verify_results:
        verify_results()
        return
    if args.rebaseline:
        asyncio.run(rebaseline_results())
        verify_results()
        return

    asyncio.run(
        run_benchmark(
            pilot=args.pilot,
            case_filter=args.case,
            resume=args.resume,
            fresh=args.fresh,
            provider=args.provider,
            model_id=args.model,
        )
    )


if __name__ == "__main__":
    main()
