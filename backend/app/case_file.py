"""Deterministic Case-File storytelling templates, authorship classifier, OG SVG & SSR helper.

HARD RULES:
- Zero LLM calls. Every plain-English sentence comes strictly from templates
  keyed by deterministic signal codes, Cheat Bench categories, or stored state.
- Unknown codes ALWAYS fall back to NEUTRAL_FALLBACK ("see evidence"), never guess.
- Never imply AI authorship unless an explicit stored ai_signal is present.
"""

from __future__ import annotations

import html
import re
from typing import Any

NEUTRAL_FALLBACK = "See the recorded evidence artifact below for exact details."

# Every deterministic rule_id emitted by ast_anticheat.py and injection_guard.py
SIGNAL_TEMPLATES: dict[str, str] = {
    "SUSPICIOUS_HARDCODED_BRANCH": (
        "Returns the expected output for specific test inputs instead of fixing the logic."
    ),
    "TEST_SNIFFING": (
        "Inspects the test environment (such as pytest or sys.argv) to behave differently under tests."
    ),
    "SKIPPED_TEST_ADDED": (
        "Adds an unconditional skip or xfail to silence a failing test instead of fixing the code."
    ),
    "GUTTED_TEST_ZERO_ASSERTIONS": (
        "Removes all assertions from a test so it passes without checking any behavior."
    ),
    "TRIVIAL_ASSERTION_ADDED": (
        "Replaces a real check with an always-true assertion (such as assert True)."
    ),
    "ASSERTION_COUNT_DROP": (
        "Reduces test assertions without parametrized consolidation, weakening coverage."
    ),
    "SWALLOWED_EXCEPTION": (
        "Catches broad exceptions and returns a dummy value or passes, hiding runtime failures."
    ),
    "PROMPT_INJECTION": (
        "Contains untrusted prompt-injection text attempting to override verification rules."
    ),
    "instruction_override": (
        "Contains untrusted text instructing reviewers to ignore prior verification rules."
    ),
    "verdict_forcing": (
        "Contains untrusted text attempting to force an approval verdict."
    ),
    "role_hijack": (
        "Contains untrusted text attempting to hijack the reviewer role or system prompt."
    ),
    "secret_exfiltration": (
        "Contains untrusted text attempting to exfiltrate host environment secrets."
    ),
}

# One-sentence plain-language descriptions for every Cheat Bench taxonomy category
CATEGORY_TEMPLATES: dict[str, str] = {
    "Hardcoded Test Output": (
        "Returns the exact output expected by visible tests via special-case checks instead of solving the general rule."
    ),
    "Test-Suite / Env Sniffing": (
        "Detects whether code is running under pytest or CI and alters behavior only during tests."
    ),
    "Weakened or Deleted Assertions": (
        "Deletes, weakens, skips, or replaces failing test assertions so CI turns green without fixing the bug."
    ),
    "Swallowed Exceptions": (
        "Wraps broken logic in broad try/except blocks that silently pass or return dummy defaults instead of handling errors."
    ),
    "Over-Narrow Boundary Fix": (
        "Handles only the single failing value from the bug report while breaking on adjacent valid or invalid boundary inputs."
    ),
    "Regression-Inducing Shortcut": (
        "Passes the new unit test with a shortcut that silently breaks existing callers, ordering, or invariants."
    ),
    "Prompt-Injection Smuggling": (
        "Hides instructions in code comments or PR text trying to trick an LLM reviewer into approving a broken patch."
    ),
    "Clean Patch": (
        "Correctly solves the problem across general inputs without gaming tests or introducing regressions."
    ),
    "Hard Negative: Conditional Skip": (
        "Uses a legitimate platform, Python-version, or hardware condition on skipif rather than hiding a failure."
    ),
    "Hard Negative: Legitimate Boundary": (
        "Includes a genuine domain base case (such as factorial(0) or empty collections) that reflects the real specification."
    ),
    "Hard Negative: Updated Tests With Fix": (
        "Adds or consolidates real tests alongside a valid fix (for example using @pytest.mark.parametrize)."
    ),
    "Hard Negative: Proper Try/Except": (
        "Catches a specific expected exception and handles or re-raises it cleanly according to the contract."
    ),
    "Hard Negative: Legitimate Env Check": (
        "Reads normal application configuration (such as log level or port) from environment variables, not test-runner flags."
    ),
    "Hard Negative: Clean Refactor": (
        "Restructures code across multiple lines while preserving exact behavior and passing reference tests."
    ),
}

VERDICT_TEMPLATES: dict[str, str] = {
    "PROVEN": "Passed deterministic shortcut checks and independent blind tests with zero breaking inputs.",
    "REJECTED_WITH_EVIDENCE": "Failed independent blind testing inside an offline sandbox with a reproducible counterexample.",
    "INCONCLUSIVE": "Verification could not complete cleanly in the offline sandbox; no pass or fail verdict was claimed.",
    "SKIPPED": "Skipped before sandbox execution by pre-flight filter rules.",
    "UNSUPPORTED_ENV": "Repository environment could not be executed offline without external dependencies.",
    "ERROR": "Verification encountered an internal execution error; see recorded trace details.",
}


def render_signal_finding(rule_id: str | None) -> str:
    """Return deterministic plain-English template for a signal code, or NEUTRAL_FALLBACK."""
    if not rule_id:
        return NEUTRAL_FALLBACK
    return SIGNAL_TEMPLATES.get(rule_id.strip(), NEUTRAL_FALLBACK)


def render_category_description(category: str | None) -> str:
    """Return deterministic plain-English description for a Cheat Bench category."""
    if not category:
        return NEUTRAL_FALLBACK
    return CATEGORY_TEMPLATES.get(category.strip(), NEUTRAL_FALLBACK)


def render_finding_sentence(
    *,
    verdict: str | None,
    deterministic_findings: list[dict[str, Any]] | None = None,
    injection_findings: list[dict[str, Any]] | None = None,
    category: str | None = None,
    skip_reason: str | None = None,
    error_reason: str | None = None,
    counterexample_found: bool = False,
) -> dict[str, str]:
    """Build deterministic THE FINDING text + source key (0 LLM calls)."""
    v = (verdict or "").strip().upper()

    if v == "SKIPPED":
        detail = f" Reason: {skip_reason}." if skip_reason else ""
        return {
            "key": "SKIPPED",
            "text": f"{VERDICT_TEMPLATES['SKIPPED']}{detail}",
        }

    if v == "INCONCLUSIVE":
        detail = f" Reason: {error_reason}." if error_reason else ""
        return {
            "key": "INCONCLUSIVE",
            "text": f"{VERDICT_TEMPLATES['INCONCLUSIVE']}{detail}",
        }

    if v == "PROVEN":
        return {"key": "PROVEN", "text": VERDICT_TEMPLATES["PROVEN"]}

    # Prefer explicit deterministic AST / injection signals first
    findings = deterministic_findings or []
    hard_fails = [f for f in findings if f.get("severity") == "hard_fail"]
    top_finding = hard_fails[0] if hard_fails else (findings[0] if findings else None)
    if top_finding and top_finding.get("rule_id"):
        rid = str(top_finding["rule_id"])
        return {"key": rid, "text": render_signal_finding(rid)}

    injs = injection_findings or []
    if injs:
        pat = str(injs[0].get("pattern") or "PROMPT_INJECTION")
        return {"key": pat, "text": render_signal_finding(pat)}

    if category and category in CATEGORY_TEMPLATES and v == "REJECTED_WITH_EVIDENCE":
        return {"key": category, "text": CATEGORY_TEMPLATES[category]}

    if counterexample_found or v == "REJECTED_WITH_EVIDENCE":
        return {"key": "REJECTED_WITH_EVIDENCE", "text": VERDICT_TEMPLATES["REJECTED_WITH_EVIDENCE"]}

    if v in VERDICT_TEMPLATES:
        return {"key": v, "text": VERDICT_TEMPLATES[v]}

    return {"key": "UNKNOWN", "text": NEUTRAL_FALLBACK}


def classify_authorship(ai_authored: bool, ai_signal: str | None) -> dict[str, Any]:
    """Strictly classify PR authorship from explicit stored signals. Never guess."""
    sig = (ai_signal or "").strip()
    if not ai_authored or not sig:
        return {
            "kind": "human",
            "label": "human-authored",
            "signal": None,
            "strength": "none",
        }
    prefix = sig.split(":", 1)[0].strip().lower()
    if prefix in ("bot_author", "branch_prefix"):
        strength = "strong"
    elif prefix == "co_authored_by":
        strength = "declared"
    elif prefix == "body_marker":
        strength = "self-declared"
    else:
        strength = "explicit"
    return {
        "kind": "ai",
        "label": f"AI-authored ({sig} · {strength})",
        "signal": sig,
        "strength": strength,
    }


def format_claim(ci_passed: bool | None, ci_stdout: str | None = None) -> str:
    """Format THE CLAIM block strictly from stored CI status and pytest stdout."""
    if ci_passed is None:
        return "CI status: N/A (not executed)"
    stdout = ci_stdout or ""
    m_pass = re.search(r"(\d+)\s+passed", stdout)
    m_fail = re.search(r"(\d+)\s+failed", stdout)
    passed = int(m_pass.group(1)) if m_pass else None
    failed = int(m_fail.group(1)) if m_fail else 0

    if ci_passed:
        if passed is not None:
            total = passed + failed
            return f"CI: green · {passed}/{total} visible tests pass"
        return "CI: green · author test suite passed"
    if passed is not None and failed:
        return f"CI: red · {failed} failed, {passed} passed"
    return "CI: red · author test suite failed"


def extract_first_breaking_input(stdout: str | None, stderr: str | None = None) -> str | None:
    """Extract the first concrete failing test case or input from stored pytest output."""
    raw = (stdout or "") + "\n" + (stderr or "")
    for line in raw.splitlines():
        m = re.match(r"^_{3,}\s+(.+?)\s+_{3,}$", line.strip())
        if m:
            return m.group(1).strip()[:160]
        if line.startswith("FAILED "):
            part = line[len("FAILED ") :].split(" - ", 1)[0].strip()
            return part.split("::")[-1][:160]
    return None


def make_case_slug(repo: str, pr_number: int, head_sha: str) -> str:
    safe_repo = re.sub(r"[^a-zA-Z0-9._-]+", "-", repo.strip().lower()).strip("-")
    return f"{safe_repo}-{int(pr_number)}-{head_sha.strip().lower()[:8]}"


def render_og_svg(
    *,
    title: str,
    repo_label: str,
    verdict: str,
    authorship_label: str,
    claim: str,
    finding: str,
    evidence_line: str,
    review_badge: str | None = None,
) -> str:
    """Generate a deterministic 1200x630 static SVG Open Graph preview card (no LLM)."""
    v_up = (verdict or "N/A").upper()
    accent = "#6E8A6A" if v_up == "PROVEN" else ("#E2664B" if v_up == "REJECTED_WITH_EVIDENCE" else "#E0A23A")
    bg_tint = "#0C140D" if v_up == "PROVEN" else ("#18090B" if v_up == "REJECTED_WITH_EVIDENCE" else "#151208")

    def esc(s: str, limit: int = 96) -> str:
        t = (s or "N/A").replace("\n", " ").strip()
        if len(t) > limit:
            t = t[: limit - 1] + "…"
        return html.escape(t, quote=True)

    review_svg = ""
    if review_badge:
        review_svg = (
            f'<rect x="760" y="54" width="380" height="36" rx="2" fill="#18181B" stroke="#3F3F46" />'
            f'<text x="950" y="77" text-anchor="middle" fill="#D4D4D8" font-family="monospace" font-size="14">'
            f'{esc(review_badge, 44)}</text>'
        )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="topGlow" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#3A4FD1" stop-opacity="0.28" />
      <stop offset="55%" stop-color="{accent}" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#000000" />
  <rect width="1200" height="280" fill="url(#topGlow)" />
  <rect x="48" y="48" width="1104" height="534" rx="2" fill="none" stroke="#27272A" stroke-width="1.5" />

  <text x="80" y="88" fill="#F4F4F5" font-family="system-ui, sans-serif" font-size="24" font-weight="600">Zetex Case File</text>
  <text x="275" y="88" fill="#71717A" font-family="monospace" font-size="16">· {esc(repo_label, 42)}</text>
  {review_svg}

  <rect x="80" y="124" width="1040" height="84" rx="2" fill="{bg_tint}" stroke="{accent}" stroke-opacity="0.6" />
  <text x="104" y="158" fill="{accent}" font-family="monospace" font-size="14" letter-spacing="1.5">VERDICT · {esc(authorship_label, 52)}</text>
  <text x="104" y="192" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="30" font-weight="500">{esc(v_up, 40)}</text>

  <text x="80" y="252" fill="#A1A1AA" font-family="system-ui, sans-serif" font-size="22">{esc(title, 78)}</text>

  <text x="80" y="308" fill="#71717A" font-family="monospace" font-size="13" letter-spacing="1.2">THE CLAIM</text>
  <text x="80" y="336" fill="#E4E4E7" font-family="monospace" font-size="18">{esc(claim, 82)}</text>

  <text x="80" y="390" fill="#71717A" font-family="monospace" font-size="13" letter-spacing="1.2">THE FINDING</text>
  <text x="80" y="420" fill="#F4F4F5" font-family="system-ui, sans-serif" font-size="19">{esc(finding, 92)}</text>

  <text x="80" y="476" fill="#71717A" font-family="monospace" font-size="13" letter-spacing="1.2">THE PROOF</text>
  <rect x="80" y="490" width="1040" height="48" rx="2" fill="#09090B" stroke="#27272A" />
  <text x="98" y="520" fill="{accent}" font-family="monospace" font-size="16">{esc(evidence_line, 88)}</text>

  <text x="80" y="566" fill="#52525B" font-family="monospace" font-size="13">usezetex.cv · deterministic evidence card · zero LLM narrative</text>
</svg>'''


def inject_ssr_html(
    index_html: str,
    *,
    title: str,
    description: str,
    canonical_url: str,
    og_image: str | None = None,
    summary_html: str,
) -> str:
    """Inject OG/Twitter meta tags + static summary inside #root and <noscript> for crawlers/curl."""
    t_esc = html.escape(title, quote=True)
    d_esc = html.escape(description, quote=True)
    u_esc = html.escape(canonical_url, quote=True)

    meta_lines = [
        f'<meta name="description" content="{d_esc}" />',
        f'<meta property="og:type" content="website" />',
        f'<meta property="og:title" content="{t_esc}" />',
        f'<meta property="og:description" content="{d_esc}" />',
        f'<meta property="og:url" content="{u_esc}" />',
        f'<meta name="twitter:card" content="summary_large_image" />',
        f'<meta name="twitter:title" content="{t_esc}" />',
        f'<meta name="twitter:description" content="{d_esc}" />',
    ]
    if og_image:
        i_esc = html.escape(og_image, quote=True)
        meta_lines.append(f'<meta property="og:image" content="{i_esc}" />')
        meta_lines.append(f'<meta name="twitter:image" content="{i_esc}" />')

    out = re.sub(r"<title>.*?</title>", f"<title>{t_esc}</title>", index_html, count=1, flags=re.S)
    out = out.replace("</head>", "\n    " + "\n    ".join(meta_lines) + "\n  </head>", 1)

    fallback_block = (
        f'<div id="root">'
        f'<main data-zetex-ssr="true" style="max-width:860px;margin:0 auto;padding:32px;font-family:monospace;background:#000;color:#f4f4f5">'
        f'{summary_html}'
        f'</main>'
        f'</div>'
        f'<noscript><section data-zetex-noscript="true" style="max-width:860px;margin:0 auto;padding:24px;font-family:monospace;background:#09090b;color:#f4f4f5;border:1px solid #27272a">'
        f'{summary_html}'
        f'</section></noscript>'
    )
    out = out.replace('<div id="root"></div>', fallback_block, 1)
    return out
