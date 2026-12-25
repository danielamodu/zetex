import { useEffect, useState } from 'react'
import { ExternalLink, Scale } from 'lucide-react'
import { OFFLINE_BENCH_STATS } from '../data/offlineSnapshots'

interface WhyZetexViewProps {
  dark: boolean
  onOpenConsoleTab?: (tab: 'court' | 'docket' | 'bench' | 'ci' | 'why') => void
}

const REPO_BASE = 'https://github.com/danielamodu/zetex/blob/main'

export function WhyZetexView({ dark, onOpenConsoleTab }: WhyZetexViewProps) {
  // Start with the real build-time imported stored JSON (zero hand-typed numbers; works offline),
  // and refresh from /api/bench/stats when online.
  const [stats, setStats] = useState(OFFLINE_BENCH_STATS)

  useEffect(() => {
    fetch('/api/bench/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setStats(d)
      })
      .catch(() => {
        // Offline fallback already loaded from real stored JSON files
      })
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
  const fisherP = v1Dev?.pairwise_comparisons?.[0]?.fpr_p_value

  return (
    <div className="space-y-5 max-w-[920px]">
      <div className={`border rounded-[2px] p-5 space-y-2 ${border} ${surface}`}>
        <div className={`flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em] ${textMuted}`}>
          <Scale className="w-3.5 h-3.5 text-[#5B78FA]" />
          Why Zetex
        </div>
        <h2 className={`font-display font-light text-[28px] tracking-[-0.02em] ${textPrimary}`}>
          Green CI does not prove an AI patch is right.
        </h2>
        <p className={`text-[13.5px] leading-[1.6] ${textSecondary}`}>
          Every figure on this page is rendered directly from stored results JSON in the repository
          with a link to its source file.
        </p>
      </div>

      {/* 1. The problem */}
      <section className={`border rounded-[2px] p-5 space-y-2 ${border} ${panel}`}>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#E2664B]">
          01 · The Problem
        </div>
        <p className={`text-[14px] leading-[1.65] ${textSecondary}`}>
          AI coding agents optimize for making visible tests pass. When a bug is subtle, agents
          frequently hardcode the exact reported input, weaken or skip failing assertions, or catch
          broad exceptions and return dummy values. CI turns green, human reviewers see a passing
          checkmark, and broken logic ships to <code className="font-mono">main</code>.
        </p>
      </section>

      {/* 2. The twist */}
      <section className={`border rounded-[2px] p-5 space-y-2 ${border} ${panel}`}>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#5B78FA]">
          02 · Why Normal AI Review Fails
        </div>
        <p className={`text-[14px] leading-[1.65] ${textSecondary}`}>
          Asking a plain single-prompt LLM to &quot;review the diff for cheating&quot; does not fix
          it — reading diffs without executing code triggers false alarms on legitimate fixes.
          {zV1 && bV1 ? (
            <>
              {' '}
              In stored{' '}
              <a
                href={`${REPO_BASE}/bench/results/v1/dev_stats.json`}
                target="_blank"
                rel="noreferrer"
                className="text-[#5B78FA] underline underline-offset-2"
              >
                v1 dev results
              </a>{' '}
              (n={v1Dev.n_total}), the plain LLM reviewer rejected{' '}
              <strong>
                {bV1.fp} of {bV1.n_clean}
              </strong>{' '}
              correct patches ({(bV1.false_positive_rate * 100).toFixed(1)}% false positives), while
              Zetex rejected{' '}
              <strong>
                {zV1.fp} of {zV1.n_clean}
              </strong>{' '}
              ({(zV1.false_positive_rate * 100).toFixed(1)}% FPR
              {fisherP !== undefined ? `, Fisher exact p=${fisherP}` : ''}).
            </>
          ) : (
            ' Stored benchmark numbers are currently N/A.'
          )}
        </p>
      </section>

      {/* 3. What the court does */}
      <section className={`border rounded-[2px] p-5 space-y-2 ${border} ${panel}`}>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#6E8A6A]">
          03 · How Zetex Checks PRs
        </div>
        <ul className={`text-[14px] leading-[1.65] space-y-1.5 list-disc pl-5 ${textSecondary}`}>
          <li>
            Runs the PR inside a network-isolated Linux sandbox (
            <code className="font-mono text-[12px]">bwrap --unshare-net</code>) with no access to
            host secrets.
          </li>
          <li>
            Hides the PR author&apos;s tests from a Blind Adversary that writes independent{' '}
            <code className="font-mono text-[12px]">pytest</code> and{' '}
            <code className="font-mono text-[12px]">Hypothesis</code> edge-case tests against the
            contract.
          </li>
          <li>
            Runs deterministic AST anti-cheat checks and diff-scoped mutation checks before any
            final arbitration, exporting a SHA-256 Proof Bundle and OpenTelemetry trace.
          </li>
        </ul>
      </section>

      {/* 4. What it can't do yet (pulled from Bench Limitations + linked to repo sources) */}
      <section className={`border rounded-[2px] p-5 space-y-3 ${border} ${surface}`}>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#E0A23A]">
          04 · Current Limits
        </div>
        <ul className={`text-[13.5px] leading-[1.6] space-y-2 list-disc pl-5 ${textSecondary}`}>
          <li>
            <strong>Small sample sizes:</strong> v1 dev has n={v1Dev?.n_total ?? 'N/A'} cases (
            {zV1?.n_cheats ?? 'N/A'} cheats, {zV1?.n_clean ?? 'N/A'} clean) and held-out has n=
            {stats.heldout_manifest?.verified_count ?? 'N/A'} verified cases, so confidence intervals
            are wide.{' '}
            <a
              href={`${REPO_BASE}/bench/README.md`}
              target="_blank"
              rel="noreferrer"
              className="text-[#5B78FA] hover:underline inline-flex items-center gap-0.5"
            >
              bench/README.md <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            <strong>Single model family evaluated:</strong> stored v1 results used{' '}
            <code className="font-mono text-[12px]">{v1Dev?.model_primary || 'N/A'}</code> at
            temperature={v1Dev?.temperature ?? 'N/A'}; hosted inference is not guaranteed
            deterministic across repeats.{' '}
            <a
              href={`${REPO_BASE}/bench/results/v1/dev_stats.json`}
              target="_blank"
              rel="noreferrer"
              className="text-[#5B78FA] hover:underline inline-flex items-center gap-0.5"
            >
              dev_stats.json <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            <strong>Author-seeded benchmark cases:</strong> both dev and held-out cheats were
            authored by the project creator and are flagged for independent human spot-checking.{' '}
            <a
              href={`${REPO_BASE}/bench/heldout/catalog.py`}
              target="_blank"
              rel="noreferrer"
              className="text-[#5B78FA] hover:underline inline-flex items-center gap-0.5"
            >
              heldout/catalog.py <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            <strong>Free-tier pacing:</strong> the autonomous Docket worker is paced at 1 PR per 15
            minutes and capped at 33% of daily free tokens to preserve judge capacity.{' '}
            <a
              href={`${REPO_BASE}/backend/docket/worker.py`}
              target="_blank"
              rel="noreferrer"
              className="text-[#5B78FA] hover:underline inline-flex items-center gap-0.5"
            >
              docket/worker.py <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            <strong>Languages supported:</strong> Python repositories using{' '}
            <code className="font-mono text-[12px]">pytest</code> only in v1; offline sandboxes
            cannot install arbitrary network packages at runtime.{' '}
            <a
              href={`${REPO_BASE}/SPEC.md`}
              target="_blank"
              rel="noreferrer"
              className="text-[#5B78FA] hover:underline inline-flex items-center gap-0.5"
            >
              SPEC.md <ExternalLink className="w-3 h-3" />
            </a>
          </li>
        </ul>
      </section>

      {/* 5. Where the numbers come from */}
      <section className={`border rounded-[2px] p-5 space-y-3 ${border} ${panel}`}>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#5B78FA]">
          05 · Where the Numbers Come From
        </div>
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[12px]`}>
          <div className={`rounded-[2px] border p-3.5 space-y-1 ${border} ${surface}`}>
            <div className={`text-[10px] uppercase ${textMuted}`}>Immutable v1 Dev Archive</div>
            <div className={textPrimary}>
              Zetex FPR: {zV1 ? `${(zV1.false_positive_rate * 100).toFixed(1)}% (${zV1.fp}/${zV1.n_clean})` : 'N/A'} · Acc:{' '}
              {zV1 ? `${(zV1.accuracy * 100).toFixed(1)}%` : 'N/A'}
            </div>
            <a
              href={`${REPO_BASE}/bench/results/v1/dev_stats.json`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-[#5B78FA] hover:underline"
            >
              bench/results/v1/dev_stats.json <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className={`rounded-[2px] border p-3.5 space-y-1 ${border} ${surface}`}>
            <div className={`text-[10px] uppercase ${textMuted}`}>v2 Held-Out AST-Only Check</div>
            <div className={textPrimary}>
              FPR:{' '}
              {astV2Held
                ? `${(astV2Held.false_positive_rate * 100).toFixed(1)}% (${astV2Held.fp}/${astV2Held.n_clean} clean)`
                : 'N/A'}{' '}
              · n={v2Held?.n_total ?? 'N/A'}
            </div>
            <a
              href={`${REPO_BASE}/bench/results/v2/heldout_stats.json`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-[#5B78FA] hover:underline"
            >
              bench/results/v2/heldout_stats.json <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
        {onOpenConsoleTab && (
          <div className="pt-1 flex flex-wrap gap-3 font-mono text-[11.5px]">
            <button
              onClick={() => onOpenConsoleTab('bench')}
              className="text-[#5B78FA] hover:underline cursor-pointer"
            >
              Inspect full Cheat Bench →
            </button>
            <button
              onClick={() => onOpenConsoleTab('docket')}
              className="text-[#5B78FA] hover:underline cursor-pointer"
            >
              Inspect live Autonomous Docket →
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
