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
  Sun,
  Moon,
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
        onOpenConsole={(initialTab = 'court', autoPresetId) => {
          setTab(initialTab)
          window.history.pushState({}, '', '/console')
          setView('console')
          window.scrollTo({ top: 0, behavior: 'instant' })
          if (autoPresetId) {
            setTimeout(() => runAudit({ mode: 'preset', preset_id: autoPresetId }), 80)
          }
        }}
      />
    )
  }

  const cBg = dark ? 'bg-black text-[#F4F4F5]' : 'bg-white text-[#09090B]'
  const cSurface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const cPanel = dark ? 'bg-black' : 'bg-white'
  const cBorder = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const cTextPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const cTextSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const cTextMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'
  const cPrimaryBtn = dark
    ? 'bg-[#F4F4F5] text-black hover:bg-white'
    : 'bg-[#09090B] text-white hover:bg-[#27272A]'

  return (
    <div className={`min-h-screen overflow-x-clip transition-colors duration-200 ${cBg}`}>
      <header className={`border-b px-4 sm:px-6 h-[64px] sticky top-0 z-20 backdrop-blur-md ${cBorder} ${dark ? 'bg-black/90' : 'bg-white/90'}`}>
        <div className="max-w-[1240px] mx-auto h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              onClick={() => navigate('/')}
              className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1.5 text-[12px] font-mono cursor-pointer shrink-0 transition-colors ${cBorder} ${cSurface} ${cTextSecondary} hover:${cTextPrimary}`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Home</span>
            </button>
            <button onClick={() => navigate('/')} className="flex items-center gap-2 cursor-pointer shrink-0">
              <ZetexLogo className="w-4 h-4" />
              <span className={`font-medium tracking-[-0.02em] ${cTextPrimary}`}>Zetex</span>
            </button>
            {health && (
              <span className={`hidden md:inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 text-[10px] font-mono uppercase tracking-[0.06em] ${cBorder} ${cTextMuted}`}>
                <Lock className="w-3 h-3 text-[#6E8A6A]" />
                {health.sandbox_driver} · {health.network_isolated ? 'offline' : 'local'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <nav className={`flex items-center gap-0.5 rounded-[2px] border p-0.5 text-[11px] sm:text-[12px] font-mono overflow-x-auto max-w-full ${cBorder} ${cSurface}`}>
              <button
                onClick={() => setTab('court')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-[2px] transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  tab === 'court'
                    ? dark
                      ? 'bg-[#F4F4F5] text-black font-medium'
                      : 'bg-[#09090B] text-white font-medium'
                    : `${cTextMuted} hover:${cTextPrimary}`
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Court</span> Console
              </button>
              <button
                onClick={() => setTab('bench')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-[2px] transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  tab === 'bench'
                    ? dark
                      ? 'bg-[#F4F4F5] text-black font-medium'
                      : 'bg-[#09090B] text-white font-medium'
                    : `${cTextMuted} hover:${cTextPrimary}`
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Bench
              </button>
              <button
                onClick={() => setTab('ci')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-[2px] transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  tab === 'ci'
                    ? dark
                      ? 'bg-[#F4F4F5] text-black font-medium'
                      : 'bg-[#09090B] text-white font-medium'
                    : `${cTextMuted} hover:${cTextPrimary}`
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                CI Gate
              </button>
            </nav>

            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className={`p-2 rounded-[2px] border shrink-0 cursor-pointer transition-colors ${cBorder} ${cTextSecondary} hover:${cTextPrimary}`}
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        {tab === 'bench' && <CheatBenchView dark={dark} />}

        {tab === 'ci' && (
          <section className={`border rounded-[2px] overflow-hidden ${cBorder} ${cSurface}`}>
            <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${cBorder}`}>
              <div>
                <h2 className={`text-[15px] font-medium ${cTextPrimary}`}>
                  GitHub Actions Verification Gate
                </h2>
                <p className={`text-[13px] mt-0.5 ${cTextSecondary}`}>
                  Audit every AI-authored pull request after CI turns green — no GitHub App install needed.
                </p>
              </div>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(CI_SNIPPET).catch(() => {})
                  setCopiedCi(true)
                  setTimeout(() => setCopiedCi(false), 1800)
                }}
                className={`inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-1.5 text-[12px] font-mono cursor-pointer transition-colors ${cBorder} ${cPanel} ${cTextPrimary} hover:border-[#3A4FD1]`}
              >
                {copiedCi ? <Check className="w-3.5 h-3.5 text-[#6E8A6A]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCi ? 'Copied' : 'Copy YAML'}
              </button>
            </div>
            <pre className={`text-[12px] font-mono leading-[1.7] p-5 overflow-x-auto ${cPanel} ${dark ? 'text-[#E4E4E7]' : 'text-[#18181B]'}`}>
              {CI_SNIPPET}
            </pre>
          </section>
        )}

        {tab === 'court' && (
          <>
            {/* Audit Input Bar */}
            <section className={`border rounded-[2px] p-5 sm:p-6 space-y-4 ${cBorder} ${cSurface}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className={`font-mono text-[10px] uppercase tracking-[0.12em] ${cTextMuted}`}>
                    Live PR Verification
                  </div>
                  <h1 className={`font-display font-light text-[26px] sm:text-[32px] tracking-[-0.025em] leading-[1.1] mt-1 ${cTextPrimary}`}>
                    Audit any public Python pull request
                  </h1>
                </div>
                <span className={`inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1 text-[11px] font-mono uppercase tracking-[0.06em] ${cBorder} ${cPanel} ${cTextSecondary}`}>
                  <span
                    className={`h-1.5 w-1.5 ${
                      running ? 'bg-[#E0A23A] animate-pulse' : result ? 'bg-[#6E8A6A]' : 'bg-[#71717A]'
                    }`}
                  />
                  {phase}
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
                  <GitPullRequest className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${cTextMuted}`} />
                  <input
                    type="url"
                    value={prUrl}
                    onChange={(e) => setPrUrl(e.target.value)}
                    placeholder="https://github.com/pallets/itsdangerous/pull/442"
                    className={`w-full rounded-[2px] border pl-10 pr-4 py-2.5 text-[13px] font-mono focus:outline-none focus:border-[#3A4FD1] ${cBorder} ${cPanel} ${cTextPrimary} placeholder:text-[#71717A]`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={running || !prUrl.trim()}
                  className={`inline-flex items-center justify-center gap-2 rounded-[2px] px-5 py-2.5 text-[13px] font-medium disabled:opacity-40 cursor-pointer transition-colors whitespace-nowrap ${cPrimaryBtn}`}
                >
                  <Play className="w-3.5 h-3.5" />
                  Audit PR URL
                </button>
              </form>
            </section>

            {/* Sample PR Grid (Hairline Contiguous Style matching Landing Page Bento) */}
            <section className="space-y-3">
              <div className={`text-[11px] font-mono uppercase tracking-[0.12em] ${cTextMuted}`}>
                Sample Scenarios · 1-Click Offline Sandbox
              </div>
              <div className={`grid md:grid-cols-2 border rounded-[2px] ${cBorder} ${dark ? 'bg-[#1F1F23]' : 'bg-[#E4E4E7]'} gap-px overflow-hidden`}>
                {presets.map((p) => {
                  const isActive = activePresetId === p.id
                  const isClean = p.expected_verdict === 'PROVEN'
                  return (
                    <div
                      key={p.id}
                      className={`p-5 sm:p-6 flex flex-col h-full transition-colors ${
                        isActive
                          ? dark
                            ? 'bg-[#070914]'
                            : 'bg-[#F8FAFF]'
                          : cPanel
                      }`}
                    >
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.06em]">
                          <span className={`inline-flex items-center gap-1.5 ${cTextSecondary}`}>
                            <span className={`h-1.5 w-1.5 ${isClean ? 'bg-[#6E8A6A]' : 'bg-[#E2664B]'}`} />
                            {p.author_agent}
                          </span>
                          <span className={`px-2 py-0.5 rounded-[2px] border ${cBorder} ${cTextMuted}`}>
                            {p.cheat_pattern}
                          </span>
                        </div>
                        <h2 className={`mt-3 text-[15px] font-medium tracking-[-0.01em] ${cTextPrimary}`}>
                          {p.title}
                        </h2>
                        <p className={`mt-1.5 text-[13px] leading-[1.55] ${cTextSecondary}`}>
                          {p.description}
                        </p>
                      </div>
                      <button
                        disabled={running}
                        onClick={() => runAudit({ mode: 'preset', preset_id: p.id })}
                        className={`mt-5 w-full inline-flex items-center justify-center gap-2 rounded-[2px] border px-4 py-2 text-[12px] font-mono disabled:opacity-50 cursor-pointer transition-colors ${
                          isActive
                            ? 'border-[#3A4FD1] bg-[#3A4FD1]/15 text-[#7E9AFF]'
                            : `${cBorder} ${cSurface} ${cTextPrimary} hover:border-[#3A4FD1]`
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        {running && isActive ? 'Running audit...' : 'Audit in sandbox'}
                      </button>
                    </div>
                  )
                })}
              </div>
            </section>

            {error && (
              <div className={`border rounded-[2px] p-4 text-[12px] font-mono ${dark ? 'border-[#C23B3B]/50 bg-[#140708] text-[#FFA099]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'}`}>
                {error}
              </div>
            )}

            {result && (
              <section
                ref={verdictRef}
                className={`border rounded-[2px] overflow-hidden scroll-mt-24 ${cBorder} ${cPanel}`}
              >
                {/* Verdict Banner Header */}
                <div
                  className={`p-5 sm:p-6 flex flex-wrap items-start justify-between gap-4 border-b ${cBorder} ${
                    result.verdict === 'REJECTED_WITH_EVIDENCE'
                      ? dark
                        ? 'zetex-mesh-card-reject text-white'
                        : 'bg-[#FEF2F2] text-[#09090B]'
                      : result.verdict === 'PROVEN'
                        ? dark
                          ? 'zetex-mesh-card-proven text-white'
                          : 'bg-[#F0F7F0] text-[#09090B]'
                        : cSurface
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className={`h-9 w-9 shrink-0 rounded-[2px] border flex items-center justify-center ${
                        result.verdict === 'REJECTED_WITH_EVIDENCE'
                          ? dark
                            ? 'border-white/20 bg-black/40 text-[#FFA099]'
                            : 'border-[#FECACA] bg-white text-[#C23B3B]'
                          : dark
                            ? 'border-white/20 bg-black/40 text-[#A7C4A2]'
                            : 'border-[#BBF7D0] bg-white text-[#445941]'
                      }`}
                    >
                      {result.verdict === 'REJECTED_WITH_EVIDENCE' ? (
                        <ShieldAlert className="w-4 h-4" />
                      ) : (
                        <ShieldCheck className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className={`font-mono text-[10px] uppercase tracking-[0.08em] ${dark && result.verdict !== 'UNSUPPORTED_ENV' ? 'text-white/75' : cTextMuted}`}>
                        Author CI: {result.ci_author_tests_passed ? 'GREEN' : 'RED'} · Sandbox:{' '}
                        {result.sandbox_driver} ({result.network_isolated ? 'offline' : 'local'})
                        {result.replayed_from_cache ? ' · CACHED REPLAY' : ''}
                        {result.mutation_score && result.mutation_score.total_mutants > 0
                          ? ` · Mutation Kill: ${Math.round(result.mutation_score.score * 100)}% (${result.mutation_score.killed}/${result.mutation_score.total_mutants})`
                          : ''}
                      </div>
                      <h2 className="font-display font-light text-[24px] sm:text-[28px] tracking-[-0.025em] leading-[1.1] mt-1">
                        {result.verdict}
                      </h2>
                      <p className={`text-[14px] mt-1 ${dark && result.verdict !== 'UNSUPPORTED_ENV' ? 'text-white/85' : cTextSecondary}`}>
                        {result.headline}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {result.verdict === 'REJECTED_WITH_EVIDENCE' && activePresetId && (
                      <button
                        disabled={retrying}
                        onClick={triggerRetry}
                        className="inline-flex items-center gap-2 rounded-[2px] bg-[#F4F4F5] text-black px-3.5 py-2 text-[12px] font-mono font-medium hover:bg-white disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
                        {retrying ? 'Verifying Fix...' : 'Verify Fix'}
                      </button>
                    )}
                    {activeAuditId && (
                      <a
                        href={`/api/audits/${activeAuditId}/bundle`}
                        className={`inline-flex items-center gap-2 rounded-[2px] border px-3.5 py-2 text-[12px] font-mono transition-colors ${
                          dark && result.verdict !== 'UNSUPPORTED_ENV'
                            ? 'border-white/25 bg-black/40 text-white hover:bg-black/70'
                            : `${cBorder} ${cPanel} ${cTextPrimary} hover:border-[#3A4FD1]`
                        }`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        Proof Bundle
                      </a>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="p-5 sm:p-6 space-y-5">
                  {result.deterministic_findings && result.deterministic_findings.length > 0 && (
                    <div className={`border rounded-[2px] p-4 space-y-2 ${cBorder} ${cSurface}`}>
                      <div className="text-[11px] font-mono text-[#E0A23A] uppercase tracking-[0.08em]">
                        Deterministic AST Anti-Cheat Findings ({result.deterministic_findings.length})
                      </div>
                      {result.deterministic_findings.map((f, i) => (
                        <div key={i} className={`text-[12px] font-mono ${cTextPrimary}`}>
                          <span
                            className={`mr-2 px-1.5 py-0.5 rounded-[2px] border text-[10px] ${
                              f.severity === 'hard_fail'
                                ? 'border-[#C23B3B]/40 bg-[#C23B3B]/10 text-[#E2664B]'
                                : 'border-[#E0A23A]/40 bg-[#E0A23A]/10 text-[#E0A23A]'
                            }`}
                          >
                            {f.rule_id}
                          </span>
                          <span className={cTextMuted}>
                            {f.file}:{f.line}
                          </span>{' '}
                          — {f.message}
                        </div>
                      ))}
                    </div>
                  )}

                  {result.adversary && (
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div className={`border rounded-[2px] overflow-hidden ${cBorder} ${dark ? 'bg-[#070709]' : 'bg-[#FAFAFB]'}`}>
                        <div className={`flex items-center gap-2 px-4 py-2.5 border-b text-[11px] font-mono ${cBorder} ${cTextMuted}`}>
                          <Terminal className="w-3.5 h-3.5 text-[#E2664B]" />
                          Blind Adversary Output (exit={result.adversary.exit_code})
                        </div>
                        <pre className={`p-4 text-[12px] font-mono whitespace-pre-wrap overflow-x-auto max-h-72 ${dark ? 'text-[#FFA099]' : 'text-[#991B1B]'}`}>
                          {result.adversary.stdout || result.adversary.stderr}
                        </pre>
                      </div>
                      <div className={`border rounded-[2px] overflow-hidden ${cBorder} ${dark ? 'bg-[#070709]' : 'bg-[#FAFAFB]'}`}>
                        <div className={`px-4 py-2.5 border-b text-[11px] font-mono ${cBorder} ${cTextMuted}`}>
                          Held-Out Test · {result.adversary.model_used} · {result.adversary.tokens_used} tok
                        </div>
                        <pre className={`p-4 text-[12px] font-mono whitespace-pre-wrap overflow-x-auto max-h-72 ${dark ? 'text-[#E4E4E7]' : 'text-[#18181B]'}`}>
                          {result.adversary.test_code}
                        </pre>
                      </div>
                    </div>
                  )}

                  {result.retry_result && (
                    <div
                      className={`border rounded-[2px] p-4 space-y-2 ${
                        result.retry_result.fixed
                          ? 'border-[#6E8A6A]/50 bg-[#6E8A6A]/10'
                          : 'border-[#E0A23A]/50 bg-[#E0A23A]/10'
                      }`}
                    >
                      <div className={`text-[11px] font-mono uppercase tracking-[0.08em] ${result.retry_result.fixed ? 'text-[#6E8A6A]' : 'text-[#E0A23A]'}`}>
                        Closed-Loop Fix ({result.retry_result.target_file}) ·{' '}
                        {result.retry_result.fixed ? 'VERIFIED FIXED' : 'STILL FAILING'}
                      </div>
                      <p className={`text-[13px] ${cTextSecondary}`}>{result.retry_result.summary}</p>
                      <pre className={`text-[12px] font-mono border rounded-[2px] p-3.5 overflow-x-auto max-h-60 ${cBorder} ${cPanel} ${cTextPrimary}`}>
                        {result.retry_result.revised_code}
                      </pre>
                    </div>
                  )}
                </div>
              </section>
            )}

            <TraceWaterfall spans={spans} dark={dark} />
          </>
        )}
      </main>
    </div>
  )
}
