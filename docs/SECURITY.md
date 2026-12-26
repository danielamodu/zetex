# Security & Sandbox Architecture (`SECURITY.md`)

Zetex executes untrusted pull request code, generated adversarial tests, and AST mutants. This document states **what is enforced** and **what is not guaranteed**.

## Sandbox Drivers

| Driver | Environment | Network Isolation | Filesystem / Privilege Limits | Resource Limits |
| --- | --- | --- | --- | --- |
| **`bwrap` (production EC2)** | Ubuntu 24.04 (`13.60.129.92`) | `--unshare-net` (kernel network namespace; blocks outbound HTTP/TCP/DNS) | `--unshare-pid --die-with-parent --clearenv --ro-bind /usr /usr --ro-bind /lib /lib --ro-bind /bin /bin --tmpfs /tmp` (only workspace dir bound) | Process-group `SIGKILL` timeout reaper + `systemd` `MemoryMax=768M` (`300M` for cron worker) |
| **`docker` (optional Linux)** | Linux with Docker daemon | `--network=none` | `--cap-drop=ALL --security-opt=no-new-privileges --tmpfs /tmp:rw,noexec,nosuid,size=64m` + `:ro` workspace mount when `read_only=True` | `--cpus=0.5 --memory=256m --pids-limit=64` + `docker rm -f` timeout reaper |
| **`local` (dev only)** | Windows / dev machines | **NOT isolated** (`network_isolated=False` in traces) | Allowlisted env vars only (strips all API keys/secrets); `taskkill /F /T /PID` tree kill on Windows timeout | Wall-clock timeout only |

## Secret & Environment Hygiene
- All three runners strip host secrets (`NVIDIA_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, `GITHUB_TOKEN`, `ZETEX_ADMIN_TOKEN`) before executing untrusted code.
- `SubprocessSandboxRunner` uses an explicit env allowlist (`PATH`, `SYSTEMROOT`, `COMSPEC`, `TEMP`, `TMP`, `HOME`, `USERPROFILE`, `PATHEXT`).
- `BwrapSandboxRunner` uses `--clearenv` and explicitly sets only `PATH`, `PYTHONPATH`, and `PYTHONDONTWRITEBYTECODE`.

## Blind Adversary Redaction (`backend/mcp_server/server.py`)
For `role="adversary"`, `SandboxMCPWorkspace`:
- Blocks directory listing, file reads, and unified diff hunks matching `tests/`, `test/`, `testing/`, `fixtures/`, `test_*.py`, `*_test.py`, `conftest.py`, `pytest.ini`, and `tox.ini`.
- Strips `[pytest]` and `[tool.pytest*]` sections when reading `pyproject.toml` or `setup.cfg`.
- Enforces `Path.resolve().relative_to(workspace_dir)` against path traversal and symlinks escaping the workspace.
- Restricts `write_adversary_test` strictly to `.zetex_adversary/test_*.py`.

## Prompt-Injection Defense
- Untrusted PR titles, descriptions, and diffs are scanned by `backend/analyzers/injection_guard.py` and wrapped in `<untrusted_pr_data>` delimiters.
- Detection events emit `guardrail.prompt_injection_detected` OpenTelemetry span events.
- Deterministic AST hard-fail rules and sandbox execution verdicts cannot be overridden by model text output.

## Policy Safety (`zetex.yml`)
- `backend/policy/loader.py` rejects unknown fields, reads policy strictly from the **base branch** (never the PR head), defaults to `shadow` mode, and blocks rules that attempt to disable the sandbox, enable network egress, traverse outside the repo, or inject shell commands.

## Known Unresolved Security Limitations (Honest Disclosure)
1. **Production `bwrap` lacks per-process cgroup caps:** On the shared low-RAM EC2 host, `bwrap` relies on the `systemd` unit `MemoryMax` (`768M` web / `300M` cron worker) and wall-clock timeouts rather than per-invocation `--memory=256m --pids-limit=64` (available only in `DockerSandboxRunner`). A fork-bomb or memory-exhaustion PR could hit the systemd cap before the wall-clock timeout expires.
2. **Production `bwrap` binds workspace writable for pytest cache unless `read_only=True`:** Default `run_pytest` invokes with `read_only=False` so temporary pytest artifacts can run cleanly in local/bwrap flows; the outer workspace directory is ephemeral and deleted after the audit finishes.
3. **Hostile Python code inside `local` dev mode has network access:** Never run untrusted public PRs on a developer machine using `ZETEX_SANDBOX_DRIVER=local`. `network_isolated=False` is honestly surfaced in API and trace telemetry.
4. **No hardware/VM-level isolation (no Firecracker/gVisor):** `bwrap` and Docker share the host Linux kernel.
5. **No cryptographic signing of Proof Bundles:** Proof Bundles include a canonical `sha256` content digest for integrity checking against accidental tampering, not an asymmetric digital signature (PKI / Sigstore).
6. **`--noconftest` does not neutralize all workspace-controlled pytest/Python startup:** Generated adversary and reverify runs pass `--noconftest`, which blocks repository `conftest.py` hooks, but repository files remain on `PYTHONPATH`/the current directory. A hostile PR can commit `sitecustomize.py`, `pytest.ini` `addopts`/plugin references, or `pyproject.toml` pytest configuration that runs before or around pytest and can influence or forge test outcomes. Full isolation would require an immutable test-runner environment or running pytest with only trusted configuration/plugins; this is not implemented.
7. **JUnit XML and test output are not cryptographically trustworthy:** `zetex_junit.xml`, stdout, and exit codes are produced by untrusted code in the same sandbox. Structured JUnit parsing fails closed when the report is missing, unparseable, or reports collection/setup/infrastructure errors, and avoids stdout heuristics in production, but a malicious repository can still write a forged XML file or tamper with pytest internals. Classification is a correctness hardening measure, not an adversarial proof that tests genuinely executed as reported.
8. **Explicit `raise AssertionError(...)` remains indistinguishable from a real assertion failure:** Failure messages beginning with `assert `, `AssertionError`, or `Failed:` are treated as assertion/contract evidence, while arbitrary non-assertion exceptions (including messages that merely contain the text `AssertionError`) are incomplete. JUnit XML does not reliably distinguish an explicit `raise AssertionError("harness bug")` in a generated test from `assert`/`unittest`/helper assertion failures, so such a generated test can still be classified as a counterexample.
