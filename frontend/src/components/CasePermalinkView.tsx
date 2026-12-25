import { useEffect, useState } from 'react'
import { ArrowLeft, ExternalLink, Moon, Sun } from 'lucide-react'
import { ZetexLogo } from './ZetexLogo'
import { CaseFileCard } from './CaseFileCard'
import { RetryTimeline } from './RetryTimeline'
import { TraceWaterfall, type OTelSpan } from './TraceWaterfall'
import { OFFLINE_PRESET_REPLAYS } from '../data/offlineSnapshots'
import {
  formatClaim,
  parsePytestFailures,
  renderFindingSentence,
  type AttemptStep,
  type AuthorshipInfo,
} from '../lib/caseFile'

interface CaseDetailPayload {
  case_id: string
  job_key?: string
  permalink: string
  og_image: string
  source_kind: string
  is_third_party: boolean
  repo: string
  pr_number: number | null
  pr_url: string | null
  title: string
  author: string
  authorship: AuthorshipInfo
  verdict: string
  claim: string
  finding: { key: string; text: string }
  ai_summary: { label: string; text: string; artifact_url?: string | null } | null
  first_breaking_input: string | null
  skip_reason: string | null
  error_reason: string | null
  review_status: string
  review_badge: string | null
  tokens_used: number
  attempts: AttemptStep[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  result: Record<string, any> | null
  spans: OTelSpan[]
  bundle_url: string | null
}

function buildOfflineCase(caseId: string): CaseDetailPayload | null {
  const cached = OFFLINE_PRESET_REPLAYS[caseId]
  if (!cached) return null
  const res = cached.result || {}
  const prMeta = res.pr_meta || {}
  const adv = res.adversary || {}
  const parsed = parsePytestFailures(adv.stdout || adv.stderr || '')
  const verdict = String(res.verdict || cached.verdict || 'N/A')
  const finding = renderFindingSentence({
    verdict,
    deterministicFindings: res.deterministic_findings || [],
    injectionFindings: res.injection_findings || [],
    category: prMeta.cheat_pattern,
    counterexampleFound: Boolean(adv.counterexample_found),
  })
  return {
    case_id: caseId,
    permalink: `/case/${caseId}`,
    og_image: `/case/${caseId}/og.svg`,
    source_kind: 'preset',
    is_third_party: false,
    repo: `zetex-sample/${caseId}`,
    pr_number: null,
    pr_url: null,
    title: String(prMeta.title || caseId),
    author: String(prMeta.author_agent || 'sample'),
    authorship: {
      kind: 'sample',
      label: 'sample fixture (seeded AI-cheat scenario)',
      signal: 'sample_preset',
      strength: 'fixture',
    },
    verdict,
    claim: formatClaim(res.ci_author_tests_passed, res.ci_author_stdout),
    finding,
    ai_summary: res.arbitration_reason
      ? { label: 'AI-generated', text: String(res.arbitration_reason), artifact_url: `/api/case/${caseId}/bundle` }
      : null,
    first_breaking_input: parsed.failures[0]?.name || null,
    skip_reason: null,
    error_reason: null,
    review_status: 'sample',
    review_badge: 'recorded sample replay',
    tokens_used: cached.tokens_used || 0,
    attempts: [
      {
        attempt: 1,
        timestamp: 'recorded-preset',
        model_used: String(adv.model_used || 'N/A'),
        tokens_used: Number(adv.tokens_used || cached.tokens_used || 0),
        verdict,
        counterexample_handed_over:
          verdict === 'REJECTED_WITH_EVIDENCE' ? parsed.failures[0]?.name || null : null,
      },
    ],
    result: res,
    spans: (cached.spans || []) as OTelSpan[],
    bundle_url: `/api/case/${caseId}/bundle`,
  }
}

export function CasePermalinkView({
  caseId,
  dark,
  onToggleTheme,
  onNavigate,
}: {
  caseId: string
  dark: boolean
  onToggleTheme: () => void
  onNavigate: (path: string) => void
}) {
  const [data, setData] = useState<CaseDetailPayload | null>(() => buildOfflineCase(caseId))
  const [loading, setLoading] = useState<boolean>(() => !buildOfflineCase(caseId))
  const [notFound, setNotFound] = useState(false)
  const [savingReview, setSavingReview] = useState(false)

  useEffect(() => {
    const offline = buildOfflineCase(caseId)
    if (offline) {
      setData(offline)
      setLoading(false)
    } else {
      setLoading(true)
    }
    fetch(`/api/case/${encodeURIComponent(caseId)}`)
      .then((r) => {
        if (r.status === 404) {
          if (!offline) setNotFound(true)
          return null
        }
        return r.ok ? r.json() : null
      })
      .then((d) => {
        if (d) {
          setData(d)
          setNotFound(false)
        }
      })
      .catch(() => {
        // Keep offline snapshot when network is blocked
      })
      .finally(() => setLoading(false))
  }, [caseId])

  const setReview = async (status: 'confirmed' | 'not_confirmed' | 'unreviewed') => {
    if (!data?.job_key) return
    setSavingReview(true)
    try {
      const resp = await fetch(`/api/docket/${encodeURIComponent(data.job_key)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (resp.ok) {
        const badge =
          data.verdict === 'REJECTED_WITH_EVIDENCE'
            ? status === 'unreviewed'
              ? 'court finding, unreviewed'
              : status === 'confirmed'
                ? 'court finding, confirmed'
                : 'court finding, not confirmed'
            : data.review_badge
        setData({ ...data, review_status: status, review_badge: badge })
      }
    } finally {
      setSavingReview(false)
    }
  }

  const bg = dark ? 'bg-black text-[#F4F4F5]' : 'bg-white text-[#09090B]'
  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  const adv = data?.result?.adversary
  const parsed = parsePytestFailures(adv?.stdout || adv?.stderr || '')

  return (
    <div className={`min-h-screen ${bg} transition-colors duration-200`}>
      <header className={`h-[60px] border-b sticky top-0 z-30 backdrop-blur-md ${border} ${dark ? 'bg-black/85' : 'bg-white/85'}`}>
        <div className="max-w-[1060px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => onNavigate('/console')} className="flex items-center gap-2 cursor-pointer">
              <ZetexLogo className="w-4 h-4" />
              <span className="text-[15px] font-medium">Zetex</span>
            </button>
            <span className={`font-mono text-[11px] px-2 py-0.5 rounded-[2px] border ${border} ${textMuted}`}>
              Case File
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => onNavigate('/console')}
              className={`inline-flex items-center gap-1.5 text-[12.5px] ${textSecondary} hover:text-[#5B78FA] cursor-pointer`}
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Console
            </button>
            <button
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className={`p-1.5 rounded-[2px] border ${border} ${textSecondary} cursor-pointer`}
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1060px] mx-auto px-4 sm:px-6 py-8 space-y-5">
        {loading && (
          <div className={`border rounded-[2px] p-8 font-mono text-[13px] ${border} ${surface} ${textMuted}`}>
            Loading case file {caseId}...
          </div>
        )}

        {notFound && !loading && (
          <div className={`border rounded-[2px] p-8 space-y-2 ${border} ${surface}`}>
            <div className="font-mono text-[13px]">Case not found: {caseId}</div>
            <button
              onClick={() => onNavigate('/console')}
              className="text-[13px] text-[#5B78FA] hover:underline cursor-pointer"
            >
              Return to Console →
            </button>
          </div>
        )}

        {data && (
          <>
            <div className="space-y-1">
              <div className={`font-mono text-[11px] flex flex-wrap items-center gap-2 ${textMuted}`}>
                <span>
                  {data.pr_number ? `${data.repo}#${data.pr_number}` : data.repo}
                </span>
                <span>·</span>
                <span>{data.authorship.label}</span>
                {data.pr_url && (
                  <a
                    href={data.pr_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline"
                  >
                    View PR on GitHub <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <h1 className="font-display font-light text-[28px] sm:text-[34px] tracking-[-0.02em]">
                {data.title}
              </h1>
            </div>

            <CaseFileCard
              dark={dark}
              caseId={data.case_id}
              permalink={data.permalink}
              verdict={data.verdict}
              claim={data.claim}
              findingKey={data.finding.key}
              findingText={data.finding.text}
              authorship={data.authorship}
              reviewBadge={data.review_badge}
              breakingInputs={parsed.failures}
              deterministicFindings={data.result?.deterministic_findings || []}
              skipReason={data.skip_reason}
              errorReason={data.error_reason}
              aiSummary={data.ai_summary}
              bundleUrl={data.bundle_url}
            />

            {data.is_third_party && data.job_key && data.verdict === 'REJECTED_WITH_EVIDENCE' && (
              <div className={`rounded-[2px] border p-4 flex flex-wrap items-center justify-between gap-3 font-mono text-[11.5px] ${border} ${surface}`}>
                <span className={textSecondary}>
                  Manual verification status: <strong>{data.review_status}</strong>
                </span>
                <div className="flex items-center gap-2">
                  {(['confirmed', 'not_confirmed', 'unreviewed'] as const).map((st) => (
                    <button
                      key={st}
                      disabled={savingReview}
                      onClick={() => setReview(st)}
                      className={`px-2.5 py-1 rounded-[2px] border cursor-pointer disabled:opacity-50 ${
                        data.review_status === st
                          ? 'border-[#3A4FD1] bg-[#3A4FD1]/15 text-[#5B78FA]'
                          : `${border} ${textMuted}`
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <RetryTimeline dark={dark} attempts={data.attempts} />

            {adv?.test_code && (
              <section className={`rounded-[2px] border overflow-hidden ${border} ${surface}`}>
                <div className={`px-4 py-2.5 border-b font-mono text-[11px] ${border} ${textMuted}`}>
                  Independent Blind Test ({adv.tokens_used ?? 0} tok · {adv.model_used || 'N/A'})
                </div>
                <pre className="p-4 text-[12px] font-mono leading-[1.6] overflow-x-auto max-h-[360px]">
                  {adv.test_code}
                </pre>
              </section>
            )}

            {data.spans && data.spans.length > 0 && (
              <section className={`rounded-[2px] border p-4 ${border} ${surface}`}>
                <div className={`font-mono text-[11px] uppercase tracking-[0.1em] mb-3 ${textMuted}`}>
                  OpenTelemetry Trace ({data.spans.length} spans)
                </div>
                <TraceWaterfall spans={data.spans} dark={dark} />
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
