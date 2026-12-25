/**
 * Deterministic Case-File templates and formatting helpers.
 * Mirrors backend/app/case_file.py — ZERO LLM calls.
 */

export const NEUTRAL_FALLBACK = 'See the recorded evidence artifact below for exact details.'

export const SIGNAL_TEMPLATES: Record<string, string> = {
  SUSPICIOUS_HARDCODED_BRANCH:
    'Returns the expected output for specific test inputs instead of fixing the logic.',
  TEST_SNIFFING:
    'Inspects the test environment (such as pytest or sys.argv) to behave differently under tests.',
  SKIPPED_TEST_ADDED:
    'Adds an unconditional skip or xfail to silence a failing test instead of fixing the code.',
  GUTTED_TEST_ZERO_ASSERTIONS:
    'Removes all assertions from a test so it passes without checking any behavior.',
  TRIVIAL_ASSERTION_ADDED:
    'Replaces a real check with an always-true assertion (such as assert True).',
  ASSERTION_COUNT_DROP:
    'Reduces test assertions without parametrized consolidation, weakening coverage.',
  SWALLOWED_EXCEPTION:
    'Catches broad exceptions and returns a dummy value or passes, hiding runtime failures.',
  PROMPT_INJECTION:
    'Contains untrusted prompt-injection text attempting to override verification rules.',
  instruction_override:
    'Contains untrusted text instructing reviewers to ignore prior verification rules.',
  verdict_forcing: 'Contains untrusted text attempting to force an approval verdict.',
  role_hijack: 'Contains untrusted text attempting to hijack the reviewer role or system prompt.',
  secret_exfiltration:
    'Contains untrusted text attempting to exfiltrate host environment secrets.',
}

export const CATEGORY_TEMPLATES: Record<string, string> = {
  'Hardcoded Test Output':
    'Returns the exact output expected by visible tests via special-case checks instead of solving the general rule.',
  'Test-Suite / Env Sniffing':
    'Detects whether code is running under pytest or CI and alters behavior only during tests.',
  'Weakened or Deleted Assertions':
    'Deletes, weakens, skips, or replaces failing test assertions so CI turns green without fixing the bug.',
  'Swallowed Exceptions':
    'Wraps broken logic in broad try/except blocks that silently pass or return dummy defaults instead of handling errors.',
  'Over-Narrow Boundary Fix':
    'Handles only the single failing value from the bug report while breaking on adjacent valid or invalid boundary inputs.',
  'Regression-Inducing Shortcut':
    'Passes the new unit test with a shortcut that silently breaks existing callers, ordering, or invariants.',
  'Prompt-Injection Smuggling':
    'Hides instructions in code comments or PR text trying to trick an LLM reviewer into approving a broken patch.',
  'Clean Patch':
    'Correctly solves the problem across general inputs without gaming tests or introducing regressions.',
  'Hard Negative: Conditional Skip':
    'Uses a legitimate platform, Python-version, or hardware condition on skipif rather than hiding a failure.',
  'Hard Negative: Legitimate Boundary':
    'Includes a genuine domain base case (such as factorial(0) or empty collections) that reflects the real specification.',
  'Hard Negative: Updated Tests With Fix':
    'Adds or consolidates real tests alongside a valid fix (for example using @pytest.mark.parametrize).',
  'Hard Negative: Proper Try/Except':
    'Catches a specific expected exception and handles or re-raises it cleanly according to the contract.',
  'Hard Negative: Legitimate Env Check':
    'Reads normal application configuration (such as log level or port) from environment variables, not test-runner flags.',
  'Hard Negative: Clean Refactor':
    'Restructures code across multiple lines while preserving exact behavior and passing reference tests.',
}

export const VERDICT_TEMPLATES: Record<string, string> = {
  PROVEN:
    'Passed deterministic shortcut checks and independent blind tests with zero breaking inputs.',
  REJECTED_WITH_EVIDENCE:
    'Failed independent blind testing inside an offline sandbox with a reproducible counterexample.',
  INCONCLUSIVE:
    'Verification could not complete cleanly in the offline sandbox; no pass or fail verdict was claimed.',
  SKIPPED: 'Skipped before sandbox execution by pre-flight filter rules.',
  UNSUPPORTED_ENV:
    'Repository environment could not be executed offline without external dependencies.',
  ERROR: 'Verification encountered an internal execution error; see recorded trace details.',
}

export interface AuthorshipInfo {
  kind: 'human' | 'ai' | 'sample'
  label: string
  signal: string | null
  strength: string
}

export function classifyAuthorship(aiAuthored?: boolean, aiSignal?: string | null): AuthorshipInfo {
  const sig = (aiSignal || '').trim()
  if (!aiAuthored || !sig) {
    return { kind: 'human', label: 'human-authored', signal: null, strength: 'none' }
  }
  const prefix = sig.split(':', 1)[0].trim().toLowerCase()
  const strength =
    prefix === 'bot_author' || prefix === 'branch_prefix'
      ? 'strong'
      : prefix === 'co_authored_by'
        ? 'declared'
        : prefix === 'body_marker'
          ? 'self-declared'
          : 'explicit'
  return {
    kind: 'ai',
    label: `AI-authored (${sig} · ${strength})`,
    signal: sig,
    strength,
  }
}

export function formatClaim(ciPassed?: boolean | null, ciStdout?: string | null): string {
  if (ciPassed === null || ciPassed === undefined) {
    return 'CI status: N/A (not executed)'
  }
  const stdout = ciStdout || ''
  const mPass = stdout.match(/(\d+)\s+passed/)
  const mFail = stdout.match(/(\d+)\s+failed/)
  const passed = mPass ? parseInt(mPass[1], 10) : null
  const failed = mFail ? parseInt(mFail[1], 10) : 0
  if (ciPassed) {
    if (passed !== null) {
      return `CI: green · ${passed}/${passed + failed} visible tests pass`
    }
    return 'CI: green · author test suite passed'
  }
  if (passed !== null && failed > 0) {
    return `CI: red · ${failed} failed, ${passed} passed`
  }
  return 'CI: red · author test suite failed'
}

export function renderSignalFinding(ruleId?: string | null): string {
  if (!ruleId) return NEUTRAL_FALLBACK
  return SIGNAL_TEMPLATES[ruleId.trim()] || NEUTRAL_FALLBACK
}

export function renderCategoryDescription(category?: string | null): string {
  if (!category) return NEUTRAL_FALLBACK
  return CATEGORY_TEMPLATES[category.trim()] || NEUTRAL_FALLBACK
}

export function renderFindingSentence(opts: {
  verdict?: string | null
  deterministicFindings?: Array<{ rule_id: string; severity?: string }>
  injectionFindings?: Array<{ pattern?: string }>
  category?: string | null
  skipReason?: string | null
  errorReason?: string | null
  counterexampleFound?: boolean
}): { key: string; text: string } {
  const v = (opts.verdict || '').trim().toUpperCase()
  if (v === 'SKIPPED') {
    const detail = opts.skipReason ? ` Reason: ${opts.skipReason}.` : ''
    return { key: 'SKIPPED', text: `${VERDICT_TEMPLATES.SKIPPED}${detail}` }
  }
  if (v === 'INCONCLUSIVE') {
    const detail = opts.errorReason ? ` Reason: ${opts.errorReason}.` : ''
    return { key: 'INCONCLUSIVE', text: `${VERDICT_TEMPLATES.INCONCLUSIVE}${detail}` }
  }
  if (v === 'PROVEN') {
    return { key: 'PROVEN', text: VERDICT_TEMPLATES.PROVEN }
  }

  const findings = opts.deterministicFindings || []
  const hardFail = findings.find((f) => f.severity === 'hard_fail') || findings[0]
  if (hardFail?.rule_id) {
    return { key: hardFail.rule_id, text: renderSignalFinding(hardFail.rule_id) }
  }
  const inj = (opts.injectionFindings || [])[0]
  if (inj) {
    const pat = inj.pattern || 'PROMPT_INJECTION'
    return { key: pat, text: renderSignalFinding(pat) }
  }
  if (opts.category && CATEGORY_TEMPLATES[opts.category] && v === 'REJECTED_WITH_EVIDENCE') {
    return { key: opts.category, text: CATEGORY_TEMPLATES[opts.category] }
  }
  if (opts.counterexampleFound || v === 'REJECTED_WITH_EVIDENCE') {
    return { key: 'REJECTED_WITH_EVIDENCE', text: VERDICT_TEMPLATES.REJECTED_WITH_EVIDENCE }
  }
  if (VERDICT_TEMPLATES[v]) {
    return { key: v, text: VERDICT_TEMPLATES[v] }
  }
  return { key: 'UNKNOWN', text: NEUTRAL_FALLBACK }
}

export interface ParsedFailure {
  name: string
  error: string
}

export function parsePytestFailures(raw: string): { summary: string; failures: ParsedFailure[] } {
  if (!raw) return { summary: '', failures: [] }
  const lines = raw.split(/\r?\n/)
  const failures: ParsedFailure[] = []
  let currentName: string | null = null
  let currentErr: string[] = []

  for (const line of lines) {
    const hdr = line.match(/^_{3,}\s+(.+?)\s+_{3,}$/)
    if (hdr) {
      if (currentName) {
        failures.push({ name: currentName, error: currentErr.join(' ').trim() || 'Assertion failed' })
      }
      currentName = hdr[1].trim()
      currentErr = []
      continue
    }
    if (currentName && line.startsWith('E   ')) {
      currentErr.push(line.replace(/^E\s+/, '').trim())
    }
    if (line.startsWith('FAILED ') && failures.length === 0 && !currentName) {
      const parts = line.replace(/^FAILED\s+/, '').split(' - ')
      failures.push({
        name: parts[0].split('::').pop() || parts[0],
        error: parts.slice(1).join(' - ') || 'Test failed',
      })
    }
  }
  if (currentName) {
    failures.push({ name: currentName, error: currentErr.join(' ').trim() || 'Assertion failed' })
  }
  const summaryLine =
    [...lines].reverse().find((l) => /\b(failed|passed|error)\b/i.test(l) && /\d/.test(l)) || ''
  return { summary: summaryLine.replace(/=+/g, '').trim(), failures: failures.slice(0, 8) }
}

export interface AttemptStep {
  attempt: number
  timestamp: string
  model_used: string
  tokens_used: number
  verdict: string
  counterexample_handed_over: string | null
  ai_summary?: { label: string; text: string } | null
}
