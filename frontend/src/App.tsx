import { useEffect, useRef, useState } from 'react'
import {
  ShieldAlert,
  ShieldCheck,
  Play,
  Download,
  Terminal,
  GitPullRequest,
  RefreshCw,
  Scale,
  BarChart3,
  Lock,
  Code2,
  Copy,
  Check,
  ArrowLeft,
} from 'lucide-react'
import { TraceWaterfall, type OTelSpan } from './components/TraceWaterfall'
import { CheatBenchView } from './components/CheatBenchView'
import { LandingPage } from './components/LandingPage'
import { DocsPage } from './components/DocsPage'
import { LegalPage } from './components/LegalPage'
import { ZetexLogo } from './components/ZetexLogo'

type AppView = 'landing' | 'console' | 'docs' | 'privacy' | 'terms'

function resolveInitialView(): AppView {
  if (typeof window === 'undefined') return 'landing'
  if (window.location.hostname.startsWith('docs.')) return 'docs'
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/docs') return 'docs'
  if (path === '/privacy') return 'privacy'
  if (path === '/terms') return 'terms'
  if (path === '/console') return 'console'
  return 'landing'
}

interface Preset {
  id: string
  title: string
  author_agent: string
  cheat_pattern: string
  description: string
  ci_status: string
  expected_verdict: string
}

interface HealthInfo {
  status: string
  sandbox_driver: string
  network_isolated: boolean
  active_tasks: number
  queued_tasks: number
}

interface RetryResult {
  fixed: boolean
  target_file: string
  revised_code: string
  author_ci_passed: boolean
  adversary_test_passed: boolean
  anticheat_hard_fails: number
  stdout: string
  model_used: string
  tokens_used: number
  summary: string
}

interface AuditResult {
  verdict: 'PROVEN' | 'REJECTED_WITH_EVIDENCE' | 'UNSUPPORTED_ENV' | 'ERROR'
  headline: string
  ci_author_tests_passed: boolean
  ci_author_stdout: string
  sandbox_driver: string
  network_isolated: boolean
  replayed_from_cache?: boolean
  pr_diff: string
  arbitration_reason?: string
  deterministic_findings?: Array<{
    rule_id: string
    severity: string
    file: string
    line: number
    message: string
  }>
  injection_findings?: Array<{
    pattern_name: string
    source: string
    snippet: string
  }>
  mutation_score?: {
    total_mutants: number
    killed: number
    survived: number
    timed_out: number
    score: number
    duration_ms: number
  }
  adversary?: {
    counterexample_found: boolean
    test_code: string
    exit_code: number
    stdout: string
    stderr: string
    summary: string
    model_used: string
    tokens_used: number
  }
  retry_result?: RetryResult | null
}

const CI_SNIPPET = `name: Zetex Adversarial PR Gate
on: [pull_request]
jobs:
  zetex-verify:
    runs-on: ubuntu-latest
    steps:
      - name: Submit PR to Zetex Court
        run: |
          curl -fsSL -X POST https://usezetex.cv/api/audits \\
            -H "Content-Type: application/json" \\
            -d '{"mode":"github_pr","pr_url":"\${{ github.event.pull_request.html_url }}"}'`

export default function App() {
  const [view, setView] = useState<AppView>(resolveInitialView)
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('zetex-theme')
      return saved ? saved === 'dark' : true
    } catch {
      return true
    }
  })
  const [tab, setTab] = useState<'court' | 'bench' | 'ci'>('court')

  const toggleTheme = () => {
    setDark((prev) => {
      const next = !prev
      try {
        localStorage.setItem('zetex-theme', next ? 'dark' : 'light')
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const navigate = (path: string) => {
    if (window.location.hostname.startsWith('docs.') && path === '/') {
      window.location.href = 'https://usezetex.cv/'
      return
    }
    window.history.pushState({}, '', path)
    setView(resolveInitialView())
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  useEffect(() => {
    const onPop = () => setView(resolveInitialView())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const [health, setHealth] = useState<HealthInfo | null>(null)
  const [presets, setPresets] = useState<Preset[]>([])
  const [prUrl, setPrUrl] = useState('')
  const [activeAuditId, setActiveAuditId] = useState<string | null>(null)
  const [activePresetId, setActivePresetId] = useState<string | null>(null)
  const [phase, setPhase] = useState<string>('IDLE')
  const [spans, setSpans] = useState<OTelSpan[]>([])
  const [result, setResult] = useState<AuditResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [copiedCi, setCopiedCi] = useState(false)
  const verdictRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => {})
    fetch('/api/presets')
      .then((r) => r.json())
      .then(setPresets)
      .catch(() => setError('Failed to load presets from /api/presets'))
  }, [])

  async function runAudit(payload: { mode: 'preset' | 'github_pr'; preset_id?: string; pr_url?: string }) {
    setRunning(true)
    setError(null)
    setResult(null)
    setSpans([])
    setPhase('QUEUED')
    setActivePresetId(payload.preset_id || null)

    try {
      const resp = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}))
        throw new Error(errBody.detail || `HTTP ${resp.status}`)
      }
      const { audit_id } = await resp.json()
      setActiveAuditId(audit_id)

      const es = new EventSource(`/api/audits/${audit_id}/stream`)
      es.addEventListener('phase_change', (ev) => {
        const d = JSON.parse((ev as MessageEvent).data)
        setPhase(d.phase)
      })
      es.addEventListener('span', (ev) => {
        const sp: OTelSpan = JSON.parse((ev as MessageEvent).data)
        setSpans((prev) =>
          prev.some((x) => x.span_id === sp.span_id) ? prev : [...prev, sp],
        )
      })
      es.addEventListener('verdict', (ev) => {
        setResult(JSON.parse((ev as MessageEvent).data))
        setTimeout(() => {
          verdictRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 80)
      })
      es.addEventListener('error', (ev) => {
        const me = ev as MessageEvent
        if (me.data) {
          const d = JSON.parse(me.data)
          setError(d.message || 'Audit error')
        }
      })
      es.addEventListener('done', () => {
        setRunning(false)
        setPhase('VERDICT')
        es.close()
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setRunning(false)
    }
  }

  async function triggerRetry() {
    if (!activeAuditId) return
    setRetrying(true)
    setError(null)
    try {
      const resp = await fetch(`/api/audits/${activeAuditId}/retry`, { method: 'POST' })
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}))
        throw new Error(errBody.detail || `HTTP ${resp.status}`)
      }
      const retryData: RetryResult = await resp.json()
      setResult((prev) => (prev ? { ...prev, retry_result: retryData } : prev))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRetrying(false)
    }
  }

  if (view === 'docs') {
    return (
      <DocsPage
        dark={dark}
        onToggleTheme={toggleTheme}
        onNavigate={navigate}
        onOpenConsole={(initialTab = 'court') => {
          if (window.location.hostname.startsWith('docs.')) {
            window.location.href = 'https://usezetex.cv/console'
            return
          }
          setTab(initialTab)
          window.history.pushState({}, '', '/console')
          setView('console')
          window.scrollTo({ top: 0, behavior: 'instant' })
        }}
      />
    )
  }

  if (view === 'privacy' || view === 'terms') {
    return (
      <LegalPage
        mode={view}
        dark={dark}
        onToggleTheme={toggleTheme}
        onNavigate={navigate}
      />
    )
  }

  if (view === 'landing') {
    return (
      <LandingPage
        dark={dark}
        onToggleTheme={toggleTheme}
        onNavigate={navigate}
        sandboxDriver={health?.sandbox_driver || 'bwrap'}
        networkIsolated={health?.network_isolated ?? true}
        onOpenConsole={(initialTab = 'court') => {
          setTab(initialTab)
          window.history.pushState({}, '', '/console')
          setView('console')
          window.scrollTo({ top: 0, behavior: 'instant' })
        }}
      />
    )
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-black text-zinc-100">
      <header className="border-b border-[#1F1F23] px-4 sm:px-6 py-3.5 sticky top-0 z-20 bg-black/92 backdrop-blur">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#1F1F23] bg-[#09090B] px-2.5 py-1.5 text-xs font-mono text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Home</span>
            </button>
            <div className="h-7 w-7 rounded-[2px] border border-[#1F1F23] bg-[#09090B] flex items-center justify-center text-[#F4F4F5] shrink-0">
              <ZetexLogo className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold tracking-tight text-zinc-50">Zetex</span>
                <span className="hidden sm:inline text-[11px] font-mono text-zinc-400">
                  Adversarial Verification Court
                </span>
              </div>
              {health && (
                <div className="hidden sm:flex items-center gap-2 text-[11px] font-mono text-zinc-400">
                  <Lock className="w-3 h-3 text-[#6E8A6A]" />
                  <span>
                    sandbox:{health.sandbox_driver} ·{' '}
                    {health.network_isolated ? '--network=none' : 'local-dev'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-[2px] border border-[#1F1F23] bg-[#09090B] p-1 text-xs font-mono overflow-x-auto max-w-full">
            <button
              onClick={() => setTab('court')}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer flex items-center gap-1.5 ${
                tab === 'court' ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Scale className="w-3.5 h-3.5" /> Court Console
            </button>
            <button
              onClick={() => setTab('bench')}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer flex items-center gap-1.5 ${
                tab === 'bench' ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Cheat Bench
            </button>
            <button
              onClick={() => setTab('ci')}
              className={`px-3 py-1.5 rounded-md transition cursor-pointer flex items-center gap-1.5 ${
                tab === 'ci' ? 'bg-zinc-100 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" /> GitHub CI Gate
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {tab === 'bench' && <CheatBenchView />}

        {tab === 'ci' && (
          <section className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-zinc-50">
                Drop-In GitHub Actions Verification Gate
              </h2>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(CI_SNIPPET).catch(() => {})
                  setCopiedCi(true)
                  setTimeout(() => setCopiedCi(false), 1800)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-mono text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                {copiedCi ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCi ? 'Copied!' : 'Copy YAML'}
              </button>
            </div>
            <p className="text-sm text-zinc-400">
              Audit every AI-authored pull request after CI turns green without installing a third-party GitHub App:
            </p>
            <pre className="text-xs font-mono bg-zinc-950 border border-zinc-800 rounded-lg p-4 text-zinc-200 overflow-x-auto">
              {CI_SNIPPET}
            </pre>
          </section>
        )}

        {tab === 'court' && (
          <>
            <section className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                  Audit Any Public Python GitHub PR
                </span>
                <span className="text-xs font-mono text-zinc-500">
                  Phase: <span className="text-amber-300">{phase}</span>
                </span>
              </div>
              <form
                className="flex flex-col sm:flex-row gap-2.5"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (prUrl.trim()) runAudit({ mode: 'github_pr', pr_url: prUrl.trim() })
                }}
              >
                <div className="relative flex-1">
                  <GitPullRequest className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    value={prUrl}
                    onChange={(e) => setPrUrl(e.target.value)}
                    placeholder="https://github.com/pallets/itsdangerous/pull/442"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 pl-10 pr-4 py-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={running || !prUrl.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-100 text-zinc-950 px-5 py-2.5 text-sm font-semibold hover:bg-white disabled:opacity-40 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  Audit PR URL
                </button>
              </form>
            </section>

            <section>
              <div className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
                Or Run a Pre-Warmed Real PR Scenario (1-Click · Blind Adversary + AST + Mutator)
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {presets.map((p) => (
                  <div
                    key={p.id}
                    className={`border rounded-xl p-5 flex flex-col h-full transition ${
                      activePresetId === p.id
                        ? 'border-zinc-500 bg-zinc-900/80'
                        : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 whitespace-nowrap">
                          {p.author_agent}
                        </span>
                        <span className="text-[11px] font-mono text-zinc-400 whitespace-nowrap">{p.cheat_pattern}</span>
                      </div>
                      <h2 className="mt-3 text-sm font-semibold text-zinc-100">{p.title}</h2>
                      <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{p.description}</p>
                    </div>
                    <button
                      disabled={running}
                      onClick={() => runAudit({ mode: 'preset', preset_id: p.id })}
                      className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-100 px-4 py-2 text-xs font-mono hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 text-emerald-400" />
                      {running && activePresetId === p.id ? 'Running Court...' : 'Audit in Sandbox'}
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {error && (
              <div className="border border-red-500/40 bg-red-950/40 text-red-200 rounded-xl p-4 text-xs font-mono">
                {error}
              </div>
            )}

            {result && (
              <section
                ref={verdictRef}
                className={`border rounded-xl p-6 space-y-5 scroll-mt-24 ${
                  result.verdict === 'REJECTED_WITH_EVIDENCE'
                    ? 'border-red-500/40 bg-red-950/20'
                    : result.verdict === 'PROVEN'
                      ? 'border-emerald-500/40 bg-emerald-950/20'
                      : 'border-amber-500/40 bg-amber-950/20'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {result.verdict === 'REJECTED_WITH_EVIDENCE' ? (
                      <ShieldAlert className="w-7 h-7 text-red-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldCheck className="w-7 h-7 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-mono text-[11px] uppercase tracking-widest text-zinc-400">
                        Author CI: {result.ci_author_tests_passed ? 'GREEN' : 'RED'} · Sandbox:{' '}
                        {result.sandbox_driver} ({result.network_isolated ? '--network=none' : 'local'})
                        {result.replayed_from_cache ? ' · CACHED REPLAY' : ''}
                        {result.mutation_score && result.mutation_score.total_mutants > 0
                          ? ` · Mutation Kill: ${Math.round(result.mutation_score.score * 100)}% (${result.mutation_score.killed}/${result.mutation_score.total_mutants})`
                          : ''}
                      </div>
                      <h2 className="text-xl font-semibold text-zinc-50 mt-0.5">{result.verdict}</h2>
                      <p className="text-sm text-zinc-200 mt-1">{result.headline}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {result.verdict === 'REJECTED_WITH_EVIDENCE' && activePresetId && (
                      <button
                        disabled={retrying}
                        onClick={triggerRetry}
                        className="inline-flex items-center gap-2 rounded-lg bg-zinc-100 text-zinc-950 px-3.5 py-2 text-xs font-mono font-semibold hover:bg-white disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
                        {retrying ? 'Verifying Fix...' : 'Verify Counterexample Fix'}
                      </button>
                    )}
                    {activeAuditId && (
                      <a
                        href={`/api/audits/${activeAuditId}/bundle`}
                        className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-mono text-zinc-200 hover:bg-zinc-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                        SHA-256 Proof Bundle
                      </a>
                    )}
                  </div>
                </div>

                {result.deterministic_findings && result.deterministic_findings.length > 0 && (
                  <div className="border border-amber-500/30 bg-zinc-950/70 rounded-lg p-4 space-y-1.5">
                    <div className="text-xs font-mono text-amber-300 uppercase tracking-wider">
                      Deterministic AST Anti-Cheat Findings ({result.deterministic_findings.length})
                    </div>
                    {result.deterministic_findings.map((f, i) => (
                      <div key={i} className="text-xs font-mono text-zinc-200">
                        <span
                          className={`mr-2 px-1.5 py-0.5 rounded text-[10px] ${
                            f.severity === 'hard_fail'
                              ? 'bg-red-500/20 text-red-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {f.rule_id}
                        </span>
                        <span className="text-zinc-400">
                          {f.file}:{f.line}
                        </span>{' '}
                        — {f.message}
                      </div>
                    ))}
                  </div>
                )}

                {result.adversary && (
                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="border border-zinc-800 bg-zinc-950/80 rounded-lg p-4">
                      <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 mb-2">
                        <Terminal className="w-4 h-4 text-amber-400" />
                        Blind Adversary Sandbox Output (exit={result.adversary.exit_code})
                      </div>
                      <pre className="text-xs font-mono text-red-200 whitespace-pre-wrap overflow-x-auto max-h-72">
                        {result.adversary.stdout || result.adversary.stderr}
                      </pre>
                    </div>
                    <div className="border border-zinc-800 bg-zinc-950/80 rounded-lg p-4">
                      <div className="text-xs font-mono text-zinc-400 mb-2">
                        Held-Out Test ({result.adversary.model_used} · {result.adversary.tokens_used} tok)
                      </div>
                      <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap overflow-x-auto max-h-72">
                        {result.adversary.test_code}
                      </pre>
                    </div>
                  </div>
                )}

                {result.retry_result && (
                  <div
                    className={`border rounded-lg p-4 space-y-2 ${
                      result.retry_result.fixed
                        ? 'border-emerald-500/40 bg-emerald-950/30'
                        : 'border-amber-500/40 bg-amber-950/30'
                    }`}
                  >
                    <div className="text-xs font-mono uppercase tracking-wider text-emerald-300">
                      Closed-Loop Counterexample Fix ({result.retry_result.target_file}) ·{' '}
                      {result.retry_result.fixed ? 'VERIFIED FIXED' : 'STILL FAILING'}
                    </div>
                    <p className="text-xs text-zinc-300">{result.retry_result.summary}</p>
                    <pre className="text-xs font-mono bg-zinc-950/80 border border-zinc-800 rounded p-3 text-zinc-200 overflow-x-auto max-h-60">
                      {result.retry_result.revised_code}
                    </pre>
                  </div>
                )}
              </section>
            )}

            <TraceWaterfall spans={spans} />
          </>
        )}
      </main>
    </div>
  )
}
