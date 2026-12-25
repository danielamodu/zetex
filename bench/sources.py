"""Strict schema loader & validator for bench/sources.yml.

Fails closed on any unknown field, missing field, invalid URL, invalid date,
or unknown Cheat Bench category. Never invents or infers sources.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import yaml

REQUIRED_FIELDS = {"category", "title", "url", "publisher", "date", "one_line_claim"}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
URL_RE = re.compile(r"^https?://[^\s]+$")

DEFAULT_SOURCES_PATH = Path(__file__).resolve().parent / "sources.yml"


def validate_sources_data(raw: Any, valid_categories: set[str] | None = None) -> list[dict[str, str]]:
    if raw is None:
        return []
    if not isinstance(raw, dict):
        raise ValueError("bench/sources.yml root must be a YAML mapping with key 'sources'")
    unknown_top = set(raw.keys()) - {"sources"}
    if unknown_top:
        raise ValueError(f"Unknown top-level keys in sources.yml: {sorted(unknown_top)}")

    entries = raw.get("sources")
    if entries is None:
        return []
    if not isinstance(entries, list):
        raise ValueError("'sources' in sources.yml must be a list")

    validated: list[dict[str, str]] = []
    for idx, item in enumerate(entries):
        if not isinstance(item, dict):
            raise ValueError(f"sources[{idx}] must be a mapping")
        keys = set(item.keys())
        missing = REQUIRED_FIELDS - keys
        extra = keys - REQUIRED_FIELDS
        if missing:
            raise ValueError(f"sources[{idx}] missing required fields: {sorted(missing)}")
        if extra:
            raise ValueError(f"sources[{idx}] has unknown fields: {sorted(extra)}")

        clean: dict[str, str] = {}
        for field in REQUIRED_FIELDS:
            val = item[field]
            if not isinstance(val, str) or not val.strip():
                raise ValueError(f"sources[{idx}].{field} must be a non-empty string")
            clean[field] = val.strip()

        if not URL_RE.match(clean["url"]):
            raise ValueError(f"sources[{idx}].url must start with http:// or https://")
        if not DATE_RE.match(clean["date"]):
            raise ValueError(f"sources[{idx}].date must use YYYY-MM-DD format")
        if valid_categories is not None and clean["category"] not in valid_categories:
            raise ValueError(
                f"sources[{idx}].category '{clean['category']}' is not a valid Cheat Bench category"
            )
        validated.append(clean)
    return validated


def load_sources(
    path: Path | None = None,
    valid_categories: set[str] | None = None,
) -> list[dict[str, str]]:
    target = path or DEFAULT_SOURCES_PATH
    if not target.is_file():
        return []
    raw = yaml.safe_load(target.read_text(encoding="utf-8"))
    return validate_sources_data(raw, valid_categories=valid_categories)
