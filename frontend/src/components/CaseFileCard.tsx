import { useState } from 'react'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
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
  onJumpTrace?: () => void
  onOpenPermalink?: (permalink: string) => void
}

export function CaseFileCard({
  dark,
  permalink,
  verdict,
  claim,
  findingKey,
  findingText,
  authorship,
  reviewBadge,
  breakingInputs,
  deterministicFindings = [],
  skipReason,
  errorReason,
  aiSummary,
  bundleUrl,
  onJumpTrace,
  onOpenPermalink,
}: CaseFileCardProps) {
  const [copiedLink, setCopiedLink] = useState(false)

  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const inner = dark ? 'bg-black' : 'bg-white'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  const isReject = verdict === 'REJECTED_WITH_EVIDENCE'
  const isProven = verdict === 'PROVEN'

  const copyPermalink = () => {
    const full =
      typeof window !== 'undefined' ? `${window.location.origin}${permalink}` : permalink
    navigator.clipboard.writeText(full).catch(() => {})
    setCopiedLink(true)
    setTimeout(() => setCopiedLink(false), 1800)
  }

  return (
    <section className={`rounded-[2px] border overflow-hidden ${border} ${surface}`}>
      {/* Header Bar: Verdict, Authorship, Review Badge, Copy Link */}
      <div
        className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${border} ${
          isReject
            ? dark
              ? 'bg-[#140708]'
              : 'bg-[#FEF2F2]'
            : isProven
              ? dark
                ? 'bg-[#0C140D]'
                : 'bg-[#F0F7F0]'
              : inner
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 font-medium ${
              isReject
                ? 'text-[#E2664B]'
                : isProven
                  ? 'text-[#6E8A6A]'
                  : 'text-[#E0A23A]'
            }`}
          >
            {isReject ? (
              <ShieldAlert className="w-3.5 h-3.5" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            {verdict}
          </span>
          <span
            className={`px-2 py-0.5 rounded-[2px] border text-[10px] ${
              authorship.kind === 'ai'
                ? 'border-[#3A4FD1]/45 bg-[#3A4FD1]/15 text-[#5B78FA]'
                : `${border} ${inner} ${textSecondary}`
            }`}
          >
            {authorship.label}
          </span>
          {reviewBadge && (
            <span
              className={`px-2 py-0.5 rounded-[2px] border text-[10px] ${
                reviewBadge.includes('unreviewed')
                  ? 'border-[#E0A23A]/45 bg-[#E0A23A]/10 text-[#E0A23A]'
                  : 'border-[#6E8A6A]/45 bg-[#6E8A6A]/10 text-[#6E8A6A]'
              }`}
            >
              {reviewBadge}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          <button
            onClick={copyPermalink}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border cursor-pointer transition-colors ${border} ${inner} ${textSecondary} hover:border-[#3A4FD1]`}
          >
            {copiedLink ? <Check className="w-3 h-3 text-[#6E8A6A]" /> : <Link2 className="w-3 h-3" />}
            {copiedLink ? 'Copied link' : 'Copy link'}
          </button>
          {onOpenPermalink && (
            <button
              onClick={() => onOpenPermalink(permalink)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-[2px] border cursor-pointer ${border} ${inner} ${textMuted} hover:text-[#5B78FA]`}
              title="Open shareable case permalink"
            >
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Three Case-File Blocks: THE CLAIM / THE FINDING / THE PROOF */}
      <div className={`grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
        {/* 1. THE CLAIM */}
        <div className="p-4 space-y-1.5">
          <div className={`font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
            The Claim
          </div>
          <div className={`font-mono text-[12.5px] font-medium ${textPrimary}`}>{claim}</div>
          <div className={`text-[11.5px] ${textMuted}`}>
            Recorded from the PR&apos;s own test run before independent blind testing.
          </div>
        </div>

        {/* 2. THE FINDING */}
        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
              The Finding
            </span>
            <span className={`font-mono text-[10px] ${textMuted}`}>{findingKey}</span>
          </div>
          <p className={`text-[13px] leading-[1.5] ${textPrimary}`}>{findingText}</p>
          {aiSummary && aiSummary.text && (
            <div className={`mt-2 pt-2 border-t text-[11.5px] space-y-1 ${border} ${textSecondary}`}>
              <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <span className="inline-flex items-center gap-1 text-[#5B78FA]">
                  <Sparkles className="w-2.5 h-2.5" /> {aiSummary.label}
                </span>
                {aiSummary.artifact_url && (
                  <a
                    href={aiSummary.artifact_url}
                    className="text-[#5B78FA] hover:underline"
                  >
                    evidence artifact
                  </a>
                )}
              </div>
              <p className="leading-[1.45]">{aiSummary.text}</p>
            </div>
          )}
        </div>

        {/* 3. THE PROOF */}
        <div className="p-4 space-y-2">
          <div className={`font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
            The Proof
          </div>

          {breakingInputs.length > 0 ? (
            <div className="space-y-1">
              {breakingInputs.slice(0, 2).map((b, i) => (
                <div
                  key={i}
                  className={`font-mono text-[11px] px-2 py-1 rounded-[2px] border truncate ${
                    dark
                      ? 'border-[#C23B3B]/35 bg-[#140708] text-[#FFA099]'
                      : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                  title={`${b.name}: ${b.error}`}
                >
                  {b.name}
                </div>
              ))}
              {breakingInputs.length > 2 && (
                <div className={`font-mono text-[10px] ${textMuted}`}>
                  +{breakingInputs.length - 2} more failing inputs below
                </div>
              )}
            </div>
          ) : deterministicFindings.length > 0 ? (
            <div className={`font-mono text-[11px] ${textPrimary}`}>
              {deterministicFindings.length} deterministic AST signal(s):{' '}
              {deterministicFindings[0].rule_id} ({deterministicFindings[0].file}:
              {deterministicFindings[0].line})
            </div>
          ) : skipReason || errorReason ? (
            <div className={`font-mono text-[11px] ${textSecondary}`}>
              {skipReason || errorReason}
            </div>
          ) : (
            <div className={`font-mono text-[11px] ${isProven ? 'text-[#6E8A6A]' : textMuted}`}>
              {isProven ? '0 breaking inputs · 0 AST hard-fails' : 'See trace & bundle'}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px]">
            {onJumpTrace && (
              <button
                onClick={onJumpTrace}
                className={`px-2 py-1 rounded-[2px] border cursor-pointer ${border} ${inner} ${textSecondary} hover:border-[#3A4FD1]`}
              >
                View trace
              </button>
            )}
            {bundleUrl && (
              <a
                href={bundleUrl}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-[2px] border ${border} ${inner} text-[#5B78FA] hover:border-[#3A4FD1]`}
              >
                <Download className="w-3 h-3" /> Bundle
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
