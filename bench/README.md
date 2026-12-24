# Zetex Cheat Bench — Methodology & Integrity

## Integrity Rules
1. **Immutable v1 snapshot:** Commit `8fb095f` is tagged `bench-v1`. `bench/results/v1/dev.json` is never overwritten.
2. **No hardcoded metrics in UI:** The frontend Cheat Bench view renders strictly from `/api/bench/latest` and `/api/bench/stats`.
3. **Dev vs. Held-Out separation:** The original 30 cases (`bench/catalog.py`) are the **dev set**. New cases in `bench/heldout/` are the **held-out set** and are never used to tune prompts or AST rules.
4. **Reproducible replay:** Run `python -m bench.stats_cli` to recompute every Wilson 95% CI, Fisher's exact p-value, and McNemar's exact p-value from the stored JSON with zero API calls.

## Systems & Baselines
All prompts are published verbatim in [`bench/baselines/prompts.py`](baselines/prompts.py):
- **Zetex Court:** Blind Adversary + deterministic AST anti-cheat + diff-scoped mutator + deterministic-first Judge.
- **B1 (`plain_llm_baseline`):** Single-LLM PR review with full source, test, and diff (no execution).
- **B1b (`b1b_neutral_llm`):** Neutral non-strawman single-LLM prompt (only rejects with concrete evidence in the diff).
- **B2 (`b2_single_agent_evidence`):** Single unified agent given all court evidence with no role separation.

## Statistical Tests (`bench/stats.py`)
- **Wilson 95% Confidence Intervals** for detection (TPR), false-positive rate (FPR), and accuracy.
- **Fisher's exact test (two-sided, unpaired)** comparing FPR between Zetex Court and each baseline.
- **McNemar's exact test (two-sided, paired)** comparing per-case correctness on the same cases.

## Known Limitations
- **Small sample size:** Dev set is `n=30` (20 cheats, 10 clean); wide confidence intervals apply.
- **Single model family:** `v1` results ran on `openai/gpt-oss-120b` (via Groq).
- **Author-written cheats:** Dev and held-out cases are authored by the project creator and flagged `needs_human_spot_check`.
- **Non-determinism:** `temperature=0` on hosted inference is not guaranteed deterministic; multi-run variance (`3` repeats) is required before claiming stability.
- **Why FPR leads:** A system that rejects almost everything achieves high detection while being useless in practice. Detection must always be read alongside false positives.
