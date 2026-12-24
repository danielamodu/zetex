from __future__ import annotations

import asyncio
import json
import re
import time
from typing import Any, Generic, TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from app.config import Settings, get_settings

T = TypeVar("T", bound=BaseModel)


class LLMError(RuntimeError):
    """Raised when all models in the fallback chain fail."""


class LLMResponse(BaseModel, Generic[T]):
    data: T
    model_used: str
    input_tokens: int
    output_tokens: int
    latency_ms: int
    raw_text: str


class LLMCodeResponse(BaseModel):
    code: str
    rationale: str
    model_used: str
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
    # Fallback: if model returned raw Python starting with import/def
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
    """Provider-agnostic OpenAI-compatible async client with fallback chain and structured outputs."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    async def complete_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        temperature: float = 0.1,
        max_tokens: int = 2048,
        timeout_s: float = 25.0,
    ) -> LLMResponse[T]:
        if not self.settings.openrouter_api_key:
            raise LLMError("OPENROUTER_API_KEY is not configured in environment or .env")

        schema_json = json.dumps(response_model.model_json_schema(), indent=2)
        strict_system = (
            f"{system_prompt}\n\n"
            "You MUST respond with ONLY a single valid JSON object matching this JSON Schema "
            "(no prose outside JSON):\n"
            f"{schema_json}"
        )

        headers = {
            "Authorization": f"Bearer {self.settings.openrouter_api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://usezetex.cv",
            "X-Title": "Zetex Verification Court",
        }
        url = f"{self.settings.llm_base_url.rstrip('/')}/chat/completions"

        errors: list[str] = []
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            for model in self.settings.model_chain:
                for attempt in range(2):
                    started = time.perf_counter()
                    payload: dict[str, Any] = {
                        "model": model,
                        "temperature": temperature,
                        "max_tokens": max_tokens,
                        "messages": [
                            {"role": "system", "content": strict_system},
                            {"role": "user", "content": user_prompt},
                        ],
                    }
                    if "openrouter.ai" in self.settings.llm_base_url:
                        payload["reasoning"] = {"enabled": False}
                    try:
                        resp = await client.post(url, headers=headers, json=payload)
                        latency_ms = int((time.perf_counter() - started) * 1000)

                        if resp.status_code == 429 and attempt == 0:
                            errors.append(f"{model} (HTTP 429): backing off 1.5s")
                            await asyncio.sleep(1.5)
                            continue

                        if resp.status_code in (429, 502, 503, 504):
                            errors.append(f"{model} (HTTP {resp.status_code}): {resp.text[:160]}")
                            break

                        if resp.status_code >= 400:
                            errors.append(f"{model} (HTTP {resp.status_code}): {resp.text[:200]}")
                            break

                        body = resp.json()
                        choices = body.get("choices") or []
                        if not choices:
                            errors.append(f"{model}: empty choices")
                            break

                        msg = choices[0].get("message") or {}
                        raw_text = msg.get("content") or ""
                        if not raw_text.strip():
                            errors.append(f"{model}: empty content (reasoning-only output)")
                            break
                        usage = body.get("usage") or {}
                        input_tokens = int(usage.get("prompt_tokens") or 0)
                        output_tokens = int(usage.get("completion_tokens") or 0)

                        parsed_obj = _extract_json_object(raw_text)
                        validated = response_model.model_validate(parsed_obj)
                        return LLMResponse(
                            data=validated,
                            model_used=body.get("model") or model,
                            input_tokens=input_tokens,
                            output_tokens=output_tokens,
                            latency_ms=latency_ms,
                            raw_text=raw_text,
                        )
                    except (httpx.HTTPError, json.JSONDecodeError, ValidationError, KeyError) as exc:
                        errors.append(f"{model} attempt {attempt + 1}: {type(exc).__name__}: {exc}")
                        if isinstance(exc, httpx.TimeoutException):
                            break
                        await asyncio.sleep(0.3)

        raise LLMError("All models in fallback chain failed:\n" + "\n".join(errors))

    async def complete_code(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.15,
        max_tokens: int = 1200,
        timeout_s: float = 25.0,
    ) -> LLMCodeResponse:
        """Generate Python code using a fenced code block (far more reliable than JSON-escaped code)."""
        if not self.settings.openrouter_api_key:
            raise LLMError("OPENROUTER_API_KEY is not configured in environment or .env")

        code_system = (
            f"{system_prompt}\n\n"
            "Respond with a 1-sentence rationale followed by ONE fenced ```python ... ``` code block "
            "containing the complete, runnable pytest module. Keep it concise (15-40 lines)."
        )
        headers = {
            "Authorization": f"Bearer {self.settings.openrouter_api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://usezetex.cv",
            "X-Title": "Zetex Verification Court",
        }
        url = f"{self.settings.llm_base_url.rstrip('/')}/chat/completions"

        errors: list[str] = []
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            for model in self.settings.model_chain:
                started = time.perf_counter()
                payload: dict[str, Any] = {
                    "model": model,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "messages": [
                        {"role": "system", "content": code_system},
                        {"role": "user", "content": user_prompt},
                    ],
                }
                if "openrouter.ai" in self.settings.llm_base_url:
                    payload["reasoning"] = {"enabled": False}
                try:
                    resp = await client.post(url, headers=headers, json=payload)
                    latency_ms = int((time.perf_counter() - started) * 1000)
                    if resp.status_code >= 400:
                        errors.append(f"{model} (HTTP {resp.status_code}): {resp.text[:160]}")
                        continue
                    body = resp.json()
                    choices = body.get("choices") or []
                    if not choices:
                        errors.append(f"{model}: empty choices")
                        continue
                    raw_text = (choices[0].get("message") or {}).get("content") or ""
                    if not raw_text.strip():
                        errors.append(f"{model}: empty content (reasoning-only output)")
                        continue
                    code, rationale = _extract_python_code(raw_text)
                    usage = body.get("usage") or {}
                    return LLMCodeResponse(
                        code=code,
                        rationale=rationale[:400],
                        model_used=body.get("model") or model,
                        input_tokens=int(usage.get("prompt_tokens") or 0),
                        output_tokens=int(usage.get("completion_tokens") or 0),
                        latency_ms=latency_ms,
                        raw_text=raw_text,
                    )
                except (httpx.HTTPError, ValueError, KeyError) as exc:
                    errors.append(f"{model}: {type(exc).__name__}: {exc}")

        raise LLMError("All models in fallback chain failed:\n" + "\n".join(errors))
