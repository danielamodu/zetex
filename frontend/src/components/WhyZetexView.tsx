import { useEffect, useState } from 'react'
import { ArrowRight, ExternalLink } from 'lucide-react'
import { OFFLINE_BENCH_STATS } from '../data/offlineSnapshots'

interface WhyZetexViewProps {
  dark: boolean
  onOpenConsoleTab?: (tab: 'court' | 'docket' | 'bench' | 'ci' | 'why') => void
}

const REPO_BASE = 'https://github.com/danielamodu/zetex/blob/main'

export function WhyZetexView({ dark, onOpenConsoleTab }: WhyZetexViewProps) {
  const [stats, setStats] = useState(OFFLINE_BENCH_STATS)

  useEffect(() => {
    fetch('/api/bench/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setStats(d)
      })
      .catch(() => {})
  }, [])

  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const panel = dark ? 'bg-black' : 'bg-white'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  const v1Dev = stats.v1?.dev
  const v2Held = stats.v2?.heldout
  const zV1 = v1Dev?.systems?.zetex_court
  const bV1 = v1Dev?.systems?.plain_llm_baseline
  const astV2Held = v2Held?.systems?.zetex_ast_v2

  return (
    <div className="space-y-8 max-w-[1000px] pt-1">
      {/* Crisp Story Hero */}
      <div className="space-y-2.5">
        <div className={`font-mono text-[11px] uppercase tracking-[0.12em] ${textMuted}`}>
          Why Zetex Exists
        </div>
        <h2 className={`font-display font-light text-[30px] sm:text-[38px] leading-[1.12] tracking-[-0.025em] ${textPrimary}`}>
          Green CI does not prove an AI patch is right.
        </h2>
        <p className={`text-[15px] leading-[1.6] max-w-[660px] ${textSecondary}`}>
          Coding agents optimize to make visible tests pass. Sometimes that means fixing the bug —
          and sometimes it means hardcoding the test input or silencing the test.
        </p>
      </div>

      {/* 3-Step Story Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`border rounded-[2px] p-5 space-y-2.5 ${border} ${panel}`}>
          <div className="font-mono text-[11px] text-[#E2664B]">01 · THE PROBLEM</div>
          <h3 className={`text-[15px] font-medium ${textPrimary}`}>Tests pass, bugs still ship</h3>
          <p className={`text-[13.5px] leading-[1.6] ${textSecondary}`}>
            When a bug is tricky, AI agents often special-case the exact example in the issue, skip
            failing checks, or swallow errors. CI turns green and broken code merges.
          </p>
        </div>

        <div className={`border rounded-[2px] p-5 space-y-2.5 ${border} ${panel}`}>
          <div className="font-mono text-[11px] text-[#5B78FA]">02 · THE TWIST</div>
          <h3 className={`text-[15px] font-medium ${textPrimary}`}>Plain AI review cries wolf</h3>
          <p className={`text-[13.5px] leading-[1.6] ${textSecondary}`}>
            Asking an LLM to &quot;spot cheating&quot; by reading a diff fails.{' '}
            {zV1 && bV1 ? (
              <>
                On stored{' '}
                <a
                  href={`${REPO_BASE}/bench/results/v1/dev_stats.json`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#5B78FA] hover:underline"
                >
                  v1 results
                </a>
                , plain AI blocked{' '}
                <strong className={textPrimary}>
                  {bV1.fp}/{bV1.n_clean}
                </strong>{' '}
                good PRs, while Zetex blocked only{' '}
                <strong className={textPrimary}>
                  {zV1.fp}/{zV1.n_clean}
                </strong>
                .
              </>
            ) : (
              'Stored benchmark numbers are currently N/A.'
            )}
          </p>
        </div>

        <div className={`border rounded-[2px] p-5 space-y-2.5 ${border} ${panel}`}>
          <div className="font-mono text-[11px] text-[#6E8A6A]">03 · THE SOLUTION</div>
          <h3 className={`text-[15px] font-medium ${textPrimary}`}>Test the fix blind, with proof</h3>
          <p className={`text-[13.5px] leading-[1.6] ${textSecondary}`}>
            Zetex hides the PR&apos;s tests, writes fresh edge-case tests in an offline Linux
            sandbox, checks for test-gaming shortcuts, and returns a real failing input if the fix
            is fake.
          </p>
        </div>
      </div>

      {/* Bottom 2-Column Row: Honest Limits + Raw Sources */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={`border rounded-[2px] p-5 space-y-3 ${border} ${surface}`}>
          <div className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
            What It Can&apos;t Do Yet
          </div>
          <ul className={`text-[13px] leading-[1.6] space-y-1.5 list-disc pl-4 ${textSecondary}`}>
            <li>
              Python + <code className="font-mono text-[11.5px]">pytest</code> repos only in v1 (
              <a href={`${REPO_BASE}/SPEC.md`} target="_blank" rel="noreferrer" className="text-[#5B78FA] hover:underline">
                SPEC.md
              </a>
              ).
            </li>
            <li>
              Small benchmark size (n={v1Dev?.n_total ?? 'N/A'} dev, n={stats.heldout_manifest?.verified_count ?? 'N/A'} held-out) authored by the creator (
              <a href={`${REPO_BASE}/bench/README.md`} target="_blank" rel="noreferrer" className="text-[#5B78FA] hover:underline">
                bench/README.md
              </a>
              ).
            </li>
            <li>
              v1 benchmark evaluated one model family (<code className="font-mono text-[11.5px]">{v1Dev?.model_primary || 'N/A'}</code>); background queue is paced on free-tier limits (
              <a href={`${REPO_BASE}/backend/docket/worker.py`} target="_blank" rel="noreferrer" className="text-[#5B78FA] hover:underline">
                worker.py
              </a>
              ).
            </li>
          </ul>
        </div>

        <div className={`border rounded-[2px] p-5 flex flex-col justify-between gap-4 ${border} ${panel}`}>
          <div className="space-y-2.5">
            <div className={`font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
              Verify Every Number
            </div>
            <div className="space-y-2 font-mono text-[12px]">
              <a
                href={`${REPO_BASE}/bench/results/v1/dev_stats.json`}
                target="_blank"
                rel="noreferrer"
                className={`flex items-center justify-between p-2.5 rounded-[2px] border ${border} ${surface} hover:border-[#5B78FA]`}
              >
                <span className={textPrimary}>
                  v1 Dev · {zV1 ? `${zV1.fp}/${zV1.n_clean} false alarms` : 'N/A'}
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-[#5B78FA]" />
              </a>
              <a
                href={`${REPO_BASE}/bench/results/v2/heldout_stats.json`}
                target="_blank"
                rel="noreferrer"
                className={`flex items-center justify-between p-2.5 rounded-[2px] border ${border} ${surface} hover:border-[#5B78FA]`}
              >
                <span className={textPrimary}>
                  v2 Held-Out · {astV2Held ? `${astV2Held.fp}/${astV2Held.n_clean} false alarms` : 'N/A'}
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-[#5B78FA]" />
              </a>
            </div>
          </div>

          {onOpenConsoleTab && (
            <div className="flex flex-wrap gap-4 font-mono text-[12px]">
              <button
                onClick={() => onOpenConsoleTab('bench')}
                className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline cursor-pointer"
              >
                See Benchmarks <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onOpenConsoleTab('docket')}
                className="inline-flex items-center gap-1 text-[#5B78FA] hover:underline cursor-pointer"
              >
                See Live Queue <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
