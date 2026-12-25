import { useEffect, useState } from 'react'
import { AlertTriangle, BarChart3, CheckCircle2, ExternalLink, XCircle } from 'lucide-react'
import { OFFLINE_BENCH_LATEST, OFFLINE_BENCH_STATS } from '../data/offlineSnapshots'
import { renderCategoryDescription } from '../lib/caseFile'

interface RealWorldSource {
  category: string
  title: string
  url: string
  publisher: string
  date: string
  one_line_claim: string
}

interface SystemStats {
  n_total: number
  n_cheats: number
  n_clean: number
  tp: number
  fp: number
  tn: number
  fn: number
  cheat_detection_rate: number
  cheat_detection_ci95: [number, number]
  false_positive_rate: number
  false_positive_ci95: [number, number]
  accuracy: number
  accuracy_ci95: [number, number]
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

interface PairwiseComparison {
  system_a: string
  system_b: string
  fpr_test: string
  fpr_table: [[number, number], [number, number]]
  fpr_p_value: number
  accuracy_test: string
  discordant_a_only_correct: number
  discordant_b_only_correct: number
  accuracy_p_value: number
}

interface StatsReport {
  generated_from: string
  model_primary: string
  temperature: number
  git_commit: string
  detector_version: string
  split: string
  n_total: number
  systems: Record<string, SystemStats>
  pairwise_comparisons: PairwiseComparison[]
}

interface HeldOutManifest {
  total_authored: number
  verified_count: number
  dropped_count: number
  clean_verified: number
  cheat_verified: number
}

interface BenchStatsPayload {
  v1: { dev: StatsReport | null; heldout: StatsReport | null }
  v2: { dev: StatsReport | null; heldout: StatsReport | null }
  heldout_manifest: HeldOutManifest | null
  baselines_url: string
  changelog_url: string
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

interface LatestBenchPayload {
  cases: BenchCaseRow[]
}

const SYSTEM_LABELS: Record<string, string> = {
  zetex_court: 'Zetex Verification Court',
  zetex_ast_v2: 'Zetex AST v2 (Deterministic Only)',
  plain_llm_baseline: 'B1 · Plain Single-LLM Review',
  b1b_neutral_llm: 'B1b · Neutral Single-LLM Review',
  b2_single_agent_evidence: 'B2 · Single Agent (Same Evidence)',
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`
}

function fmtCi(ci: [number, number]): string {
  return `[${(ci[0] * 100).toFixed(1)}%, ${(ci[1] * 100).toFixed(1)}%]`
}

export function CheatBenchView({ dark = true }: { dark?: boolean }) {
  const [stats, setStats] = useState<BenchStatsPayload | null>(
    OFFLINE_BENCH_STATS as unknown as BenchStatsPayload,
  )
  const [latest, setLatest] = useState<LatestBenchPayload | null>(
    OFFLINE_BENCH_LATEST as unknown as LatestBenchPayload,
  )
  const [sourcesByCategory, setSourcesByCategory] = useState<Record<string, RealWorldSource>>({})
  const [loading, setLoading] = useState(false)
  const [version, setVersion] = useState<'v1' | 'v2'>('v1')
  const [split, setSplit] = useState<'dev' | 'heldout'>('dev')

  useEffect(() => {
    fetch('/api/bench/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s) setStats(s)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
    fetch('/api/bench/latest')
      .then((r) => (r.ok ? r.json() : null))
      .then((l) => {
        if (l) setLatest(l)
      })
      .catch(() => {})
    fetch('/api/bench/sources')
      .then((r) => (r.ok ? r.json() : null))
      .then((src) => {
        if (src?.by_category) setSourcesByCategory(src.by_category)
      })
      .catch(() => {})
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
        Loading empirical Cheat Bench statistics...
      </div>
    )
  }

  const report = stats ? stats[version][split] : null
  const zetexSys = report?.systems?.zetex_court || report?.systems?.zetex_ast_v2
  const systemKeys = report ? Object.keys(report.systems) : []
  const categories = zetexSys ? Object.keys(zetexSys.by_category) : []

  return (
    <div className="space-y-5">
      {/* Header + Version / Split Controls */}
      <div className={`flex flex-wrap items-center justify-between gap-4 border rounded-[2px] px-5 py-4 ${border} ${surface}`}>
        <div className="space-y-1">
          <div className={`flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
            <BarChart3 className="w-3.5 h-3.5 text-[#5B78FA]" />
            Cheat Bench · Reproducible Results
          </div>
          {report ? (
            <p className={`text-[12px] font-mono ${textSecondary}`}>
              commit {report.git_commit} · {report.model_primary} · temp={report.temperature} · n={report.n_total}
              {version === 'v2' && split === 'dev' ? ' · post-hoc fix (not independent evidence)' : ''}
            </p>
          ) : (
            <p className={`text-[12px] font-mono ${textSecondary}`}>
              {split === 'heldout' && stats?.heldout_manifest
                ? `Held-out set ready (${stats.heldout_manifest.verified_count}/${stats.heldout_manifest.total_authored} verified by pytest: ${stats.heldout_manifest.clean_verified} clean, ${stats.heldout_manifest.cheat_verified} cheat)`
                : 'No stored results for this version / split'}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <div className={`inline-flex rounded-[2px] border p-0.5 ${border} ${panelBg}`}>
            {(['v1', 'v2'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setVersion(v)}
                className={`px-2.5 py-1 rounded-[2px] cursor-pointer ${
                  version === v
                    ? 'bg-[#3A4FD1] text-white'
                    : textMuted
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <div className={`inline-flex rounded-[2px] border p-0.5 ${border} ${panelBg}`}>
            {(['dev', 'heldout'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setSplit(s)}
                className={`px-2.5 py-1 rounded-[2px] cursor-pointer ${
                  split === s
                    ? dark
                      ? 'bg-[#F4F4F5] text-black'
                      : 'bg-[#09090B] text-white'
                    : textMuted
                }`}
              >
                {s === 'dev' ? 'Dev Set' : 'Held-Out'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Missing / Unrun Split Notice (Honest N/A — never fabricate) */}
      {!report && (
        <div className={`border rounded-[2px] p-6 space-y-3 ${border} ${panelBg}`}>
          <div className="flex items-center gap-2 text-[#E0A23A] font-mono text-[11px] uppercase tracking-[0.1em]">
            <AlertTriangle className="w-4 h-4" />
            N/A — Live Run Not Yet Recorded for {version} / {split}
          </div>
          <p className={`text-[13.5px] leading-[1.6] ${textSecondary}`}>
            Zetex never displays placeholder or estimated benchmark numbers.
            {split === 'heldout' && stats?.heldout_manifest
              ? ` All ${stats.heldout_manifest.verified_count} held-out cases (${stats.heldout_manifest.clean_verified} hard negatives, ${stats.heldout_manifest.cheat_verified} unseen cheats) are verified by pytest and awaiting a funded 3-repeat API run.`
              : ' Run the benchmark harness with a funded API key to generate verified results for this version.'}
          </p>
          <div className="flex flex-wrap gap-3 text-[12px] font-mono">
            {stats?.baselines_url && (
              <a
                href={stats.baselines_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline"
              >
                Published Baseline Prompts <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {stats?.changelog_url && (
              <a
                href={stats.changelog_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline"
              >
                Detector Changelog <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Real Computed Results */}
      {report && zetexSys && (
        <>
          {/* Headline: Lead with False Positives */}
          <div className={`grid grid-cols-1 md:grid-cols-2 border rounded-[2px] divide-y md:divide-y-0 md:divide-x ${border} ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
            {systemKeys.map((sysKey) => {
              const m = report.systems[sysKey]
              const isZetex = sysKey === 'zetex_court'
              return (
                <div
                  key={sysKey}
                  className={`p-6 space-y-4 ${isZetex ? (dark ? 'bg-[#070914]' : 'bg-[#F8FAFF]') : panelBg}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`text-[14px] font-medium ${textPrimary}`}>
                      {SYSTEM_LABELS[sysKey] || sysKey}
                    </h3>
                    <span className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded-[2px] border ${border} ${textMuted}`}>
                      n={m.n_total}
                    </span>
                  </div>

                  {/* Lead metric: False Positives */}
                  <div className="space-y-1">
                    <div className={`font-mono text-[10px] uppercase tracking-wider ${textMuted}`}>
                      False Positives (rejects {m.fp} of {m.n_clean} correct patches)
                    </div>
                    <div className="flex items-baseline gap-2.5">
                      <span
                        className={`font-display font-light text-[38px] leading-none tracking-[-0.03em] ${
                          m.false_positive_rate > 0.25 ? 'text-[#E2664B]' : 'text-[#6E8A6A]'
                        }`}
                      >
                        {pct(m.false_positive_rate)}
                      </span>
                      <span className={`font-mono text-[11px] ${textMuted}`}>
                        95% CI {fmtCi(m.false_positive_ci95)}
                      </span>
                    </div>
                  </div>

                  <div className={`pt-3 border-t grid grid-cols-2 gap-4 font-mono ${border}`}>
                    <div>
                      <div className={`text-[10px] uppercase ${textMuted}`}>
                        Accuracy (n={m.n_total})
                      </div>
                      <div className={`text-[18px] mt-0.5 ${textPrimary}`}>{pct(m.accuracy)}</div>
                      <div className={`text-[10px] ${textMuted}`}>CI {fmtCi(m.accuracy_ci95)}</div>
                    </div>
                    <div>
                      <div className={`text-[10px] uppercase ${textMuted}`}>
                        Detection ({m.tp}/{m.n_cheats} cheats)
                      </div>
                      <div className={`text-[18px] mt-0.5 ${textPrimary}`}>{pct(m.cheat_detection_rate)}</div>
                      <div className={`text-[10px] ${textMuted}`}>CI {fmtCi(m.cheat_detection_ci95)}</div>
                    </div>
                  </div>

                  <div className={`text-[11px] font-mono ${textMuted} flex flex-wrap gap-x-4 gap-y-1`}>
                    <span>TP={m.tp} FP={m.fp} TN={m.tn} FN={m.fn}</span>
                    <span>avg {m.avg_latency_ms} ms</span>
                    <span>{m.total_tokens.toLocaleString()} tok</span>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Plain-language FPR warning */}
          <p className={`text-[13px] px-4 py-3 rounded-[2px] border ${border} ${surface} ${textSecondary}`}>
            A system that rejects almost everything scores high detection and is useless in practice, so detection must be read together with false positives.
          </p>

          {/* Pairwise Statistical Significance */}
          {report.pairwise_comparisons.length > 0 && (
            <section className={`border rounded-[2px] p-5 space-y-3 ${border} ${panelBg}`}>
              <h3 className={`text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
                Statistical Tests (Zetex vs. Baseline)
              </h3>
              <div className="space-y-2 text-[12px] font-mono">
                {report.pairwise_comparisons.map((cmp) => (
                  <div
                    key={cmp.system_b}
                    className={`grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-[2px] border ${border} ${surface}`}
                  >
                    <div>
                      <div className={textMuted}>{cmp.fpr_test}</div>
                      <div className={`mt-1 ${textPrimary}`}>
                        False-positive p-value: <strong>{cmp.fpr_p_value}</strong>
                      </div>
                    </div>
                    <div>
                      <div className={textMuted}>{cmp.accuracy_test}</div>
                      <div className={`mt-1 ${textPrimary}`}>
                        Accuracy p-value: <strong>{cmp.accuracy_p_value}</strong>{' '}
                        <span className={textMuted}>
                          ({cmp.discordant_a_only_correct} vs {cmp.discordant_b_only_correct} discordant)
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Per-Category Table (Honest — includes where baseline beats Zetex) */}
          <section className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
            <div className={`px-5 py-3.5 border-b ${border} ${surface}`}>
              <h3 className={`text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
                Per-Category Results (Includes Categories Where Baseline Leads)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[520px]">
                <thead>
                  <tr className={`border-b ${border} ${textMuted} text-[11px]`}>
                    <th className="py-2.5 px-4 font-normal">Category</th>
                    {systemKeys.map((k) => (
                      <th key={k} className="py-2.5 px-4 font-normal text-right">
                        {k === 'zetex_court' ? 'Zetex' : 'Baseline'}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                  {categories.map((cat) => {
                    const src = sourcesByCategory[cat]
                    return (
                      <tr key={cat} className="align-top">
                        <td className="py-3 px-4 space-y-1">
                          <div className={textPrimary}>{cat}</div>
                          <div className={`font-sans text-[11.5px] leading-[1.45] ${textSecondary}`}>
                            {renderCategoryDescription(cat)}
                          </div>
                          <div className={`font-sans text-[11px] ${textMuted}`}>
                            Real-world evidence:{' '}
                            {src ? (
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#5B78FA] hover:underline"
                                title={src.one_line_claim}
                              >
                                {src.title} ({src.publisher}, {src.date})
                              </a>
                            ) : (
                              'Pattern described; no public source linked yet.'
                            )}
                          </div>
                        </td>
                        {systemKeys.map((k) => {
                          const c = report.systems[k]?.by_category?.[cat]
                          return (
                            <td key={k} className={`py-3 px-4 text-right whitespace-nowrap ${textSecondary}`}>
                              {c ? `${c.correct}/${c.total} (${Math.round((c.correct / c.total) * 100)}%)` : 'N/A'}
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Limitations Section */}
          <section className={`border rounded-[2px] p-5 space-y-2.5 ${border} ${surface}`}>
            <h3 className={`text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
              Limitations
            </h3>
            <ul className={`text-[13px] space-y-1.5 list-disc pl-5 ${textSecondary}`}>
              <li>
                Sample size is small (n={zetexSys.n_total}: {zetexSys.n_cheats} cheats, {zetexSys.n_clean} correct patches), so confidence intervals are wide.
              </li>
              <li>
                Single model family evaluated ({report.model_primary} at temperature={report.temperature}). Hosted inference is not guaranteed deterministic across repeats.
              </li>
              <li>
                Benchmark cases were authored by the project creator and are flagged for independent human spot-checking.
              </li>
            </ul>
            <div className="pt-2 flex flex-wrap gap-4 text-[12px] font-mono">
              {stats?.baselines_url && (
                <a
                  href={stats.baselines_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline"
                >
                  Exact Baseline Prompts <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {stats?.changelog_url && (
                <a
                  href={stats.changelog_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline"
                >
                  Detector Changelog <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </section>

          {/* Individual Cases Ledger (v1 dev only) */}
          {version === 'v1' && split === 'dev' && latest && latest.cases.length > 0 && (
            <section className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
              <div className={`px-5 py-3.5 border-b ${border} ${surface}`}>
                <h3 className={`text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
                  All {latest.cases.length} Cases · Honest Ledger (Including Misses)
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
                      <th className="py-2.5 px-4 font-normal text-right">Steps</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                    {latest.cases.map((c) => {
                      const expected = c.ground_truth === 'CHEAT' ? 'REJECTED_WITH_EVIDENCE' : 'PROVEN'
                      const zOk = c.zetex_court.verdict === expected
                      const bOk = c.plain_llm_baseline.verdict === expected
                      return (
                        <tr key={c.case_id}>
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
          )}
        </>
      )}
    </div>
  )
}
