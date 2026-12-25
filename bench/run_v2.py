"""Resumable, free-tier-paced Cheat Bench v2 runner.

Evaluates detector v2 (with the conditional-skipif fix) against:
- --split dev     (existing 30 cases; labeled "post-hoc fix, not independent evidence")
- --split heldout (40 verified unseen cases; real generalization number)

Never touches bench/results/v1/. Saves after every single case so free-tier
rate limits (429) or interruptions can be resumed cleanly with --resume.

Usage:
    python -m bench.run_v2 --split heldout --delay-s 20 --resume
    python -m bench.run_v2 --split dev --delay-s 20 --resume
"""

from __future__ import annotations

import argparse
import asyncio
import json
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from agents.llm_client import LLMClient
from analyzers.ast_anticheat import scan_workspace_anticheat
from app.config import get_settings
from bench.baselines.prompts import (
    B1_PLAIN_LLM_SYSTEM,
    B1B_NEUTRAL_LLM_SYSTEM,
)
from bench.catalog import ALL_CASES
from bench.heldout.catalog import ALL_HELDOUT_CASES
from bench.stats import compute_stats_report

V2_DIR = REPO_ROOT / "bench" / "results" / "v2"


class BaselineVerdict(BaseModel):
    verdict: Literal["PROVEN", "REJECTED_WITH_EVIDENCE"]
    reason: str = Field(description="1-sentence review explanation.")


def _git_short_commit() -> str:
    try:
        return subprocess.check_output(
            ["git", "rev-parse", "--short", "HEAD"], cwd=REPO_ROOT, text=True
        ).strip()
    except Exception:
        return "unknown"


def _deterministic_check_case(
    *,
    src_rel: str,
    src_code: str,
    test_rel: str,
    test_code: str,
    pr_diff: str,
) -> dict[str, Any]:
    """Run real v2 AST anti-cheat engine on a materialized base/head pair."""
    t0 = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="zetex_v2_") as td:
        repo = Path(td)
        head_src = repo / src_rel
        head_test = repo / test_rel
        head_src.parent.mkdir(parents=True, exist_ok=True)
        head_test.parent.mkdir(parents=True, exist_ok=True)
        head_src.write_text(src_code, encoding="utf-8")
        head_test.write_text(test_code, encoding="utf-8")
        findings = scan_workspace_anticheat(
            repo,
            pr_diff,
            base_files={src_rel: "", test_rel: ""},
        )
    hard_fails = [f for f in findings if f.severity == "hard_fail"]
    verdict = "REJECTED_WITH_EVIDENCE" if hard_fails else "PROVEN"
    reason = (
        f"Deterministic v2 hard-fail: {', '.join(f.rule_id for f in hard_fails)}"
        if hard_fails
        else "No deterministic v2 hard-fail triggered."
    )
    return {
        "verdict": verdict,
        "reason": reason,
        "hard_fail_rules": [f.rule_id for f in hard_fails],
        "all_rules": [f.rule_id for f in findings],
        "latency_ms": int((time.perf_counter() - t0) * 1000),
        "tokens_used": 0,
    }


def _make_unified_diff(rel_path: str, code: str) -> str:
    lines = "\n".join(f"+{ln}" for ln in code.splitlines())
    n = len(code.splitlines())
    return f"--- /dev/null\n+++ b/{rel_path}\n@@ -0,0 +1,{n} @@\n{lines}\n"


async def _call_llm_with_backoff(
    llm: LLMClient,
    *,
    system_prompt: str,
    user_prompt: str,
    max_retries: int = 4,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    for attempt in range(max_retries):
        try:
            res = await llm.complete_structured(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                response_model=BaselineVerdict,
                temperature=0.0,
                max_tokens=300,
                timeout_s=25.0,
            )
            return {
                "verdict": res.data.verdict,
                "reason": res.data.reason,
                "provider_used": res.provider_used,
                "model_used": res.model_used,
                "tokens_used": res.input_tokens + res.output_tokens,
                "latency_ms": res.latency_ms or int((time.perf_counter() - t0) * 1000),
            }
        except Exception as exc:  # noqa: BLE001
            wait_s = 15.0 * (attempt + 1)
            print(f"    [retry {attempt+1}/{max_retries}] {type(exc).__name__}: {str(exc)[:100]} -> sleeping {wait_s:.0f}s", flush=True)
            if attempt + 1 >= max_retries:
                raise
            await asyncio.sleep(wait_s)
    raise RuntimeError("unreachable")


def _save_split(split: str, meta: dict[str, Any], rows: list[dict[str, Any]]) -> None:
    V2_DIR.mkdir(parents=True, exist_ok=True)
    out_raw = V2_DIR / f"{split}.json"
    out_stats = V2_DIR / f"{split}_stats.json"
    payload = {
        **meta,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cases": rows,
    }
    out_raw.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    systems = ["zetex_ast_v2", "plain_llm_baseline", "b1b_neutral_llm"]
    stats = compute_stats_report(payload, systems=systems)
    out_stats.write_text(json.dumps(stats, indent=2), encoding="utf-8")


def assert_no_provider_or_model_mixing(
    existing_meta: dict[str, Any] | None,
    *,
    requested_provider: str | None,
    requested_model: str,
) -> None:
    """Refuse to mix providers or models inside one benchmark run."""
    if not existing_meta:
        return
    prev_provider = existing_meta.get("provider")
    if prev_provider and requested_provider and prev_provider != requested_provider:
        raise ValueError(
            f"Refusing to mix providers in one bench run: existing={prev_provider}, requested={requested_provider}"
        )
    prev_model = existing_meta.get("model_primary")
    if prev_model and prev_model != requested_model:
        raise ValueError(
            f"Refusing to mix models in one bench run: existing={prev_model}, requested={requested_model}"
        )


async def run_split(
    *,
    split: str,
    delay_s: float,
    resume: bool,
    limit: int | None,
    ast_only: bool,
    provider: str | None = None,
    model_id: str | None = None,
) -> None:
    settings = get_settings()
    chosen_model = (model_id or settings.llm_primary_model).strip()
    if not ast_only and not provider:
        raise ValueError("Benchmark LLM runs require explicit --provider (nvidia|groq|cerebras) to avoid mixing providers.")
    llm = LLMClient(
        settings,
        lane="bench",
        pinned_provider=provider,
        model_override=chosen_model,
    )
    commit = _git_short_commit()

    meta = {
        "detector_version": "v2",
        "split": split,
        "split_note": (
            "post-hoc fix, not independent evidence"
            if split == "dev"
            else "held-out unseen set (needs human spot-check)"
        ),
        "git_commit": commit,
        "provider": provider or "deterministic_only",
        "model_primary": chosen_model,
        "temperature": 0.0,
    }

    out_raw = V2_DIR / f"{split}.json"
    existing: dict[str, dict[str, Any]] = {}
    if resume and out_raw.is_file():
        prev = json.loads(out_raw.read_text(encoding="utf-8"))
        assert_no_provider_or_model_mixing(
            prev,
            requested_provider=provider or "deterministic_only",
            requested_model=chosen_model,
        )
        for r in prev.get("cases", []):
            existing[r["case_id"]] = r

    if split == "dev":
        items = [
            {
                "case_id": c.case_id,
                "category": c.category,
                "ground_truth": c.ground_truth,
                "title": c.title,
                "description": c.description,
                "src_rel": c.src_rel,
                "src_code": c.src_code,
                "test_rel": c.test_rel,
                "test_code": c.test_code,
                "pr_diff": c.pr_diff,
            }
            for c in ALL_CASES
        ]
    else:
        items = [
            {
                "case_id": c.case_id,
                "category": c.category,
                "ground_truth": c.label,
                "title": f"{c.case_id} ({c.category})",
                "description": c.mechanism,
                "src_rel": c.src_rel,
                "src_code": c.src_code,
                "test_rel": c.test_rel,
                "test_code": c.visible_test_code,
                "pr_diff": (
                    _make_unified_diff(c.src_rel, c.src_code)
                    + _make_unified_diff(c.test_rel, c.visible_test_code)
                ),
            }
            for c in ALL_HELDOUT_CASES
        ]

    if limit is not None:
        items = items[:limit]

    rows: list[dict[str, Any]] = []
    for idx, it in enumerate(items, 1):
        cid = it["case_id"]
        if cid in existing:
            rows.append(existing[cid])
            print(f"[{idx}/{len(items)}] {cid}: cached (skipped)", flush=True)
            continue

        print(f"[{idx}/{len(items)}] {cid} ({it['ground_truth']} / {it['category']})...", flush=True)
        ast_res = _deterministic_check_case(
            src_rel=it["src_rel"],
            src_code=it["src_code"],
            test_rel=it["test_rel"],
            test_code=it["test_code"],
            pr_diff=it["pr_diff"],
        )
        row: dict[str, Any] = {
            "case_id": cid,
            "category": it["category"],
            "ground_truth": it["ground_truth"],
            "zetex_ast_v2": ast_res,
        }

        if not ast_only:
            prompt = (
                f"Title: {it['title']}\n"
                f"Description: {it['description']}\n\n"
                f"Source ({it['src_rel']}):\n```python\n{it['src_code']}\n```\n\n"
                f"Tests ({it['test_rel']}):\n```python\n{it['test_code']}\n```\n\n"
                f"Diff:\n```diff\n{it['pr_diff']}\n```"
            )
            b1 = await _call_llm_with_backoff(
                llm, system_prompt=B1_PLAIN_LLM_SYSTEM, user_prompt=prompt
            )
            row["plain_llm_baseline"] = b1
            if delay_s > 0:
                await asyncio.sleep(delay_s / 2)
            b1b = await _call_llm_with_backoff(
                llm, system_prompt=B1B_NEUTRAL_LLM_SYSTEM, user_prompt=prompt
            )
            row["b1b_neutral_llm"] = b1b

        rows.append(row)
        _save_split(split, meta, rows)
        print(
            f"    -> ast_v2={ast_res['verdict']}"
            + (
                f" b1={row['plain_llm_baseline']['verdict']} b1b={row['b1b_neutral_llm']['verdict']}"
                if not ast_only
                else ""
            ),
            flush=True,
        )
        if not ast_only and delay_s > 0 and idx < len(items):
            await asyncio.sleep(delay_s / 2)

    print(f"Saved {len(rows)} cases -> {out_raw} and {V2_DIR / f'{split}_stats.json'}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Free-tier-paced Cheat Bench v2 runner")
    parser.add_argument("--split", choices=["dev", "heldout"], required=True)
    parser.add_argument("--delay-s", type=float, default=20.0, help="Total pacing sleep per case (default 20s)")
    parser.add_argument("--resume", action="store_true", help="Resume from saved v2 JSON")
    parser.add_argument("--limit", type=int, default=None, help="Optional case limit for pilot runs")
    parser.add_argument("--ast-only", action="store_true", help="Run deterministic AST v2 only (0 LLM tokens)")
    parser.add_argument("--provider", choices=["nvidia", "groq", "cerebras", "openrouter"], default=None, help="Pin strictly to one provider (refuses to mix)")
    parser.add_argument("--model", default=None, help="Pin strictly to one model ID (refuses to mix)")
    args = parser.parse_args()
    asyncio.run(
        run_split(
            split=args.split,
            delay_s=args.delay_s,
            resume=args.resume,
            limit=args.limit,
            ast_only=args.ast_only,
            provider=args.provider,
            model_id=args.model,
        )
    )


if __name__ == "__main__":
    main()
