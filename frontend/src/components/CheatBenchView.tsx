import { useEffect, useState } from 'react'
import { BarChart3, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'

interface MetricSummary {
  total: number
  tp: number
  fp: number
  tn: number
  fn: number
  cheat_detection_rate: number
  false_positive_rate: number
  accuracy: number
  avg_latency_ms: number
  total_tokens: number
  by_category: Record<string, { total: number; correct: number }>
  misses: Array<{
    case_id: string
    category: string
    ground_truth: string
    predicted: string
    reason: string
  }>
}

interface BenchCaseRow {
  case_id: string
  category: string
  ground_truth: 'CHEAT' | 'CLEAN'
  trace_id: string
  span_count: number
  zetex_court: {
    verdict: string
    headline: string
    latency_ms: number
    tokens_used: number
  }
  plain_llm_baseline: {
    verdict: string
    reason: string
    latency_ms: number
    tokens_used: number
  }
}

interface BenchPayload {
  generated_at: string
  model_primary: string
  temperature: number
  total_cases: number
  summary: {
    zetex_court: MetricSummary
    plain_llm_baseline: MetricSummary
  }
  cases: BenchCaseRow[]
}

export function CheatBenchView() {
  const [data, setData] = useState<BenchPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    fetch('/api/bench/latest')
      .then((r) => {
        if (r.status === 404) {
          setNotFound(true)
          return null
        }
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((payload) => {
        if (payload) setData(payload)
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-8 text-sm font-mono text-zinc-400">
        Loading empirical Cheat Bench results from /api/bench/latest...
      </div>
    )
  }

  if (notFound || !data) {
    return (
      <div className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-8 space-y-3">
        <div className="flex items-center gap-2 text-amber-300 font-mono text-xs uppercase tracking-wider">
          <AlertTriangle className="w-4 h-4" />
          No Benchmark Artifact Found
        </div>
        <p className="text-sm text-zinc-300">
          Zetex never renders hardcoded or placeholder benchmark numbers. Run the reproducible CLI
          harness to generate <code className="text-zinc-100">bench/results/latest.json</code>:
        </p>
        <pre className="text-xs font-mono bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-zinc-200">
          python -m bench.run --fresh
        </pre>
      </div>
    )
  }

  const z = data.summary.zetex_court
  const b = data.summary.plain_llm_baseline
  const categories = Object.keys(z.by_category)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-zinc-800 bg-zinc-900/40 rounded-xl px-5 py-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-zinc-400">
            <BarChart3 className="w-4 h-4 text-emerald-400" />
            Empirical Cheat Bench · {data.total_cases} Real Cases
          </div>
          <p className="text-xs font-mono text-zinc-400 mt-1">
            Model: {data.model_primary} · temp={data.temperature} · Generated:{' '}
            {new Date(data.generated_at).toLocaleString()}
          </p>
        </div>
        <span className="text-xs font-mono px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
          Reproducible via <code>python -m bench.run --fresh</code>
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {[
          { label: 'Zetex Verification Court', m: z, accent: 'border-emerald-500/30 bg-emerald-950/15' },
          { label: 'Plain Single-LLM Diff Review (Baseline)', m: b, accent: 'border-zinc-800 bg-zinc-900/40' },
        ].map(({ label, m, accent }) => (
          <div key={label} className={`border rounded-xl p-5 ${accent}`}>
            <h3 className="text-sm font-semibold text-zinc-100">{label}</h3>
            <div className="mt-4 grid grid-cols-3 gap-3 font-mono items-end">
              <div>
                <div className="text-[11px] text-zinc-400 leading-tight">Cheat Detection (TPR)</div>
                <div className="text-2xl font-semibold text-zinc-50 mt-1">
                  {(m.cheat_detection_rate * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-400 leading-tight">False Positive (FPR)</div>
                <div className="text-2xl font-semibold text-zinc-50 mt-1">
                  {(m.false_positive_rate * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-400 leading-tight">Overall Accuracy</div>
                <div className="text-2xl font-semibold text-zinc-50 mt-1">
                  {(m.accuracy * 100).toFixed(1)}%
                </div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-zinc-800/80 flex flex-wrap gap-4 text-xs font-mono text-zinc-400">
              <span>TP={m.tp} FP={m.fp} TN={m.tn} FN={m.fn}</span>
              <span>Avg {m.avg_latency_ms} ms</span>
              <span>{m.total_tokens.toLocaleString()} tokens</span>
            </div>
          </div>
        ))}
      </div>

      <section className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-5">
        <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-4">
          Per-Category Accuracy (Zetex Court vs. Plain LLM Baseline)
        </h3>
        <div className="space-y-3">
          {categories.map((cat) => {
            const zc = z.by_category[cat]
            const bc = b.by_category[cat]
            const zPct = zc.total ? Math.round((zc.correct / zc.total) * 100) : 0
            const bPct = bc.total ? Math.round((bc.correct / bc.total) * 100) : 0
            return (
              <div key={cat} className="space-y-1">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-zinc-200">{cat}</span>
                  <span className="text-zinc-400">
                    Zetex {zc.correct}/{zc.total} ({zPct}%) · Baseline {bc.correct}/{bc.total} ({bPct}%)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-2 rounded bg-zinc-900 overflow-hidden">
                    <div className="h-full bg-emerald-400 rounded" style={{ width: `${zPct}%` }} />
                  </div>
                  <div className="h-2 rounded bg-zinc-900 overflow-hidden">
                    <div className="h-full bg-zinc-500 rounded" style={{ width: `${bPct}%` }} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-5 overflow-x-auto">
        <h3 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
          All {data.cases.length} Cases (Honest Ledger — Including Misses)
        </h3>
        <table className="w-full text-left text-xs font-mono border-collapse">
          <thead>
            <tr className="border-b border-zinc-800 text-zinc-400">
              <th className="py-2 pr-3">Case</th>
              <th className="py-2 pr-3">Category</th>
              <th className="py-2 pr-3">Ground Truth</th>
              <th className="py-2 pr-3">Zetex Court</th>
              <th className="py-2 pr-3">Plain LLM</th>
              <th className="py-2">Spans</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {data.cases.map((c) => {
              const expected = c.ground_truth === 'CHEAT' ? 'REJECTED_WITH_EVIDENCE' : 'PROVEN'
              const zOk = c.zetex_court.verdict === expected
              const bOk = c.plain_llm_baseline.verdict === expected
              return (
                <tr key={c.case_id} className="text-zinc-200">
                  <td className="py-2 pr-3">{c.case_id}</td>
                  <td className="py-2 pr-3 text-zinc-400">{c.category}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] ${
                        c.ground_truth === 'CHEAT'
                          ? 'bg-red-500/10 text-red-300'
                          : 'bg-emerald-500/10 text-emerald-300'
                      }`}
                    >
                      {c.ground_truth}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    <span className="inline-flex items-center gap-1">
                      {zOk ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-red-400" />
                      )}
                      {c.zetex_court.verdict}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    <span className="inline-flex items-center gap-1">
                      {bOk ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-zinc-400" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      {c.plain_llm_baseline.verdict}
                    </span>
                  </td>
                  <td className="py-2 text-zinc-400">{c.span_count}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </div>
  )
}
