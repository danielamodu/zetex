import { useState } from 'react'
import {
  Check,
  Download,
  ExternalLink,
  Link2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { type AuthorshipInfo, type ParsedFailure } from '../lib/caseFile'

interface CaseFileCardProps {
  dark: boolean
  caseId: string
  permalink: string
  verdict: string
  claim: string
  findingKey: string
  findingText: string
  authorship: AuthorshipInfo
  reviewBadge?: string | null
  breakingInputs: ParsedFailure[]
  deterministicFindings?: Array<{
    rule_id: string
    severity: string
    file: string
    line: number
    message: string
  }>
  skipReason?: string | null
  errorReason?: string | null
  aiSummary?: { label: string; text: string; artifact_url?: string | null } | null
  bundleUrl?: string | null
  durationLabel?: string | null
  tokensUsed?: number | null
  spanCount?: number | null
  replayedFromCache?: boolean
  canRetry?: boolean
  retrying?: boolean
  onRetry?: () => void
  onJumpTrace?: () => void
  onOpenPermalink?: (permalink: string) => void
}

function cleanInputChip(name: string): string {
  const m = name.match(/\[(.+)\]$/)
  return m ? m[1] : name.replace(/^test_/, '').replace(/_/g, ' ')
}

export function CaseFileCard({
  dark,
  permalink,
  verdict,
  claim,
  findingText,
  authorship,
  reviewBadge,
  breakingInputs,
  deterministicFindings = [],
  skipReason,
  errorReason,
  aiSummary,
  bundleUrl,
  durationLabel,
  tokensUsed,
  spanCount,
  replayedFromCache,
  canRetry,
  retrying,
  onRetry,
  onJumpTrace,
  onOpenPermalink,
}: CaseFileCardProps) {
  const [copiedLink, setCopiedLink] = useState(false)
  const [showAiNote, setShowAiNote] = useState(false)

  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const inner = dark ? 'bg-black/75' : 'bg-white'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  const isReject = verdict === 'REJECTED_WITH_EVIDENCE'
  const isProven = verdict === 'PROVEN'

  const heroClass = isReject
    ? dark
      ? 'zetex-mesh-card-reject zetex-noise border-[#C23B3B]/45'
      : 'bg-[#FEF2F2] border-[#FECACA]'
    : isProven
      ? dark
        ? 'zetex-mesh-card-proven zetex-noise border-[#6E8A6A]/45'
        : 'bg-[#F0F7F0] border-[#BBF7D0]'
      : dark
        ? 'bg-[#09090B] border-[#1F1F23]'
        : 'bg-[#F6F6F7] border-[#E4E4E7]'

  const copyPermalink = () => {
    const full =
      typeof window !== 'undefined' ? `${window.location.origin}${permalink}` : permalink
    navigator.clipboard.writeText(full).catch(() => {})
    setCopiedLink(true)
    setTimeout(() => setCopiedLink(false), 1600)
  }

  return (
    <section className={`rounded-[2px] border overflow-hidden ${heroClass}`}>
      {/* Single Clean Top Strip: Verdict + Key Meta + Actions */}
      <div className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${border}`}>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${
              isReject
                ? dark
                  ? 'text-white'
                  : 'text-[#991B1B]'
                : isProven
                  ? dark
                    ? 'text-white'
                    : 'text-[#166534]'
                  : textPrimary
            }`}
          >
            {isReject ? (
              <ShieldAlert className="w-4 h-4 text-[#FFA099]" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#6E8A6A]" />
            )}
            {isReject ? 'Rejected' : isProven ? 'Proven' : verdict}
          </span>

          <span
            className={`px-2 py-0.5 rounded-[2px] border text-[10px] ${
              authorship.kind === 'ai'
                ? 'border-[#5B78FA]/50 bg-[#3A4FD1]/20 text-[#C7D2FE]'
                : dark
                  ? 'border-white/15 bg-black/40 text-[#D4D4D8]'
                  : `${border} bg-white text-[#52525B]`
            }`}
          >
            {authorship.label}
          </span>

          {reviewBadge && reviewBadge !== 'recorded sample replay' && (
            <span className="px-2 py-0.5 rounded-[2px] border border-[#E0A23A]/45 bg-[#E0A23A]/15 text-[#E0A23A] text-[10px]">
              {reviewBadge}
            </span>
          )}

          {replayedFromCache && (
            <span className={`text-[10px] ${dark ? 'text-white/60' : textMuted}`}>cached</span>
          )}

          {(durationLabel || tokensUsed || spanCount) && (
            <span className={`hidden md:inline text-[10.5px] ${dark ? 'text-white/65' : textMuted}`}>
              · {[durationLabel, tokensUsed ? `${tokensUsed.toLocaleString()} tok` : null, spanCount ? `${spanCount} steps` : null].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          {canRetry && onRetry && (
            <button
              disabled={retrying}
              title="Generates a candidate fix and re-runs the counterexample test. Doesn't change the PR."
              onClick={onRetry}
              className={`inline-flex items-center gap-1 rounded-[2px] px-2.5 py-1 font-medium cursor-pointer disabled:opacity-50 ${
                dark ? 'bg-white text-black hover:bg-[#F4F4F5]' : 'bg-[#09090B] text-white'
              }`}
            >
              <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} />
              {retrying ? 'Testing fix…' : 'Test a fix'}
            </button>
          )}
          <button
            onClick={copyPermalink}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border cursor-pointer ${border} ${inner} ${textSecondary} hover:border-[#5B78FA]`}
          >
            {copiedLink ? <Check className="w-3 h-3 text-[#6E8A6A]" /> : <Link2 className="w-3 h-3" />}
            {copiedLink ? 'Link copied' : 'Copy link'}
          </button>
          {onOpenPermalink && (
            <button
              onClick={() => onOpenPermalink(permalink)}
              title="Open case page"
              className={`p-1.5 rounded-[2px] border cursor-pointer ${border} ${inner} ${textMuted} hover:text-[#5B78FA]`}
            >
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
          {bundleUrl && (
            <a
              href={bundleUrl}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border ${border} ${inner} ${textPrimary} hover:border-[#5B78FA]`}
            >
              <Download className="w-3 h-3" /> Proof bundle
            </a>
          )}
        </div>
      </div>

      {/* 3 Tight Signal Columns: THE CLAIM / THE FINDING / THE PROOF */}
      <div
        className={`grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x ${
          dark ? 'bg-black/65 divide-[#1F1F23]' : 'bg-white/90 divide-[#E4E4E7]'
        }`}
      >
        {/* 1. THE CLAIM */}
        <div className="px-4 py-3.5 space-y-1">
          <div className={`font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
            The Claim
          </div>
          <div className={`font-mono text-[12.5px] font-medium ${textPrimary}`}>{claim}</div>
        </div>

        {/* 2. THE FINDING */}
        <div className="px-4 py-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
              The Finding
            </span>
            {aiSummary?.text && (
              <button
                onClick={() => setShowAiNote((v) => !v)}
                className="inline-flex items-center gap-1 font-mono text-[10px] text-[#5B78FA] hover:underline cursor-pointer"
              >
                <Sparkles className="w-2.5 h-2.5" />
                {showAiNote ? 'Hide AI note' : 'Show AI note'}
              </button>
            )}
          </div>
          <p className={`text-[13px] leading-[1.45] ${textPrimary}`}>{findingText}</p>
          {showAiNote && aiSummary?.text && (
            <div className={`pt-1.5 text-[11.5px] leading-[1.45] ${textSecondary}`}>
              {aiSummary.text}{' '}
              {aiSummary.artifact_url && (
                <a href={aiSummary.artifact_url} className="font-mono text-[10.5px] text-[#5B78FA] hover:underline">
                  [evidence]
                </a>
              )}
            </div>
          )}
        </div>

        {/* 3. THE PROOF */}
        <div className="px-4 py-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
              The Proof
            </span>
            {onJumpTrace && (
              <button
                onClick={onJumpTrace}
                className="font-mono text-[10px] text-[#5B78FA] hover:underline cursor-pointer"
              >
                View trace →
              </button>
            )}
          </div>

          {breakingInputs.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {breakingInputs.slice(0, 3).map((b, i) => (
                <span
                  key={i}
                  title={`${b.name}: ${b.error}`}
                  className={`font-mono text-[11px] px-2 py-0.5 rounded-[2px] border ${
                    dark
                      ? 'border-[#C23B3B]/40 bg-[#140708] text-[#FFA099]'
                      : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                >
                  {cleanInputChip(b.name)}
                </span>
              ))}
            </div>
          ) : deterministicFindings.length > 0 ? (
            <div className={`font-mono text-[11.5px] ${textPrimary}`}>
              {deterministicFindings[0].rule_id} ({deterministicFindings[0].file}:
              {deterministicFindings[0].line})
            </div>
          ) : skipReason || errorReason ? (
            <div className={`font-mono text-[11.5px] ${textSecondary}`}>
              {skipReason || errorReason}
            </div>
          ) : (
            <div className={`font-mono text-[11.5px] ${isProven ? 'text-[#6E8A6A]' : textMuted}`}>
              {isProven ? '0 breaking inputs · 0 flags' : 'See trace'}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
