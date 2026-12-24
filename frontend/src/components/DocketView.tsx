import { useEffect, useState } from 'react'
import { Activity, AlertTriangle, Download, Plus, ShieldCheck } from 'lucide-react'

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

interface DocketJob {
  job_key: string
  repo: string
  pr_number: number
  pr_url: string
  title: string
  author: string
  ai_authored: boolean
  ai_signal: string | null
  state: string
  verdict: string | null
  skip_reason: string | null
  error_reason: string | null
  audit_id: string | null
  manual_verification: string
  updated_at: string
}

interface Heartbeat {
  deployed_at: string | null
  last_successful_run: string | null
  runs_last_24h: number
  queue_depth: number
  running_jobs: number
  dead_letter_count: number
  retry_count: number
  daily_tokens_used: number
  daily_token_cap: number
  circuit_breaker: { open: boolean; reason: string; consecutive_errors: number }
}

interface PersonalRepo {
  repo: string
  default_branch: string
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
  total_attempts: number
  leaderboard: ArenaRow[]
  overlapping_cis: boolean
  ranking_note: string
}

export function DocketView({ dark = true }: { dark?: boolean }) {
  const [coverage, setCoverage] = useState<DocketCoverage | null>(null)
  const [jobs, setJobs] = useState<DocketJob[]>([])
  const [heartbeat, setHeartbeat] = useState<Heartbeat | null>(null)
  const [repos, setRepos] = useState<PersonalRepo[]>([])
  const [arena, setArena] = useState<ArenaSummary | null>(null)
  const [newRepo, setNewRepo] = useState('')
  const [aiOnly, setAiOnly] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = () => {
    fetch(`/api/docket?ai_only=${aiOnly}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setCoverage(d.coverage)
          setJobs(d.jobs || [])
        }
      })
      .finally(() => setLoading(false))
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

  if (loading) {
    return (
      <div className={`border rounded-[2px] p-8 text-[13px] font-mono ${border} ${surface} ${textMuted}`}>
        Loading autonomous Docket &amp; heartbeat...
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Heartbeat Status Strip */}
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
            <div className={`text-[12px] mt-1 ${textPrimary}`}>
              {heartbeat?.last_successful_run
                ? new Date(heartbeat.last_successful_run).toLocaleString()
                : 'N/A'}
            </div>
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
      </div>

      {/* Coverage Stats (Strictly Computed From Stored Records) */}
      {coverage && (
        <div className={`grid grid-cols-2 sm:grid-cols-5 border rounded-[2px] divide-y sm:divide-y-0 sm:divide-x ${border} ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'} ${panelBg} font-mono`}>
          {[
            { label: 'Audited', val: coverage.audited },
            { label: 'Conclusive', val: coverage.conclusive },
            { label: 'Rejected', val: coverage.rejected },
            { label: 'Skipped / Dead', val: `${coverage.skipped} / ${coverage.dead}` },
            {
              label: 'Rejections Confirmed',
              val:
                coverage.rejected > 0
                  ? `${coverage.rejections_confirmed} of ${coverage.rejected}`
                  : 'N/A',
            },
          ].map((stat) => (
            <div key={stat.label} className="p-4">
              <div className={`text-[10px] uppercase ${textMuted}`}>{stat.label}</div>
              <div className={`text-[20px] font-display font-light mt-1 ${textPrimary}`}>
                {stat.val}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Personal Repos (Shadow mode default) */}
      <div className={`border rounded-[2px] p-5 space-y-3 ${border} ${surface}`}>
        <div className={`flex flex-wrap items-center justify-between gap-2`}>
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
        {repos.length > 0 && (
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
        )}
      </div>

      {/* Job Table */}
      <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
        <div className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${border} ${surface}`}>
          <span className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
            Docket Ledger ({jobs.length} records)
          </span>
          <label className={`inline-flex items-center gap-2 text-[12px] font-mono cursor-pointer ${textSecondary}`}>
            <input
              type="checkbox"
              checked={aiOnly}
              onChange={(e) => setAiOnly(e.target.checked)}
            />
            AI-authored only
          </label>
        </div>

        {jobs.length === 0 ? (
          <div className={`p-8 text-center space-y-2 ${textSecondary}`}>
            <AlertTriangle className="w-4 h-4 mx-auto text-[#E0A23A]" />
            <div className="text-[13px]">
              No autonomous Docket jobs recorded yet. Add a public Python repo above or run the
              scheduled watcher to populate live records.
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[680px]">
              <thead>
                <tr className={`border-b ${border} ${textMuted} text-[11px]`}>
                  <th className="py-2.5 px-4 font-normal">PR</th>
                  <th className="py-2.5 px-3 font-normal">State</th>
                  <th className="py-2.5 px-3 font-normal">Verdict</th>
                  <th className="py-2.5 px-3 font-normal">AI Signal</th>
                  <th className="py-2.5 px-3 font-normal">Review</th>
                  <th className="py-2.5 px-4 font-normal text-right">Bundle</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                {jobs.map((j) => (
                  <tr key={j.job_key}>
                    <td className={`py-2.5 px-4 ${textPrimary}`}>
                      <a href={j.pr_url} target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                        {j.repo}#{j.pr_number}
                      </a>
                    </td>
                    <td className={`py-2.5 px-3 ${textSecondary}`}>{j.state}</td>
                    <td className={`py-2.5 px-3 ${textPrimary}`}>{j.verdict || j.skip_reason || 'N/A'}</td>
                    <td className={`py-2.5 px-3 ${textMuted}`}>{j.ai_signal || 'none'}</td>
                    <td className={`py-2.5 px-3 ${textMuted}`}>{j.manual_verification}</td>
                    <td className="py-2.5 px-4 text-right">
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Seeded 20-Bug Arena Leaderboard */}
      <div className={`border rounded-[2px] overflow-hidden ${border} ${panelBg}`}>
        <div className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${border} ${surface}`}>
          <span className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
            Seeded Arena ({arena?.catalog_size ?? 20} bugs · {arena?.total_attempts ?? 0} attempts)
          </span>
          <span className={`font-mono text-[10.5px] ${textMuted}`}>
            {arena?.ranking_note || 'N/A'}
          </span>
        </div>
        {!arena || arena.leaderboard.length === 0 ? (
          <div className={`p-6 text-center text-[13px] ${textSecondary}`}>
            No Arena model runs stored yet. Scores and Wilson 95% CIs appear here strictly from stored runs.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px] font-mono border-collapse min-w-[640px]">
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
                    <td className={`py-2.5 px-3 ${textSecondary}`}>{row.n_bugs}</td>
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
