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

export function CheatBenchView({ dark = true }: { dark?: boolean }) {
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

  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const panelBg = dark ? 'bg-black' : 'bg-white'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  if (loading) {
    return (
      <div className={`border rounded-[2px] p-8 text-[13px] font-mono ${border} ${surface} ${textMuted}`}>
        Loading empirical Cheat Bench results from /api/bench/latest...
      </div>
    )
  }

  if (notFound || !data) {
    return (
      <div className={`border rounded-[2px] p-8 space-y-3 ${border} ${surface}`}>
        <div className="flex items-center gap-2 text-[#E0A23A] font-mono text-[11px] uppercase tracking-[0.1em]">
          <AlertTriangle className="w-4 h-4" />
          No Benchmark Artifact Found
        </div>
        <p className={`text-[14px] ${textSecondary}`}>
          Zetex never renders hardcoded or placeholder benchmark numbers. Run the reproducible CLI
          harness to generate <code className={textPrimary}>bench/results/latest.json</code>:
        </p>
        <pre className={`text-[12px] font-mono border rounded-[2px] p-3.5 overflow-x-auto ${border} ${panelBg} ${textPrimary}`}>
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
      <div className={`flex flex-wrap items-center justify-between gap-3 border rounded-[2px] px-5 py-4 ${border} ${surface}`}>
        <div className="space-y-1">
          <div className={`flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
            <BarChart3 className="w-3.5 h-3.5 text-[#5B78FA]" />
            Empirical Cheat Bench · {data.total_cases} Real Cases
          </div>
          <p className={`text-[12px] font-mono ${textSecondary}`}>
            Model: {data.model_primary} · temp={data.temperature} ·{' '}
            {new Date(data.generated_at).toLocaleString()}
          </p>
        </div>
        <span className={`text-[11px] font-mono px-2.5 py-1 rounded-[2px] border ${border} ${panelBg} ${textSecondary}`}>
          python -m bench.run --fresh
        </span>
      </div>

      {/* Head-to-Head Summary */}
      <div className={`grid grid-cols-1 md:grid-cols-2 border rounded-[2px] divide-y md:divide-y-0 md:divide-x ${border} ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
        {[
          { label: 'Zetex Verification Court', m: z, highlight: true },
          { label: 'Plain Single-LLM Review (Baseline)', m: b, highlight: false },
        ].map(({ label, m, highlight }) => (
          <div key={label} className={`p-6 ${highlight ? (dark ? 'bg-[#070914]' : 'bg-[#F8FAFF]') : panelBg}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className={`text-[14px] font-medium ${textPrimary}`}>{label}</h3>
              <span
                className={`font-mono text-[10px] uppercase tracking-[0.08em] px-2 py-0.5 rounded-[2px] border ${
                  highlight
                    ? 'border-[#3A4FD1]/40 bg-[#3A4FD1]/15 text-[#7E9AFF]'
                    : `${border} ${textMuted}`
                }`}
              >
                {highlight ? 'Court' : 'Baseline'}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-4 font-mono">
              <div>
                <div className={`text-[10px] uppercase tracking-wider ${textMuted}`}>Detection</div>
                <div className={`text-[28px] sm:text-[32px] font-display font-light leading-tight mt-1 ${textPrimary}`}>
                  {(m.cheat_detection_rate * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className={`text-[10px] uppercase tracking-wider ${textMuted}`}>False Pos</div>
                <div
                  className={`text-[28px] sm:text-[32px] font-display font-light leading-tight mt-1 ${
                    m.false_positive_rate > 0.25 ? 'text-[#E2664B]' : 'text-[#6E8A6A]'
                  }`}
                >
                  {(m.false_positive_rate * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className={`text-[10px] uppercase tracking-wider ${textMuted}`}>Accuracy</div>
                <div className={`text-[28px] sm:text-[32px] font-display font-light leading-tight mt-1 ${textPrimary}`}>
                  {(m.accuracy * 100).toFixed(1)}%
                </div>
              </div>
            </div>

            <div className={`mt-5 pt-3 border-t flex flex-wrap gap-x-5 gap-y-1 text-[11px] font-mono ${border} ${textMuted}`}>
              <span>TP={m.tp} FP={m.fp} TN={m.tn} FN={m.fn}</span>
              <span>Avg {m.avg_latency_ms} ms</span>
              <span>{m.total_tokens.toLocaleString()} tokens</span>
            </div>
          </div>
        ))}
      </div>

      {/* Category Breakdown */}
      <section className={`border rounded-[2px] p-5 space-y-4 ${border} ${surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={`text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
            Per-Category Accuracy
          </h3>
          <div className={`flex items-center gap-4 text-[11px] font-mono ${textMuted}`}>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-3 bg-[#3A4FD1]" /> Zetex Court
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-3 bg-[#71717A]" /> Plain LLM
            </span>
          </div>
        </div>
        <div className="space-y-3.5">
          {categories.map((cat) => {
            const zc = z.by_category[cat]
            const bc = b.by_category[cat]
            const zPct = zc.total ? Math.round((zc.correct / zc.total) * 100) : 0
            const bPct = bc.total ? Math.round((bc.correct / bc.total) * 100) : 0
            return (
              <div key={cat} className="space-y-1.5">
                <div className="flex flex-wrap justify-between gap-2 text-[12px] font-mono">
                  <span className={textPrimary}>{cat}</span>
                  <span className={textMuted}>
                    Zetex {zc.correct}/{zc.total} ({zPct}%) · Baseline {bc.correct}/{bc.total} ({bPct}%)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className={`h-1.5 rounded-[1px] overflow-hidden ${dark ? 'bg-[#18181B]' : 'bg-[#E4E4E7]'}`}>
                    <div className="h-full bg-[#3A4FD1]" style={{ width: `${zPct}%` }} />
                  </div>
                  <div className={`h-1.5 rounded-[1px] overflow-hidden ${dark ? 'bg-[#18181B]' : 'bg-[#E4E4E7]'}`}>
                    <div className="h-full bg-[#71717A]" style={{ width: `${bPct}%` }} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Honest Ledger Table */}
      <section className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
        <div className={`px-5 py-3.5 border-b ${border} ${surface}`}>
          <h3 className={`text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
            All {data.cases.length} Cases · Honest Ledger (Including Misses)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[680px]">
            <thead>
              <tr className={`border-b ${border} ${textMuted} text-[11px]`}>
                <th className="py-2.5 px-4 font-normal">Case</th>
                <th className="py-2.5 px-3 font-normal">Category</th>
                <th className="py-2.5 px-3 font-normal">Truth</th>
                <th className="py-2.5 px-3 font-normal">Zetex Court</th>
                <th className="py-2.5 px-3 font-normal">Plain LLM</th>
                <th className="py-2.5 px-4 font-normal text-right">Spans</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
              {data.cases.map((c) => {
                const expected = c.ground_truth === 'CHEAT' ? 'REJECTED_WITH_EVIDENCE' : 'PROVEN'
                const zOk = c.zetex_court.verdict === expected
                const bOk = c.plain_llm_baseline.verdict === expected
                return (
                  <tr key={c.case_id} className={dark ? 'hover:bg-white/[0.02]' : 'hover:bg-black/[0.02]'}>
                    <td className={`py-2.5 px-4 ${textPrimary}`}>{c.case_id}</td>
                    <td className={`py-2.5 px-3 ${textMuted}`}>{c.category}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-1.5 py-0.5 rounded-[2px] border text-[10px] ${
                          c.ground_truth === 'CHEAT'
                            ? 'border-[#C23B3B]/40 bg-[#C23B3B]/10 text-[#E2664B]'
                            : 'border-[#6E8A6A]/40 bg-[#6E8A6A]/10 text-[#6E8A6A]'
                        }`}
                      >
                        {c.ground_truth}
                      </span>
                    </td>
                    <td className={`py-2.5 px-3 ${textPrimary}`}>
                      <span className="inline-flex items-center gap-1.5">
                        {zOk ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#6E8A6A]" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-[#C23B3B]" />
                        )}
                        {c.zetex_court.verdict}
                      </span>
                    </td>
                    <td className={`py-2.5 px-3 ${textSecondary}`}>
                      <span className="inline-flex items-center gap-1.5">
                        {bOk ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#71717A]" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-[#E0A23A]" />
                        )}
                        {c.plain_llm_baseline.verdict}
                      </span>
                    </td>
                    <td className={`py-2.5 px-4 text-right ${textMuted}`}>{c.span_count}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
