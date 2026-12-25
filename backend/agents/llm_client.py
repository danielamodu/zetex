from __future__ import annotations

import json
import re
from typing import Any, Generic, TypeVar

from pydantic import BaseModel, ValidationError

from agents.router import LaneName, ProviderRouter
from app.config import Settings, get_settings

T = TypeVar("T", bound=BaseModel)


class LLMError(RuntimeError):
    """Raised when all eligible providers/models fail."""


class LLMResponse(BaseModel, Generic[T]):
    data: T
    model_used: str
    provider_used: str = ""
    input_tokens: int
    output_tokens: int
    latency_ms: int
    raw_text: str


class LLMCodeResponse(BaseModel):
    code: str
    rationale: str
    model_used: str
    provider_used: str = ""
    input_tokens: int
    output_tokens: int
    latency_ms: int
    raw_text: str


def _extract_python_code(text: str) -> tuple[str, str]:
    """Extract a Python code block and surrounding rationale without fragile JSON string escaping."""
    fence = re.search(r"```(?:python|py)?\s*\n([\s\S]*?)```", text)
    if fence:
        code = fence.group(1).strip()
        rationale = (text[: fence.start()] + text[fence.end() :]).strip()
        return code, rationale or "Generated held-out adversarial test suite."
    stripped = text.strip()
    if stripped.startswith(("import ", "from ", "def ", "@")):
        return stripped, "Generated held-out adversarial test suite."
    raise ValueError("No Python code block found in LLM output")


def _extract_json_object(text: str) -> Any:
    """Extract a JSON object from raw text or markdown code fences."""
    cleaned = text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            return json.loads(cleaned[start : end + 1])
        raise


class LLMClient:
    """Provider-routed OpenAI-compatible async client with structured outputs and failover."""

    def __init__(
        self,
        settings: Settings | None = None,
        router: ProviderRouter | None = None,
        *,
        lane: LaneName = "interactive",
        pinned_provider: str | None = None,
        model_override: str | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.router = router or ProviderRouter(self.settings)
        self.lane: LaneName = lane
        self.pinned_provider = pinned_provider
        self.model_override = model_override

    def with_overrides(
        self,
        *,
        lane: LaneName | None = None,
        pinned_provider: str | None = None,
        model_override: str | None = None,
    ) -> "LLMClient":
        """Create a lightweight view sharing the same router & rate limiters."""
        return LLMClient(
            self.settings,
            router=self.router,
            lane=lane or self.lane,
            pinned_provider=pinned_provider if pinned_provider is not None else self.pinned_provider,
            model_override=model_override if model_override is not None else self.model_override,
        )

    async def complete_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        temperature: float = 0.1,
        max_tokens: int = 2048,
        timeout_s: float = 25.0,
        lane: LaneName | None = None,
        pinned_provider: str | None = None,
        model_id: str | None = None,
        telemetry: Any | None = None,
        run_id: str | None = None,
    ) -> LLMResponse[T]:
        schema_json = json.dumps(response_model.model_json_schema(), indent=2)
        strict_system = (
            f"{system_prompt}\n\n"
            "You MUST respond with ONLY a single valid JSON object matching this JSON Schema "
            "(no prose outside JSON):\n"
            f"{schema_json}"
        )

        target_model = model_id or self.model_override or self.settings.llm_primary_model
        use_lane = lane or self.lane
        use_pin = pinned_provider if pinned_provider is not None else self.pinned_provider
        errors: list[str] = []

        for attempt in range(2):
            try:
                body, provider_used, returned_model, latency_ms = await self.router.chat_completion(
                    messages=[
                        {"role": "system", "content": strict_system},
                        {"role": "user", "content": user_prompt},
                    ],
                    model_id=target_model,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout_s=timeout_s,
                    lane=use_lane,
                    pinned_provider=use_pin,
                    telemetry=telemetry,
                    run_id=run_id,
                )
                choices = body.get("choices") or []
                if not choices:
                    errors.append(f"{provider_used}/{returned_model}: empty choices")
                    continue
                raw_text = (choices[0].get("message") or {}).get("content") or ""
                if not raw_text.strip():
                    errors.append(f"{provider_used}/{returned_model}: empty content")
                    continue
                usage = body.get("usage") or {}
                parsed_obj = _extract_json_object(raw_text)
                validated = response_model.model_validate(parsed_obj)
                return LLMResponse(
                    data=validated,
                    model_used=returned_model,
                    provider_used=provider_used,
                    input_tokens=int(usage.get("prompt_tokens") or 0),
                    output_tokens=int(usage.get("completion_tokens") or 0),
                    latency_ms=latency_ms,
                    raw_text=raw_text,
                )
            except (RuntimeError, json.JSONDecodeError, ValidationError, KeyError) as exc:
                errors.append(f"attempt {attempt + 1}: {type(exc).__name__}: {exc}")
                if isinstance(exc, RuntimeError) and "All eligible LLM providers failed" in str(exc):
                    break

        raise LLMError("All models/providers failed:\n" + "\n".join(errors))

    async def complete_code(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.15,
        max_tokens: int = 1200,
        timeout_s: float = 25.0,
        lane: LaneName | None = None,
        pinned_provider: str | None = None,
        model_id: str | None = None,
        telemetry: Any | None = None,
        run_id: str | None = None,
    ) -> LLMCodeResponse:
        code_system = (
            f"{system_prompt}\n\n"
            "Respond with a 1-sentence rationale followed by ONE fenced ```python ... ``` code block "
            "containing the complete, runnable pytest module. Keep it concise (15-40 lines)."
        )
        target_model = model_id or self.model_override or self.settings.llm_primary_model
        use_lane = lane or self.lane
        use_pin = pinned_provider if pinned_provider is not None else self.pinned_provider
        errors: list[str] = []

        for attempt in range(2):
            try:
                body, provider_used, returned_model, latency_ms = await self.router.chat_completion(
                    messages=[
                        {"role": "system", "content": code_system},
                        {"role": "user", "content": user_prompt},
                    ],
                    model_id=target_model,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout_s=timeout_s,
                    lane=use_lane,
                    pinned_provider=use_pin,
                    telemetry=telemetry,
                    run_id=run_id,
                )
                choices = body.get("choices") or []
                if not choices:
                    errors.append(f"{provider_used}/{returned_model}: empty choices")
                    continue
                raw_text = (choices[0].get("message") or {}).get("content") or ""
                if not raw_text.strip():
                    errors.append(f"{provider_used}/{returned_model}: empty content")
                    continue
                code, rationale = _extract_python_code(raw_text)
                usage = body.get("usage") or {}
                return LLMCodeResponse(
                    code=code,
                    rationale=rationale[:400],
                    model_used=returned_model,
                    provider_used=provider_used,
                    input_tokens=int(usage.get("prompt_tokens") or 0),
                    output_tokens=int(usage.get("completion_tokens") or 0),
                    latency_ms=latency_ms,
                    raw_text=raw_text,
                )
            except (RuntimeError, ValueError, KeyError) as exc:
                errors.append(f"attempt {attempt + 1}: {type(exc).__name__}: {exc}")
                if isinstance(exc, RuntimeError) and "All eligible LLM providers failed" in str(exc):
                    break

        raise LLMError("All models/providers failed:\n" + "\n".join(errors))
