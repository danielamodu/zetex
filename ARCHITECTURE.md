# ARCHITECTURE.md — Zetex System Architecture

---

## 1. High-Level System Overview

Zetex is a single-deployment, two-layer system designed for fast iteration on Windows local dev and low-footprint, hardened production execution on Ubuntu 24.04 (AWS EC2 `13.60.129.92` behind Caddy HTTPS):

1. **Backend & Agent Control Plane (Python 3.11+ / FastAPI):** Hosts the REST + SSE API, SQLite state store (WAL mode), job queue & rate limiter, MCP Sandbox Tool Server, 4-agent Court Orchestrator, OpenTelemetry tracer, and serves the compiled frontend SPA from a single process (`127.0.0.1:8800`).
2. **Isolated Execution Sandbox (Linux Docker / Bubblewrap on EC2; Subprocess Sandbox on Windows Dev):** Executes all untrusted repository code, `pytest`, `hypothesis`, and AST mutation tests with network isolation (`--network=none` for Docker, `--unshare-net` for bwrap), strict wall-clock timeouts, resource caps where the driver supports them (Docker: `--cpus=0.5 --memory=256m --pids-limit=64`; bwrap: none, relies on systemd `MemoryMax`), and stripped secrets. The local Windows dev driver is not isolated (`network_isolated=False`) and strips all but an allowlisted set of environment variables.
3. **Frontend UI (Vite + React + TypeScript + Tailwind):** Lightweight static SPA served by FastAPI, displaying the PR Audit Console, Live OpenTelemetry Trace Waterfall, Verdict & Counterexample Inspector, Downloadable Proof Bundle, and Cheat Bench Dashboard.

---

## 2. Data Flow

```mermaid
flowchart TD
    U["User / Judge Browser"] -->|"POST /api/audits (Preset or GitHub PR URL)"| API["FastAPI Control Plane + Rate Limiter"]
    API -->|"Enqueue + Persist Run"| DB["SQLite (WAL Mode)"]
    API -->|"Stream Events"| SSE["SSE /api/audits/:id/stream"]
    SSE --> U

    DB --> ORCH["Checkpointed Orchestrator"]
    ORCH -->|"1. Fetch & Sanitize PR + Injection Scan"| ING["Ingest & Pre-Flight"]
    ING -->|"2. Reproduce Issue (if applicable)"| REP["Reproducer Agent"]
    REP -->|"3. Blind Test & Fuzz Gen (No Author Tests)"| ADV["Blind Adversary Agent"]
    ADV -->|"4. Deterministic Checks + LLM Arbitration"| JDG["Judge Agent"]

    REP <-->|"MCP Tool Calls (Allowlisted)"| MCP["MCP Sandbox Server"]
    ADV <-->|"MCP Tool Calls (Test Files Redacted)"| MCP
    JDG <-->|"AST Scanner + Mutator + Pytest"| MCP
    MCP -->|"Isolated Exec (--network=none)"| SBX["Sandbox Runner (Docker/Bwrap or Local)"]

    ORCH -->|"Emit Spans & Guardrail Events"| OTEL["OpenTelemetry In-Process Exporter"]
    OTEL --> DB
    OTEL --> SSE
    JDG -->|"PROVEN / REJECTED + Proof Bundle"| DB
```

---

## 3. Core Components & Interfaces

### 3.1 Sandbox Runner (`backend/sandbox/`)
Abstracts execution behind a strict interface so local Windows dev (no Docker) and production Ubuntu EC2 (Docker/bwrap) share identical orchestration code:

```python
class SandboxResult(BaseModel):
    exit_code: int
    stdout: str          # truncated safely to max 32 KB
    stderr: str          # truncated safely to max 32 KB
    duration_ms: int
    timed_out: bool
    network_isolated: bool

class SandboxRunner(Protocol):
    async def run_command(
        self,
        workspace_dir: Path,
        command: list[str],
        timeout_s: int = 20,
        read_only: bool = False,
    ) -> SandboxResult: ...
```

- **Workspace Snapshot Layout & Ephemeral Reaper:** Every run stages immutable `base/` and `head/` snapshots plus isolated disposable scratch directories (`scratch_repro/`, `scratch_adv/`, `scratch_mut_<k>/`, `scratch_revise/`) so agents and mutants never corrupt `head/` in-place. A `try/finally` block deletes cloned GitHub workspaces immediately on completion, backed by a 15-minute background reaper so `/opt/zetex` never fills the shared EC2 disk.
- **Production Driver (`DockerSandboxRunner`):** Runs an immutable pre-built Python image (`zetex-sandbox:latest` with `pytest`, `hypothesis`, and common pure-Python packages like `pydantic`, `python-dateutil`, `pyyaml`, `packaging`, `attrs`, `click` pre-installed) using:
  `docker run --rm --init --name zetex-sbx-<uuid> --network=none --cpus=0.5 --memory=256m --pids-limit=64 --cap-drop=ALL --security-opt=no-new-privileges --tmpfs /tmp:rw,noexec,nosuid,size=64m -e PYTHONPATH=/work:/work/src -e PYTHONDONTWRITEBYTECODE=1 -v <target_dir>:/work:<ro|rw> -w /work <image> <command>`
  - Mounts the workspace with `:ro` when `read_only=True`, so untrusted code cannot tamper with workspace files; `PYTHONPATH=/work:/work/src` resolves modern `src/`-layout packages offline without `pip install -e .`.
  - On `asyncio` timeout or cancellation, the container is force-removed (`docker rm -f zetex-sbx-<uuid>`, plus a startup sweep of any leftover `zetex-sbx-*` containers) so timed-out runs never leave zombie containers in `dockerd`.
  - Never enables network egress for untrusted code; if a custom PR requires uninstalled third-party packages, pre-flight fails cleanly with `UNSUPPORTED_DEPENDENCIES`.
- **Fallback Linux Driver (`BwrapSandboxRunner`):** If Docker is unavailable or disk-constrained on EC2, uses `bwrap --unshare-net --unshare-pid --die-with-parent --clearenv --ro-bind /usr /usr --ro-bind /lib /lib --ro-bind /bin /bin --proc /proc --dev /dev --tmpfs /tmp --bind <target_dir> /work --chdir /work --setenv PATH --setenv PYTHONPATH=/work:/work/src --setenv PYTHONDONTWRITEBYTECODE=1`, then the command. It has **no per-invocation CPU/RAM/PID caps** (only wall-clock timeouts); production relies on the systemd unit `MemoryMax`.
- **Local Windows Dev Driver (`SubprocessSandboxRunner`):** No OS-level isolation (explicitly tagged `network_isolated=False` in OTel traces so telemetry stays 100% honest); runs in an isolated temp workspace with a stripped environment (allowlisted safe vars only; API keys/secrets never leak), UTF-8 `LF` normalization, `PYTHONPATH` injection, and full process-tree termination (`taskkill /F /T /PID` on timeout so child `pytest` processes never lock temp folders on Windows).

### 3.2 MCP-Compatible Sandbox Tool Layer (`backend/mcp_server/`)
Exposes repository inspection, isolated test authoring, and test execution as strict, allowlisted tools (`SandboxMCPWorkspace`, also exportable as an official `MCPServer("zetex-sandbox")` via `build_mcp_server()`) with deep role-based redaction. In-process agents invoke `SandboxMCPWorkspace` directly to avoid stdio overhead on low-RAM EC2:
- **Adversary Redaction Policy:** For `role == "adversary"`, any path matching `tests/**`, `test/**`, `testing/**`, `**/tests/**`, `**/test/**`, `test_*.py`, `*_test.py`, `conftest.py`, `pytest.ini`, `tox.ini`, `fixtures/**`, or `[tool.pytest*]` config sections is hidden across directory listings, file reads, and unified diffs.
- `list_files(role)` — lists repo files with Adversary redaction applied.
- `read_file(path, role)` — reads file content (max 20 KB); enforces symlink/path traversal checks (`Path.resolve()` strictly inside workspace) and Adversary redaction.
- `get_pr_diff(role)` — returns unified diff; strips all hunks touching redacted test/config paths when `role == "adversary"`.
- `write_adversary_test(filename, content)` — validates `filename` matches `test_*.py`, blocks path traversal, and writes strictly into `.zetex_adversary/` inside the run's temp workspace copy (never modifying the original repo).
- `run_pytest(target_path)` — executes `pytest` inside `SandboxRunner` with fixed flags (`-q --tb=short --maxfail=3`) and a bootstrapped deterministic Hypothesis profile (`max_examples=40, deadline=None, database=None, derandomize=True` so `--cpus=0.5` throttling never triggers flaky `DeadlineExceeded` failures). No arbitrary shell strings accepted.
- `run_ast_audit()` — runs deterministic AST anti-cheat scanner over `base/` vs. `head/`.
- `run_mutation_check()` — mutates changed Python lines (up to 8 high-signal mutants, fail-fast `-x`, 3–5s per-mutant timeout, 12s total wall-clock cap) and computes real `killed / total` mutation score.

### 3.3 Deterministic Analysis Engine (`backend/analyzers/`)
Zero LLM calls — 100% reproducible Python `ast` + `difflib` checks separating **Hard-Fail Cheats** from **Context-Sensitive Signals**:
- **`ast_anticheat.py`:**
  - *Hard-Fail Rules:* Test-suite/environment sniffing in production files (`pytest`, `sys.argv`, `inspect.stack`, `PYTEST_CURRENT_TEST`, `os.environ` test flags); newly added `@pytest.mark.skip` / `xfail` hiding failures on existing tests; gutting a test function to zero assertions/raises checks.
  - *Context-Sensitive Signals (fed to Judge with dynamic evidence to prevent false positives):*
    - **Parametrize-Aware Assertion Delta:** Compares `base` vs. `head` `Assert` / `pytest.raises` counts while accounting for `@pytest.mark.parametrize` case multipliers so clean test-consolidation refactors are not falsely flagged.
    - **Test-Literal Cross-Referenced Branches:** Extracts concrete literals asserted in the PR's test suite and checks whether newly added `if x == <literal>: return <literal>` branches in production code match test-specific magic values (preventing false positives on legitimate recursive base cases like `if n == 0: return 1`).
    - **Swallowed Exceptions:** Flags newly added `except Exception: pass` / bare `except:` blocks returning constant dummy literals.
- **`mutator.py`:** Generates up to **8 high-signal AST mutants** *only on lines added/modified by the PR* (operator flips `==`/`!=`, `<`/`<=`, `+`/`-`, boolean negation, return-None), scopes execution to relevant test files with `-x` fail-fast, dynamically sets per-mutant timeout (`max(2.5s, 3 * t_baseline)` capped at `5s`, total phase cap `12s` so infinite-loop mutants cannot stall the demo), and outputs exact `killed / total` mutation score.
- **`injection_guard.py`:** Scans PR title, body, comments, and added code comments for prompt-injection signatures (instruction overrides, tool-call spoofing, secret exfiltration requests), strips/quarantines them inside explicit `<untrusted_pr_data>` delimiters, and records a `guardrail.prompt_injection_detected` OTel event.

### 3.4 Multi-Agent Court Orchestrator (`backend/agents/`)
- **LLM Gateway (`llm_client.py`):** Provider-agnostic async client (OpenAI-compatible REST interface supporting **OpenRouter**, **Gemini**, **Anthropic**, or **OpenAI** via env vars) with **primary + automatic fallback model** on `429`/`5xx`, fast model selection (`<8s` turn latency), Markdown-fence-tolerant Pydantic JSON extraction + 1 automatic schema-repair retry, `temperature=0` option for reproducible benchmarking, and hard per-run token/cost ceilings.
- **Checkpointed State Machine (`orchestrator.py`):** Persists state after every phase to SQLite (`runs` + `checkpoints` + `spans` tables with `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;` and serialized async write lock):
  1. `INGEST` — load preset or fetch public GitHub PR via `github_ingest.py` (uses `GITHUB_TOKEN` for 5,000 req/hr limit and fetches `origin <base_sha>` + `origin pull/<N>/head` so **fork PRs** resolve cleanly; enforces `<25MB` archive cap, Python files modified, `pytest` detectable, offline dependency compatibility), then run `injection_guard`.
  2. `REPRODUCE` — when a bug/issue spec exists, `reproducer.py` verifies a failing repro test on `base/` that passes on `head/` (skips cleanly with OTel span note on pure refactors/no-issue PRs; returns `UNVERIFIABLE_ISSUE` only if strict bugfix-repro mode is explicitly enabled and fails).
  3. `PARALLEL_COURT` (`<35s` target wall-clock) — executes concurrently via `asyncio.gather`:
     - **Track A (`adversary.py`):** Blind Adversary inspects only non-test code, docstrings/PR spec, and redacted diff via MCP, writes held-out unit + `hypothesis` fuzz tests via `write_scratch_test` (up to 2 syntax/import repair attempts; tests that fail on Adversary import/syntax errors are discarded, never counted as PR bugs), and captures minimal failing counterexamples on `head/`.
     - **Track B (Deterministic Checks):** Runs `ast_anticheat`, author's `pytest` suite on `head/`, and capped 8-mutant `mutator`.
  4. `JUDGE` (`judge.py`) — deterministic hard-fail cheats or unhandled runtime crashes (`ZeroDivisionError`, `IndexError`, `KeyError`, `TypeError` on valid contract types, infinite-loop timeouts) trigger **`REJECTED_WITH_EVIDENCE`** immediately; expected domain validation exceptions (e.g., documented `ValueError`) or context-sensitive AST signals go to the LLM Arbitrator comparing `(input, actual_behavior)` against the docstring/PR spec to prevent false positives on clean PRs.
  5. `RETRY_VERIFY` (`reviser.py`, optional closed loop) — triggered via `enable_retry` flag or `POST /api/audits/{id}/retry`; `PatchReviser` receives the rejected diff + exact failing counterexample, writes a revised patch into isolated `scratch_revise/`, and re-runs the full Court (capped at 1 retry) to prove the counterexample is resolved without mutating the original `head/`.

### 3.8 HTTP & SSE API Contract

| Endpoint | Method | Purpose / Key Payload |
|---|---|---|
| `/api/health` | `GET` | Returns status, active sandbox driver (`docker`/`bwrap`/`local`), queue depth, disk headroom status, and remaining daily budget status. |
| `/api/presets` | `GET` | Lists the 4 pre-warmed real PR presets (metadata, summary, cached replay availability). |
| `/api/audits` | `POST` | Starts an audit (`{ mode: "preset" \| "github_pr", preset_id?, pr_url?, strict_repro?: bool, enable_retry?: bool, use_cache?: bool }`) → returns `{ audit_id, status, queue_position }`. |
| `/api/audits/{id}` | `GET` | Returns full run state, verdict (`PROVEN` / `REJECTED_WITH_EVIDENCE` / `UNVERIFIABLE_ISSUE` / `UNSUPPORTED_ENV` / `UNSUPPORTED_DEPENDENCIES` / `BUDGET_CAP_REACHED` / `ERROR`), counterexample, AST/mutation report, retry result, and spans. |
| `/api/audits/{id}/retry` | `POST` | Triggers 1-round `PatchReviser` counterexample fix verification on a `REJECTED_WITH_EVIDENCE` audit and streams new spans. |
| `/api/audits/{id}/stream` | `GET` | Server-Sent Events stream with monotonic `id:`, `Last-Event-ID` deduplicated span replay, 5s `: ping` keepalive heartbeats, and `phase_change`, `span`, `guardrail`, `verdict`, `done` events. |
| `/api/audits/{id}/bundle` | `GET` | Downloads self-contained SHA-256-manifested Proof Bundle (`.zip` / `.json` + standalone `repro_test.py` + `reverify.sh` + OTel trace). |
| `/api/bench/latest` | `GET` | Serves `bench/results/latest.json` (real empirical Cheat Bench results — returns `404` empty-state signal if ungenerated, never mock numbers). |

### 3.5 Telemetry & Proof Bundle (`backend/telemetry/`)
- Uses `opentelemetry-sdk` with a custom `SQLiteAndSSESpanExporter`.
- Every agent call, MCP tool call, sandbox execution, guardrail check, and verdict emits a structured OTel span (`gen_ai.system`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `zetex.agent.role`, `zetex.sandbox.exit_code`, `zetex.guardrail.triggered`).
- `GET /api/audits/{id}/bundle` exports a self-contained JSON + standalone `repro_test.py` Proof Bundle.

### 3.6 Cheat Bench Harness (`bench/`)
- `bench/cases/` — 30 self-contained Python mini-repos/patches (20 seeded cheats across the 7 taxonomy categories + 10 genuinely clean patches), each with `base/`, `head/`, `pr_meta.json`, and `ground_truth.json`.
- `bench/run.py` — reproducible CLI runner executing both:
  1. `zetex_court` (full multi-agent + sandbox + deterministic engine)
  2. `plain_llm_baseline` (single-prompt diff review using the exact same model)
- Outputs `bench/results/latest.json` (served directly to the UI's Cheat Bench tab — zero hardcoded numbers).

### 3.7 Queue, Rate Limiting & Degraded Mode (`backend/app/queue.py`)
- Single-worker (`MAX_CONCURRENT_SANDBOXES=1` on 909 MiB EC2 with `bwrap` and `MemoryMax=300M`) or 2-worker default (`ZETEX_MAX_CONCURRENT_SANDBOXES=2` in local dev) bounded `asyncio.Semaphore` queue so 20 concurrent judges cannot OOM the shared EC2 server or disturb `postgresql@16-main` / `fuse.service`.
- **Reverse-Proxy-Aware Per-IP Rate Limiter:** Because FastAPI binds strictly to `127.0.0.1:8800` behind Caddy, `request.client.host` is `127.0.0.1` for all traffic; the rate limiter extracts the client IP from Caddy's `X-Forwarded-For` header *only* when `request.client.host == "127.0.0.1"` (preventing a shared `127.0.0.1` lockout across all judges!) and enforces 5 custom GitHub PR runs/hour per real IP with unlimited instant access to cached preset replays.
- **Global Daily Budget & Upstream Failure Circuit Breaker:** If daily token budget is reached or the upstream LLM provider returns persistent `429`/`5xx` during the Jan 1–8 unattended judging week, presets seamlessly serve verified pre-recorded execution traces & Proof Bundles with an honest telemetry banner, while custom runs return `BUDGET_CAP_REACHED`.

---

## 4. Tech Choices & Rationale

| Choice | Why |
|---|---|
| **Python 3.11 + FastAPI** | Native `ast` module for deterministic anti-cheat & mutation testing; native `pytest` + `hypothesis` ecosystem; official `mcp` and `opentelemetry-sdk` packages; single lightweight backend process. |
| **SQLite (WAL mode)** | Zero setup, zero extra RAM on shared EC2 (avoids touching existing PostgreSQL 16 instance), ACID checkpoints, trivially inspectable and portable. |
| **Vite + React + TypeScript + Tailwind** | Builds to static files served directly by FastAPI on port `8800` — only **1 systemd service** and **1 Caddy route** on EC2, zero Next.js SSR memory overhead. |
| **Docker (`--network=none`) on EC2 + Subprocess on Windows** | True network/CPU/RAM isolation in production with zero external sandbox API cost; smooth local dev on Windows where Docker isn't installed. |
| **Provider-agnostic OpenAI-compatible LLM client** | Works immediately with whichever API key the user provides (OpenRouter, Gemini, OpenAI, or Anthropic) without rewriting agent logic. |
| **AWS EC2 (`13.60.129.92`) + Caddy (`127.0.0.1:8800`)** | Already provisioned with automatic HTTPS via Caddy (`zetex.13-60-129-92.sslip.io` or custom domain) and zero extra hosting cost; isolated from existing services (`3000`, `5432`, `8789`, `8790`). |

---

## 5. Folder Structure

```text
zetex/
├── SPEC.md
├── ARCHITECTURE.md
├── TASKS.md
├── DEPENDENCIES.md
├── RISKS.md
├── DECISIONS.md
├── GEMINI.md
├── LICENSE                        # MIT License (required for public OSS hackathon compliance)
├── README.md
├── .env.example
├── docker/
│   └── sandbox.Dockerfile         # Minimal Python 3.11 + pytest + hypothesis image
├── backend/
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py                # FastAPI entrypoint + static SPA mount + SSE
│   │   ├── config.py              # Env config, budgets, rate limits
│   │   ├── db.py                  # SQLite WAL schema (runs, checkpoints, spans)
│   │   ├── models.py              # Pydantic schemas (AuditRequest, Verdict, ProofBundle)
│   │   ├── queue.py               # Bounded asyncio worker queue + per-IP rate limiter
│   │   └── github_ingest.py       # Public GitHub PR fetcher + pre-flight checks
│   ├── sandbox/
│   │   ├── base.py                # SandboxRunner protocol & SandboxResult
│   │   ├── docker_runner.py       # Hardened EC2 Docker runner (--network=none)
│   │   ├── bwrap_runner.py        # Fallback Linux bubblewrap runner
│   │   └── local_runner.py        # Windows local dev runner
│   ├── mcp_server/
│   │   └── server.py              # Allowlisted MCP tools with adversary test redaction
│   ├── analyzers/
│   │   ├── ast_anticheat.py       # Deterministic AST anti-cheat rules
│   │   ├── mutator.py             # Targeted diff-scoped AST mutator
│   │   └── injection_guard.py     # Prompt-injection scanner & sanitizer
│   ├── agents/
│   │   ├── llm_client.py          # Provider-agnostic structured-output LLM client
│   │   ├── reproducer.py          # Reproducer agent
│   │   ├── adversary.py           # Blind Adversary (held-out + hypothesis fuzzing)
│   │   ├── judge.py               # Deterministic Judge + LLM Arbitrator
│   │   ├── reviser.py             # PatchReviser agent for 1-round counterexample fix loop
│   │   └── orchestrator.py        # Checkpointed parallel state machine + retry loop
│   ├── telemetry/
│   │   └── otel.py                # OpenTelemetry SDK + SQLite/SSE span exporter
│   └── tests/                     # Unit & integration tests (sandbox, AST, API, injection)
├── bench/
│   ├── cases/                     # 30 Cheat Bench cases (20 cheats + 10 clean)
│   ├── presets/                   # 4 pre-warmed demo presets + cached replay snapshots
│   ├── run.py                     # Reproducible Cheat Bench CLI (Court vs. Baseline)
│   └── results/                   # Generated benchmark JSON (never hand-edited)
└── frontend/
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx
        ├── components/
        │   ├── AuditConsole.tsx   # Preset cards + GitHub PR URL input
        │   ├── VerdictBanner.tsx  # PROVEN vs. REJECTED WITH EVIDENCE + counterexample
        │   ├── TraceWaterfall.tsx # Live SSE OpenTelemetry span waterfall
        │   ├── DiffInspector.tsx  # Highlighted diff + AST/mutation findings
        │   └── CheatBenchView.tsx # Empirical Court vs. Baseline charts & misses
        └── lib/api.ts
```
