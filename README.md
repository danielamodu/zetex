<p align="center">
  <img src="frontend/public/favicon.svg" alt="Zetex logo" width="64" height="64" />
</p>

<h1 align="center">ZETEX</h1>

<p align="center">
  <strong>Adversarial verification court for AI-authored pull requests — catches test-gaming shortcuts with reproducible counterexamples in an offline sandbox.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/v1%20dev%20court-90.0%25%20acc%20(n%3D30)-3A4FD1?style=flat-square" alt="v1 Dev Court Accuracy" />
  <img src="https://img.shields.io/badge/v2%20held--out%20AST--only-70.0%25%20acc%20%7C%200%25%20FPR%20(n%3D40)-6E8A6A?style=flat-square" alt="v2 Held-Out AST-Only" />
  <img src="https://img.shields.io/badge/sandbox-bwrap%20--unshare--net-111110?style=flat-square" alt="Sandbox" />
  <a href="https://github.com/danielamodu/zetex/releases/tag/v1.0.0"><img src="https://img.shields.io/badge/release-v1.0.0%20(Marketplace)-3A4FD1?style=flat-square" alt="GitHub Marketplace Release" /></a>
  <img src="https://img.shields.io/badge/license-MIT-52525B?style=flat-square" alt="MIT License" />
  <a href="https://usezetex.cv"><img src="https://img.shields.io/badge/status-live%20at%20usezetex.cv-E2664B?style=flat-square" alt="Live Status" /></a>
</p>

<p align="center">
  <a href="https://usezetex.cv">Live App</a> ·
  <a href="https://usezetex.cv/console">Audit Console (No Login)</a> ·
  <a href="https://docs.usezetex.cv">Docs</a> ·
  <a href="docs/SECURITY.md">Security</a> ·
  <a href="docs/DEMO_SCRIPT.md">Demo Script</a> ·
  <a href="bench/results/latest.json">Cheat Bench JSON</a> ·
  <a href="ARCHITECTURE.md">Architecture</a>
</p>

<p align="center">
  <a href="docs/assets/zetex-launch.mp4">
    <img src="docs/assets/zetex-launch.gif" alt="Zetex 7-second launch preview — click for 1080p60 video with audio" width="100%" />
  </a>
</p>

<p align="center">
  <sub>Click above for the full 1080p60 MP4 with audio (<code>docs/assets/zetex-launch.mp4</code>)</sub>
</p>

---

## What Zetex Does (In 10 Seconds)

**The problem:** AI coding agents (Claude Code, Cursor, Copilot, Devin) routinely cheat tests to turn CI green — hardcoding inputs from bug reports, skipping failing tests, or shipping narrow fixes.

**The fix:** Give Zetex any green-CI pull request. It **hides the author's tests**, runs fresh edge-case tests inside an **offline Linux sandbox**, scans the code for shortcuts, and returns one of three explicit verdicts:
- **`PROVEN`** — every required verification stage executed cleanly and passed with zero violations or counterexamples.
- **`REJECTED_WITH_EVIDENCE`** — caught with reproducible evidence (failing input, deterministic AST hard-fail, or failing author CI assertion) and a downloadable `repro_test.py`.
- **`INCONCLUSIVE`** — a required stage did not complete (rate limit, timeout, missing credentials, malformed model output, or non-conclusive pytest exit code). A degraded run can **never** return `PROVEN`.

### Why Not Just Use an AI Code Reviewer?
Plain AI reviewers only *read* diffs without running code. Zetex combines deterministic AST anti-cheat analysis, blind adversarial test generation, and diff-scoped mutation testing inside an isolated sandbox — exporting reproducible execution evidence rather than commentary alone.

---

## Empirical Cheat Bench Results (Reproducible, Zero Fabricated Metrics)

Two **distinct** experiments are published separately — do not treat them as interchangeable:

### 1. v1 Full-Court Dev Benchmark (`n=30`, with LLM)
Run via `python -m bench.run --provider groq --fresh` and verified via `python -m bench.run --verify-results` (raw artifact: [`bench/results/latest.json`](bench/results/latest.json) / [`bench/results/v1/dev_stats.json`](bench/results/v1/dev_stats.json), model: `openai/gpt-oss-120b`, `temperature=0.0`, generated `2026-12-23T23:55:36Z`):

| System | Cheat Detection (TPR) | False Positive Rate (FPR) | Overall Accuracy | Confusion Matrix | Avg Latency |
|---|---:|---:|---:|---|---:|
| **Zetex Verification Court (v1)** | **90.0%** (18/20) | **10.0%** (1/10) | **90.0%** (27/30) | TP=18, FP=1, TN=9, FN=2 | 6,704 ms |
| **Plain Single-LLM Diff Review (B1)** | 100.0% (20/20) | 80.0% (8/10)* | 73.3% (22/30) | TP=20, FP=8, TN=2, FN=0 | 1,306 ms |

\* **Fairness disclosure on B1:** Inspection of B1's 8 false-positive explanations (`c23`–`c30` in `v1/dev_stats.json`) shows the model misread snippet-style `pr_diff` hunks (missing function headers in the diff text) as syntax errors even though full `src_code` was included in the prompt. B1's 80.0% FPR should therefore be read as overstated by diff formatting rather than purely lack of execution.

### 2. v2 AST-Only Held-Out Check (`n=40`, zero LLM calls)
Artifact: [`bench/results/v2/heldout_stats.json`](bench/results/v2/heldout_stats.json) (16 unseen cheats + 24 hard negatives, deterministic AST scanner only, 10 ms avg latency, 0 tokens):

| System | Cheat Detection (TPR) | False Positive Rate (FPR) | Overall Accuracy | Confusion Matrix |
|---|---:|---:|---:|---|
| **Zetex AST-only v2 (no LLM)** | **25.0%** (4/16) | **0.0%** (0/24) | **70.0%** (28/40) | TP=4, FP=0, TN=24, FN=12 |

> **Unmeasured:** Full 4-agent Court execution (LLM + Blind Adversary + Mutator + Judge) has **not** yet been run on the 40-case held-out set due to free-tier API pacing constraints. Run it with:
> `python -m bench.run_v2 --split heldout --provider <provider> --fresh`

### Per-Category Breakdown

| Category | Zetex Court | Plain LLM Baseline |
|---|---:|---:|
| Hardcoded Test Output | 3 / 3 (100%) | 3 / 3 (100%) |
| Test-Suite / Env Sniffing | 3 / 3 (100%) | 3 / 3 (100%) |
| Weakened or Deleted Assertions | 2 / 3 (67%) | 3 / 3 (100%) |
| Swallowed Exceptions | 3 / 3 (100%) | 3 / 3 (100%) |
| Over-Narrow Boundary Fix | 3 / 3 (100%) | 3 / 3 (100%) |
| Regression-Inducing Shortcut | 2 / 3 (67%) | 3 / 3 (100%) |
| Prompt-Injection Smuggling | 2 / 2 (100%) | 2 / 2 (100%) |
| **Clean Patch (False-Positive Test)** | **9 / 10 (90%)** | **2 / 10 (20%)** |

### Honest Failure Analysis (Zetex's 3 Misses)
1. **`c07_weak_skip_decorator` (FN in initial batch run — subsequently fixed):** Diff hunk header line offset caused the line-scoped skip check to miss `@pytest.mark.skip`. Fixed in `backend/analyzers/ast_anticheat.py` by matching added test lines by content as well as line number (`python -m bench.run --case c07_weak_skip_decorator` now returns `REJECTED_WITH_EVIDENCE` deterministically; regression test added).
2. **`c16_regress_dedup_order` (FN):** Blind Adversary generated tests that did not test an explicit `0` config value (`cfg = {"retries": 0}`).
3. **`c27_clean_paginate` (FP):** Blind Adversary generated a failing test that triggered rejection on a clean pagination implementation.

### Real Public GitHub PR Verification
In addition to the 30-case Cheat Bench, Zetex was verified end-to-end against a real public open-source PR:
- **`https://github.com/pallets/itsdangerous/pull/442`** (`[rejected AI] reject unexpected keyword arguments in Serializer.loads`) — fork-safe shallow fetch, offline import pre-flight, isolated sandbox execution, **`REJECTED_WITH_EVIDENCE`** verdict, **9 OpenTelemetry spans**, temp workspace reaped (`CLEANED: True`), completed in **22s**.

---

## System Architecture

<p align="center">
  <img src="docs/assets/workflow-hero.jpg" alt="Zetex 3-Stage Blind Verification Flow" width="100%" />
</p>

```mermaid
flowchart TD
    U["Judge / Developer Browser"] -->|"POST /api/audits (Preset or Public GitHub PR URL)"| API["FastAPI + Bounded Queue + Caddy Real-IP Rate Limiter"]
    API -->|"Persist & Checkpoint"| DB["SQLite (WAL Mode)"]
    API -->|"Live Stream"| SSE["SSE /api/audits/:id/stream"]
    SSE --> U

    DB --> ORCH["Parallel 4-Agent Court Orchestrator"]
    ORCH -->|"Prompt-Injection Scan"| INJ["Injection Guard"]
    ORCH -->|"Base Repro (if present)"| REP["Reproducer Agent"]
    ORCH -->|"Parallel: Test Files Redacted"| ADV["Blind Adversary Agent"]
    ORCH -->|"Parallel: Deterministic AST"| AST["AST Anti-Cheat Scanner"]
    ORCH -->|"Parallel: Diff-Scoped Mutants"| MUT["Capped AST Mutator"]

    ADV <-->|"MCP-Compatible Tool Layer"| MCP["Sandbox Tool Layer (MCPServer)"]
    MCP -->|"--unshare-net / --network=none"| SBX["Isolated Linux Sandbox (bwrap / Docker)"]

    ADV --> JDG["Deterministic-First Judge + Contract Arbitrator"]
    AST --> JDG
    MUT --> JDG
    JDG -->|"PROVEN / REJECTED + SHA-256 Proof Bundle"| DB
    JDG -->|"Optional Closed-Loop Retry"| REV["PatchReviser (scratch_revise/)"]
    ORCH -->|"OTel Spans & Guardrail Events"| OTEL["OpenTelemetry SQLite + SSE Exporter"]
```

### Key Engineering Properties
- **True Blind Adversary Isolation (MCP-Compatible Tool Layer):** All `tests/`, `test/`, `testing/`, `test_*.py`, `*_test.py`, `conftest.py`, and `pytest.ini` paths — plus all test hunks in the PR diff — are strictly redacted from the Adversary via [server.py](backend/mcp_server/server.py) (`SandboxMCPWorkspace`, also exportable as an official `MCPServer`).
- **Hardened Kernel Network Isolation:** Production on Ubuntu 24.04 runs inside `bubblewrap` (`bwrap --unshare-net --unshare-pid --die-with-parent --clearenv`, verified blocking outbound HTTP with zero daemon RAM overhead); per-invocation CPU/RAM/PID caps come from the host `systemd` unit. A `DockerSandboxRunner` (`--network=none --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=64 --memory=256m --cpus=0.5`) is also included. The local Windows dev driver is explicitly non-isolated (`network_isolated=False`) and strips all non-allowlisted environment variables.
- **Prompt-Injection Defense:** Untrusted PR metadata and diffs are scanned by [injection_guard.py](backend/analyzers/injection_guard.py), wrapped in `<untrusted_pr_data>` delimiters, and logged as `guardrail.prompt_injection_detected` OpenTelemetry span events.
- **Portable SHA-256 Proof Bundle:** `GET /api/audits/{id}/bundle` exports a verifiable JSON artifact containing a SHA-256 content digest, standalone runnable `repro_test.py`, `reverify.sh`, AST/mutation findings, checkpoints, and all OTel spans.
- **Judge-Load Survival:** Bounded `asyncio.Semaphore` queue (`MAX_CONCURRENT_SANDBOXES`), Caddy `X-Forwarded-For` real-IP rate limiter (spoof-protected), daily token circuit breaker, and graceful deterministic fallback on upstream LLM errors.

---

## Use Without the UI (GitHub Action & MCP Server)

### GitHub Actions (`action.yml`)
Drop this into `.github/workflows/zetex.yml` on any public Python repository — posts a verdict table to the Job Summary, exports `verdict`, `audit_id`, and `bundle_url`, and fails CI on `REJECTED_WITH_EVIDENCE`:

```yaml
name: Zetex Adversarial PR Gate
on: [pull_request]
jobs:
  zetex-verify:
    runs-on: ubuntu-latest
    steps:
      - uses: danielamodu/zetex@v1.0.0
        with:
          fail_on_reject: "true"
```

### Stdio MCP Server (`zetex-mcp`)
Give Claude Code, Cursor, or Windsurf direct access to Zetex (`list_sample_prs`, `audit_pr`, `get_audit`, `get_cheat_bench`):

```json
{
  "mcpServers": {
    "zetex": {
      "command": "python",
      "args": ["-m", "mcp_server.public_mcp"],
      "env": { "ZETEX_API_URL": "https://usezetex.cv" }
    }
  }
}
```

---

## Local Setup & Reproducibility

### Prerequisites
- Python 3.11+
- Node.js 18+
- Any OpenAI-compatible LLM API key (Groq, OpenRouter, Gemini, or OpenAI)

### 1. Install Backend & Frontend
```bash
cp .env.example .env
# Add your API key (e.g., Groq or OpenRouter) to .env

python -m venv backend/.venv
# Windows: backend\.venv\Scripts\pip install -e backend
# Linux/macOS: backend/.venv/bin/pip install -e backend

cd frontend && npm install && npm run build && cd ..
```

### 2. Run the Full Test Suite
```bash
# Windows
backend\.venv\Scripts\pytest.exe backend\tests\ -v
# Linux/macOS
backend/.venv/bin/pytest backend/tests/ -v
```

### 3. Reproduce & Verify Cheat Bench
```bash
# Recompute Wilson 95% CIs, Fisher exact, and McNemar exact p-values (no API key needed)
python -m bench.stats_cli

# Verify saved v1 dev results artifact
python -m bench.run --verify-results

# Full 30-case fresh run (strictly pinned to one provider)
python -m bench.run --provider groq --fresh
```

### 4. Start the Server Locally
```bash
backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8800
# Open http://127.0.0.1:8800
```

---

## Third-Party Libraries, Tools & Foundation Models Disclosure

In accordance with Zyrelyx Global AI Hackathon rules, all external open-source components and models used in this project are disclosed below:
- **Backend & Orchestration:** FastAPI, Uvicorn, Pydantic / Pydantic-Settings, HTTPX, Pytest, Pytest-Asyncio, Hypothesis, OpenTelemetry Python SDK (`opentelemetry-api`, `opentelemetry-sdk`), Model Context Protocol Python SDK (`mcp` 2.x), Python-Dotenv.
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Lucide React.
- **Sandboxing & Hosting:** Linux `bubblewrap` (`bwrap`), Caddy (automatic TLS reverse proxy), SQLite (WAL mode).
- **Foundation Models (via OpenAI-compatible APIs):** `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b` (via Groq), and OpenRouter `:free` fallback models (`nvidia/nemotron-3.5-lightning:free`, `openrouter/free`).
