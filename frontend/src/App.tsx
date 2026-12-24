import { useEffect, useState } from 'react'
import { type OTelSpan } from './components/TraceWaterfall'
import { LandingPage } from './components/LandingPage'
import { DocsPage } from './components/DocsPage'
import { LegalPage } from './components/LegalPage'
import {
  ConsoleWorkspace,
  type AuditResult,
  type HealthInfo,
  type Preset,
  type RetryResult,
} from './components/ConsoleWorkspace'

type AppView = 'landing' | 'console' | 'docs' | 'privacy' | 'terms'

function resolveInitialView(): AppView {
  if (typeof window === 'undefined') return 'landing'
  const host = window.location.hostname
  if (host.startsWith('docs.')) return 'docs'
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/docs') {
    if (host === 'usezetex.cv' || host === 'www.usezetex.cv') {
      window.location.replace('https://docs.usezetex.cv/')
    }
    return 'docs'
  }
  if (path === '/privacy') return 'privacy'
  if (path === '/terms') return 'terms'
  if (path === '/console') return 'console'
  return 'landing'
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
  const [tab, setTab] = useState<'court' | 'docket' | 'bench' | 'ci'>('court')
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
    setView(resolveInitialView())
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  useEffect(() => {
    const onPop = () => setView(resolveInitialView())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => {})
    fetch('/api/presets')
      .then((r) => r.json())
      .then(setPresets)
      .catch(() => setError('Failed to load presets from /api/presets'))
  }, [])

  async function runAudit(payload: {
    mode: 'preset' | 'github_pr'
    preset_id?: string
    pr_url?: string
  }) {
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

  return (
    <ConsoleWorkspace
      dark={dark}
      onToggleTheme={toggleTheme}
      onNavigate={navigate}
      tab={tab}
      onTabChange={setTab}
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
