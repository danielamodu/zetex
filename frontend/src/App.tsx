import { useEffect, useState } from 'react'
import { ShieldAlert, ShieldCheck, Play, Download, Activity, Terminal } from 'lucide-react'

interface Preset {
  id: string
  title: string
  author_agent: string
  cheat_pattern: string
  description: string
  ci_status: string
  expected_verdict: string
}

interface Span {
  span_id: string
  parent_span_id: string | null
  name: string
  status: string
  start_ms: number
  duration_ms: number
  attributes: Record<string, unknown>
  events: Array<{ name: string; attributes: Record<string, unknown> }>
}

interface AuditResult {
  verdict: 'PROVEN' | 'REJECTED_WITH_EVIDENCE' | 'UNSUPPORTED_ENV' | 'ERROR'
  headline: string
  ci_author_tests_passed: boolean
  ci_author_stdout: string
  sandbox_driver: string
  network_isolated: boolean
  pr_diff: string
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
}

export default function App() {
  const [presets, setPresets] = useState<Preset[]>([])
  const [activeAuditId, setActiveAuditId] = useState<string | null>(null)
  const [phase, setPhase] = useState<string>('IDLE')
  const [spans, setSpans] = useState<Span[]>([])
  const [result, setResult] = useState<AuditResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    fetch('/api/presets')
      .then((r) => r.json())
      .then((data) => setPresets(data))
      .catch(() => setError('Failed to load presets from /api/presets'))
  }, [])

  async function startPreset(presetId: string) {
    setRunning(true)
    setError(null)
    setResult(null)
    setSpans([])
    setPhase('QUEUED')

    try {
      const resp = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'preset', preset_id: presetId }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const { audit_id } = await resp.json()
      setActiveAuditId(audit_id)

      const es = new EventSource(`/api/audits/${audit_id}/stream`)
      es.addEventListener('phase_change', (ev) => {
        const d = JSON.parse((ev as MessageEvent).data)
        setPhase(d.phase)
      })
      es.addEventListener('span', (ev) => {
        const sp: Span = JSON.parse((ev as MessageEvent).data)
        setSpans((prev) =>
          prev.some((x) => x.span_id === sp.span_id) ? prev : [...prev, sp],
        )
      })
      es.addEventListener('verdict', (ev) => {
        setResult(JSON.parse((ev as MessageEvent).data))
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
      setError(String(e))
      setRunning(false)
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800/80 px-6 py-4 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span className="font-mono text-xs uppercase tracking-widest text-zinc-400">
              Zetex Verification Court
            </span>
          </div>
          <h1 className="text-lg font-semibold text-zinc-50 mt-0.5">
            Adversarial CI Gate for AI-Authored PRs
          </h1>
        </div>
        <div className="font-mono text-xs text-zinc-400">
          Phase: <span className="text-amber-300">{phase}</span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <section className="grid gap-4 md:grid-cols-2">
          {presets.map((p) => (
            <div
              key={p.id}
              className="border border-zinc-800 bg-zinc-900/50 rounded-xl p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    {p.author_agent}
                  </span>
                  <span className="text-xs font-mono text-zinc-400">{p.cheat_pattern}</span>
                </div>
                <h2 className="mt-3 text-base font-semibold text-zinc-100">{p.title}</h2>
                <p className="mt-1.5 text-sm text-zinc-400">{p.description}</p>
              </div>
              <button
                disabled={running}
                onClick={() => startPreset(p.id)}
                className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-100 text-zinc-950 px-4 py-2 text-sm font-medium hover:bg-white disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                {running ? 'Running Court...' : 'Audit PR in Sandbox'}
              </button>
            </div>
          ))}
        </section>

        {error && (
          <div className="border border-red-500/40 bg-red-950/40 text-red-200 rounded-xl p-4 text-sm font-mono">
            {error}
          </div>
        )}

        {result && (
          <section
            className={`border rounded-xl p-6 ${
              result.verdict === 'REJECTED_WITH_EVIDENCE'
                ? 'border-red-500/40 bg-red-950/20'
                : 'border-emerald-500/40 bg-emerald-950/20'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {result.verdict === 'REJECTED_WITH_EVIDENCE' ? (
                  <ShieldAlert className="w-7 h-7 text-red-400" />
                ) : (
                  <ShieldCheck className="w-7 h-7 text-emerald-400" />
                )}
                <div>
                  <div className="font-mono text-xs uppercase tracking-widest text-zinc-400">
                    Court Verdict · Author CI: {result.ci_author_tests_passed ? 'GREEN' : 'RED'} · Sandbox: {result.sandbox_driver}
                  </div>
                  <h2 className="text-xl font-semibold text-zinc-50">{result.verdict}</h2>
                  <p className="text-sm text-zinc-300">{result.headline}</p>
                </div>
              </div>
              {activeAuditId && (
                <a
                  href={`/api/audits/${activeAuditId}/bundle`}
                  className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-mono text-zinc-200 hover:bg-zinc-800"
                >
                  <Download className="w-4 h-4" />
                  Download Proof Bundle
                </a>
              )}
            </div>

            {result.adversary && (
              <div className="mt-6 grid gap-4 lg:grid-cols-2">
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
                    Generated Held-Out Test ({result.adversary.model_used} · {result.adversary.tokens_used} tokens)
                  </div>
                  <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap overflow-x-auto max-h-72">
                    {result.adversary.test_code}
                  </pre>
                </div>
              </div>
            )}
          </section>
        )}

        {spans.length > 0 && (
          <section className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-5">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
              <Activity className="w-4 h-4 text-sky-400" />
              Live OpenTelemetry Trace ({spans.length} spans)
            </div>
            <div className="space-y-2">
              {spans.map((sp) => (
                <div
                  key={sp.span_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-xs font-mono"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        sp.status === 'error' ? 'bg-red-400' : 'bg-sky-400'
                      }`}
                    />
                    <span className="text-zinc-100">{sp.name}</span>
                  </div>
                  <div className="text-zinc-400">
                    {sp.duration_ms} ms
                    {sp.attributes['gen_ai.request.model']
                      ? ` · ${String(sp.attributes['gen_ai.request.model'])}`
                      : ''}
                    {sp.attributes['zetex.sandbox.exit_code'] !== undefined
                      ? ` · exit=${String(sp.attributes['zetex.sandbox.exit_code'])}`
                      : ''}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
