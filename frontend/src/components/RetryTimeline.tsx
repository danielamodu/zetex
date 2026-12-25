import { ArrowRight, Sparkles } from 'lucide-react'
import { type AttemptStep } from '../lib/caseFile'

interface RetryTimelineProps {
  dark: boolean
  attempts: AttemptStep[]
}

export function RetryTimeline({ dark, attempts }: RetryTimelineProps) {
  if (!attempts || attempts.length === 0) return null

  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const inner = dark ? 'bg-black' : 'bg-white'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  return (
    <section className={`rounded-[2px] border p-4 space-y-3 ${border} ${surface}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
        <span className={`uppercase tracking-[0.1em] ${textMuted}`}>
          Case History ({attempts.length === 1 ? 'Single Attempt · No Retry Executed' : `${attempts.length} Attempts Recorded`})
        </span>
        <span className={textMuted}>Strictly from stored attempt records</span>
      </div>

      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
        {attempts.map((step, idx) => (
          <div key={step.attempt} className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 flex-1">
            <div className={`flex-1 rounded-[2px] border p-3 space-y-1.5 font-mono text-[11px] ${border} ${inner}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`font-medium ${textPrimary}`}>Attempt {step.attempt}</span>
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
              </div>
              <div className={`text-[10.5px] flex flex-wrap gap-x-3 gap-y-0.5 ${textMuted}`}>
                <span>model: {step.model_used || 'N/A'}</span>
                <span>{step.tokens_used.toLocaleString()} tok</span>
                <span>{step.timestamp || 'N/A'}</span>
              </div>
              {step.counterexample_handed_over && (
                <div className={`pt-1 text-[10.5px] ${dark ? 'text-[#FFA099]' : 'text-[#991B1B]'}`}>
                  Counterexample handed over: <code>{step.counterexample_handed_over}</code>
                </div>
              )}
              {step.ai_summary?.text && (
                <div className={`pt-1 text-[10.5px] font-sans ${textSecondary}`}>
                  <span className="inline-flex items-center gap-1 font-mono text-[9.5px] text-[#5B78FA] mr-1.5">
                    <Sparkles className="w-2.5 h-2.5" /> {step.ai_summary.label}
                  </span>
                  {step.ai_summary.text}
                </div>
              )}
            </div>

            {idx < attempts.length - 1 && (
              <div className={`flex items-center justify-center ${textMuted}`}>
                <ArrowRight className="w-4 h-4 rotate-90 md:rotate-0" />
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
