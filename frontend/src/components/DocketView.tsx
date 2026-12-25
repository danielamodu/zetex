import { useEffect, useState } from 'react'
import { Activity, Check, Download, ExternalLink, Link2, Plus, ShieldCheck } from 'lucide-react'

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
  configured: boolean
  default_model: string
  documented_rpm: number
  effective_rpm: number
  current_rpm: number
  cooldown_remaining_s: number
  cooldown_reason: string
  failover_count: number
  requests_ok: number
  requests_429: number
  requests_5xx: number
}

interface ProviderRouterStatus {
  providers: ProviderStatusRow[]
  total_failovers: number
  priority_lanes: Record<string, string[]>
}

interface Heartbeat {
  deployed_at: string | null
  last_successful_run: string | null
  last_poll_at?: string | null
  runs_last_24h: number
  queue_depth: number
  running_jobs: number
  dead_letter_count: number
  retry_count: number
  daily_tokens_used: number
  daily_token_cap: number
  circuit_breaker: { open: boolean; reason: string; consecutive_errors: number }
  providers?: ProviderRouterStatus
}

interface PersonalRepo {
  repo: string
  default_branch: string
  mode: string
}

interface ArenaRow {
  author_model: string
  n_bugs: number
  completed_attempts?: number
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
    role: string
  }>
  total_attempts: number
  min_attempts_per_model?: number
  ready_for_ranking?: boolean
  progress?: Array<{
    author_model: string
    completed_attempts: number
    required_attempts: number
    n_bugs: number
  }>
  leaderboard: ArenaRow[]
  overlapping_cis: boolean
  ranking_note: string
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
      .then((rp) => {
        if (rp) setReport(rp)
      })
      .catch(() => {})
    fetch('/api/heartbeat')
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        if (h) setHeartbeat(h)
      })
      .catch(() => {})
    fetch('/api/repos')
      .then((r) => (r.ok ? r.json() : []))
      .then((rs) => {
        if (Array.isArray(rs)) setRepos(rs)
      })
      .catch(() => {})
    fetch('/api/arena')
      .then((r) => (r.ok ? r.json() : null))
      .then((ar) => {
        if (ar) setArena(ar)
      })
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

  const fmtTs = (ts?: string | null) => (ts ? new Date(ts).toLocaleString() : 'N/A')
  const lastPollText = fmtTs(heartbeat?.last_poll_at || report?.last_poll_at)
  const watcherStatusLine = `Watcher ${heartbeat?.circuit_breaker?.open ? 'paused (breaker open)' : 'active'}, last poll ${lastPollText}`

  if (loading) {
    return (
      <div className={`border rounded-[2px] p-8 text-[13px] font-mono ${border} ${surface} ${textMuted}`}>
        Loading autonomous Docket &amp; heartbeat...
      </div>
    )
  }

  const maxDayTotal = Math.max(1, ...(report?.per_day || []).map((d) => d.total))
  const minAttempts = arena?.min_attempts_per_model ?? 10
  const maxRecordedAttempts = Math.max(0, ...(arena?.progress || []).map((p) => p.completed_attempts))

  return (
    <div className="space-y-5">
      {/* 1. Heartbeat Status Strip */}
      <div className={`border rounded-[2px] p-5 space-y-4 ${border} ${surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
            <Activity className="w-3.5 h-3.5 text-[#6E8A6A]" />
            Autonomous Worker Heartbeat
          </div>
          <span
            className={`font-mono text-[10.5px] px-2 py-0.5 rounded-[2px] border ${
              heartbeat?.circuit_breaker?.open
                ? 'border-[#C23B3B]/45 bg-[#C23B3B]/15 text-[#FFA099]'
                : 'border-[#6E8A6A]/45 bg-[#6E8A6A]/15 text-[#90AA8D]'
            }`}
          >
            Breaker: {heartbeat?.circuit_breaker?.open ? 'PAUSED' : 'CLOSED'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono">
          <div>
            <div className={`text-[10px] uppercase ${textMuted}`}>Last Success</div>
            <div className={`text-[12px] mt-1 ${textPrimary}`}>{fmtTs(heartbeat?.last_successful_run)}</div>
          </div>
          <div>
            <div className={`text-[10px] uppercase ${textMuted}`}>Runs (24h) / Queue</div>
            <div className={`text-[14px] mt-1 ${textPrimary}`}>
              {heartbeat ? `${heartbeat.runs_last_24h} / ${heartbeat.queue_depth} queued` : 'N/A'}
            </div>
          </div>
          <div>
            <div className={`text-[10px] uppercase ${textMuted}`}>Retries / Dead</div>
            <div className={`text-[14px] mt-1 ${textPrimary}`}>
              {heartbeat ? `${heartbeat.retry_count} / ${heartbeat.dead_letter_count}` : 'N/A'}
            </div>
          </div>
          <div>
            <div className={`text-[10px] uppercase ${textMuted}`}>Daily Tokens</div>
            <div className={`text-[14px] mt-1 ${textPrimary}`}>
              {heartbeat
                ? `${heartbeat.daily_tokens_used.toLocaleString()} / ${heartbeat.daily_token_cap.toLocaleString()}`
                : 'N/A'}
            </div>
          </div>
        </div>

        {/* Multi-Provider LLM Router Status (Computed Strictly From Records) */}
        {heartbeat?.providers && (
          <div className={`pt-4 border-t space-y-2.5 ${border}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
              <span className={`uppercase tracking-[0.1em] ${textMuted}`}>
                Multi-Provider Router (90% RPM Limiter · Failovers: {heartbeat.providers.total_failovers})
              </span>
              <span className={textMuted}>
                interactive: {(heartbeat.providers.priority_lanes?.interactive || []).join(' → ')} · docket:{' '}
                {(heartbeat.providers.priority_lanes?.docket || []).join(' → ')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-[11.5px]">
              {heartbeat.providers.providers.map((p) => (
                <div key={p.provider} className={`rounded-[2px] border p-3 space-y-1 ${border} ${panelBg}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`uppercase font-medium ${textPrimary}`}>{p.provider}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-[2px] border ${
                        p.state === 'ok'
                          ? 'border-[#6E8A6A]/45 bg-[#6E8A6A]/15 text-[#90AA8D]'
                          : p.state === 'cooling_down'
                            ? 'border-[#E0A23A]/45 bg-[#E0A23A]/15 text-[#E0A23A]'
                            : `${border} ${textMuted}`
                      }`}
                    >
                      {p.state === 'cooling_down' ? `cooling down (${p.cooldown_remaining_s}s)` : p.state}
                    </span>
                  </div>
                  <div className={`text-[10.5px] ${textSecondary}`}>
                    RPM: {p.current_rpm}/{p.effective_rpm} (doc {p.documented_rpm}) · failovers: {p.failover_count}
                  </div>
                  <div className={`text-[10px] ${textMuted}`}>
                    ok={p.requests_ok} · 429={p.requests_429} · 5xx={p.requests_5xx}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Daily Court Report (Computed strictly from stored records, split AI vs Human) */}
      {report && (
        <section className={`border rounded-[2px] p-5 space-y-4 ${border} ${panelBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
              Daily Court Report
            </div>
            <div className={`font-mono text-[10.5px] ${textMuted}`}>
              Range: {report.date_range.earliest ? report.date_range.earliest.slice(0, 10) : 'N/A'} →{' '}
              {report.date_range.latest ? report.date_range.latest.slice(0, 10) : 'N/A'} · Last run:{' '}
              {fmtTs(report.last_run_at)}
            </div>
          </div>

          <p className={`text-[13.5px] leading-[1.55] ${textPrimary}`}>{report.summary_text}</p>

          <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-[12px]`}>
            {[
              { title: 'AI-Authored PRs (Explicit Signals Only)', bucket: report.ai_authored },
              { title: 'Human-Authored PRs (False-Positive Check)', bucket: report.human_authored },
            ].map(({ title, bucket }) => (
              <div key={title} className={`rounded-[2px] border p-4 space-y-2 ${border} ${surface}`}>
                <div className={`text-[10.5px] uppercase tracking-wider ${textMuted}`}>{title}</div>
                <div className={`grid grid-cols-3 gap-2 pt-1 ${textPrimary}`}>
                  <div>seen: <strong>{bucket.seen}</strong></div>
                  <div>conclusive: <strong>{bucket.conclusive}</strong></div>
                  <div>rejected: <strong>{bucket.rejected}</strong></div>
                  <div>confirmed: <strong>{bucket.confirmed}</strong></div>
                  <div>unreviewed: <strong>{bucket.unreviewed}</strong></div>
                  <div>skipped: <strong>{bucket.skipped}</strong></div>
                </div>
                {bucket.top_skip_reasons.length > 0 && (
                  <div className={`pt-2 border-t text-[11px] ${border} ${textSecondary}`}>
                    Top skip reasons:{' '}
                    {bucket.top_skip_reasons.map((s) => `${s.reason} (${s.count})`).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Per-Day History Bar Strip (strictly from stored runs) */}
          {report.per_day.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className={`font-mono text-[10px] uppercase tracking-wider ${textMuted}`}>
                Per-Day History (from stored records)
              </div>
              <div className="flex items-end gap-2 h-[56px]">
                {report.per_day.map((day) => (
                  <div key={day.date} className="flex-1 min-w-[44px] flex flex-col items-center gap-1">
                    <div
                      className="w-full bg-[#3A4FD1]/75 rounded-[1px]"
                      style={{ height: `${Math.max(8, Math.round((day.total / maxDayTotal) * 38))}px` }}
                      title={`${day.date}: ${day.total} total (${day.ai_authored} AI, ${day.human_authored} human, ${day.conclusive} conclusive)`}
                    />
                    <span className={`font-mono text-[9.5px] ${textMuted}`}>{day.date.slice(5)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className={`text-[11.5px] font-mono ${textMuted}`}>{report.footnote}</div>
        </section>
      )}

      {/* 3. Personal Repos & Regression Corpus */}
      <div className={`border rounded-[2px] p-5 space-y-3 ${border} ${surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
            Personal Docket Repos (Read-Only · Public · Default: Shadow Mode)
          </div>
          <span className={`font-mono text-[11px] ${textMuted}`}>
            Corpus entries: {coverage?.regression_corpus_entries ?? 'N/A'} · Changed verdicts:{' '}
            {coverage?.verdicts_changed_by_corpus ?? 'N/A'}
          </span>
        </div>
        <form onSubmit={addRepo} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newRepo}
            onChange={(e) => setNewRepo(e.target.value)}
            placeholder="owner/repo (e.g. pallets/itsdangerous)"
            className={`flex-1 rounded-[2px] border px-3 py-2 text-[12px] font-mono outline-none ${panelBg} ${border} ${textPrimary}`}
          />
          <button
            type="submit"
            className={`inline-flex items-center justify-center gap-1.5 rounded-[2px] px-4 py-2 text-[12px] font-medium cursor-pointer ${
              dark ? 'bg-[#F4F4F5] text-black' : 'bg-[#09090B] text-white'
            }`}
          >
            <Plus className="w-3.5 h-3.5" /> Add Repo
          </button>
        </form>
        {repos.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-1 font-mono text-[11px]">
            {repos.map((r) => (
              <span
                key={r.repo}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border ${border} ${panelBg} ${textSecondary}`}
              >
                <ShieldCheck className="w-3 h-3 text-[#6E8A6A]" />
                {r.repo} ({r.mode})
              </span>
            ))}
          </div>
        ) : (
          <div className={`text-[12.5px] ${textSecondary}`}>
            No repositories registered yet. Adding a public Python repo enrolls it in read-only shadow
            polling every 15 minutes so open PRs are queued without posting comments. ({watcherStatusLine}.)
          </div>
        )}
        {(coverage?.regression_corpus_entries ?? 0) === 0 && (
          <div className={`text-[12px] font-mono ${textMuted}`}>
            Regression corpus: 0 entries stored. Whenever Zetex rejects a PR with a failing test, that
            counterexample is saved here and replayed on future PRs against the same repo.
          </div>
        )}
      </div>

      {/* 4. Docket Ledger Table */}
      <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
        <div className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${border} ${surface}`}>
          <span className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
            Docket Ledger ({jobs.length} records)
          </span>
          <label className={`inline-flex items-center gap-2 text-[12px] font-mono cursor-pointer ${textSecondary}`}>
            <input type="checkbox" checked={aiOnly} onChange={(e) => setAiOnly(e.target.checked)} />
            AI-authored only
          </label>
        </div>

        {jobs.length === 0 ? (
          <div className={`p-8 space-y-2 text-[13px] ${textSecondary}`}>
            <div className={`font-mono text-[11px] uppercase ${textMuted}`}>{watcherStatusLine}</div>
            <p>
              {aiOnly
                ? 'No PRs with an explicit AI authorship signal match this filter yet. PRs appear here automatically when a watched repo opens a PR from a bot author (such as Copilot), an AI branch prefix (copilot/, claude/), or an explicit Co-Authored-By / Generated-with marker.'
                : 'No audited or queued PRs are recorded yet. Every 15 minutes the scheduled watcher polls registered repos via conditional GitHub ETags and drains 1 PR per cycle into this ledger.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[780px]">
              <thead>
                <tr className={`border-b ${border} ${textMuted} text-[11px]`}>
                  <th className="py-2.5 px-4 font-normal">PR</th>
                  <th className="py-2.5 px-3 font-normal">Authorship</th>
                  <th className="py-2.5 px-3 font-normal">State</th>
                  <th className="py-2.5 px-3 font-normal">Verdict</th>
                  <th className="py-2.5 px-3 font-normal">Review</th>
                  <th className="py-2.5 px-4 font-normal text-right">Case / Bundle</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                {jobs.map((j) => {
                  const slug = j.case_slug || j.audit_id || j.job_key
                  const permalink = `/case/${encodeURIComponent(slug)}`
                  const authLabel =
                    j.authorship?.label ||
                    (j.ai_authored && j.ai_signal ? `AI-authored (${j.ai_signal})` : 'human-authored')
                  const reviewText =
                    j.verdict === 'REJECTED_WITH_EVIDENCE'
                      ? j.manual_verification === 'unreviewed'
                        ? 'court finding, unreviewed'
                        : `court finding, ${j.manual_verification.replace('_', ' ')}`
                      : j.manual_verification
                  return (
                    <tr key={j.job_key}>
                      <td className={`py-2.5 px-4 ${textPrimary}`}>
                        <a href={j.pr_url} target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                          {j.repo}#{j.pr_number}
                        </a>
                      </td>
                      <td className={`py-2.5 px-3 text-[11px] ${j.ai_authored && j.ai_signal ? 'text-[#5B78FA]' : textMuted}`}>
                        {authLabel}
                      </td>
                      <td className={`py-2.5 px-3 ${textSecondary}`}>{j.state}</td>
                      <td className={`py-2.5 px-3 ${textPrimary}`}>{j.verdict || j.skip_reason || 'N/A'}</td>
                      <td className={`py-2.5 px-3 ${textMuted}`}>{reviewText}</td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2.5">
                        <button
                          onClick={() => {
                            if (onNavigate) onNavigate(permalink)
                            else window.location.href = permalink
                          }}
                          className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline cursor-pointer"
                          title="Open shareable case file"
                        >
                          <ExternalLink className="w-3 h-3" /> Case
                        </button>
                        <button
                          onClick={() => {
                            const full = `${window.location.origin}${permalink}`
                            navigator.clipboard.writeText(full).catch(() => {})
                            setCopiedSlug(slug)
                            setTimeout(() => setCopiedSlug(null), 1500)
                          }}
                          className={`inline-flex items-center gap-1 cursor-pointer ${textMuted} hover:text-[#5B78FA]`}
                          title="Copy permalink"
                        >
                          {copiedSlug === slug ? <Check className="w-3 h-3 text-[#6E8A6A]" /> : <Link2 className="w-3 h-3" />}
                        </button>
                        {j.audit_id ? (
                          <a
                            href={`/api/audits/${j.audit_id}/bundle`}
                            className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline"
                          >
                            <Download className="w-3 h-3" /> Bundle
                          </a>
                        ) : (
                          <span className={textMuted}>N/A</span>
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

      {/* 5. Seeded 20-Bug Arena Leaderboard (Headline with N=10 threshold & CI overlap guard) */}
      <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
        <div className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${border} ${surface}`}>
          <span className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
            Seeded Arena Leaderboard ({arena?.catalog_size ?? 20} bugs · {arena?.total_attempts ?? 0} attempts)
          </span>
          <div className="flex items-center gap-3 font-mono text-[10.5px]">
            {arena?.overlapping_cis && (
              <span className="px-2 py-0.5 rounded-[2px] border border-[#E0A23A]/45 bg-[#E0A23A]/10 text-[#E0A23A]">
                no significant difference
              </span>
            )}
            <a
              href={arena?.raw_runs_url || '/api/arena/runs'}
              target="_blank"
              rel="noreferrer"
              className="text-[#5B78FA] hover:underline"
            >
              raw runs JSON
            </a>
          </div>
        </div>

        {!arena || !arena.ready_for_ranking || arena.leaderboard.length === 0 ? (
          <div className={`p-6 space-y-2 text-[13px] ${textSecondary}`}>
            <div className={`font-mono text-[11.5px] ${textPrimary}`}>
              Progress: {maxRecordedAttempts}/{minAttempts} attempts recorded per model ({watcherStatusLine})
            </div>
            <p>
              Author-model rankings and retry-loop histories appear here once scheduled Arena runs
              complete at least {minAttempts} attempts per model across the 20 seeded bugs. Requiring{' '}
              n ≥ {minAttempts} prevents noisy small-sample rankings and shows whether counterexample
              feedback actually improves eventual survival.
            </p>
            {arena?.registered_models && arena.registered_models.length > 0 && (
              <div className="pt-2 flex flex-wrap gap-2 font-mono text-[11px]">
                {arena.registered_models.map((m) => (
                  <span
                    key={m.model_id}
                    className={`px-2 py-1 rounded-[2px] border ${border} ${surface} ${textMuted}`}
                  >
                    {m.model_id} ({m.family} · {m.preferred_provider})
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            {arena.overlapping_cis && (
              <div className={`px-5 py-2.5 border-b font-mono text-[11px] ${border} ${surface} ${textSecondary}`}>
                Confidence intervals overlap — no significant difference between models; rows are
                listed alphabetically without ranking color or order claims.
              </div>
            )}
            <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[660px]">
              <thead>
                <tr className={`border-b ${border} ${textMuted} text-[11px]`}>
                  <th className="py-2.5 px-4 font-normal">Author Model</th>
                  <th className="py-2.5 px-3 font-normal">n</th>
                  <th className="py-2.5 px-3 font-normal">First-Pass (95% CI)</th>
                  <th className="py-2.5 px-3 font-normal">Eventual (95% CI)</th>
                  <th className="py-2.5 px-3 font-normal">Retries</th>
                  <th className="py-2.5 px-4 font-normal text-right">Tokens</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                {arena.leaderboard.map((row) => (
                  <tr key={row.author_model}>
                    <td className={`py-2.5 px-4 ${textPrimary}`}>{row.author_model}</td>
                    <td className={`py-2.5 px-3 ${textSecondary}`}>n={row.n_bugs}</td>
                    <td className={`py-2.5 px-3 ${textPrimary}`}>
                      {(row.first_pass_survival * 100).toFixed(1)}% ({(row.first_pass_ci95[0] * 100).toFixed(0)}–{(row.first_pass_ci95[1] * 100).toFixed(0)}%)
                    </td>
                    <td className={`py-2.5 px-3 ${textPrimary}`}>
                      {(row.eventual_survival * 100).toFixed(1)}% ({(row.eventual_ci95[0] * 100).toFixed(0)}–{(row.eventual_ci95[1] * 100).toFixed(0)}%)
                    </td>
                    <td className={`py-2.5 px-3 ${textSecondary}`}>{row.retries_used}</td>
                    <td className={`py-2.5 px-4 text-right ${textMuted}`}>{row.tokens_spent.toLocaleString()}</td>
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
