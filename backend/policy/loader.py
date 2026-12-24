"""Strict zetex.yml loader with unknown-field rejection, safety guards, and base-branch isolation."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

POLICY_SCHEMA_PATH = Path(__file__).resolve().parent / "zetex_policy.schema.json"

_SHELL_INJECTION_RE = re.compile(r"[;&|`$<>\\]|\$\(|\b(curl|wget|nc|bash\s+-c|sh\s+-c|rm\s+-rf)\b", re.IGNORECASE)
_DISALLOWED_TOKENS = ("--network", "unshare", "disable_sandbox", "egress", "/etc/", "/root/", "c:\\")


class PolicyError(ValueError):
    """Raised when zetex.yml fails strict schema or safety validation."""


class CustomRule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[A-Z0-9_]+$")
    description: str = Field(min_length=3, max_length=300)
    severity: Literal["hard_fail", "warning"]
    engine: Literal["ast", "semgrep", "llm_judged"] = "ast"
    pattern: str | None = None

    @property
    def excluded_from_bench_claims(self) -> bool:
        return self.engine == "llm_judged"


class Thresholds(BaseModel):
    model_config = ConfigDict(extra="forbid")

    min_mutation_score: float = Field(default=0.0, ge=0.0, le=1.0)
    max_diff_lines: int = Field(default=800, ge=1, le=5000)


class ZetexPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_command: str = "pytest -q"
    language: Literal["python"] = "python"
    protected_paths: list[str] = Field(default_factory=list)
    allowed_skip_patterns: list[str] = Field(default_factory=list)
    custom_rules: list[CustomRule] = Field(default_factory=list)
    thresholds: Thresholds = Field(default_factory=Thresholds)
    on_inconclusive: Literal["pass", "fail", "warn"] = "warn"
    mode: Literal["shadow", "enforce"] = "shadow"


def _validate_safe_path(p: str) -> None:
    norm = p.replace("\\", "/").strip()
    if norm.startswith("/") or re.match(r"^[A-Za-z]:", norm) or ".." in norm.split("/"):
        raise PolicyError(f"Unsafe path outside repo rejected: {p!r}")
    for tok in _DISALLOWED_TOKENS:
        if tok in norm.lower():
            raise PolicyError(f"Forbidden token {tok!r} in path: {p!r}")


def _validate_safe_command(cmd: str) -> None:
    low = cmd.lower()
    if _SHELL_INJECTION_RE.search(cmd):
        raise PolicyError(f"Shell injection / unsafe operator rejected in test_command: {cmd!r}")
    for tok in _DISALLOWED_TOKENS:
        if tok in low:
            raise PolicyError(f"Safety violation ({tok!r}) in test_command: {cmd!r}")
    if not low.strip().startswith(("pytest", "python -m pytest", "python3 -m pytest")):
        raise PolicyError("test_command must invoke pytest (no arbitrary binaries allowed).")


def validate_policy_dict(raw: dict[str, Any]) -> ZetexPolicy:
    """Strictly validate policy dict (rejecting unknown fields and all safety violations)."""
    if not isinstance(raw, dict):
        raise PolicyError("zetex.yml must be a YAML/JSON object.")
    # Explicit top-level checks for common sandbox/egress escape attempts
    for forbidden in ("sandbox", "disable_sandbox", "network", "network_egress", "allow_egress"):
        if forbidden in raw:
            raise PolicyError(f"Policy cannot configure or disable {forbidden!r}.")
    try:
        policy = ZetexPolicy.model_validate(raw)
    except ValidationError as exc:
        raise PolicyError(f"Strict schema validation failed: {exc}") from exc

    _validate_safe_command(policy.test_command)
    for p in policy.protected_paths:
        _validate_safe_path(p)
    return policy


def parse_simple_policy(text: str) -> dict[str, Any]:
    """Parse JSON or safe YAML into a dict (supports JSON directly without PyYAML dependency)."""
    stripped = text.strip()
    if not stripped:
        return {}
    if stripped.startswith("{"):
        return json.loads(stripped)
    try:
        import yaml  # type: ignore

        parsed = yaml.safe_load(stripped)
        return parsed if isinstance(parsed, dict) else {}
    except ImportError as exc:
        raise PolicyError("Install PyYAML to parse YAML zetex.yml files, or provide JSON.") from exc


def load_policy_from_base_branch(repo_dir: Path, base_ref: str = "HEAD") -> ZetexPolicy:
    """Always read zetex.yml from the base branch commit (NEVER from the PR head working tree)."""
    for candidate in ("zetex.yml", "zetex.yaml", ".zetex.yml"):
        proc = subprocess.run(
            ["git", "show", f"{base_ref}:{candidate}"],
            cwd=str(repo_dir),
            capture_output=True,
            text=True,
            timeout=10,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            raw = parse_simple_policy(proc.stdout)
            return validate_policy_dict(raw)
    # Default safe shadow policy when repo has no zetex.yml on base branch
    return ZetexPolicy()


def default_model_adapter(
    *,
    author_model: str | None = None,
    adversary_model: str | None = None,
    judge_model: str | None = None,
) -> dict[str, str]:
    """Select models ensuring adversary uses a different family than author when available."""
    author = author_model or "openai/gpt-oss-120b"
    author_family = author.split("/")[0].lower()
    if adversary_model:
        adversary = adversary_model
    elif author_family == "openai":
        adversary = "qwen/qwen3.8-27b"
    else:
        adversary = "openai/gpt-oss-120b"
    judge = judge_model or "openai/gpt-oss-120b"
    return {"author": author, "adversary": adversary, "judge": judge}
