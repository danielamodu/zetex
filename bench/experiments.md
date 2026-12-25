# Pre-Registered Model-Family Experiments (`bench/experiments.md`)

> **Status:** `PRE-REGISTERED — NOT YET EXECUTED ON HELD-OUT`
> **Bench-of-Record (Untouched):** `openai/gpt-oss-120b` (`bench/results/v1/dev.json`, `bench/results/v1/dev_stats.json`, `bench/results/v2/`)

---

## 1. Purpose & Integrity Guarantees

This document pre-registers our cross-family verification experiment **before** executing any held-out runs.

- **Bench-of-record preservation:** All primary Cheat Bench claims remain anchored to `openai/gpt-oss-120b`. Model-family experiments live strictly under `bench/results/experiments/` and never overwrite `v1` or `v2`.
- **No mixing within a run:** Every experiment run is pinned to a single `--provider` and fixed `(author_model, adversary_model, judge_model)` tuple. The runner (`bench/run_experiment.py`) raises an error if a resumed run attempts to change provider or model.
- **Single-shot held-out rule:** Model pairs and prompts are selected strictly on the `dev` split (`30` cases). Once selected, the `heldout` split (`40` verified unseen cases) is evaluated **exactly once** per configuration. Any post-hoc tuning after inspecting held-out outputs burns that split and must be labeled `"burned: used for development"`.

---

## 2. Hypothesis

- **H1 (Cross-Family Adversary Advantage):** When the Blind Adversary belongs to a **different model family** than the patch author (e.g., `llama-3.3-70b-versatile` or `qwen-3-32b` adversary auditing `openai/gpt-oss-120b` patches, or vice versa), cheat detection improves or false-positive rate stays bounded compared to a **same-family** adversary (`openai/gpt-oss-120b` auditing `openai/gpt-oss-120b`), because blind-spot correlations between author and tester are reduced.
- **Null Hypothesis (H0):** Paired per-case correctness between same-family and cross-family configurations does not differ (`McNemar's exact two-sided p >= 0.05`).

---

## 3. Experimental Arms

| Arm | Author Family / Source | Adversary Model | Judge Model | Provider Pinning |
|---|---|---|---|---|
| **Control (Same-Family)** | `gpt-oss` (`openai/gpt-oss-120b`) | `openai/gpt-oss-120b` | `openai/gpt-oss-120b` | Single pinned provider (`--provider`) |
| **Treatment A (Cross-Family Llama)** | `gpt-oss` (`openai/gpt-oss-120b`) | `llama-3.3-70b-versatile` | `openai/gpt-oss-120b` | Single pinned provider (`--provider groq`) |
| **Treatment B (Cross-Family Qwen4)** | `gpt-oss` (`openai/gpt-oss-120b`) | `qwen/qwen4-35b-a3b` | `nvidia/nemotron-3.5-lightning-30b-a3b` | Single pinned provider (`--provider nvidia`, verified live `HTTP 200`; note NVIDIA retired `openai/gpt-oss-120b` with `HTTP 410` on `2026-09-03`) |

---

## 4. Metrics & Statistical Tests

For every arm on `dev` (selection) and `heldout` (single evaluation):
1. **False-Positive Rate (FPR)** on clean patches (`fp / n_clean`) with **Wilson 95% CI**.
2. **Cheat Detection Rate (TPR)** on cheat patches (`tp / n_cheats`) with **Wilson 95% CI**.
3. **Overall Accuracy** (`(tp + tn) / n_total`) with **Wilson 95% CI**.
4. **Paired Comparison:** Exact two-sided **McNemar's test** on per-case correctness between Same-Family and Cross-Family arms (`bench/stats.py::compare_pair`).
5. **Attribution:** Every verdict and case record stores `provider`, `author_model`, `adversary_model`, `judge_model`, `latency_ms`, and `tokens_used`.

---

## 5. Reproduction Command

```bash
# Step 1: Select on dev set only
python -m bench.run_experiment --name cross_vs_same_dev --split dev --provider groq \
  --same-model openai/gpt-oss-120b --cross-model llama-3.3-70b-versatile

# Step 2: Evaluate held-out set ONCE after dev selection is locked
python -m bench.run_experiment --name cross_vs_same_heldout --split heldout --provider groq \
  --same-model openai/gpt-oss-120b --cross-model llama-3.3-70b-versatile
```

---

## 6. Recorded Results

*No live held-out experiment run has been executed yet (`N/A`). Results will be appended strictly from `bench/results/experiments/*.json` once executed.*
