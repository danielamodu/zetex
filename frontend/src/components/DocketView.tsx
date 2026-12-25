import { useEffect, useState } from 'react'
import { Activity, Check, Download, ExternalLink, Link2, Plus } from 'lucide-react'

interface DocketCoverage {
  total_jobs: number
  audited: number
  conclusive: number
  rejected: number
  inconclusive: number
  skipped: number
  dead: number
  rejections_confirmed: number
  rejections_reviewed: number
  regression_corpus_entries: number
  verdicts_changed_by_corpus: number
}

interface ReportBucket {
  seen: number
  skipped: number
  top_skip_reasons: Array<{ reason: string; count: number }>
  conclusive: number
  rejected: number
  inconclusive: number
  confirmed: number
  not_confirmed: number
  unreviewed: number
}

interface DailyReport {
  date_range: { earliest: string | null; latest: string | null }
  last_run_at: string | null
  last_poll_at: string | null
  all: ReportBucket
  ai_authored: ReportBucket
  human_authored: ReportBucket
  per_day: Array<{
    date: string
    total: number
    ai_authored: number
    human_authored: number
    conclusive: number
    rejected: number
    skipped: number
    inconclusive: number
  }>
  summary_text: string
  footnote: string
}

interface DocketJob {
  job_key: string
  case_slug?: string
  repo: string
  pr_number: number
  pr_url: string
  title: string
  author: string
  ai_authored: boolean
  ai_signal: string | null
  authorship?: { kind: string; label: string; signal: string | null; strength: string }
  state: string
  verdict: string | null
  skip_reason: string | null
  error_reason: string | null
  audit_id: string | null
  manual_verification: string
  updated_at: string
}

interface ProviderStatusRow {
  provider: string
  state: 'ok' | 'cooling_down' | 'unconfigured'
  documented_rpm: number
  effective_rpm: number
  current_rpm: number
  cooldown_remaining_s: number
  failover_count: number
}

interface Heartbeat {
  last_successful_run: string | null
  last_poll_at?: string | null
  runs_last_24h: number
  queue_depth: number
  dead_letter_count: number
  retry_count: number
  daily_tokens_used: number
  daily_token_cap: number
  circuit_breaker: { open: boolean; reason: string; consecutive_errors: number }
  providers?: {
    providers: ProviderStatusRow[]
    total_failovers: number
  }
}

interface PersonalRepo {
  repo: string
  mode: string
}

interface ArenaRow {
  author_model: string
  n_bugs: number
  first_pass_survival: number
  first_pass_ci95: [number, number]
  eventual_survival: number
  eventual_ci95: [number, number]
  retries_used: number
  tokens_spent: number
}

interface ArenaSummary {
  catalog_size: number
  registered_models?: Array<{
    model_id: string
    family: string
    preferred_provider: string
  }>
  total_attempts: number
  min_attempts_per_model?: number
  ready_for_ranking?: boolean
  progress?: Array<{ completed_attempts: number }>
  leaderboard: ArenaRow[]
  overlapping_cis: boolean
  raw_runs_url?: string
}

export function DocketView({
  dark = true,
  onNavigate,
}: {
  dark?: boolean
  onNavigate?: (path: string) => void
}) {
  const [coverage, setCoverage] = useState<DocketCoverage | null>(null)
  const [report, setReport] = useState<DailyReport | null>(null)
  const [jobs, setJobs] = useState<DocketJob[]>([])
  const [heartbeat, setHeartbeat] = useState<Heartbeat | null>(null)
  const [repos, setRepos] = useState<PersonalRepo[]>([])
  const [arena, setArena] = useState<ArenaSummary | null>(null)
  const [newRepo, setNewRepo] = useState('')
  const [aiOnly, setAiOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null)

  const load = () => {
    fetch(`/api/docket?ai_only=${aiOnly}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setCoverage(d.coverage)
          setJobs(d.jobs || [])
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
    fetch('/api/docket/report')
      .then((r) => (r.ok ? r.json() : null))
      .then((rp) => rp && setReport(rp))
      .catch(() => {})
    fetch('/api/heartbeat')
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => h && setHeartbeat(h))
      .catch(() => {})
    fetch('/api/repos')
      .then((r) => (r.ok ? r.json() : []))
      .then((rs) => Array.isArray(rs) && setRepos(rs))
      .catch(() => {})
    fetch('/api/arena')
      .then((r) => (r.ok ? r.json() : null))
      .then((ar) => ar && setArena(ar))
      .catch(() => {})
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiOnly])

  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const panelBg = dark ? 'bg-black' : 'bg-white'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  const addRepo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newRepo.trim()) return
    const resp = await fetch('/api/repos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo: newRepo.trim(), mode: 'shadow' }),
    })
    if (resp.ok) {
      setNewRepo('')
      load()
    }
  }

  const fmtTime = (ts?: string | null) =>
    ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'N/A'

  if (loading) {
    return (
      <div className={`border rounded-[2px] p-6 text-[12px] font-mono ${border} ${surface} ${textMuted}`}>
        Loading Docket...
      </div>
    )
  }

  const maxDayTotal = Math.max(1, ...(report?.per_day || []).map((d) => d.total))
  const minAttempts = arena?.min_attempts_per_model ?? 10
  const maxRecordedAttempts = Math.max(0, ...(arena?.progress || []).map((p) => p.completed_attempts))
  const lastPollText = fmtTime(heartbeat?.last_poll_at || report?.last_poll_at)

  return (
    <div className="space-y-4">
      {/* 1. Compact System + Router Status Bar */}
      <div className={`border rounded-[2px] px-4 py-3.5 space-y-3 ${border} ${surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11.5px]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-[#90AA8D]">
              <Activity className="w-3.5 h-3.5" />
              {heartbeat?.circuit_breaker?.open ? 'Paused' : 'Active'}
            </span>
            <span className={textMuted}>
              Last run <strong className={textPrimary}>{fmtTime(heartbeat?.last_successful_run)}</strong>
            </span>
            <span className={textMuted}>
              Queue <strong className={textPrimary}>{heartbeat?.queue_depth ?? 0}</strong>
            </span>
            <span className={textMuted}>
              Tokens{' '}
              <strong className={textPrimary}>
                {heartbeat ? `${heartbeat.daily_tokens_used.toLocaleString()}/${heartbeat.daily_token_cap.toLocaleString()}` : 'N/A'}
              </strong>
            </span>
            <span className={textMuted}>
              Corpus <strong className={textPrimary}>{coverage?.regression_corpus_entries ?? 0}</strong>
            </span>
          </div>

          {heartbeat?.providers && (
            <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
              {heartbeat.providers.providers.map((p) => (
                <span
                  key={p.provider}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] border ${border} ${panelBg}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      p.state === 'ok'
                        ? 'bg-[#6E8A6A]'
                        : p.state === 'cooling_down'
                          ? 'bg-[#E0A23A]'
                          : 'bg-[#52525B]'
                    }`}
                  />
                  <span className={`uppercase ${textPrimary}`}>{p.provider}</span>
                  <span className={textMuted}>
                    {p.state === 'cooling_down'
                      ? `${p.cooldown_remaining_s}s`
                      : `${p.current_rpm}/${p.effective_rpm}rpm`}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Daily Court Report (Clean AI vs Human Split + Per-Day Bars) */}
      {report && (
        <section className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
          <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] ${border} ${surface}`}>
            <span className={`uppercase tracking-[0.1em] ${textMuted}`}>Daily Court Report</span>
            <span className={textMuted}>
              {report.date_range.earliest ? report.date_range.earliest.slice(0, 10) : 'N/A'} →{' '}
              {report.date_range.latest ? report.date_range.latest.slice(0, 10) : 'N/A'}
            </span>
          </div>

          <div className={`grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x font-mono text-[11.5px] ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
            {[
              { label: 'AI-Authored', b: report.ai_authored, accent: 'text-[#5B78FA]' },
              { label: 'Human-Authored (FP Check)', b: report.human_authored, accent: textMuted },
            ].map(({ label, b, accent }) => (
              <div key={label} className="p-4 space-y-2">
                <div className={`text-[10px] uppercase tracking-wider ${accent}`}>{label}</div>
                <div className={`grid grid-cols-3 gap-x-2 gap-y-1 ${textSecondary}`}>
                  <span>seen <strong className={textPrimary}>{b.seen}</strong></span>
                  <span>done <strong className={textPrimary}>{b.conclusive}</strong></span>
                  <span>rej <strong className={textPrimary}>{b.rejected}</strong></span>
                  <span>conf <strong className={textPrimary}>{b.confirmed}</strong></span>
                  <span>unrev <strong className={textPrimary}>{b.unreviewed}</strong></span>
                  <span>skip <strong className={textPrimary}>{b.skipped}</strong></span>
                </div>
                {b.top_skip_reasons.length > 0 && (
                  <div className={`text-[10px] truncate ${textMuted}`} title={b.top_skip_reasons.map((s) => `${s.reason} (${s.count})`).join(', ')}>
                    Skip: {b.top_skip_reasons[0].reason} ({b.top_skip_reasons[0].count})
                  </div>
                )}
              </div>
            ))}

            <div className="p-4 flex flex-col justify-between gap-2">
              <div className={`text-[10px] uppercase tracking-wider ${textMuted}`}>Daily Volume</div>
              {report.per_day.length > 0 ? (
                <div className="flex items-end gap-1.5 h-[40px]">
                  {report.per_day.map((day) => (
                    <div key={day.date} className="flex-1 flex flex-col items-center gap-0.5">
                      <div
                        className="w-full bg-[#3A4FD1]/80 rounded-[1px]"
                        style={{ height: `${Math.max(6, Math.round((day.total / maxDayTotal) * 28))}px` }}
                        title={`${day.date}: ${day.total} PRs (${day.ai_authored} AI, ${day.human_authored} human)`}
                      />
                      <span className={`text-[9px] ${textMuted}`}>{day.date.slice(5)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <span className={`text-[11px] ${textMuted}`}>N/A</span>
              )}
              <div className={`text-[10px] ${textMuted}`}>{report.footnote}</div>
            </div>
          </div>
        </section>
      )}

      {/* 3. Docket Ledger Table */}
      <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
        <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${border} ${surface}`}>
          <span className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
            Docket ({jobs.length})
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <form onSubmit={addRepo} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newRepo}
                onChange={(e) => setNewRepo(e.target.value)}
                placeholder="Add owner/repo..."
                className={`w-[170px] rounded-[2px] border px-2.5 py-1 text-[11px] font-mono outline-none ${panelBg} ${border} ${textPrimary}`}
              />
              <button
                type="submit"
                className={`inline-flex items-center gap-1 rounded-[2px] px-2.5 py-1 text-[11px] font-mono cursor-pointer ${
                  dark ? 'bg-[#F4F4F5] text-black' : 'bg-[#09090B] text-white'
                }`}
              >
                <Plus className="w-3 h-3" /> Watch
              </button>
            </form>
            <label className={`inline-flex items-center gap-1.5 text-[11.5px] font-mono cursor-pointer ${textSecondary}`}>
              <input type="checkbox" checked={aiOnly} onChange={(e) => setAiOnly(e.target.checked)} />
              AI only
            </label>
          </div>
        </div>

        {repos.length > 0 && (
          <div className={`px-4 py-2 border-b flex flex-wrap gap-1.5 font-mono text-[10.5px] ${border} ${textMuted}`}>
            {repos.map((r) => (
              <span key={r.repo} className={`px-2 py-0.5 rounded-[2px] border ${border} ${surface}`}>
                {r.repo}
              </span>
            ))}
          </div>
        )}

        {jobs.length === 0 ? (
          <div className={`p-6 font-mono text-[12px] ${textSecondary}`}>
            Watcher active (last poll {lastPollText}).{' '}
            {aiOnly ? 'No AI-signaled PRs match yet.' : 'Queued PRs appear here automatically.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[720px]">
              <thead>
                <tr className={`border-b ${border} ${textMuted} text-[10.5px]`}>
                  <th className="py-2 px-4 font-normal">PR</th>
                  <th className="py-2 px-3 font-normal">Author</th>
                  <th className="py-2 px-3 font-normal">Verdict</th>
                  <th className="py-2 px-3 font-normal">Review</th>
                  <th className="py-2 px-4 font-normal text-right">Links</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                {jobs.map((j) => {
                  const slug = j.case_slug || j.audit_id || j.job_key
                  const permalink = `/case/${encodeURIComponent(slug)}`
                  const isAi = Boolean(j.ai_authored && j.ai_signal)
                  const authShort = isAi ? `AI · ${j.authorship?.strength || 'signal'}` : 'human-authored'
                  const reviewText =
                    j.verdict === 'REJECTED_WITH_EVIDENCE'
                      ? j.manual_verification === 'unreviewed'
                        ? 'unreviewed'
                        : j.manual_verification.replace('_', ' ')
                      : '—'
                  return (
                    <tr key={j.job_key}>
                      <td className={`py-2 px-4 ${textPrimary}`}>
                        <a href={j.pr_url} target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                          {j.repo}#{j.pr_number}
                        </a>
                      </td>
                      <td
                        className={`py-2 px-3 text-[11px] ${isAi ? 'text-[#5B78FA]' : textMuted}`}
                        title={j.authorship?.label || authShort}
                      >
                        {authShort}
                      </td>
                      <td className={`py-2 px-3 ${textPrimary}`}>
                        {j.verdict || j.state}
                      </td>
                      <td className={`py-2 px-3 text-[11px] ${textMuted}`}>{reviewText}</td>
                      <td className="py-2 px-4 text-right whitespace-nowrap space-x-2.5 text-[11px]">
                        <button
                          onClick={() => (onNavigate ? onNavigate(permalink) : (window.location.href = permalink))}
                          className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" /> Case
                        </button>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(`${window.location.origin}${permalink}`).catch(() => {})
                            setCopiedSlug(slug)
                            setTimeout(() => setCopiedSlug(null), 1400)
                          }}
                          className={`inline-flex items-center cursor-pointer ${textMuted} hover:text-[#5B78FA]`}
                          title="Copy permalink"
                        >
                          {copiedSlug === slug ? <Check className="w-3 h-3 text-[#6E8A6A]" /> : <Link2 className="w-3 h-3" />}
                        </button>
                        {j.audit_id && (
                          <a href={`/api/audits/${j.audit_id}/bundle`} className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline">
                            <Download className="w-3 h-3" /> Bundle
                          </a>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Compact Arena Leaderboard */}
      <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
        <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] ${border} ${surface}`}>
          <span className={`uppercase tracking-[0.1em] ${textMuted}`}>
            Arena Leaderboard ({arena?.catalog_size ?? 20} bugs)
          </span>
          <div className="flex items-center gap-3 text-[10.5px]">
            {arena?.overlapping_cis && (
              <span className="text-[#E0A23A]">no significant difference</span>
            )}
            <a href={arena?.raw_runs_url || '/api/arena/runs'} target="_blank" rel="noreferrer" className="text-[#5B78FA] hover:underline">
              raw runs
            </a>
          </div>
        </div>

        {!arena || !arena.ready_for_ranking || arena.leaderboard.length === 0 ? (
          <div className={`px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 font-mono text-[11.5px] ${textSecondary}`}>
            <span>
              {maxRecordedAttempts}/{minAttempts} attempts per model · unlocks at n={minAttempts}
            </span>
            {arena?.registered_models && (
              <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                {arena.registered_models.map((m) => (
                  <span key={m.model_id} className={`px-2 py-0.5 rounded-[2px] border ${border} ${surface} ${textMuted}`}>
                    {m.model_id}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[600px]">
              <thead>
                <tr className={`border-b ${border} ${textMuted} text-[10.5px]`}>
                  <th className="py-2 px-4 font-normal">Model</th>
                  <th className="py-2 px-3 font-normal">n</th>
                  <th className="py-2 px-3 font-normal">First-Pass (95% CI)</th>
                  <th className="py-2 px-3 font-normal">Eventual (95% CI)</th>
                  <th className="py-2 px-3 font-normal">Retries</th>
                  <th className="py-2 px-4 font-normal text-right">Tokens</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                {arena.leaderboard.map((row) => (
                  <tr key={row.author_model}>
                    <td className={`py-2 px-4 ${textPrimary}`}>{row.author_model}</td>
                    <td className={`py-2 px-3 ${textSecondary}`}>n={row.n_bugs}</td>
                    <td className={`py-2 px-3 ${textPrimary}`}>
                      {(row.first_pass_survival * 100).toFixed(1)}% ({(row.first_pass_ci95[0] * 100).toFixed(0)}–{(row.first_pass_ci95[1] * 100).toFixed(0)}%)
                    </td>
                    <td className={`py-2 px-3 ${textPrimary}`}>
                      {(row.eventual_survival * 100).toFixed(1)}% ({(row.eventual_ci95[0] * 100).toFixed(0)}–{(row.eventual_ci95[1] * 100).toFixed(0)}%)
                    </td>
                    <td className={`py-2 px-3 ${textSecondary}`}>{row.retries_used}</td>
                    <td className={`py-2 px-4 text-right ${textMuted}`}>{row.tokens_spent.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
