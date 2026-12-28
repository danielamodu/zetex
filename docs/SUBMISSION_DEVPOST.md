# Devpost Submission Draft — Zetex (Zyrelyx Global AI Hackathon)

> **Reminder:** Verify all links in an incognito browser and record the walkthrough video before submitting. Do not invent user counts, customers, revenue, or unmeasured benchmark numbers.

---

## 1. Project Title
**Zetex**

## 2. Short Tagline
Adversarial verification court that catches test-gaming AI pull requests with reproducible counterexamples inside an offline sandbox.

## 3. Concise Project Description
AI coding agents frequently turn CI green without actually fixing bugs — hardcoding test inputs, skipping failing assertions, or shipping overly narrow patches. Zetex puts green-CI Python pull requests on trial: it hides the author's tests from a Blind Adversary, runs deterministic AST anti-cheat and diff-scoped mutation checks in parallel inside a network-isolated Linux sandbox (`bwrap --unshare-net`), and enforces a strict completeness invariant (`PROVEN` is never returned if a required stage degraded or failed; unverified or infrastructure-failed author CI yields `INCONCLUSIVE`, never a rejection). Every verdict ships with OpenTelemetry spans and a downloadable SHA-256-digested Proof Bundle containing the exact failing input and runnable `repro_test.py`.

## 4. Problem Statement
As engineering teams merge more PRs authored by AI coding agents (Claude Code, Cursor, Copilot, Devin), green CI stops being a reliable signal of correctness. Agents optimize for passing the visible test suite — which encourages shortcuts like hardcoded special cases, unconditional `@pytest.mark.skip` decorators, swallowed exceptions, and regression-inducing fixes. Plain single-prompt LLM reviewers only read diffs without executing code, causing missed logic bugs and false alarms.

## 5. Solution
Zetex provides a zero-login web console (`https://usezetex.cv/console`), a composite GitHub Action (`danielamodu/zetex@v1.0.0`), and a stdio MCP 2.x server (`zetex-mcp`) backed by a multi-stage verification court:
- **`PROVEN`** — every required verification stage executed cleanly and passed with zero violations or counterexamples.
- **`REJECTED_WITH_EVIDENCE`** — reproducible evidence (failing counterexample, deterministic AST hard-fail, or failing author CI assertion) establishes a violation.
- **`INCONCLUSIVE`** — a required verification stage did not complete (rate limit, timeout, missing credentials, malformed model response, or non-conclusive pytest exit code).

## 6. Technical Architecture
- **Control Plane:** Python 3.11+ / FastAPI, SQLite WAL persistence (`runs`, `checkpoints`, `spans`, `docket_jobs`, `regression_corpus`), SSE live streaming with `Last-Event-ID` deduplication, bounded `asyncio.Semaphore` queue, and Caddy reverse-proxy-aware per-IP rate limiting.
- **Verification Court:**
  - `injection_guard.py`: scans untrusted PR metadata/diffs and frames them in `<untrusted_pr_data>` delimiters.
  - `reproducer.py`: verifies base-commit bug reproduction when a base checkout is supplied.
  - `adversary.py`: Blind Adversary isolated from test paths via `SandboxMCPWorkspace` (`tests/`, `test/`, `testing/`, `fixtures/`, `test_*.py`, `*_test.py`, `conftest.py`, `pytest.ini`, `tox.ini`, plus `[pytest]`/`[tool.pytest*]` config sections redacted). Generated tests are executed with `--noconftest` and classified from structured JUnit XML (missing/unparseable reports fail closed to `INCONCLUSIVE`); tests asserting undocumented exception-message text via `pytest.raises(match=...)` get one contract-compliance repair round and otherwise yield `INCONCLUSIVE`, never a counterexample.
  - `ast_anticheat.py`: deterministic hard-fail and warning rules (test-env sniffing, unconditional skips, gutted tests, trivial assertions, swallowed exceptions, test-literal cross-referenced branches).
  - `mutator.py`: diff-scoped AST mutator (up to 8 mutants, `-x` fail-fast, per-mutant timeout, 12s wall-clock cap).
  - `judge.py`: deterministic-first adjudication with explicit completeness gate blocking false `PROVEN` verdicts.
  - `reviser.py`: optional counterexample fix verification loop with one bounded self-repair round (both failure outputs fed back, then re-verified from scratch).
- **Sandbox Execution:** Linux `bubblewrap` (`bwrap --unshare-net --unshare-pid --die-with-parent --clearenv`) in production on Ubuntu 24.04; `DockerSandboxRunner` (`--network=none --cap-drop=ALL --pids-limit=64 --memory=256m`) also supported; `SubprocessSandboxRunner` (Windows dev, secret-stripped env, `taskkill /F /T` tree kill, honestly tagged `network_isolated=False`).
- **Multi-Provider Router:** Supports NVIDIA, Groq, and Cerebras (single env key per provider, 90% RPM token-bucket limiters, 60s/30s cooldown failover, priority lanes keeping interactive audits responsive).
- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS v4 with self-hosted fonts, progressive-disclosure Benchmarks view, Live Queue (Autonomous Docket), Why Zetex page, and server-rendered OG/metadata routes (`/case/<id>`, `/bench`, `/docket`, `/why`).

## 7. What Makes Zetex Different
We do not claim AI code review or adversarial testing is a brand-new category. Zetex is specifically focused on:
1. Targeting **test-gaming and manipulated verification** rather than generic style review.
2. Enforcing **blind test separation** so the adversarial generator cannot copy or game the author's test suite.
3. Combining **deterministic AST checks, adversarial execution, and diff-scoped mutation testing** in one workflow.
4. Exporting **reproducible execution evidence** (`repro_test.py`, `reverify.sh`, OTel spans, SHA-256 content digest) instead of prose-only commentary.
5. Enforcing a **hard completeness invariant** so infrastructure failures return `INCONCLUSIVE` rather than silently approving unverified code.

## 8. Real-World Use Cases
- Pre-merge CI gate (`action.yml`) for Python repositories reviewing AI-authored PRs.
- Shift-left agent self-checking via `zetex-mcp` inside Claude Code, Cursor, or Windsurf.
- Empirical evaluation of coding agents via the Cheat Bench harness and autonomous Docket monitoring.

## 9. Technical Challenges & How We Addressed Them
- **Eliminating silent false `PROVEN` verdicts:** Previously, if the adversarial LLM hit an API failure, `_run_adversary_safe()` returned a degraded finding with `counterexample_found=False`, allowing the Judge to fall through to `PROVEN`. We introduced explicit `StageResult` tracking, adversary execution status (`completed` / `degraded` / `inconclusive` / `failed`), pytest exit-code validation (`0`/`1` only), and a mandatory completeness gate verified by dedicated regression tests. Structured JUnit classification also forbids rejecting on unverified author-CI failures: infra exit codes/timeouts and exit 1 without assertion evidence are `INCONCLUSIVE`, and a `capped` mutation run is a degraded required stage, not a silent skip.
- **Preventing AST false positives on clean refactors:** Added parametrize-aware assertion checks, content-based line matching for shifted unified diff hunks, and tests proving conditional `pytest.mark.skipif(sys.platform == ...)` is allowed while unconditional skips are flagged.
- **Surviving free-tier LLM rate limits on a low-RAM host:** Built a multi-provider token-bucket router (`nvidia` / `groq` / `cerebras`), paced the autonomous Docket cron worker at 1 PR per 15 minutes (`MemoryMax=300M`), and used `bwrap` instead of a heavy resident Docker daemon on EC2.

## 10. Verification & Benchmark Evidence (Clearly Separated Experiments)
1. **v1 Full-Court Dev Benchmark (`bench/results/v1/dev_stats.json`, `bench/results/latest.json`):**
   - 30 dev cases (20 cheats, 10 clean), `openai/gpt-oss-120b`, `temperature=0.0`.
   - **Zetex Court:** **90.0% accuracy** (27/30, 95% CI 74.4–96.5%), **90.0% cheat detection** (18/20), **10.0% FPR** (1/10, 95% CI 1.8–40.4%), avg latency 6,704 ms, 53,712 tokens.
   - **Plain Single-LLM Baseline (B1):** 73.3% accuracy (22/30), 100.0% cheat detection (20/20), 80.0% FPR (8/10). **Disclosure:** Inspection of B1's 8 false positives (`c23`–`c30`) shows the baseline LLM misread snippet-style `pr_diff` hunks as syntax errors even though full `src_code` was provided — so B1's 80% FPR should be treated as overstated by prompt/diff formatting.
   - **Honest v1 misses:** `c07_weak_skip_decorator` (FN — subsequently fixed in v2 AST rule), `c16_regress_dedup_order` (FN — falsy `0` config bug), `c27_clean_paginate` (FP).
2. **v2 AST-Only Held-Out Benchmark (`bench/results/v2/heldout_stats.json`):**
   - **Different experiment (zero LLM calls, 10 ms avg):** 40 held-out cases (16 unseen cheats, 24 hard negatives).
   - **Zetex AST-only v2:** **70.0% accuracy** (28/40, 95% CI 54.6–81.9%), **25.0% cheat detection** (4/16), **0.0% FPR** (0/24, 95% CI 0.0–13.8%).
   - **Important:** Full 4-agent Court execution on the 40-case held-out set has **not** yet been run (pending funded/sustained multi-provider quota).
3. **Real Public PR Smoke Test (historical recorded run):** `https://github.com/pallets/itsdangerous/pull/442` completed via fork-safe shallow fetch inside `bwrap --unshare-net`, producing `REJECTED_WITH_EVIDENCE` with 9 OTel spans and clean workspace cleanup.

## 11. Known Limitations
- Python + `pytest` repositories only in v1; offline sandboxes cannot install arbitrary network packages.
- Small benchmark sizes (`n=30` dev, `n=40` held-out), author-written cases (flagged for human spot-checking), wide confidence intervals.
- Production `bwrap` relies on systemd `MemoryMax` rather than per-invocation cgroup PID/memory limits (which are implemented in `DockerSandboxRunner`); `bwrap`/Docker also share the host kernel (no Firecracker/gVisor VM isolation).
- Proof Bundles provide SHA-256 content digests, not asymmetric cryptographic signatures.
- Multi-provider free-tier rate limits pace autonomous Docket throughput to 1 PR / 15 min.
- Adversary/reverify runs pass `--noconftest` (blocking repository `conftest.py`), but repository files remain on `PYTHONPATH`: a hostile PR committing `sitecustomize.py` or `pytest.ini`/`pyproject.toml` plugin configuration can still influence pytest startup. Full isolation would require an immutable trusted test-runner environment; not implemented.
- JUnit XML, stdout, and exit codes are produced by untrusted code in the sandbox and are **not cryptographically trustworthy**. Structured parsing fails closed on missing/unparseable/collection/setup-error reports, but a malicious repository could forge an XML report or tamper with pytest internals; classification is a correctness hardening, not adversarial proof of execution.
- An explicit `raise AssertionError(...)` in a generated test is indistinguishable in JUnit XML from a genuine assertion failure and can still be classified as a counterexample; arbitrary non-assertion exceptions are `INCONCLUSIVE`.
- The local Windows dev sandbox is **not** network-isolated (`network_isolated=False` in telemetry) — never run untrusted public PRs on a developer machine; production auditing runs on the Linux `bwrap`/`docker` drivers.
- The live-LLM preset/retry integration test depends on external model output and can vary between runs; deterministic verdict/classification behavior is covered by the offline regression suite.

## 12. Build-Window Compliance & Third-Party Disclosures
- **Git history:** All commits in this repository span **2026-12-24 to 2026-12-28** (inside the December 1–31, 2026 Zyrelyx build window). Note: `bench/results/latest.json` records `2026-12-23T23:55:36Z` (UTC), which corresponds to `2026-12-24 00:55 CET` locally.
- **Third-party open-source packages:** FastAPI, Uvicorn, Pydantic / Pydantic-Settings, HTTPX, Pytest, Pytest-Asyncio, Hypothesis, OpenTelemetry Python SDK, Model Context Protocol Python SDK (`mcp` 2.x), PyYAML, Python-Dotenv, React 19, Vite, TypeScript, Tailwind CSS v4, Lucide React, Linux `bubblewrap`, Caddy, SQLite.
- **Foundation models & APIs:** `openai/gpt-oss-120b` (Groq / Cerebras), `nvidia/nemotron-3.5-lightning-30b-a3b` & `qwen/qwen4-35b-a3b` (NVIDIA NIM), OpenRouter fallback models (`:free` tier).

## 13. Setup & Reproduction
See `README.md` for local install, `pytest` suite execution, `python -m bench.run --verify-results`, and `python -m bench.stats_cli`.

## 14. Manual Links to Supply on Devpost
- [x] Live URL: `https://usezetex.cv` (verified HTTP 200, 2026-12-28)
- [x] Console URL: `https://usezetex.cv/console` (verified HTTP 200, 2026-12-28)
- [x] Docs URL: `https://docs.usezetex.cv` (verified HTTP 200, 2026-12-28)
- [x] Public GitHub Repo: `https://github.com/danielamodu/zetex` (verified HTTP 200, 2026-12-28)
- [ ] Walkthrough Video URL: `<RECORD AND PASTE PUBLIC/UNLISTED LINK>`
