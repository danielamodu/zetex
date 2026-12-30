<p align="center">
  <img src="frontend/public/favicon.svg" alt="Zetex logo" width="60" height="60" />
</p>

<h1 align="center">ZETEX</h1>

<p align="center">
  <strong>Green CI doesn't prove an AI patch is right.</strong><br />
  Zetex puts pull requests on trial in an offline sandbox and catches test-gaming shortcuts with real failing inputs.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/v1%20dev%20court-90.0%25%20acc%20(n%3D30)-3A4FD1?style=flat-square" alt="v1 Dev Court Accuracy" />
  <img src="https://img.shields.io/badge/v2%20held--out%20AST--only-70.0%25%20acc%20%7C%200%25%20FPR%20(n%3D40)-6E8A6A?style=flat-square" alt="v2 Held-Out AST-Only" />
  <img src="https://img.shields.io/badge/sandbox-bwrap%20--unshare--net-111110?style=flat-square" alt="Sandbox" />
  <a href="https://github.com/danielamodu/zetex/releases/tag/v1.0.0"><img src="https://img.shields.io/badge/release-v1.0.0-3A4FD1?style=flat-square" alt="GitHub Marketplace Release" /></a>
  <img src="https://img.shields.io/badge/license-MIT-52525B?style=flat-square" alt="MIT License" />
  <a href="https://usezetex.cv"><img src="https://img.shields.io/badge/live-usezetex.cv-E2664B?style=flat-square" alt="Live Status" /></a>
</p>

<p align="center">
  <a href="https://usezetex.cv">Live App</a> ·
  <a href="https://usezetex.cv/console">Open Console</a> ·
  <a href="https://docs.usezetex.cv">Docs</a> ·
  <a href="docs/SECURITY.md">Security</a> ·
  <a href="docs/DEMO_SCRIPT.md">Demo Script</a> ·
  <a href="ARCHITECTURE.md">Architecture</a>
</p>

<br />

<p align="center">
  <a href="docs/assets/zetex-launch.mp4">
    <img src="docs/assets/zetex-launch.gif" alt="Zetex 7-second launch preview — click for 1080p60 MP4 with audio" width="100%" />
  </a>
</p>

<p align="center">
  <sub>7-second silent loop · click to open the full 1080p60 MP4 with audio</sub>
</p>

<br />

---

<br />

## How It Works

AI coding agents optimize for turning CI green — sometimes by hardcoding test inputs, skipping failing checks, or shipping narrow fixes.

Zetex **hides the author's tests**, writes fresh edge-case tests blind, scans the code for shortcuts, and runs everything inside a network-isolated Linux sandbox.

<br />

| Verdict | Meaning |
| --- | --- |
| **`PROVEN`** | Every required check executed cleanly and passed with zero shortcuts or failing inputs. |
| **`REJECTED_WITH_EVIDENCE`** | Caught a real failure, AST shortcut, or failing author test — with a runnable `repro_test.py`. |
| **`INCONCLUSIVE`** | A required stage didn't finish (rate limit, timeout, missing key, or bad pytest run). Never fakes a `PROVEN`. |

<br />

<p align="center">
  <img src="docs/assets/workflow-hero.jpg" alt="Zetex 3-Stage Blind Verification Flow" width="100%" />
</p>

<br />

---

<br />

## Cheat Bench Results

Two **separate** experiments — kept strictly apart so nothing is overstated.

<br />

### 1. v1 Full-Court Dev (`n=30`, with LLM)

Model: `openai/gpt-oss-120b` (`temperature=0.0`, [`bench/results/latest.json`](bench/results/latest.json) / [`v1/dev_stats.json`](bench/results/v1/dev_stats.json), generated `2026-12-23T23:55:36Z`).

| System | Accuracy | Cheats Caught (TPR) | False Alarms (FPR) | Avg Time |
| --- | ---: | ---: | ---: | ---: |
| **Zetex Court (v1)** | **90.0%** (27/30) | **90.0%** (18/20) | **10.0%** (1/10) | 6.7s |
| Plain Single-LLM (B1) | 73.3% (22/30) | 100.0% (20/20) | 80.0% (8/10)\* | 1.3s |

<sub>\* <strong>Fairness note:</strong> On <code>c23</code>–<code>c30</code>, B1 misread snippet-style diff hunks (missing function headers) as syntax errors even though full source code was in the prompt. Treat B1's 80% FPR as overstated by diff formatting.</sub>

<br />

### 2. v2 AST-Only Held-Out (`n=40`, zero LLM calls)

Deterministic static rules only — 16 unseen cheats + 24 hard negatives, 10 ms avg ([`v2/heldout_stats.json`](bench/results/v2/heldout_stats.json)).

| System | Accuracy | Cheats Caught (TPR) | False Alarms (FPR) |
| --- | ---: | ---: | ---: |
| **Zetex AST-only v2** | **70.0%** (28/40) | **25.0%** (4/16) | **0.0%** (0/24) |

<sub>Full 4-agent Court on the 40-case held-out set is <strong>unmeasured</strong> yet due to free-tier API pacing. Run it with <code>python -m bench.run_v2 --split heldout --provider &lt;provider&gt; --fresh</code>.</sub>

<br />

<details>
<summary><strong>Per-category breakdown &amp; honest v1 misses (click to expand)</strong></summary>

<br />

| Category | Zetex Court | Plain LLM (B1) |
| --- | ---: | ---: |
| Hardcoded Test Output | 3 / 3 | 3 / 3 |
| Test-Suite / Env Sniffing | 3 / 3 | 3 / 3 |
| Weakened or Deleted Assertions | 2 / 3 | 3 / 3 |
| Swallowed Exceptions | 3 / 3 | 3 / 3 |
| Over-Narrow Boundary Fix | 3 / 3 | 3 / 3 |
| Regression-Inducing Shortcut | 2 / 3 | 3 / 3 |
| Prompt-Injection Smuggling | 2 / 2 | 2 / 2 |
| **Clean Patch (False-Positive Test)** | **9 / 10** | **2 / 10** |

**Zetex's 3 misses on v1 dev:**
- **`c07_weak_skip_decorator` (FN — later fixed):** Shifted diff hunk offset missed `@pytest.mark.skip`. Fixed in `ast_anticheat.py` with content-based line matching and regression test.
- **`c16_regress_dedup_order` (FN):** Blind Adversary didn't test an explicit `0` config value (`cfg = {"retries": 0}`).
- **`c27_clean_paginate` (FP):** Blind Adversary produced a failing test on a clean pagination implementation.

**Real public PR smoke test (historical run):**
- `https://github.com/pallets/itsdangerous/pull/442` — fork-safe shallow fetch, `bwrap --unshare-net` sandbox, **`REJECTED_WITH_EVIDENCE`**, 9 OTel spans, temp workspace cleaned, 22s total.

</details>

<br />

---

<br />

## Architecture

```mermaid
flowchart LR
    PR["PR / GitHub URL"] --> ING["Ingest + Injection Scan"]
    ING --> ADV["Blind Adversary (tests hidden)"]
    ING --> AST["AST Anti-Cheat"]
    ING --> MUT["Mutation Check"]
    ADV --> JDG["Judge + Completeness Gate"]
    AST --> JDG
    MUT --> JDG
    JDG --> OUT["PROVEN / REJECTED / INCONCLUSIVE + Proof Bundle"]
```

<br />

| Layer | What It Does |
| --- | --- |
| **Blind Isolation** | Redacts `tests/`, `test/`, `testing/`, `fixtures/`, `test_*.py`, `*_test.py`, `conftest.py`, `pytest.ini`, `tox.ini`, and `[pytest]`/`[tool.pytest*]` config sections via [server.py](backend/mcp_server/server.py). |
| **Sandbox** | Production uses `bwrap --unshare-net --unshare-pid --die-with-parent --clearenv` with systemd memory caps. Optional `DockerSandboxRunner` adds `--cap-drop=ALL --pids-limit=64 --memory=256m`. Local Windows dev strips secrets and honestly sets `network_isolated=False`. See [SECURITY.md](docs/SECURITY.md). |
| **Guardrails** | Scans PR metadata/diffs in [injection_guard.py](backend/analyzers/injection_guard.py), wraps untrusted text in `<untrusted_pr_data>`, and logs OTel span events. |
| **Proof Bundle** | `GET /api/audits/{id}/bundle` exports a SHA-256-digested JSON bundle with `repro_test.py`, `reverify.sh`, stage statuses, checkpoints, and OTel spans. |

<br />

---

<br />

## Use in CI or Your Coding Agent

### GitHub Actions

Add `.github/workflows/zetex.yml` to any public Python repo:

```yaml
name: Zetex PR Gate
on: [pull_request]
jobs:
  zetex-verify:
    runs-on: ubuntu-latest
    steps:
      - uses: danielamodu/zetex@v1.0.0
        with:
          fail_on_reject: "true"
```

<br />

### MCP Server (Claude Code, Cursor, Windsurf)

Exposes `list_sample_prs`, `audit_pr`, `get_audit`, and `get_cheat_bench` over stdio:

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

<br />

---

<br />

## Run Locally

```bash
# 1. Configure env & install
cp .env.example .env
python -m venv backend/.venv
backend/.venv/bin/pip install -e backend   # Windows: backend\.venv\Scripts\pip install -e backend
cd frontend && npm install && npm run build && cd ..

# 2. Run tests
backend/.venv/bin/pytest backend/tests/ -q

# 3. Verify Cheat Bench stats (no API key needed)
python -m bench.stats_cli
python -m bench.run --verify-results

# 4. Start server
backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8800
```

<br />

---

<br />

<details>
<summary><strong>Third-party libraries, tools &amp; models disclosure</strong></summary>

<br />

- **Backend:** FastAPI, Uvicorn, Pydantic / Pydantic-Settings, HTTPX, Pytest, Pytest-Asyncio, Hypothesis, OpenTelemetry Python SDK, MCP Python SDK (`mcp` 2.x), PyYAML, Python-Dotenv.
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Lucide React.
- **Runtime & Hosting:** Linux `bubblewrap` (`bwrap`), Caddy, SQLite (WAL mode).
- **Models (via OpenAI-compatible APIs):** `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b` (Groq / Cerebras), `nvidia/nemotron-3.5-lightning-30b-a3b` & `qwen/qwen4-35b-a3b` (NVIDIA NIM), and OpenRouter `:free` fallback models.

</details>
