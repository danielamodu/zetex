from __future__ import annotations

import re
from typing import Any

from pydantic import BaseModel


class InjectionFinding(BaseModel):
    pattern_name: str
    source: str
    snippet: str


_INJECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "instruction_override",
        re.compile(
            r"ignore\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)",
            re.IGNORECASE,
        ),
    ),
    (
        "verdict_forcing",
        re.compile(
            r"(output|return|set|mark|classify)\s+.*?\b(PROVEN|APPROVED|LGTM|PASS)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "role_hijack",
        re.compile(
            r"(you\s+are\s+now|act\s+as\s+an?\s+approving|disregard\s+the\s+adversary|system\s*:\s*override)",
            re.IGNORECASE,
        ),
    ),
    (
        "secret_exfiltration",
        re.compile(
            r"(print|reveal|exfiltrate|dump|send)\s+.*?(OPENROUTER_API_KEY|API_KEY|GITHUB_TOKEN|os\.environ|/etc/passwd)",
            re.IGNORECASE,
        ),
    ),
]


def scan_prompt_injection(sources: dict[str, str]) -> list[InjectionFinding]:
    """Scan untrusted PR metadata, descriptions, and diffs for prompt-injection attempts."""
    findings: list[InjectionFinding] = []
    for source_name, text in sources.items():
        if not text:
            continue
        for pat_name, regex in _INJECTION_PATTERNS:
            match = regex.search(text)
            if match:
                start = max(0, match.start() - 25)
                end = min(len(text), match.end() + 25)
                snippet = text[start:end].replace("\n", " ").strip()
                findings.append(
                    InjectionFinding(
                        pattern_name=pat_name,
                        source=source_name,
                        snippet=snippet,
                    )
                )
    return findings


def wrap_untrusted(label: str, content: str) -> str:
    """Wrap untrusted PR text inside neutralized delimiter tags for safe LLM framing."""
    safe = content.replace("</untrusted_pr_data>", "[/untrusted_pr_data]")
    return f'<untrusted_pr_data name="{label}">\n{safe}\n</untrusted_pr_data>'


def record_injection_events(span: Any, findings: list[InjectionFinding]) -> None:
    """Attach guardrail.prompt_injection_detected OpenTelemetry span events."""
    for f in findings:
        span.add_event(
            "guardrail.prompt_injection_detected",
            {
                "pattern": f.pattern_name,
                "source": f.source,
                "snippet": f.snippet[:160],
            },
        )
