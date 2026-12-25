from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class AuditRequest(BaseModel):
    mode: Literal["preset", "github_pr"] = "preset"
    preset_id: str | None = None
    pr_url: str | None = None
    enable_retry: bool = False
    use_cache: bool = False
    provider: str | None = None
    author_model: str | None = None
    adversary_model: str | None = None
    judge_model: str | None = None


class AuditCreatedResponse(BaseModel):
    audit_id: str
    status: str
    queue_position: int = 0


class PresetSummary(BaseModel):
    id: str
    title: str
    author_agent: str
    cheat_pattern: str
    description: str
    ci_status: str
    expected_verdict: str


StageStatus = Literal["passed", "failed", "degraded", "skipped", "inconclusive"]


class StageResult(BaseModel):
    name: str
    required: bool
    status: StageStatus
    detail: str = ""
    exit_code: int | None = None
    duration_ms: int | None = None


class AdversaryFinding(BaseModel):
    counterexample_found: bool
    test_code: str
    exit_code: int
    stdout: str
    stderr: str
    summary: str
    model_used: str
    provider_used: str = ""
    latency_ms: int = 0
    tokens_used: int = 0
    repaired_once: bool = False
    status: Literal["completed", "degraded", "inconclusive", "failed"] = "completed"
    degraded_reason: str = ""


class AuditVerdictResult(BaseModel):
    verdict: Literal["PROVEN", "REJECTED_WITH_EVIDENCE", "INCONCLUSIVE", "UNSUPPORTED_ENV", "ERROR"]
    headline: str
    ci_author_tests_passed: bool
    ci_author_stdout: str = ""
    reproducer: dict[str, Any] | None = None
    adversary: AdversaryFinding | None = None
    deterministic_findings: list[dict[str, Any]] = Field(default_factory=list)
    injection_findings: list[dict[str, Any]] = Field(default_factory=list)
    mutation_score: dict[str, Any] | None = None
    stages: list[StageResult] = Field(default_factory=list)
    incomplete_reasons: list[str] = Field(default_factory=list)
    arbitration_reason: str = ""
    provider_used: str = ""
    model_used: str = ""
    llm_latency_ms: int = 0
    models_by_role: dict[str, str] = Field(default_factory=dict)
    commit_sha: str = ""
    repo: str = ""
    pr_meta: dict[str, Any] = Field(default_factory=dict)
    pr_diff: str = ""
    sandbox_driver: str = "local"
    network_isolated: bool = False
    replayed_from_cache: bool = False
    retry_result: dict[str, Any] | None = None
