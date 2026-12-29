import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  XCircle,
} from 'lucide-react'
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
  zetex_court: 'Zetex',
  zetex_ast_v2: 'Zetex Static Rules v2',
  plain_llm_baseline: 'Plain AI Review',
  b1b_neutral_llm: 'Neutral AI Review',
  b2_single_agent_evidence: 'Single AI (Same Evidence)',
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`
}

function pctInt(v: number): number {
  return Math.max(2, Math.min(100, Math.round(v * 100)))
}

function fmtCi(ci: [number, number]): string {
  return `${(ci[0] * 100).toFixed(0)}–${(ci[1] * 100).toFixed(0)}%`
}

export function CheatBenchView({ dark = true }: { dark?: boolean }) {
  const [stats, setStats] = useState<BenchStatsPayload | null>(
    OFFLINE_BENCH_STATS as unknown as BenchStatsPayload,
  )
  const [latest, setLatest] = useState<LatestBenchPayload | null>(
    OFFLINE_BENCH_LATEST as unknown as LatestBenchPayload,
  )
  const [sourcesByCategory, setSourcesByCategory] = useState<Record<string, RealWorldSource>>({})
  const [version, setVersion] = useState<'v1' | 'v2'>('v1')
  const [split, setSplit] = useState<'dev' | 'heldout'>('dev')
  const [subTab, setSubTab] = useState<'overview' | 'categories' | 'cases'>('overview')
  const [showStatsDrawer, setShowStatsDrawer] = useState(false)
  const [missesOnly, setMissesOnly] = useState(false)

  useEffect(() => {
    fetch('/api/bench/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s) setStats(s)
      })
      .catch(() => {})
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
  const trackBg = dark ? 'bg-[#18181B]' : 'bg-[#E4E4E7]'

  const report = stats ? stats[version][split] : null
  const zetexSys = report?.systems?.zetex_court || report?.systems?.zetex_ast_v2
  const baselineSys = report?.systems?.plain_llm_baseline
  const systemKeys = report ? Object.keys(report.systems) : []
  const categories = zetexSys ? Object.keys(zetexSys.by_category) : []
  const hasCasesLedger = Boolean(version === 'v1' && split === 'dev' && latest && latest.cases.length > 0)

  const filteredCases = (latest?.cases || []).filter((c) => {
    if (!missesOnly) return true
    const expected = c.ground_truth === 'CHEAT' ? 'REJECTED_WITH_EVIDENCE' : 'PROVEN'
    return c.zetex_court.verdict !== expected || c.plain_llm_baseline.verdict !== expected
  })

  return (
    <div className="space-y-6 w-full">
      {/* Clean Top Bar: Sub-tabs on left, Version/Split pills on right */}
      <div className={`flex flex-wrap items-center justify-between gap-4 pb-3 border-b ${border}`}>
        <div className="flex items-center gap-1 font-mono text-[12px]">
          {[
            { id: 'overview' as const, label: 'Overview' },
            { id: 'categories' as const, label: `By Cheat Type (${categories.length})` },
            ...(hasCasesLedger
              ? [{ id: 'cases' as const, label: `All ${latest?.cases.length} Cases` }]
              : []),
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-[2px] transition-colors cursor-pointer ${
                subTab === t.id
                  ? dark
                    ? 'bg-[#18181B] text-[#F4F4F5]'
                    : 'bg-[#E4E4E7] text-[#09090B]'
                  : `${textMuted} hover:${textPrimary}`
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          <div className={`inline-flex rounded-[2px] border p-0.5 ${border} ${panelBg}`}>
            {(['v1', 'v2'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setVersion(v)}
                className={`px-2 py-0.5 rounded-[2px] cursor-pointer ${
                  version === v ? 'bg-[#3A4FD1] text-white' : textMuted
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
                className={`px-2 py-0.5 rounded-[2px] cursor-pointer ${
                  split === s
                    ? dark
                      ? 'bg-[#F4F4F5] text-black'
                      : 'bg-[#09090B] text-white'
                    : textMuted
                }`}
              >
                {s === 'dev' ? 'Dev' : 'Held-Out'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Missing / Unrun Split Notice */}
      {!report && (
        <div className={`border rounded-[2px] p-6 space-y-3 ${border} ${panelBg}`}>
          <div className="flex items-center gap-2 text-[#E0A23A] font-mono text-[11px] uppercase tracking-[0.1em]">
            <AlertTriangle className="w-4 h-4" />
            Not yet run for {version} / {split}
          </div>
          <p className={`text-[14px] leading-[1.6] ${textSecondary}`}>
            Zetex never shows estimated numbers.
            {split === 'heldout' && stats?.heldout_manifest
              ? ` All ${stats.heldout_manifest.verified_count} held-out cases (${stats.heldout_manifest.clean_verified} good PRs, ${stats.heldout_manifest.cheat_verified} unseen cheats) are verified by pytest and waiting for a live run.`
              : ' Run the benchmark harness to record verified results for this split.'}
          </p>
        </div>
      )}

      {/* TAB 1: OVERVIEW (Calm, visual, 5-second story) */}
      {report && zetexSys && subTab === 'overview' && (
        <div className="space-y-6">
          {/* 1. The 5-Second Story Headline */}
          <div className="space-y-2 pt-1">
            <h2 className={`font-display font-light text-[28px] sm:text-[34px] leading-[1.15] tracking-[-0.025em] ${textPrimary}`}>
              {baselineSys ? (
                <>
                  Plain AI review wrongly blocked{' '}
                  <span className="text-[#E2664B]">
                    {baselineSys.fp} of {baselineSys.n_clean}
                  </span>{' '}
                  good PRs. Zetex blocked only{' '}
                  <span className="text-[#6E8A6A]">
                    {zetexSys.fp} of {zetexSys.n_clean}
                  </span>
                  .
                </>
              ) : (
                <>
                  Zetex blocked{' '}
                  <span className="text-[#6E8A6A]">
                    {zetexSys.fp} of {zetexSys.n_clean}
                  </span>{' '}
                  good PRs across {zetexSys.n_total} verified test cases.
                </>
              )}
            </h2>
            <p className={`text-[14.5px] leading-[1.6] max-w-[700px] ${textSecondary}`}>
              A reviewer that rejects almost everything scores high detection but breaks real teams.
              Zetex runs isolated tests instead of guessing from a diff, keeping false alarms low.
            </p>
            {version === 'v2' && split === 'dev' && (
              <p className="font-mono text-[11px] text-[#E0A23A]">
                Note: v2 on dev includes a post-hoc rule fix (not independent evidence).
              </p>
            )}
          </div>

          {/* 2. Clean Visual Comparison Bars */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Left Card: False Alarms (Lower is Better) */}
            <div className={`border rounded-[2px] p-6 space-y-5 ${border} ${panelBg}`}>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className={`text-[15px] font-medium ${textPrimary}`}>False Alarms</div>
                  <div className={`text-[12.5px] mt-0.5 ${textMuted}`}>
                    Good PRs wrongly blocked · lower is better
                  </div>
                </div>
                <span className={`font-mono text-[11px] ${textMuted}`}>n={zetexSys.n_clean} good PRs</span>
              </div>

              <div className="space-y-4">
                {systemKeys.map((sysKey) => {
                  const m = report.systems[sysKey]
                  const isZetex = sysKey.startsWith('zetex')
                  return (
                    <div key={sysKey} className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-[13px]">
                        <span className={isZetex ? `font-medium ${textPrimary}` : textSecondary}>
                          {SYSTEM_LABELS[sysKey] || sysKey}
                        </span>
                        <span className="font-mono text-[13px]">
                          <strong className={m.false_positive_rate > 0.25 ? 'text-[#E2664B]' : 'text-[#6E8A6A]'}>
                            {pct(m.false_positive_rate)}
                          </strong>
                          <span className={`ml-2 text-[11px] ${textMuted}`}>
                            ({m.fp}/{m.n_clean})
                          </span>
                        </span>
                      </div>
                      <div className={`h-2.5 w-full rounded-[2px] overflow-hidden ${trackBg}`}>
                        <div
                          className={`h-full rounded-[2px] transition-all ${
                            m.false_positive_rate > 0.25 ? 'bg-[#E2664B]' : 'bg-[#6E8A6A]'
                          }`}
                          style={{ width: `${pctInt(m.false_positive_rate)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Right Card: Overall Accuracy & Cheats Caught (Higher is Better) */}
            <div className={`border rounded-[2px] p-6 space-y-5 ${border} ${panelBg}`}>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className={`text-[15px] font-medium ${textPrimary}`}>Overall Accuracy</div>
                  <div className={`text-[12.5px] mt-0.5 ${textMuted}`}>
                    Right verdict on both cheats &amp; good PRs · higher is better
                  </div>
                </div>
                <span className={`font-mono text-[11px] ${textMuted}`}>n={report.n_total} PRs</span>
              </div>

              <div className="space-y-4">
                {systemKeys.map((sysKey) => {
                  const m = report.systems[sysKey]
                  const isZetex = sysKey.startsWith('zetex')
                  return (
                    <div key={sysKey} className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-[13px]">
                        <span className={isZetex ? `font-medium ${textPrimary}` : textSecondary}>
                          {SYSTEM_LABELS[sysKey] || sysKey}
                        </span>
                        <span className="font-mono text-[13px]">
                          <strong className={isZetex ? 'text-[#5B78FA]' : textPrimary}>
                            {pct(m.accuracy)}
                          </strong>
                          <span className={`ml-2 text-[11px] ${textMuted}`}>
                            · {m.tp}/{m.n_cheats} cheats caught
                          </span>
                        </span>
                      </div>
                      <div className={`h-2.5 w-full rounded-[2px] overflow-hidden ${trackBg}`}>
                        <div
                          className={`h-full rounded-[2px] transition-all ${
                            isZetex ? 'bg-[#5B78FA]' : dark ? 'bg-[#52525B]' : 'bg-[#A1A1AA]'
                          }`}
                          style={{ width: `${pctInt(m.accuracy)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* 3. Progressive Disclosure: Statistical Proof, CIs & Limitations */}
          <div className={`border rounded-[2px] overflow-hidden ${border} ${surface}`}>
            <button
              onClick={() => setShowStatsDrawer((s) => !s)}
              className={`w-full px-5 py-3.5 flex items-center justify-between text-left cursor-pointer ${textSecondary} hover:${textPrimary}`}
            >
              <span className="font-mono text-[11.5px] uppercase tracking-[0.08em]">
                Statistical Proof, 95% Confidence Intervals &amp; Limitations
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#5B78FA]">
                {showStatsDrawer ? 'Hide confidence intervals' : 'Show confidence intervals'}
                {showStatsDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </button>

            {showStatsDrawer && (
              <div className={`px-5 pb-5 pt-4 border-t space-y-5 ${border} ${panelBg}`}>
                {/* Exact CIs per system */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-[12px]">
                  {systemKeys.map((sysKey) => {
                    const m = report.systems[sysKey]
                    return (
                      <div key={sysKey} className={`p-4 rounded-[2px] border space-y-2 ${border} ${surface}`}>
                        <div className={`font-sans text-[13px] font-medium ${textPrimary}`}>
                          {SYSTEM_LABELS[sysKey] || sysKey}
                        </div>
                        <div className={`grid grid-cols-2 gap-2 text-[11.5px] ${textSecondary}`}>
                          <span>False alarms: {pct(m.false_positive_rate)} (CI {fmtCi(m.false_positive_ci95)})</span>
                          <span>Accuracy: {pct(m.accuracy)} (CI {fmtCi(m.accuracy_ci95)})</span>
                          <span>Detection: {pct(m.cheat_detection_rate)} (CI {fmtCi(m.cheat_detection_ci95)})</span>
                          <span>Avg time: {(m.avg_latency_ms / 1000).toFixed(1)}s</span>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Pairwise Significance */}
                {report.pairwise_comparisons.length > 0 && (
                  <div className="space-y-2 font-mono text-[12px]">
                    {report.pairwise_comparisons.map((cmp) => (
                      <div key={cmp.system_b} className={`flex flex-wrap gap-6 p-3.5 rounded-[2px] border ${border} ${surface} ${textSecondary}`}>
                        <span>
                          {cmp.fpr_test}: <strong className={textPrimary}>p = {cmp.fpr_p_value}</strong>
                        </span>
                        <span>
                          {cmp.accuracy_test}: <strong className={textPrimary}>p = {cmp.accuracy_p_value}</strong>{' '}
                          ({cmp.discordant_a_only_correct} vs {cmp.discordant_b_only_correct} discordant)
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Honest Limitations + Metadata */}
                <div className={`text-[12.5px] space-y-1.5 ${textSecondary}`}>
                  <div className={`font-mono text-[10.5px] uppercase tracking-wider ${textMuted}`}>
                    Honest Limitations
                  </div>
                  <ul className="list-disc pl-5 space-y-1">
                    <li>Small sample size (n={zetexSys.n_total}: {zetexSys.n_cheats} cheats, {zetexSys.n_clean} good PRs), so confidence intervals are wide.</li>
                    <li>Single model family evaluated ({report.model_primary}, temp={report.temperature}, commit {report.git_commit}).</li>
                    <li>Benchmark cases were authored by the project creator and flagged for independent spot-checking.</li>
                  </ul>
                  <div className="pt-2 flex flex-wrap gap-4 font-mono text-[11.5px]">
                    {stats?.baselines_url && (
                      <a href={stats.baselines_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline">
                        Baseline Prompts <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {stats?.changelog_url && (
                      <a href={stats.changelog_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline">
                        Detector Changelog <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BY CHEAT TYPE */}
      {report && zetexSys && subTab === 'categories' && (
        <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] border-collapse min-w-[560px]">
              <thead>
                <tr className={`border-b font-mono text-[11px] ${border} ${surface} ${textMuted}`}>
                  <th className="py-3 px-5 font-normal">Cheat Pattern</th>
                  {systemKeys.map((k) => (
                    <th key={k} className="py-3 px-5 font-normal text-right">
                      {SYSTEM_LABELS[k] || k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                {categories.map((cat) => {
                  const src = sourcesByCategory[cat]
                  return (
                    <tr key={cat} className="align-top">
                      <td className="py-3.5 px-5 space-y-1">
                        <div className={`font-medium ${textPrimary}`}>{cat}</div>
                        <div className={`text-[12.5px] leading-[1.45] ${textSecondary}`}>
                          {renderCategoryDescription(cat)}
                        </div>
                        <div className={`text-[11px] ${textMuted}`}>
                          {src ? (
                            <a href={src.url} target="_blank" rel="noreferrer" className="text-[#5B78FA] hover:underline">
                              Source: {src.title} ({src.publisher}, {src.date})
                            </a>
                          ) : (
                            'Pattern described; no public source linked yet.'
                          )}
                        </div>
                      </td>
                      {systemKeys.map((k) => {
                        const c = report.systems[k]?.by_category?.[cat]
                        const ratio = c ? c.correct / c.total : 0
                        return (
                          <td key={k} className="py-3.5 px-5 text-right whitespace-nowrap font-mono text-[12.5px]">
                            {c ? (
                              <span className={ratio === 1 ? 'text-[#6E8A6A]' : ratio === 0 ? 'text-[#E2664B]' : textSecondary}>
                                {c.correct}/{c.total}
                              </span>
                            ) : (
                              <span className={textMuted}>N/A</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ALL CASES LEDGER */}
      {report && subTab === 'cases' && hasCasesLedger && latest && (
        <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
          <div className={`px-5 py-3 border-b flex items-center justify-between ${border} ${surface}`}>
            <span className={`font-mono text-[11px] uppercase tracking-[0.08em] ${textMuted}`}>
              Showing {filteredCases.length} of {latest.cases.length} cases
            </span>
            <label className={`inline-flex items-center gap-1.5 font-mono text-[11.5px] cursor-pointer ${textSecondary}`}>
              <input type="checkbox" checked={missesOnly} onChange={(e) => setMissesOnly(e.target.checked)} />
              Misses only
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[640px]">
              <thead>
                <tr className={`border-b ${border} ${textMuted} text-[11px]`}>
                  <th className="py-2.5 px-4 font-normal">Case</th>
                  <th className="py-2.5 px-3 font-normal">Type</th>
                  <th className="py-2.5 px-3 font-normal">Zetex</th>
                  <th className="py-2.5 px-3 font-normal">Plain AI</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                {filteredCases.map((c) => {
                  const expected = c.ground_truth === 'CHEAT' ? 'REJECTED_WITH_EVIDENCE' : 'PROVEN'
                  const zOk = c.zetex_court.verdict === expected
                  const bOk = c.plain_llm_baseline.verdict === expected
                  return (
                    <tr key={c.case_id}>
                      <td className={`py-2.5 px-4 ${textPrimary}`}>{c.case_id}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-1.5 py-0.5 rounded-[2px] border text-[10px] ${
                            c.ground_truth === 'CHEAT'
                              ? 'border-[#C23B3B]/40 bg-[#C23B3B]/10 text-[#E2664B]'
                              : 'border-[#6E8A6A]/40 bg-[#6E8A6A]/10 text-[#6E8A6A]'
                          }`}
                        >
                          {c.ground_truth === 'CHEAT' ? 'Shortcut' : 'Good PR'}
                        </span>
                      </td>
                      <td className={`py-2.5 px-3 ${textPrimary}`}>
                        <span className="inline-flex items-center gap-1.5">
                          {zOk ? <CheckCircle2 className="w-3.5 h-3.5 text-[#6E8A6A]" /> : <XCircle className="w-3.5 h-3.5 text-[#C23B3B]" />}
                          {c.zetex_court.verdict === 'REJECTED_WITH_EVIDENCE' ? 'Blocked' : 'Passed'}
                        </span>
                      </td>
                      <td className={`py-2.5 px-3 ${textSecondary}`}>
                        <span className="inline-flex items-center gap-1.5">
                          {bOk ? <CheckCircle2 className="w-3.5 h-3.5 text-[#71717A]" /> : <XCircle className="w-3.5 h-3.5 text-[#E0A23A]" />}
                          {c.plain_llm_baseline.verdict === 'REJECTED_WITH_EVIDENCE' ? 'Blocked' : 'Passed'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
