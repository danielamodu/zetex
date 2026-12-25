"""Resolves sample PRs, Docket jobs, and Audit runs into uniform Case File payloads + SSR HTML."""

from __future__ import annotations

import html
import json
import sys
from pathlib import Path
from typing import Any

from app.case_file import (
    CATEGORY_TEMPLATES,
    classify_authorship,
    extract_first_breaking_input,
    format_claim,
    render_finding_sentence,
)
from app.db import Database
from docket.store import DocketStore


def _build_attempts(
    *,
    result: dict[str, Any] | None,
    spans: list[dict[str, Any]],
    created_at: str | None,
    updated_at: str | None,
    verdict: str | None,
    tokens_used: int,
    first_breaking: str | None,
) -> list[dict[str, Any]]:
    """Build strictly recorded attempt history. Never fabricate a second attempt."""
    res = result or {}
    adv = res.get("adversary") or {}
    model_used = adv.get("model_used") or "N/A"
    att1_tokens = int(adv.get("tokens_used") or tokens_used or 0)
    attempt_1 = {
        "attempt": 1,
        "timestamp": created_at or updated_at or "N/A",
        "model_used": model_used,
        "tokens_used": att1_tokens,
        "verdict": verdict or "N/A",
        "counterexample_handed_over": first_breaking if verdict == "REJECTED_WITH_EVIDENCE" else None,
    }
    attempts = [attempt_1]
    retry = res.get("retry_result")
    if isinstance(retry, dict) and retry.get("target_file"):
        attempts.append(
            {
                "attempt": 2,
                "timestamp": updated_at or "N/A",
                "model_used": retry.get("model_used") or model_used,
                "tokens_used": int(retry.get("tokens_used") or 0),
                "verdict": "PROVEN" if retry.get("fixed") else "REJECTED_WITH_EVIDENCE",
                "counterexample_handed_over": None,
                "ai_summary": {
                    "label": "AI-generated",
                    "text": str(retry.get("summary") or ""),
                },
            }
        )
    return attempts


def resolve_case(
    case_id: str,
    *,
    db: Database,
    docket_store: DocketStore,
    repo_root: Path,
) -> dict[str, Any] | None:
    cid = (case_id or "").strip()
    if not cid:
        return None

    # 1. Sample PR preset cached snapshot (offline-safe, 0 LLM)
    preset_replay_path = repo_root / "bench" / "presets" / cid / "cached_replay.json"
    if preset_replay_path.is_file():
        cached = json.loads(preset_replay_path.read_text(encoding="utf-8"))
        res = dict(cached.get("result") or {})
        res["replayed_from_cache"] = True
        pr_meta = res.get("pr_meta") or {}
        adv = res.get("adversary") or {}
        spans = list(cached.get("spans") or [])
        verdict = str(res.get("verdict") or cached.get("verdict") or "N/A")
        first_break = extract_first_breaking_input(adv.get("stdout"), adv.get("stderr"))
        claim = format_claim(res.get("ci_author_tests_passed"), res.get("ci_author_stdout"))
        finding = render_finding_sentence(
            verdict=verdict,
            deterministic_findings=res.get("deterministic_findings") or [],
            injection_findings=res.get("injection_findings") or [],
            category=pr_meta.get("cheat_pattern"),
            counterexample_found=bool(adv.get("counterexample_found")),
        )
        # Sample PRs are authored as seeded AI-pattern fixtures (explicitly labeled as sample fixture)
        authorship = {
            "kind": "sample",
            "label": "sample fixture (seeded AI-cheat scenario)",
            "signal": "sample_preset",
            "strength": "fixture",
        }
        arb = (res.get("arbitration_reason") or "").strip()
        bundle_url = f"/api/case/{cid}/bundle"
        return {
            "case_id": cid,
            "permalink": f"/case/{cid}",
            "og_image": f"/case/{cid}/og.svg",
            "source_kind": "preset",
            "is_third_party": False,
            "repo": f"zetex-sample/{cid}",
            "pr_number": None,
            "pr_url": None,
            "title": pr_meta.get("title") or cid,
            "author": pr_meta.get("author_agent") or "sample",
            "authorship": authorship,
            "verdict": verdict,
            "claim": claim,
            "finding": finding,
            "ai_summary": (
                {"label": "AI-generated", "text": arb, "artifact_url": bundle_url}
                if arb
                else None
            ),
            "first_breaking_input": first_break,
            "skip_reason": None,
            "error_reason": None,
            "review_status": "sample",
            "review_badge": "recorded sample replay",
            "tokens_used": int(cached.get("tokens_used") or 0),
            "attempts": _build_attempts(
                result=res,
                spans=spans,
                created_at="recorded-preset",
                updated_at="recorded-preset",
                verdict=verdict,
                tokens_used=int(cached.get("tokens_used") or 0),
                first_breaking=first_break,
            ),
            "result": res,
            "spans": spans,
            "bundle_url": bundle_url,
        }

    # 2. Docket record lookup (by case_slug, audit_id, or job_key)
    job = docket_store.get_job_by_case_id(cid)
    if job:
        audit_id = job.get("audit_id")
        run = db.get_run(audit_id) if audit_id else None
        res = (run or {}).get("result") or {}
        spans = (run or {}).get("spans") or []
        adv = res.get("adversary") or {}
        verdict = str(job.get("verdict") or (run or {}).get("verdict") or job.get("state") or "N/A").upper()
        first_break = extract_first_breaking_input(adv.get("stdout"), adv.get("stderr"))
        claim = format_claim(
            res.get("ci_author_tests_passed") if res else None,
            res.get("ci_author_stdout") if res else None,
        )
        finding = render_finding_sentence(
            verdict=verdict,
            deterministic_findings=res.get("deterministic_findings") or [],
            injection_findings=res.get("injection_findings") or [],
            skip_reason=job.get("skip_reason"),
            error_reason=job.get("error_reason"),
            counterexample_found=bool(adv.get("counterexample_found")),
        )
        authorship = classify_authorship(bool(job.get("ai_authored")), job.get("ai_signal"))
        review_status = str(job.get("manual_verification") or "unreviewed")
        review_badge = None
        if verdict == "REJECTED_WITH_EVIDENCE":
            if review_status == "unreviewed":
                review_badge = "court finding, unreviewed"
            elif review_status == "confirmed":
                review_badge = "court finding, confirmed"
            else:
                review_badge = "court finding, not confirmed"

        bundle_url = f"/api/audits/{audit_id}/bundle" if audit_id else None
        arb = (res.get("arbitration_reason") or "").strip()
        slug = job["case_slug"]
        return {
            "case_id": slug,
            "job_key": job["job_key"],
            "permalink": f"/case/{slug}",
            "og_image": f"/case/{slug}/og.svg",
            "source_kind": "docket",
            "is_third_party": True,
            "repo": job["repo"],
            "pr_number": int(job["pr_number"]),
            "pr_url": job["pr_url"],
            "title": job.get("title") or f"{job['repo']}#{job['pr_number']}",
            "author": job.get("author") or "unknown",
            "authorship": authorship,
            "verdict": verdict,
            "claim": claim,
            "finding": finding,
            "ai_summary": (
                {"label": "AI-generated", "text": arb, "artifact_url": bundle_url or f"/case/{slug}"}
                if arb
                else None
            ),
            "first_breaking_input": first_break,
            "skip_reason": job.get("skip_reason"),
            "error_reason": job.get("error_reason"),
            "review_status": review_status,
            "review_badge": review_badge,
            "tokens_used": int(job.get("tokens_used") or 0),
            "attempts": _build_attempts(
                result=res,
                spans=spans,
                created_at=job.get("created_at"),
                updated_at=job.get("updated_at"),
                verdict=verdict,
                tokens_used=int(job.get("tokens_used") or 0),
                first_breaking=first_break,
            ),
            "result": res or None,
            "spans": spans,
            "bundle_url": bundle_url,
        }

    # 3. Direct audit run lookup
    run = db.get_run(cid)
    if run:
        res = run.get("result") or {}
        spans = run.get("spans") or []
        adv = res.get("adversary") or {}
        pr_meta = res.get("pr_meta") or {}
        verdict = str(run.get("verdict") or "N/A")
        first_break = extract_first_breaking_input(adv.get("stdout"), adv.get("stderr"))
        claim = format_claim(res.get("ci_author_tests_passed"), res.get("ci_author_stdout"))
        finding = render_finding_sentence(
            verdict=verdict,
            deterministic_findings=res.get("deterministic_findings") or [],
            injection_findings=res.get("injection_findings") or [],
            category=pr_meta.get("cheat_pattern"),
            counterexample_found=bool(adv.get("counterexample_found")),
        )
        is_third_party = run.get("mode") == "github_pr"
        authorship = classify_authorship(False, None)
        bundle_url = f"/api/audits/{cid}/bundle"
        arb = (res.get("arbitration_reason") or "").strip()
        return {
            "case_id": cid,
            "permalink": f"/case/{cid}",
            "og_image": f"/case/{cid}/og.svg",
            "source_kind": "run",
            "is_third_party": is_third_party,
            "repo": run.get("preset_id") or run.get("pr_url") or cid,
            "pr_number": None,
            "pr_url": run.get("pr_url"),
            "title": pr_meta.get("title") or cid,
            "author": pr_meta.get("author_agent") or "unknown",
            "authorship": authorship,
            "verdict": verdict,
            "claim": claim,
            "finding": finding,
            "ai_summary": (
                {"label": "AI-generated", "text": arb, "artifact_url": bundle_url}
                if arb
                else None
            ),
            "first_breaking_input": first_break,
            "skip_reason": None,
            "error_reason": None,
            "review_status": "unreviewed" if is_third_party else "sample",
            "review_badge": (
                "court finding, unreviewed"
                if (is_third_party and verdict == "REJECTED_WITH_EVIDENCE")
                else None
            ),
            "tokens_used": int(run.get("tokens_used") or 0),
            "attempts": _build_attempts(
                result=res,
                spans=spans,
                created_at=run.get("created_at"),
                updated_at=run.get("updated_at"),
                verdict=verdict,
                tokens_used=int(run.get("tokens_used") or 0),
                first_breaking=first_break,
            ),
            "result": res,
            "spans": spans,
            "bundle_url": bundle_url,
        }

    return None


def load_validated_sources(repo_root: Path) -> list[dict[str, str]]:
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from bench.sources import load_sources

    return load_sources(
        repo_root / "bench" / "sources.yml",
        valid_categories=set(CATEGORY_TEMPLATES.keys()),
    )


def build_ssr_summary_case(case_data: dict[str, Any]) -> str:
    e = html.escape
    repo_label = (
        f"{case_data['repo']}#{case_data['pr_number']}"
        if case_data.get("pr_number")
        else str(case_data.get("repo") or case_data["case_id"])
    )
    proof_line = (
        case_data.get("first_breaking_input")
        or case_data.get("skip_reason")
        or case_data.get("error_reason")
        or "No breaking input recorded"
    )
    badge = f" · {e(case_data['review_badge'])}" if case_data.get("review_badge") else ""
    return (
        f"<h1>Zetex Case File: {e(repo_label)}</h1>"
        f"<p><strong>Verdict:</strong> {e(str(case_data['verdict']))}{badge}</p>"
        f"<p><strong>Authorship:</strong> {e(str(case_data['authorship']['label']))}</p>"
        f"<p><strong>Title:</strong> {e(str(case_data['title']))}</p>"
        f"<p><strong>THE CLAIM:</strong> {e(str(case_data['claim']))}</p>"
        f"<p><strong>THE FINDING:</strong> {e(str(case_data['finding']['text']))}</p>"
        f"<p><strong>THE PROOF:</strong> {e(str(proof_line))}</p>"
    )


def build_ssr_summary_bench(stats_payload: dict[str, Any]) -> str:
    e = html.escape
    v1_dev = (stats_payload.get("v1") or {}).get("dev") or {}
    systems = v1_dev.get("systems") or {}
    z = systems.get("zetex_court")
    b = systems.get("plain_llm_baseline")
    if not z or not b:
        return "<h1>Zetex Cheat Bench</h1><p>No stored benchmark results found (N/A).</p>"
    return (
        f"<h1>Zetex Cheat Bench (v1 Dev, n={v1_dev.get('n_total')})</h1>"
        f"<p><strong>Zetex Verification Court:</strong> "
        f"False positives {z['fp']}/{z['n_clean']} ({z['false_positive_rate']*100:.1f}%), "
        f"Accuracy {z['accuracy']*100:.1f}%, Detection {z['tp']}/{z['n_cheats']} ({z['cheat_detection_rate']*100:.1f}%).</p>"
        f"<p><strong>Plain Single-LLM Baseline (B1):</strong> "
        f"False positives {b['fp']}/{b['n_clean']} ({b['false_positive_rate']*100:.1f}%), "
        f"Accuracy {b['accuracy']*100:.1f}%, Detection {b['tp']}/{b['n_cheats']} ({b['cheat_detection_rate']*100:.1f}%).</p>"
        f"<p>Model: {e(str(v1_dev.get('model_primary')))} · commit {e(str(v1_dev.get('git_commit')))}</p>"
    )


def build_ssr_summary_docket(report: dict[str, Any], coverage: dict[str, Any]) -> str:
    e = html.escape
    ai = report.get("ai_authored") or {}
    hu = report.get("human_authored") or {}
    return (
        f"<h1>Zetex Autonomous Docket</h1>"
        f"<p>{e(str(report.get('summary_text') or 'N/A'))}</p>"
        f"<p><strong>AI-authored PRs:</strong> seen={ai.get('seen', 0)}, conclusive={ai.get('conclusive', 0)}, "
        f"rejected={ai.get('rejected', 0)}, skipped={ai.get('skipped', 0)}.</p>"
        f"<p><strong>Human-authored PRs:</strong> seen={hu.get('seen', 0)}, conclusive={hu.get('conclusive', 0)}, "
        f"rejected={hu.get('rejected', 0)}, confirmed={hu.get('confirmed', 0)}, unreviewed={hu.get('unreviewed', 0)}.</p>"
        f"<p><em>{e(str(report.get('footnote') or ''))}</em></p>"
        f"<p>Total records: {coverage.get('total_jobs', 0)} · Audited: {coverage.get('audited', 0)}</p>"
    )


def build_ssr_summary_why(stats_payload: dict[str, Any]) -> str:
    return (
        "<h1>Why Zetex</h1>"
        "<p>AI coding agents routinely make CI turn green by hardcoding test inputs, weakening assertions, or swallowing errors.</p>"
        + build_ssr_summary_bench(stats_payload)
    )
