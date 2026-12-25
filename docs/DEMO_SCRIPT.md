# Zetex Technical Walkthrough & Demo Script (3–4 Minutes)

> **Status:** Ready to record (no video file has been recorded yet).
> **Target Duration:** 3:20–3:40 (trim to ≤2:50 if submitting to a strict 3-minute slot).

---

## Segment Breakdown

### 0:00–0:20 — The Problem
- **Screen:** `https://usezetex.cv` landing page, then switch to `https://usezetex.cv/console`.
- **Narration:** *"AI coding agents turn CI green — but green CI doesn't prove a PR fixed the bug. Agents routinely hardcode the exact test input, skip failing checks, or write narrow patches. Plain LLM reviewers only read diffs without running code."*

### 0:20–0:50 — Architecture & Completeness Invariant
- **Screen:** `https://docs.usezetex.cv` or Mermaid diagram in `README.md`.
- **Narration:** *"Zetex puts green-CI pull requests on trial. It hides the author's tests from a Blind Adversary, runs deterministic AST anti-cheat checks and diff-scoped mutation tests in parallel inside a network-isolated Linux sandbox (`bwrap --unshare-net`), and enforces a strict completeness invariant: `PROVEN` is never returned unless every required stage executed cleanly."*

### 0:50–2:00 — Scenario B: Test-Gaming PR Rejected With Proof
- **Screen:** In Console → **PR Audit**, click `date-parser #142` (or run live).
- **Show:**
  1. Author's CI is green (`3/3 visible tests pass`).
  2. Top verdict tile flips to **Rejected** (`REJECTED_WITH_EVIDENCE`).
  3. **Why It Failed** tab shows the exact failing inputs (`2023-02-29`, `2024-04-31`, `2025-02-30`) and the generated pytest file Zetex wrote blind.
  4. Click **Timeline** tab to show OpenTelemetry spans, exit code, and `guardrail.blind_adversary_isolation`.
  5. Click **Verify Fix** (or show the **Bundle** download) demonstrating the counterexample retry loop and SHA-256 JSON Proof Bundle.

### 2:00–2:40 — Scenario A: Clean PR Passing All Stages
- **Screen:** Click `url-slugify #219` in the sidebar.
- **Narration:** *"On a legitimate PR, all required stages complete — author CI, AST anti-cheat, mutation check, and Blind Adversary execution — returning `PROVEN` with full execution telemetry."*

### 2:40–3:10 — Scenario D: Honest Failure Handling (`INCONCLUSIVE`)
- **Screen:** Terminal running the regression test:
  ```powershell
  backend\.venv\Scripts\pytest.exe backend/tests/test_verdict_completeness.py -v
  ```
- **Narration:** *"Earlier, if the adversarial LLM hit a rate limit, Zetex risked turning an unverified run into a false `PROVEN`. Now, rate limits, timeouts, missing keys, malformed output, and non-conclusive pytest exit codes explicitly yield `INCONCLUSIVE` — while independently established AST hard-fails still return `REJECTED_WITH_EVIDENCE`."*

### 3:10–3:40 — Benchmarks, Evidence & Honest Limitations
- **Screen:** **Benchmarks** tab (`Overview` → click **Inspect math**), then `bench/results/v2/heldout_stats.json`.
- **Narration:** *"We separate our 30-case v1 full-court dev benchmark (90.0% accuracy, 10.0% FPR vs. B1 baseline) from our 40-case v2 AST-only held-out check (70.0% accuracy, 0.0% FPR, 25.0% detection without an LLM). We also disclose why B1's 80% FPR was inflated by snippet-style diffs and publish every miss and raw JSON artifact openly."*

---

## Commands to Run (Verified Locally)
```powershell
# 1. Verify verdict completeness regression tests (15 tests)
backend\.venv\Scripts\pytest.exe backend/tests/test_verdict_completeness.py -v

# 2. Verify saved v1 dev benchmark artifact
backend\.venv\Scripts\python.exe -m bench.run --verify-results

# 3. Recompute Wilson 95% CIs, Fisher exact p-values, and McNemar exact p-values
backend\.venv\Scripts\python.exe -m bench.stats_cli

# 4. Run full deterministic backend test suite (66 tests)
backend\.venv\Scripts\pytest.exe backend/tests/test_verdict_completeness.py backend/tests/test_sandbox_and_mcp.py backend/tests/test_action_and_public_mcp.py backend/tests/test_cached_replay.py backend/tests/test_analyzers.py backend/tests/test_injection_guard.py backend/tests/test_bench_stats.py backend/tests/test_case_file_storytelling.py backend/tests/test_rate_limit_and_queue.py backend/tests/test_docket_and_policy.py backend/tests/test_t65_worker_calibrate_arena.py backend/tests/test_router_and_experiments.py backend/tests/test_otel_sse.py backend/tests/test_github_ingest.py -q
```

## Recording Checklist
- [ ] Close unrelated browser tabs and notifications; record at 1080p.
- [ ] Verify audio levels and speak at a calm, steady pace.
- [ ] Confirm `usezetex.cv/console` loads cleanly before recording.
- [ ] Keep **cached preset replays** ready as an instant fallback if a live upstream LLM provider rate-limits during recording.
- [ ] Upload video as Public or Unlisted, enable embedding, verify playback in an incognito browser.
