"""Optional flag-gated embedding retrieval for the regression corpus.

Enabled ONLY when `enabled=True` (ZETEX_CORPUS_EMBEDDING_RETRIEVAL=true).
Uses deterministic hashed character/token n-gram TF vectors + cosine similarity
so retrieval requires zero external API keys, zero network calls, and is 100% reproducible.
"""

from __future__ import annotations

import hashlib
import math
import re
from typing import Any

TOKEN_RE = re.compile(r"[a-zA-Z_][a-zA-Z0-9_]{1,}")
DIM = 256


def embed_text(text: str) -> list[float]:
    """Compute a normalized 256-dim deterministic hash embedding over tokens & bigrams."""
    vec = [0.0] * DIM
    tokens = [t.lower() for t in TOKEN_RE.findall(text or "")]
    if not tokens:
        return vec
    features = list(tokens)
    for i in range(len(tokens) - 1):
        features.append(f"{tokens[i]}::{tokens[i + 1]}")
    for feat in features:
        h = int(hashlib.blake2b(feat.encode("utf-8"), digest_size=4).hexdigest(), 16)
        idx = h % DIM
        sign = 1.0 if (h & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(x * x for x in vec))
    if norm > 0:
        vec = [x / norm for x in vec]
    return vec


def cosine_similarity(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def retrieve_relevant_corpus(
    *,
    query_diff: str,
    corpus_entries: list[dict[str, Any]],
    enabled: bool = False,
    top_k: int = 3,
    min_similarity: float = 0.12,
) -> list[dict[str, Any]]:
    """Return top-k relevant corpus entries by cosine similarity when enabled, else []."""
    if not enabled or not corpus_entries or not (query_diff or "").strip():
        return []
    q_vec = embed_text(query_diff)
    scored: list[tuple[float, dict[str, Any]]] = []
    for entry in corpus_entries:
        doc = "\n".join(
            [
                str(entry.get("function_name") or ""),
                str(entry.get("counterexample_summary") or ""),
                str(entry.get("test_code") or ""),
            ]
        )
        sim = cosine_similarity(q_vec, embed_text(doc))
        if sim >= min_similarity:
            scored.append((sim, {**entry, "similarity": round(sim, 4)}))
    scored.sort(key=lambda pair: -pair[0])
    return [item for _, item in scored[: max(1, top_k)]]


def evaluate_corpus_verdict_impact(
    *,
    baseline_verdict: str,
    retrieved_entries: list[dict[str, Any]],
    corpus_test_failed: bool,
) -> dict[str, Any]:
    """Compute honestly whether a retrieved corpus entry changed the verdict."""
    changed = bool(retrieved_entries) and corpus_test_failed and baseline_verdict == "PROVEN"
    final_verdict = "REJECTED_WITH_EVIDENCE" if changed else baseline_verdict
    return {
        "baseline_verdict": baseline_verdict,
        "final_verdict": final_verdict,
        "verdict_changed": changed,
        "retrieved_count": len(retrieved_entries),
        "matched_ids": [int(e["id"]) for e in retrieved_entries if "id" in e],
    }
