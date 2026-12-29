import { ArrowRight } from 'lucide-react'
import { type AttemptStep } from '../lib/caseFile'

interface RetryTimelineProps {
  dark: boolean
  attempts: AttemptStep[]
}

export function RetryTimeline({ dark, attempts }: RetryTimelineProps) {
  if (!attempts || attempts.length === 0) return null

  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  return (
    <div
      className={`rounded-[2px] border px-3.5 py-2 flex flex-wrap items-center gap-2 font-mono text-[11px] ${border} ${surface}`}
    >
      {attempts.map((step, idx) => (
        <div key={step.attempt} className="inline-flex flex-wrap items-center gap-2">
          <span className={textPrimary}>Attempt {step.attempt}</span>
          <span className={textMuted}>{step.model_used || 'model not recorded'}</span>
          <span className={textMuted}>{step.tokens_used.toLocaleString()} tok</span>
          <span
            className={`px-1.5 py-0.5 rounded-[2px] text-[10px] ${
              step.verdict === 'PROVEN'
                ? 'bg-[#6E8A6A]/15 text-[#6E8A6A]'
                : step.verdict === 'REJECTED_WITH_EVIDENCE'
                  ? 'bg-[#C23B3B]/15 text-[#E2664B]'
                  : 'bg-[#E0A23A]/15 text-[#E0A23A]'
            }`}
          >
            {step.verdict}
          </span>
          {step.counterexample_handed_over && attempts.length > 1 && (
            <span className={`text-[10.5px] ${dark ? 'text-[#FFA099]' : 'text-[#991B1B]'}`}>
              ({step.counterexample_handed_over})
            </span>
          )}
          {idx < attempts.length - 1 && <ArrowRight className={`w-3.5 h-3.5 ${textMuted}`} />}
        </div>
      ))}
    </div>
  )
}
