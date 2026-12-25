"""Autonomous Docket background worker & scheduled GitHub PR poller.

Usage:
    python -m docket.worker --once
    python -m docket.worker --interval 900
"""

from __future__ import annotations

import argparse
import asyncio
import logging
import os
import re
from pathlib import Path
from typing import Any, Awaitable, Callable

from docket.store import DocketStore
from docket.watcher import poll_repo_prs

logger = logging.getLogger("zetex.docket.worker")

REPO_ROOT = Path(__file__).resolve().parents[2]


def _parse_watch_repos(store: DocketStore, extra_env: str | None = None) -> list[str]:
    repos: list[str] = [r["repo"] for r in store.list_personal_repos()]
    raw_env = extra_env if extra_env is not None else os.environ.get("ZETEX_WATCH_REPOS", "")
    for item in raw_env.split(","):
        cleaned = item.strip().lower()
        if cleaned and "/" in cleaned and cleaned not in repos:
            repos.append(cleaned)
    return repos


def _extract_first_func_name(test_code: str) -> str:
    m = re.search(r"from\s+[\w.]+\s+import\s+([a-zA-Z_][\w]*)", test_code or "")
    return m.group(1) if m else "unknown"


JobExecutor = Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]


async def default_job_executor(job: dict[str, Any]) -> dict[str, Any]:
    """Run the real Zetex Verification Court on a queued GitHub PR job."""
    from agents.llm_client import LLMClient
    from agents.orchestrator import execute_workspace_audit
    from agents.router import ProviderRouter
    from app.config import get_settings
    from app.db import Database
    from app.github_ingest import (
        UnsupportedPRError,
        fetch_and_prepare_github_pr,
        rmtree_force,
    )
    from telemetry.otel import SSEBroker, TelemetryRuntime

    settings = get_settings()
    db_path = REPO_ROOT / settings.zetex_db_path
    db = Database(db_path)
    broker = SSEBroker()
    telemetry = TelemetryRuntime(db, broker)
    router = ProviderRouter(settings, db_path=db_path)
    # Docket lane prefers Groq/Cerebras first to leave NVIDIA headroom for interactive audits
    llm = LLMClient(settings, router=router, lane="docket")

    audit_id = f"dkt-{job['pr_number']}-{job['head_sha'][:8]}-a{job.get('attempt_count', 1)}"
    db.create_run(
        audit_id,
        mode="github_pr",
        pr_url=job["pr_url"],
    )

    ws_path: Path | None = None
    try:
        prepared = await fetch_and_prepare_github_pr(job["pr_url"])
        ws_path = Path(prepared.workspace_dir)
        result = await execute_workspace_audit(
            run_id=audit_id,
            repo_dir=ws_path,
            pr_meta={
                "id": f"gh-{prepared.owner}-{prepared.repo}-{prepared.pr_number}",
                "title": prepared.title,
                "description": prepared.description,
                "pr_url": prepared.pr_url,
                "author_agent": job.get("ai_signal") or f"GitHub PR #{prepared.pr_number}",
            },
            pr_diff=prepared.pr_diff,
            db=db,
            broker=broker,
            telemetry=telemetry,
            llm=llm,
        )
        adv = result.adversary
        tokens = int(adv.tokens_used) if adv else 0
        verdict = result.verdict
        if verdict not in ("PROVEN", "REJECTED_WITH_EVIDENCE", "INCONCLUSIVE", "SKIPPED"):
            verdict = "INCONCLUSIVE"
        return {
            "verdict": verdict,
            "audit_id": audit_id,
            "tokens_used": tokens,
            "headline": result.headline,
            "test_code": adv.test_code if adv else "",
            "broke_patch": bool(adv and adv.counterexample_found),
        }
    except UnsupportedPRError as exc:
        return {
            "verdict": "INCONCLUSIVE",
            "audit_id": audit_id,
            "tokens_used": 0,
            "error_reason": f"{exc.code}: {exc}",
        }
    finally:
        if ws_path is not None:
            rmtree_force(ws_path)


async def run_worker_cycle(
    store: DocketStore,
    *,
    github_token: str | None = None,
    executor: JobExecutor | None = None,
    daily_token_cap: int = 500_000,
    daily_tokens_used: int = 0,
    docket_budget_fraction: float = 0.33,
    max_jobs_per_cycle: int = 5,
    watch_repos: list[str] | None = None,
) -> dict[str, Any]:
    """Execute one poll + queue-drain cycle. Safe to invoke from cron, CLI, or tests.

    Reserves (1 - docket_budget_fraction) of daily_token_cap strictly for
    interactive judge audits so autonomous polling never starves the live demo.
    """
    reclaimed = store.reclaim_stale_running()
    repos = watch_repos if watch_repos is not None else _parse_watch_repos(store)
    poll_results: list[dict[str, Any]] = []

    for repo in repos:
        try:
            res = await poll_repo_prs(repo=repo, store=store, github_token=github_token)
            poll_results.append(res)
        except Exception as exc:  # noqa: BLE001
            poll_results.append({"repo": repo, "status": "error", "error": str(exc)[:200]})

    docket_cap = int(daily_token_cap * max(0.05, min(1.0, docket_budget_fraction)))
    processed: list[dict[str, Any]] = []
    if daily_tokens_used >= docket_cap:
        return {
            "reclaimed": reclaimed,
            "polled": poll_results,
            "processed": processed,
            "halted_reason": "docket_budget_lane_reached",
            "docket_budget_cap": docket_cap,
        }

    run_exec = executor or default_job_executor
    tokens_spent = 0

    for _ in range(max_jobs_per_cycle):
        if daily_tokens_used + tokens_spent >= docket_cap:
            break
        job = store.claim_next_job()
        if not job:
            break
        job_key = job["job_key"]
        try:
            outcome = await run_exec(job)
            verdict = outcome.get("verdict", "INCONCLUSIVE")
            t_used = int(outcome.get("tokens_used") or 0)
            tokens_spent += t_used
            store.complete_job(
                job_key,
                verdict=verdict,
                audit_id=outcome.get("audit_id"),
                tokens_used=t_used,
                corpus_hit=bool(outcome.get("corpus_hit")),
                error_reason=outcome.get("error_reason"),
            )
            if verdict == "REJECTED_WITH_EVIDENCE" and outcome.get("test_code"):
                store.add_corpus_entry(
                    repo=job["repo"],
                    function_name=_extract_first_func_name(str(outcome["test_code"])),
                    source_job_key=job_key,
                    counterexample_summary=str(outcome.get("headline") or "Rejected counterexample"),
                    test_code=str(outcome["test_code"]),
                )
            processed.append({"job_key": job_key, "verdict": verdict, "tokens_used": t_used})
        except Exception as exc:  # noqa: BLE001
            new_state = store.fail_job_with_backoff(job_key, str(exc))
            processed.append({"job_key": job_key, "state": new_state, "error": str(exc)[:200]})

    return {
        "reclaimed": reclaimed,
        "polled": poll_results,
        "processed": processed,
        "tokens_spent": tokens_spent,
    }


async def run_forever(interval_s: int = 900) -> None:
    from app.config import get_settings

    settings = get_settings()
    store = DocketStore(REPO_ROOT / settings.zetex_db_path)
    token = settings.github_token or os.environ.get("GITHUB_TOKEN")
    while True:
        summary = await run_worker_cycle(
            store,
            github_token=token,
            daily_token_cap=settings.zetex_daily_token_cap,
        )
        logger.info("docket cycle complete: %s", summary)
        await asyncio.sleep(max(60, interval_s))


def main() -> None:
    parser = argparse.ArgumentParser(description="Zetex Autonomous Docket Worker")
    parser.add_argument("--once", action="store_true", help="Run one poll + drain cycle and exit")
    parser.add_argument("--interval", type=int, default=900, help="Seconds between cycles (default 900)")
    parser.add_argument("--max-jobs", type=int, default=1, help="Max queued PRs to audit per cycle (default 1 for free-tier pacing)")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if args.once:
        from app.config import get_settings

        settings = get_settings()
        store = DocketStore(REPO_ROOT / settings.zetex_db_path)
        token = settings.github_token or os.environ.get("GITHUB_TOKEN")
        summary = asyncio.run(
            run_worker_cycle(
                store,
                github_token=token,
                daily_token_cap=settings.zetex_daily_token_cap,
                max_jobs_per_cycle=max(1, args.max_jobs),
            )
        )
        print(summary)
    else:
        asyncio.run(run_forever(interval_s=args.interval))


if __name__ == "__main__":
    main()
