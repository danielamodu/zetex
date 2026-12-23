from __future__ import annotations

import pytest
from pydantic import BaseModel

from agents.llm_client import LLMClient, LLMError, _extract_json_object
from app.config import get_settings


class PingResult(BaseModel):
    status: str
    value: int


def test_extract_json_handles_fences_and_prose() -> None:
    raw = 'Here is the result:\n```json\n{"status": "ok", "value": 42}\n```'
    parsed = _extract_json_object(raw)
    assert PingResult.model_validate(parsed) == PingResult(status="ok", value=42)


@pytest.mark.asyncio
async def test_live_openrouter_structured_call() -> None:
    settings = get_settings()
    if not settings.openrouter_api_key:
        pytest.skip("OPENROUTER_API_KEY not set in .env")

    client = LLMClient(settings)
    result = await client.complete_structured(
        system_prompt="Return a JSON object with status='ok' and value=7.",
        user_prompt="Ping test.",
        response_model=PingResult,
        max_tokens=128,
    )
    assert result.data.status.lower() == "ok"
    assert result.data.value == 7
    assert result.input_tokens > 0
    assert result.output_tokens > 0
    assert result.latency_ms > 0
