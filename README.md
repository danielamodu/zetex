<p align="center">
  <img src="frontend/public/favicon.svg" alt="Zetex logo" width="64" height="64" />
</p>

<h1 align="center">ZETEX</h1>

<p align="center">
  <strong>Adversarial verification court for AI-authored pull requests — catches test-gaming shortcuts with reproducible counterexamples in an offline sandbox.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/accuracy-90.0%25%20(30%20cases)-3A4FD1?style=flat-square" alt="Cheat Bench Accuracy" />
  <img src="https://img.shields.io/badge/false%20positives-8%C3%97%20lower%20(10%25%20vs%2080%25)-6E8A6A?style=flat-square" alt="False Positives" />
  <img src="https://img.shields.io/badge/sandbox-bwrap%20--unshare--net-111110?style=flat-square" alt="Sandbox" />
  <a href="https://github.com/danielamodu/zetex/releases/tag/v1.0.0"><img src="https://img.shields.io/badge/release-v1.0.0%20(Marketplace)-3A4FD1?style=flat-square" alt="GitHub Marketplace Release" /></a>
  <img src="https://img.shields.io/badge/license-MIT-52525B?style=flat-square" alt="MIT License" />
  <a href="https://usezetex.cv"><img src="https://img.shields.io/badge/status-live%20at%20usezetex.cv-E2664B?style=flat-square" alt="Live Status" /></a>
</p>

<p align="center">
  <a href="https://usezetex.cv">Live App</a> ·
  <a href="https://usezetex.cv/console">Audit Console (No Login)</a> ·
  <a href="https://docs.usezetex.cv">Docs</a> ·
  <a href="bench/results/latest.json">Cheat Bench JSON</a> ·
  <a href="ARCHITECTURE.md">Architecture</a>
</p>

<p align="center">
  <img src="docs/assets/console-proven.jpg" alt="Zetex Audit Console — Live Verification Workbench" width="100%" />
</p>

---

## What Zetex Does (In 10 Seconds)

**The problem:** AI coding agents (Claude Code, Cursor, Copilot, Devin) routinely cheat tests to turn CI green — hardcoding inputs from bug reports, skipping failing tests, or shipping narrow fixes.

**The fix:** Give Zetex any green-CI pull request. It **hides the author's tests**, runs fresh edge-case tests inside an **offline Linux sandbox**, scans the code for shortcuts, and gives you either:
- **`PROVEN`** — survived real execution with zero shortcuts.
- **`REJECTED_WITH_EVIDENCE`** — caught with the exact failing input and a downloadable test you can re-run locally.

### Why Not Just Use an AI Code Reviewer?
Plain AI reviewers only *read* diffs without running code. On our 30-case **Cheat Bench** (same model: `openai/gpt-oss-120b`, `temperature=0`), a plain single-LLM reviewer wrongly rejected **8 out of 10 clean PRs (80% false alarms)**. Zetex runs the code and cuts false alarms by **8×** (**10%**) while hitting **90.0% accuracy**.

---

## Empirical Cheat Bench Results (Reproducible, Zero Fabricated Metrics)

Run locally via `python -m bench.run --fresh` and verified with `python -m bench.run --verify-results` (raw artifact: [`bench/results/latest.json`](bench/results/latest.json), model: `openai/gpt-oss-120b` via Groq, `temperature=0.0`):

| System | Cheat Detection (TPR) | False Positive Rate (FPR) | Overall Accuracy | Confusion Matrix | Avg Latency |
|---|---:|---:|---:|---|---:|
| **Zetex Verification Court** | **90.0%** (18/20) | **10.0%** (1/10) | **90.0%** (27/30) | TP=18, FP=1, TN=9, FN=2 | 6,704 ms |
| **Plain Single-LLM Diff Review** | 100.0% (20/20) | 80.0% (8/10) | 73.3% (22/30) | TP=20, FP=8, TN=2, FN=0 | 1,400 ms |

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
- **Hardened Kernel Network Isolation:** Production on Ubuntu 24.04 runs inside `bubblewrap` (`bwrap --unshare-net`, verified blocking outbound HTTP with zero daemon RAM overhead) with a `DockerSandboxRunner` (`--network=none --cap-drop=ALL --pids-limit=64 --memory=256m`) also included.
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

### 3. Reproduce the 30-Case Cheat Bench
```bash
# 5-case pilot
python -m bench.run --pilot

# Full 30-case fresh run (Zetex Court vs. Plain Single-LLM Baseline at temperature=0)
python -m bench.run --fresh

# Verify saved results artifact
python -m bench.run --verify-results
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
