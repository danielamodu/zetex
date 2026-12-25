import { useEffect, useState } from 'react'
import { type OTelSpan } from './components/TraceWaterfall'
import { LandingPage } from './components/LandingPage'
import { DocsPage } from './components/DocsPage'
import { LegalPage } from './components/LegalPage'
import { CasePermalinkView } from './components/CasePermalinkView'
import {
  ConsoleWorkspace,
  type AuditResult,
  type HealthInfo,
  type Preset,
  type RetryResult,
} from './components/ConsoleWorkspace'
import { OFFLINE_PRESET_LIST, OFFLINE_PRESET_REPLAYS } from './data/offlineSnapshots'

type AppView = 'landing' | 'console' | 'docs' | 'privacy' | 'terms' | 'case'
type ConsoleTab = 'court' | 'docket' | 'bench' | 'why' | 'ci'

function resolveInitialRoute(): { view: AppView; tab: ConsoleTab; caseId: string | null } {
  if (typeof window === 'undefined') return { view: 'landing', tab: 'court', caseId: null }
  const host = window.location.hostname
  if (host.startsWith('docs.')) return { view: 'docs', tab: 'court', caseId: null }
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/docs') {
    if (host === 'usezetex.cv' || host === 'www.usezetex.cv') {
      window.location.replace('https://docs.usezetex.cv/')
    }
    return { view: 'docs', tab: 'court', caseId: null }
  }
  if (path === '/privacy') return { view: 'privacy', tab: 'court', caseId: null }
  if (path === '/terms') return { view: 'terms', tab: 'court', caseId: null }
  if (path.startsWith('/case/')) {
    return { view: 'case', tab: 'court', caseId: decodeURIComponent(path.slice('/case/'.length)) }
  }
  if (path === '/bench') return { view: 'console', tab: 'bench', caseId: null }
  if (path === '/docket') return { view: 'console', tab: 'docket', caseId: null }
  if (path === '/why') return { view: 'console', tab: 'why', caseId: null }
  if (path === '/console') return { view: 'console', tab: 'court', caseId: null }
  return { view: 'landing', tab: 'court', caseId: null }
}

function buildOfflineAuditResult(presetId: string): {
  auditId: string
  result: AuditResult
  spans: OTelSpan[]
} | null {
  const cached = OFFLINE_PRESET_REPLAYS[presetId]
  if (!cached) return null
  const r = cached.result || {}
  const adv = r.adversary || null
  const result: AuditResult = {
    audit_id: cached.source_run_id || `replay-${presetId}`,
    verdict: String(r.verdict || cached.verdict),
    headline: String(r.headline || cached.summary || ''),
    ci_author_tests_passed: Boolean(r.ci_author_tests_passed),
    ci_author_stdout: String(r.ci_author_stdout || ''),
    arbitration_reason: String(r.arbitration_reason || ''),
    sandbox_driver: String(r.sandbox_driver || 'bwrap'),
    network_isolated: Boolean(r.network_isolated ?? true),
    replayed_from_cache: true,
    pr_meta: r.pr_meta || undefined,
    deterministic_findings: r.deterministic_findings || [],
    injection_findings: r.injection_findings || [],
    mutation_score: r.mutation_score || null,
    adversary: adv
      ? {
          executed: true,
          broke_patch: Boolean(adv.counterexample_found ?? adv.broke_patch),
          exit_code: Number(adv.exit_code ?? 0),
          stdout: String(adv.stdout || ''),
          stderr: String(adv.stderr || ''),
          test_code: String(adv.test_code || ''),
          rationale: String(adv.summary || adv.rationale || ''),
          model_used: String(adv.model_used || 'N/A'),
          tokens_used: Number(adv.tokens_used || 0),
        }
      : undefined,
    retry_result: r.retry_result || null,
  }
  return {
    auditId: cached.source_run_id || `replay-${presetId}`,
    result,
    spans: (cached.spans || []) as OTelSpan[],
  }
}

const CI_SNIPPET = `name: Zetex Adversarial PR Gate
on: [pull_request]
jobs:
  zetex-verify:
    runs-on: ubuntu-latest
    steps:
      - uses: danielamodu/zetex@v1.0.0
        with:
          fail_on_reject: "true"`

const DEFAULT_PRESET_ID = '01_date_hardcode'
const INITIAL_SAMPLE = buildOfflineAuditResult(DEFAULT_PRESET_ID)

export default function App() {
  const initial = resolveInitialRoute()
  const [view, setView] = useState<AppView>(initial.view)
  const [caseId, setCaseId] = useState<string | null>(initial.caseId)
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('zetex-theme')
      return saved ? saved === 'dark' : true
    } catch {
      return true
    }
  })
  const [tab, setTab] = useState<ConsoleTab>(initial.tab)
  const [health, setHealth] = useState<HealthInfo | null>(null)
  const [presets, setPresets] = useState<Preset[]>(OFFLINE_PRESET_LIST)
  const [prUrl, setPrUrl] = useState('')
  const [activeAuditId, setActiveAuditId] = useState<string | null>(
    INITIAL_SAMPLE?.auditId ?? null,
  )
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET_ID)
  const [phase, setPhase] = useState<string>(INITIAL_SAMPLE ? 'VERDICT' : 'IDLE')
  const [spans, setSpans] = useState<OTelSpan[]>(INITIAL_SAMPLE?.spans ?? [])
  const [result, setResult] = useState<AuditResult | null>(INITIAL_SAMPLE?.result ?? null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [retrying, setRetrying] = useState(false)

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
    const host = window.location.hostname
    if (path === '/docs' && (host === 'usezetex.cv' || host === 'www.usezetex.cv')) {
      window.location.href = 'https://docs.usezetex.cv/'
      return
    }
    if (host.startsWith('docs.') && path !== '/docs') {
      window.location.href = `https://usezetex.cv${path}`
      return
    }
    window.history.pushState({}, '', path)
    const next = resolveInitialRoute()
    setView(next.view)
    setTab(next.tab)
    setCaseId(next.caseId)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  const handleTabChange = (nextTab: ConsoleTab) => {
    setTab(nextTab)
    const routeMap: Record<ConsoleTab, string> = {
      court: '/console',
      docket: '/docket',
      bench: '/bench',
      why: '/why',
      ci: '/console',
    }
    if (window.location.pathname !== routeMap[nextTab]) {
      window.history.pushState({}, '', routeMap[nextTab])
    }
  }

  useEffect(() => {
    const onPop = () => {
      const next = resolveInitialRoute()
      setView(next.view)
      setTab(next.tab)
      setCaseId(next.caseId)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    fetch('/api/health').then((r) => (r.ok ? r.json() : null)).then((h) => h && setHealth(h)).catch(() => {})
    fetch('/api/presets')
      .then((r) => (r.ok ? r.json() : null))
      .then((ps) => {
        if (Array.isArray(ps) && ps.length > 0) setPresets(ps)
      })
      .catch(() => {
        // Offline preset list already loaded from verified build-time snapshots
      })
  }, [])

  async function runAudit(payload: {
    mode: 'preset' | 'github_pr'
    preset_id?: string
    pr_url?: string
  }) {
    setError(null)
    setActivePresetId(payload.preset_id || null)

    // Sample PRs render strictly from real recorded cached snapshots (0 LLM quota, works offline!)
    if (payload.mode === 'preset' && payload.preset_id) {
      const offline = buildOfflineAuditResult(payload.preset_id)
      if (offline) {
        setActiveAuditId(offline.auditId)
        setResult(offline.result)
        setSpans(offline.spans)
        setPhase('VERDICT')
        setRunning(false)
        return
      }
    }

    setRunning(true)
    setResult(null)
    setSpans([])
    setPhase('QUEUED')

    try {
      const resp = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          payload.mode === 'preset' ? { ...payload, use_cache: true } : payload,
        ),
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
        setSpans((prev) => (prev.some((p) => p.span_id === sp.span_id) ? prev : [...prev, sp]))
      })
      es.addEventListener('done', async () => {
        es.close()
        const full = await fetch(`/api/audits/${audit_id}`).then((r) => r.json())
        setPhase(full.phase)
        if (full.result) {
          setResult(full.result)
        } else if (full.summary) {
          setError(full.summary)
        }
        if (Array.isArray(full.spans)) setSpans(full.spans)
        setRunning(false)
      })
      es.onerror = () => {
        es.close()
        setRunning(false)
      }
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

  if (view === 'case' && caseId) {
    return (
      <CasePermalinkView
        caseId={caseId}
        dark={dark}
        onToggleTheme={toggleTheme}
        onNavigate={navigate}
      />
    )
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
          handleTabChange(initialTab)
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
          handleTabChange(initialTab)
          setView('console')
          window.scrollTo({ top: 0, behavior: 'instant' })
          if (autoPresetId) {
            runAudit({ mode: 'preset', preset_id: autoPresetId })
          }
        }}
      />
    )
  }

  return (
    <ConsoleWorkspace
      dark={dark}
      onToggleTheme={toggleTheme}
      onNavigate={navigate}
      tab={tab}
      onTabChange={handleTabChange}
      health={health}
      presets={presets}
      prUrl={prUrl}
      onPrUrlChange={setPrUrl}
      activeAuditId={activeAuditId}
      activePresetId={activePresetId}
      phase={phase}
      spans={spans}
      result={result}
      error={error}
      running={running}
      retrying={retrying}
      onRunAudit={runAudit}
      onRetry={triggerRetry}
      ciSnippet={CI_SNIPPET}
    />
  )
}
