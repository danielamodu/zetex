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
  const [showWatchForm, setShowWatchForm] = useState(false)
  const [aiOnly, setAiOnly] = useState(false)
  const [subTab, setSubTab] = useState<'prs' | 'arena'>('prs')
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
      setShowWatchForm(false)
      load()
    }
  }

  const fmtTime = (ts?: string | null) =>
    ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'no check yet'

  if (loading) {
    return (
      <div className={`border rounded-[2px] p-6 text-[12px] font-mono ${border} ${surface} ${textMuted}`}>
        Loading live queue...
      </div>
    )
  }

  const minAttempts = arena?.min_attempts_per_model ?? 10
  const maxRecordedAttempts = Math.max(0, ...(arena?.progress || []).map((p) => p.completed_attempts))
  const lastPollText = fmtTime(heartbeat?.last_poll_at || report?.last_poll_at)
  const okProviders = (heartbeat?.providers?.providers || []).filter((p) => p.state === 'ok').length

  return (
    <div className="space-y-6 w-full">
      {/* Clean Top Bar: Sub-tabs on left, live worker status on right */}
      <div className={`flex flex-wrap items-center justify-between gap-4 pb-3 border-b ${border}`}>
        <div className="flex items-center gap-1 font-mono text-[12px]">
          {[
            { id: 'prs' as const, label: `Live PRs (${jobs.length})` },
            { id: 'arena' as const, label: 'Model Comparison' },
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

        <div className="flex flex-wrap items-center gap-4 font-mono text-[11.5px]">
          <span className="inline-flex items-center gap-1.5 text-[#90AA8D]">
            <Activity className="w-3.5 h-3.5" />
            {heartbeat?.circuit_breaker?.open ? 'Paused' : 'Running 24/7'}
          </span>
          <span className={textMuted}>
            Last check <strong className={textPrimary}>{fmtTime(heartbeat?.last_successful_run)}</strong>
          </span>
          {heartbeat?.providers && (
            <span
              className={`px-2 py-0.5 rounded-[2px] border text-[10.5px] ${border} ${surface} ${textMuted}`}
              title={heartbeat.providers.providers.map((p) => `${p.provider}: ${p.state} (${p.current_rpm}/${p.effective_rpm}rpm)`).join(' · ')}
            >
              {okProviders}/{heartbeat.providers.providers.length} providers ready
            </span>
          )}
        </div>
      </div>

      {/* TAB 1: LIVE PRS */}
      {subTab === 'prs' && (
        <div className="space-y-5">
          {/* Calm 4-Metric Summary Strip */}
          {report && (
            <div className="space-y-2">
              <div className={`grid grid-cols-2 sm:grid-cols-4 border rounded-[2px] divide-y sm:divide-y-0 sm:divide-x ${border} ${panelBg} ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                <div className="p-4">
                  <div className={`text-[11px] font-mono uppercase ${textMuted}`}>PRs Seen</div>
                  <div className={`font-display font-light text-[28px] mt-1 ${textPrimary}`}>{report.all.seen}</div>
                  <div className={`text-[11px] font-mono ${textMuted}`}>{heartbeat?.queue_depth ?? 0} waiting</div>
                </div>
                <div className="p-4">
                  <div className={`text-[11px] font-mono uppercase ${textMuted}`}>AI PRs</div>
                  <div className="font-display font-light text-[28px] mt-1 text-[#5B78FA]">
                    {report.ai_authored.seen}
                  </div>
                  <div className={`text-[11px] font-mono ${textMuted}`}>
                    {report.ai_authored.conclusive} checked
                  </div>
                </div>
                <div className="p-4">
                  <div className={`text-[11px] font-mono uppercase ${textMuted}`}>Human PRs</div>
                  <div className={`font-display font-light text-[28px] mt-1 ${textPrimary}`}>
                    {report.human_authored.seen}
                  </div>
                  <div className={`text-[11px] font-mono ${textMuted}`}>
                    {report.human_authored.conclusive} checked
                  </div>
                </div>
                <div className="p-4">
                  <div className={`text-[11px] font-mono uppercase ${textMuted}`}>Blocked</div>
                  <div className="font-display font-light text-[28px] mt-1 text-[#E2664B]">
                    {report.all.rejected}
                  </div>
                  <div className={`text-[11px] font-mono ${textMuted}`}>
                    {coverage?.rejections_confirmed ?? 0} confirmed · {coverage?.regression_corpus_entries ?? 0} saved tests
                  </div>
                </div>
              </div>
              <p className={`text-[11.5px] ${textMuted}`}>{report.footnote}</p>
            </div>
          )}

          {/* Clean PR Table */}
          <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
            <div className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${border} ${surface}`}>
              <div className="flex items-center gap-3">
                <label className={`inline-flex items-center gap-1.5 text-[12px] font-mono cursor-pointer ${textSecondary}`}>
                  <input type="checkbox" checked={aiOnly} onChange={(e) => setAiOnly(e.target.checked)} />
                  AI-authored only
                </label>
                {repos.length > 0 && (
                  <span className={`font-mono text-[11px] ${textMuted}`}>
                    · Watching {repos.length} public repos
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {showWatchForm ? (
                  <form onSubmit={addRepo} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newRepo}
                      onChange={(e) => setNewRepo(e.target.value)}
                      placeholder="owner/repo"
                      autoFocus
                      className={`w-[160px] rounded-[2px] border px-2.5 py-1 text-[11.5px] font-mono outline-none ${panelBg} ${border} ${textPrimary}`}
                    />
                    <button
                      type="submit"
                      className={`rounded-[2px] px-2.5 py-1 text-[11.5px] font-mono cursor-pointer ${
                        dark ? 'bg-[#F4F4F5] text-black' : 'bg-[#09090B] text-white'
                      }`}
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowWatchForm(false)}
                      className={`px-2 py-1 text-[11px] font-mono cursor-pointer ${textMuted}`}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button
                    onClick={() => setShowWatchForm(true)}
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-2.5 py-1 text-[11.5px] font-mono cursor-pointer ${border} ${panelBg} ${textSecondary} hover:${textPrimary}`}
                  >
                    <Plus className="w-3 h-3" /> Watch repo
                  </button>
                )}
              </div>
            </div>

            {jobs.length === 0 ? (
              <div className={`p-6 font-mono text-[12px] ${textSecondary}`}>
                Watcher active (last poll {lastPollText}).{' '}
                {aiOnly ? 'No AI-signaled PRs match yet.' : 'Queued PRs appear here automatically.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px] font-mono border-collapse min-w-[680px]">
                  <thead>
                    <tr className={`border-b ${border} ${textMuted} text-[11px]`}>
                      <th className="py-2.5 px-4 font-normal">Pull Request</th>
                      <th className="py-2.5 px-3 font-normal">Author</th>
                      <th className="py-2.5 px-3 font-normal">Verdict</th>
                      <th className="py-2.5 px-3 font-normal">Review</th>
                      <th className="py-2.5 px-4 font-normal text-right">Proof</th>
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
                      const prettyVerdict =
                        j.verdict === 'REJECTED_WITH_EVIDENCE'
                          ? 'Blocked'
                          : j.verdict === 'PROVEN'
                            ? 'Passed'
                            : j.verdict === 'INCONCLUSIVE'
                              ? 'Could not run'
                              : j.verdict === 'SKIPPED'
                                ? 'Skipped'
                                : j.state
                      return (
                        <tr key={j.job_key}>
                          <td className={`py-2.5 px-4 ${textPrimary}`}>
                            <a href={j.pr_url} target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                              {j.repo}#{j.pr_number}
                            </a>
                          </td>
                          <td
                            className={`py-2.5 px-3 text-[11.5px] ${isAi ? 'text-[#5B78FA]' : textMuted}`}
                            title={j.authorship?.label || authShort}
                          >
                            {authShort}
                          </td>
                          <td className={`py-2.5 px-3 ${j.verdict === 'REJECTED_WITH_EVIDENCE' ? 'text-[#E2664B]' : j.verdict === 'PROVEN' ? 'text-[#6E8A6A]' : textSecondary}`}>
                            {prettyVerdict}
                          </td>
                          <td className={`py-2.5 px-3 text-[11.5px] ${textMuted}`}>{reviewText}</td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-3 text-[11.5px]">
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
                              title="Copy case link"
                            >
                              {copiedSlug === slug ? <Check className="w-3 h-3 text-[#6E8A6A]" /> : <Link2 className="w-3 h-3" />}
                            </button>
                            {j.audit_id && (
                              <a href={`/api/audits/${j.audit_id}/bundle`} className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline">
                                <Download className="w-3 h-3" /> Proof bundle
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
        </div>
      )}

      {/* TAB 2: MODEL COMPARISON (ARENA) */}
      {subTab === 'arena' && (
        <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
          <div className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 font-mono text-[11.5px] ${border} ${surface}`}>
            <span className={textPrimary}>
              Model Comparison ({arena?.catalog_size ?? 20} seeded bugs)
            </span>
            <div className="flex items-center gap-3 text-[11px]">
              {arena?.overlapping_cis && (
                <span className="text-[#E0A23A]">no significant difference</span>
              )}
              <a href={arena?.raw_runs_url || '/api/arena/runs'} target="_blank" rel="noreferrer" className="text-[#5B78FA] hover:underline">
                Raw runs JSON
              </a>
            </div>
          </div>

          {!arena || !arena.ready_for_ranking || arena.leaderboard.length === 0 ? (
            <div className="p-6 space-y-4">
              <div className={`text-[14px] ${textPrimary}`}>
                {maxRecordedAttempts} of {minAttempts} attempts recorded per model.
              </div>
              <p className={`text-[13px] max-w-[600px] ${textSecondary}`}>
                Rankings unlock once each model completes at least {minAttempts} independent bug-fix attempts so confidence intervals are meaningful.
              </p>
              {arena?.registered_models && (
                <div className="flex flex-wrap gap-2 pt-1 font-mono text-[11px]">
                  {arena.registered_models.map((m) => (
                    <span key={m.model_id} className={`px-2.5 py-1 rounded-[2px] border ${border} ${surface} ${textMuted}`}>
                      {m.model_id}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px] font-mono border-collapse min-w-[600px]">
                <thead>
                  <tr className={`border-b ${border} ${textMuted} text-[11px]`}>
                    <th className="py-2.5 px-4 font-normal">Model</th>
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
      )}
    </div>
  )
}
