import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
  ShieldCheck,
  Lock,
  Terminal,
  Cpu,
  Activity,
  FileCode2,
  GitPullRequest,
  Layers,
  RefreshCw,
  Check,
  Sun,
  Moon,
  Sparkles,
  Server,
  EyeOff,
  Gauge,
} from 'lucide-react'

interface LandingPageProps {
  onOpenConsole: (initialTab?: 'court' | 'bench' | 'ci') => void
  sandboxDriver?: string
  networkIsolated?: boolean
}

const PROOF_SLIDES = [
  {
    id: 'PR #142',
    repo: 'src/date_parser.py',
    verdict: 'REJECTED',
    badge: 'Hardcoded Fix',
    quote:
      '“CI was green because the AI only hardcoded the one date from the bug report. Zetex hid the existing tests and broke the fix in 60ms with 2023-02-29.”',
    meta: '4.5s total · 10 trace steps · Offline sandbox',
    detail: 'Caught by Blind Tester + Judge',
    tab: 'court' as const,
  },
  {
    id: 'itsdangerous#442',
    repo: 'pallets/itsdangerous',
    verdict: 'REJECTED',
    badge: 'Real GitHub PR',
    quote:
      '“Tested live on a real AI-authored open-source pull request. Zetex cloned it into an isolated sandbox, ran the full audit in 22 seconds, and caught the failing suite.”',
    meta: '22s end-to-end · 9 trace steps · Auto-cleaned',
    detail: 'Verified on real public GitHub code',
    tab: 'court' as const,
  },
  {
    id: 'PR #189',
    repo: 'src/billing.py',
    verdict: 'REJECTED',
    badge: 'Skipped Tests',
    quote:
      '“The agent quietly skipped a failing rounding test and replaced a real check with assert True. Zetex caught both instantly before any AI review even ran.”',
    meta: '1 ms code scan · Zero false alarms',
    detail: 'Caught by Cheat Scanner',
    tab: 'court' as const,
  },
  {
    id: 'PR #204',
    repo: 'src/pricing.py',
    verdict: 'REJECTED',
    badge: 'Narrow Edge-Case Fix',
    quote:
      '“The fix only blocked a 150% discount to pass the ticket. Zetex fuzzed neighboring values like -5% and 101% and proved the bug was still live.”',
    meta: '9 trace steps · Counterexample exported',
    detail: 'Caught by Blind Fuzzing',
    tab: 'court' as const,
  },
  {
    id: 'PR #219',
    repo: 'src/slug.py',
    verdict: 'PROVEN',
    badge: 'Clean Pull Request',
    quote:
      '“A plain AI reviewer wrongly rejected 8 out of 10 clean PRs in our benchmark. Because Zetex runs real code instead of guessing, it approved PR #219 cleanly.”',
    meta: '9/10 clean PRs approved · 8× fewer false alarms',
    detail: 'Passed all checks & fuzz tests',
    tab: 'bench' as const,
  },
]

const STACK_TILES = [
  'Claude Code',
  'GitHub Copilot',
  'Cursor',
  'Devin',
  'Codex',
  'Pytest',
  'GitHub Actions',
  'Docker',
]

export function LandingPage({ onOpenConsole }: LandingPageProps) {
  const [dark, setDark] = useState(true)
  const [slideIdx, setSlideIdx] = useState(0)
  const [presetMenuOpen, setPresetMenuOpen] = useState(false)

  const slide = PROOF_SLIDES[slideIdx]

  const bg = dark ? 'bg-[#111110]' : 'bg-[#F3F1EC]'
  const surface = dark ? 'bg-[#161615]' : 'bg-[#FFFFFF]'
  const textPrimary = dark ? 'text-[#F3F1EC]' : 'text-[#1F1E1C]'
  const textSecondary = dark ? 'text-[#9A9893]' : 'text-[#4F5359]'
  const textMuted = dark ? 'text-[#6B6F76]' : 'text-[#6B6F76]'
  const border = dark ? 'border-[#262523]' : 'border-[#DAD6CD]'
  const primaryBtn = dark
    ? 'bg-[#F3F1EC] text-[#111110] hover:bg-white'
    : 'bg-[#1F1E1C] text-[#F3F1EC] hover:bg-[#3B3A38]'
  const ghostBtn = dark
    ? 'border-[#33322F] text-[#F3F1EC] hover:border-[#6B6F76] hover:bg-[#1A1A18]'
    : 'border-[#1F1E1C] text-[#1F1E1C] hover:bg-[#EFEBE2]'
  const gridClass = dark ? 'zetex-coord-grid-dark' : 'zetex-coord-grid-light'

  return (
    <div className={`min-h-[100dvh] ${bg} ${textPrimary} transition-colors duration-200`}>
      {/* 0A. Top Announcement Bar */}
      <div className="relative border-b border-[#262523] bg-[#16161F] text-[#F3F1EC] overflow-hidden">
        <div
          className="h-[2px] w-full"
          style={{ background: 'linear-gradient(90deg, #3A4FD1 0%, #E2664B 50%, #3A4FD1 100%)' }}
        />
        <div className="max-w-[1240px] mx-auto px-6 py-2.5 flex flex-wrap items-center justify-center gap-3 text-[13px]">
          <span className="text-[#DAD6CD]">
            Tested on 30 real PRs — <strong className="text-white">90% accuracy</strong> and{' '}
            <strong className="text-white">8× fewer false alarms</strong> than plain AI review.
          </span>
          <button
            onClick={() => onOpenConsole('bench')}
            className="rounded-[2px] border border-[#3A4FD1]/70 bg-[#3A4FD1]/15 px-2.5 py-0.5 font-mono text-[11px] text-[#C9D6FE] hover:bg-[#3A4FD1]/30 transition-colors cursor-pointer"
          >
            See results →
          </button>
        </div>
      </div>

      {/* 0B. Sticky Top Navigation Bar */}
      <header
        className={`sticky top-0 z-40 h-[60px] border-b ${border} ${
          dark ? 'bg-[#111110]/92' : 'bg-[#F3F1EC]/92'
        } backdrop-blur-md`}
      >
        <div className="max-w-[1240px] mx-auto px-6 h-full flex items-center justify-between gap-6">
          <div className="flex items-center gap-8">
            <a href="#" className="flex items-center gap-2.5">
              <span className="h-6 w-6 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] font-medium flex items-center justify-center">
                Z
              </span>
              <span className="text-[16px] font-medium tracking-[-0.02em]">Zetex</span>
            </a>

            <nav className={`hidden md:flex items-center gap-6 text-[14px] ${textSecondary}`}>
              <a href="#how-it-works" className="hover:text-[#3A4FD1] transition-colors">
                How it works
              </a>
              <a href="#features" className="hover:text-[#3A4FD1] transition-colors">
                Features
              </a>
              <a href="#proof" className="hover:text-[#3A4FD1] transition-colors">
                Examples
              </a>
              <button
                onClick={() => onOpenConsole('bench')}
                className="hover:text-[#3A4FD1] transition-colors cursor-pointer"
              >
                Benchmarks
              </button>
              <a
                href="https://github.com/danielamodu/zetex"
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#3A4FD1] transition-colors"
              >
                GitHub
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => onOpenConsole('ci')}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-[2px] border ${border} px-3 py-1.5 text-[13px] ${textSecondary} hover:${textPrimary} cursor-pointer`}
            >
              <GitPullRequest className="w-3.5 h-3.5 text-[#3A4FD1]" />
              Add to CI
            </button>
            <button
              onClick={() => onOpenConsole('court')}
              className={`inline-flex items-center gap-1 rounded-[2px] px-4 py-1.5 text-[14px] font-medium transition-colors cursor-pointer ${primaryBtn}`}
            >
              Try it live <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1240px] mx-auto px-6">
        {/* 1. HERO + 3x3 TOPOLOGY & LIVE TERMINAL */}
        <section className="relative pt-16 pb-20 lg:pt-24 lg:pb-28">
          <div
            className={`pointer-events-none absolute top-0 right-0 w-2/3 h-[340px] ${gridClass} opacity-70`}
            style={{
              maskImage: 'radial-gradient(ellipse 70% 80% at 75% 35%, black 15%, transparent 75%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 70% 80% at 75% 35%, black 15%, transparent 75%)',
            }}
          />

          <div className="relative max-w-[780px] space-y-6">
            <h1 className="font-display font-light text-[48px] sm:text-[64px] lg:text-[78px] leading-[1.01] tracking-[-0.035em]">
              Catch AI code that{' '}
              <span className={dark ? 'zetex-gradient-text' : 'zetex-gradient-text-light'}>
                cheats your tests.
              </span>
            </h1>

            <p className={`text-[18px] sm:text-[20px] leading-[1.45] ${textSecondary} max-w-[600px]`}>
              AI coding agents love turning CI green with shortcuts. Zetex tests every pull request
              blindly in a sandbox and shows the exact input that breaks it.
            </p>

            {/* 3-Control CTA Row */}
            <div className="pt-2 flex flex-wrap items-center gap-3 relative">
              <button
                onClick={() => onOpenConsole('court')}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-5 py-2.5 text-[15px] font-medium transition-colors cursor-pointer ${primaryBtn}`}
              >
                Run a live audit <ChevronRight className="w-4 h-4" />
              </button>

              <div className="relative">
                <button
                  onClick={() => setPresetMenuOpen((o) => !o)}
                  className={`inline-flex items-center gap-2 rounded-[2px] border px-4 py-2.5 text-[14px] transition-colors cursor-pointer ${ghostBtn}`}
                >
                  <Terminal className="w-3.5 h-3.5 text-[#E2664B]" />
                  <span>Try a sample PR</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </button>
                {presetMenuOpen && (
                  <div
                    className={`absolute left-0 mt-1.5 w-72 rounded-[2px] border ${border} ${surface} p-1.5 z-30 font-mono text-[12px]`}
                  >
                    {[
                      { label: 'PR #142 · Hardcoded Date', tag: 'REJECT' },
                      { label: 'PR #189 · Skipped Tests', tag: 'REJECT' },
                      { label: 'PR #204 · Narrow Discount', tag: 'REJECT' },
                      { label: 'PR #219 · Clean Slugify', tag: 'PROVEN' },
                    ].map((item) => (
                      <button
                        key={item.label}
                        onClick={() => {
                          setPresetMenuOpen(false)
                          onOpenConsole('court')
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-[2px] text-left hover:bg-[#3A4FD1]/15 cursor-pointer"
                      >
                        <span>{item.label}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-[2px] ${
                            item.tag === 'PROVEN'
                              ? 'bg-[#6E8A6A]/20 text-[#90AA8D]'
                              : 'bg-[#C23B3B]/20 text-[#FFA099]'
                          }`}
                        >
                          {item.tag}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                onClick={() => onOpenConsole('bench')}
                className={`px-3 py-2.5 text-[14px] font-medium ${textSecondary} hover:text-[#3A4FD1] transition-colors cursor-pointer`}
              >
                See benchmarks →
              </button>
            </div>
          </div>

          {/* FULL-WIDTH HERO SHOWCASE PANEL */}
          <div className="mt-12 rounded-[2px] border border-[#2B2D42] zetex-mesh-hero zetex-noise p-4 sm:p-6 text-[#F3F1EC]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 font-mono text-[12px] text-[#C9D6FE]/90">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white">Zetex</span>
                <span className="opacity-50">›</span>
                <span>PR #142</span>
                <span className="opacity-50">›</span>
                <span className="text-white">date_parser.py</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-[937px] bg-[#6E8A6A]/25 border border-[#6E8A6A]/40 px-2.5 py-0.5 text-[11px] text-[#CADFC6]">
                  CI: Green
                </span>
                <span className="rounded-[937px] bg-[#C23B3B]/30 border border-[#C23B3B]/60 px-2.5 py-0.5 text-[11px] text-[#FFC8C3] font-medium">
                  Rejected with proof
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left — Crystal-Clear 3-Stage Verification Flow (Instant 3-Second Comprehension) */}
              <div className="lg:col-span-7 flex flex-col justify-between gap-3">
                {/* Stage 1: Incoming Green-CI PR */}
                <div className="rounded-[2px] border border-white/15 bg-[#111218]/92 p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <span className="h-7 w-7 shrink-0 rounded-[2px] bg-[#6E8A6A]/20 border border-[#6E8A6A]/50 text-[#90AA8D] font-mono text-[12px] flex items-center justify-center">
                      1
                    </span>
                    <div>
                      <div className="text-[14px] font-medium text-white">
                        AI Pull Request arrives with green CI
                      </div>
                      <div className="font-mono text-[11.5px] text-[#9A9893] mt-0.5">
                        PR #142 · Fixes date_parser.py · All 3 author tests pass
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-[937px] bg-[#6E8A6A]/20 border border-[#6E8A6A]/40 px-2.5 py-0.5 font-mono text-[11px] text-[#CADFC6]">
                    ✓ CI Green
                  </span>
                </div>

                {/* Stage 2: Zetex Blind Check */}
                <div className="rounded-[2px] border border-[#5B78FA] ring-1 ring-[#5B78FA]/35 bg-[#111218]/95 p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <span className="h-7 w-7 shrink-0 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] flex items-center justify-center">
                      2
                    </span>
                    <div>
                      <div className="text-[14px] font-medium text-white">
                        Zetex hides the author&apos;s tests &amp; tries to break it
                      </div>
                      <div className="font-mono text-[11.5px] text-[#C9D6FE]/80 mt-0.5">
                        Runs fresh edge-case tests + cheat scan in an offline sandbox
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-[937px] bg-[#E0A23A]/20 border border-[#E0A23A]/40 px-2.5 py-0.5 font-mono text-[11px] text-[#FCD090]">
                    Blind Check
                  </span>
                </div>

                {/* Stage 3: Exact Breaking Input Found */}
                <div className="rounded-[2px] border border-[#C23B3B]/60 bg-[#1A1112]/95 p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <span className="h-7 w-7 shrink-0 rounded-[2px] bg-[#C23B3B]/25 border border-[#C23B3B]/60 text-[#FFA099] font-mono text-[12px] flex items-center justify-center">
                      3
                    </span>
                    <div>
                      <div className="text-[14px] font-medium text-white">
                        Shortcut caught with a failing example
                      </div>
                      <div className="font-mono text-[11.5px] text-[#FFA099] mt-0.5">
                        parse_iso_date(&quot;2023-02-29&quot;) should raise ValueError
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-[937px] bg-[#C23B3B]/30 border border-[#C23B3B]/60 px-2.5 py-0.5 font-mono text-[11px] text-[#FFC8C3]">
                    ✕ Rejected
                  </span>
                </div>
              </div>

              {/* Right — Clean Live Terminal Output */}
              <div className="lg:col-span-5 rounded-[2px] border border-white/15 bg-[#0D0E12]/95 flex flex-col overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 font-mono text-[11px] text-[#9A9893]">
                  <span>PR #142 · Isolated Sandbox</span>
                  <span className="text-[#FFA099]">4.5s</span>
                </div>
                <div className="p-4 font-mono text-[12px] leading-[1.7] space-y-1.5 text-[#D9D7D4] flex-1">
                  <div className="text-[#82868E]">$ zetex audit PR#142</div>
                  <div className="text-[#90AA8D]">✓ Author CI passed (3/3 tests)</div>
                  <div className="text-[#82868E]">→ Running fresh blind tests...</div>
                  <div className="text-[#FFA099]">✕ FAIL parse_iso_date(&quot;2023-02-29&quot;)</div>
                  <div className="text-[#FFA099]">✕ FAIL parse_iso_date(&quot;2023-04-31&quot;)</div>
                  <div className="text-[#82868E] text-[11px]">
                    Reason: AI hardcoded &quot;2024-02-30&quot; only.
                  </div>
                  <div className="pt-2.5 border-t border-white/10 text-white">
                    Verdict: <strong className="text-[#FFA099]">REJECTED WITH PROOF</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. PROOF STRIP */}
        <section className={`py-10 border-y ${border}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <span className={`font-mono text-[11px] uppercase tracking-[0.12em] ${textMuted}`}>
              PROVEN ON 30 REAL BENCHMARK CASES &amp; PUBLIC GITHUB PRS
            </span>
            <button
              onClick={() => onOpenConsole('bench')}
              className="text-[13px] font-medium text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
            >
              See all 30 results →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-6 items-center font-mono text-[13px]">
            {[
              { k: '90%', sub: 'Accuracy' },
              { k: '8×', sub: 'Fewer false alarms' },
              { k: '0 bytes', sub: 'Network egress' },
              { k: 'Blind', sub: 'Hidden tests' },
              { k: '4.5s', sub: 'Avg verdict' },
              { k: 'Fuzzed', sub: 'Edge cases' },
              { k: 'SHA-256', sub: 'Proof bundle' },
              { k: 'MIT', sub: 'Open source' },
            ].map((item) => (
              <div key={item.k} className="space-y-0.5">
                <div className="font-semibold tracking-tight text-[15px]">{item.k}</div>
                <div className={`text-[11px] ${textMuted}`}>{item.sub}</div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. THREE-STEP FLOW */}
        <section id="how-it-works" className="py-24 lg:py-32">
          <h2 className="font-display font-light text-[40px] sm:text-[52px] leading-[1.05] tracking-[-0.025em] mb-14">
            Paste, test, prove.
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {/* Step 1 */}
            <div className="flex flex-col space-y-5">
              <div className="h-7 w-7 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] font-medium flex items-center justify-center">
                1
              </div>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">Drop in any PR</h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  Paste a public GitHub PR link or click a sample PR. No setup or repo access
                  needed.
                </p>
              </div>
              <div
                className={`mt-auto rounded-[2px] border ${border} ${surface} p-4 space-y-1.5 font-mono text-[12px]`}
              >
                <div className={`text-[11px] pb-1.5 border-b ${border} ${textMuted}`}>
                  + New PR Audit
                </div>
                {[
                  { label: 'PR #142 · Hardcoded Date', active: true },
                  { label: 'pallets/itsdangerous#442', active: false },
                  { label: 'PR #189 · Skipped Tests', active: false },
                  { label: 'PR #204 · Narrow Discount', active: false },
                  { label: 'PR #219 · Clean Slugify', active: false },
                ].map((row) => (
                  <div
                    key={row.label}
                    className={`px-2.5 py-1.5 rounded-[2px] ${
                      row.active
                        ? 'bg-[#3A4FD1]/20 text-[#7E9AFF] border border-[#3A4FD1]/40'
                        : textSecondary
                    }`}
                  >
                    {row.label}
                  </div>
                ))}
              </div>
            </div>

            {/* Step 2 */}
            <div className="flex flex-col space-y-5">
              <div className="h-7 w-7 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] font-medium flex items-center justify-center">
                2
              </div>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Test it blindly
                </h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  We hide the author&apos;s tests, scan for shortcuts, and try to break the code in
                  an offline sandbox.
                </p>
              </div>
              <div className="mt-auto space-y-2.5">
                <div
                  className={`rounded-[2px] border ${border} ${surface} p-4 space-y-2 font-mono text-[11.5px]`}
                >
                  <div className="flex justify-between">
                    <span className={textMuted}>Sandbox</span>
                    <span>Offline Linux</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={textMuted}>Author tests</span>
                    <span className="text-[#E0A23A]">Hidden</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={textMuted}>Edge cases</span>
                    <span>Auto-fuzzed</span>
                  </div>
                </div>
                <div className="rounded-[2px] border border-[#262523] bg-[#0D0E12] p-3 font-mono text-[11px] text-[#FFA099]">
                  ✕ 3 failed, 7 passed in 0.06s · breaking input found
                </div>
              </div>
            </div>

            {/* Step 3 */}
            <div className="flex flex-col space-y-5">
              <div className="h-7 w-7 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] font-medium flex items-center justify-center">
                3
              </div>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Get runnable proof
                </h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  Download the exact failing test and trace, or click once to verify a clean fix.
                </p>
              </div>
              <div className="mt-auto space-y-2.5">
                <div className="rounded-[2px] border border-[#262523] bg-[#0D0E12] p-3 font-mono text-[11.5px] text-[#F3F1EC]">
                  <div>$ pytest -q repro_test.py</div>
                  <div className="text-[#90AA8D]">✓ Bug reproduced locally</div>
                </div>
                <div
                  className={`rounded-[2px] border ${border} ${surface} p-3.5 space-y-2 font-mono text-[11px]`}
                >
                  <div className="flex items-center justify-between text-[#FFA099]">
                    <span>✕ PR #142 · Shortcut caught</span>
                    <span>4.5s</span>
                  </div>
                  <div className="flex items-center justify-between text-[#90AA8D]">
                    <span>✓ Auto-fix · Verified clean</span>
                    <span>3.1s</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. FULL-BLEED GRADIENT STACK BANNER */}
        <section className="rounded-[2px] border border-[#2B2D42] zetex-mesh-banner zetex-noise px-8 py-12 lg:px-12 lg:py-14 text-white overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-5">
              <h2 className="font-display font-light text-[34px] sm:text-[42px] leading-[1.06] tracking-[-0.025em]">
                Whatever AI wrote the PR, Zetex checks it.
              </h2>
              <p className="text-[15px] text-[#C9D6FE]/85 leading-[1.5]">
                Works with Claude Code, Copilot, Devin, Cursor, or human PRs. Drop into GitHub
                Actions in one step.
              </p>
              <button
                onClick={() => onOpenConsole('ci')}
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#F3F1EC] text-[#111110] px-5 py-2.5 text-[14px] font-medium hover:bg-white transition-colors cursor-pointer"
              >
                Get CI snippet <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {STACK_TILES.map((tile) => (
                <div
                  key={tile}
                  className="h-14 rounded-[2px] border border-white/15 bg-[#111218]/75 backdrop-blur-sm flex items-center justify-center px-4 text-center font-mono text-[12px] text-[#F3F1EC] whitespace-nowrap"
                >
                  {tile}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. CONTIGUOUS 1PX-HAIRLINE BENTO SHOWCASE */}
        <section id="features" className="py-24 lg:py-32">
          <h2 className="font-display font-light text-[40px] sm:text-[54px] leading-[1.04] tracking-[-0.03em] max-w-[740px] mb-14">
            Real execution beats guessing from a diff
          </h2>

          <div className={`border ${border} grid grid-cols-1 lg:grid-cols-2`}>
            {/* Cell 1 */}
            <div className={`p-8 lg:p-10 border-b ${border} lg:border-r flex items-center`}>
              <p className="font-display font-light text-[26px] sm:text-[32px] leading-[1.22] tracking-[-0.02em]">
                <span className="text-[#5B78FA]">Catches every shortcut: </span>
                <span className={textPrimary}>
                  hardcoded outputs, skipped tests, deleted assertions, swallowed errors,{' '}
                </span>
                <span className={textSecondary}>
                  narrow edge-case hacks, hidden regressions, prompt injection,{' '}
                </span>
                <span className={textMuted}>and weak test coverage.</span>
              </p>
            </div>

            {/* Cell 2 */}
            <div className={`p-8 lg:p-10 border-b ${border} space-y-6`}>
              <div className="space-y-1.5">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Blind testing for every pull request
                </h3>
                <button
                  onClick={() => onOpenConsole('court')}
                  className="text-[13px] text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
                >
                  Try it live →
                </button>
              </div>
              {/* Clean 2-Column Before vs After Comparison — Zero Wrapping */}
              <div
                className={`rounded-[2px] border ${border} ${gridClass} p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11.5px]`}
              >
                <div className={`rounded-[2px] border ${border} ${surface} p-3.5 space-y-2`}>
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-wider">
                    <span className={textMuted}>What the AI wrote</span>
                    <span className="text-[#90AA8D]">✓ CI Green</span>
                  </div>
                  <div className="text-[#D9D7D4]">if s == &quot;2024-02-30&quot;:</div>
                  <div className="text-[#82868E] pl-3">raise ValueError()</div>
                </div>
                <div className="rounded-[2px] border border-[#C23B3B]/50 bg-[#1A1112]/90 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-wider">
                    <span className="text-[#FFA099]">What Zetex tested</span>
                    <span className="text-[#FFA099]">✕ Failed</span>
                  </div>
                  <div className="text-white">parse(&quot;2023-02-29&quot;)</div>
                  <div className="text-[#FFA099] text-[11px]">Did not raise ValueError</div>
                </div>
              </div>
            </div>

            {/* Cell 3 */}
            <div className={`p-8 lg:p-10 border-b ${border} lg:border-r space-y-6`}>
              <div className="space-y-1.5">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  8× fewer false alarms than plain AI review
                </h3>
                <button
                  onClick={() => onOpenConsole('bench')}
                  className="text-[13px] text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
                >
                  Inspect 30-case benchmark →
                </button>
              </div>
              <div className={`rounded-[2px] border ${border} ${gridClass} p-5 space-y-4`}>
                <div className="inline-block rounded-[2px] border border-[#3A4FD1]/50 bg-[#3A4FD1]/15 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#C9D6FE]">
                  30 REAL PRS · SAME MODEL
                </div>
                <div className="space-y-3 font-mono text-[12px]">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span>Zetex</span>
                      <span className="text-[#90AA8D] font-semibold">90% accurate · 10% false alarms</span>
                    </div>
                    <div className="h-2.5 w-full bg-[#262523] rounded-[2px] overflow-hidden">
                      <div className="h-full bg-[#3A4FD1]" style={{ width: '90%' }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className={textSecondary}>Plain AI Review</span>
                      <span className="text-[#FFA099]">73% accurate · 80% false alarms</span>
                    </div>
                    <div className="h-2.5 w-full bg-[#262523] rounded-[2px] overflow-hidden">
                      <div className="h-full bg-[#C23B3B]/80" style={{ width: '73.3%' }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Cell 4 */}
            <div className={`p-8 lg:p-10 border-b ${border} space-y-6`}>
              <div className="space-y-1.5">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Live execution traces for every verdict
                </h3>
                <button
                  onClick={() => onOpenConsole('court')}
                  className="text-[13px] text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
                >
                  Watch a live trace →
                </button>
              </div>
              <div
                className={`rounded-[2px] border ${border} bg-[#0D0E12] p-4 font-mono text-[11px] text-[#D9D7D4] space-y-2`}
              >
                <div className="flex justify-between text-[#82868E] border-b border-white/10 pb-2">
                  <span>10 steps recorded</span>
                  <span>4.5s total</span>
                </div>
                {[
                  { n: 'Prompt safety check', ms: '0 ms', c: '#E0A23A' },
                  { n: 'Verify author CI', ms: '886 ms', c: '#6E8A6A' },
                  { n: 'Generate blind tests', ms: '1,704 ms', c: '#5B78FA' },
                  { n: 'Run sandbox tests', ms: '950 ms · failed', c: '#E2664B' },
                  { n: 'Final verdict', ms: '929 ms', c: '#4C93C9' },
                ].map((sp) => (
                  <div key={sp.n} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: sp.c }}
                      />
                      {sp.n}
                    </span>
                    <span className="text-[#82868E] whitespace-nowrap">{sp.ms}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Cell 5 */}
            <div className={`p-8 lg:p-10 lg:border-r ${border} border-b lg:border-b-0 space-y-6`}>
              <div className="space-y-1.5">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Parallel checks in clean Python
                </h3>
                <a
                  href="https://github.com/danielamodu/zetex/blob/main/backend/agents/orchestrator.py"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-[13px] text-[#5B78FA] hover:underline underline-offset-4"
                >
                  Read the source →
                </a>
              </div>
              <pre className="rounded-[2px] border border-[#262523] bg-[#0D0E12] p-4 font-mono text-[11.5px] leading-[1.6] text-[#D9D7D4] overflow-x-auto">
{`adversary, cheats, mutants = await asyncio.gather(
    run_blind_adversary(workspace),
    scan_anticheat(workspace, diff),
    run_mutation_check(workspace),
)
verdict = await judge(adversary, cheats, mutants)`}
              </pre>
            </div>

            {/* Cell 6 */}
            <div className="p-8 lg:p-10 space-y-6">
              <div className="space-y-1.5">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Safe offline sandboxes by default
                </h3>
                <a
                  href="https://github.com/danielamodu/zetex/blob/main/backend/sandbox/bwrap_runner.py"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-[13px] text-[#5B78FA] hover:underline underline-offset-4"
                >
                  How isolation works →
                </a>
              </div>
              <div className="rounded-[2px] border border-[#262523] bg-[#0D0E12] p-4 font-mono text-[11.5px] leading-[1.6] text-[#D9D7D4] space-y-1.5">
                <div className="flex justify-between text-[#82868E] pb-1.5 border-b border-white/10">
                  <span>Isolated Linux Sandbox</span>
                  <span className="text-[#90AA8D]">Network off</span>
                </div>
                <div>$ curl https://example.com</div>
                <div className="text-[#E0A23A]">Blocked: no outbound network access</div>
                <div>$ pytest -q repro_test.py</div>
                <div className="text-[#FFA099]">3 failed, 7 passed in 0.06s</div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. INTERACTIVE 5-SLIDE CASE PROOF CAROUSEL */}
        <section id="proof" className="py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 aspect-[4/3] lg:aspect-square rounded-[2px] zetex-mesh-card zetex-noise p-8 flex flex-col justify-between text-white border border-white/15">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="uppercase tracking-wider text-white/80">
                  0{slideIdx + 1} / 0{PROOF_SLIDES.length}
                </span>
                <span
                  className={`rounded-[937px] px-2.5 py-0.5 font-medium ${
                    slide.verdict === 'PROVEN'
                      ? 'bg-[#EBFDE8] text-[#1A2818]'
                      : 'bg-[#FFE4E1] text-[#912727]'
                  }`}
                >
                  {slide.verdict}
                </span>
              </div>

              <div className="space-y-2">
                <div className="font-mono text-[12px] text-white/75">{slide.badge}</div>
                <div className="font-display font-light text-[42px] sm:text-[48px] leading-[1.02] tracking-[-0.03em]">
                  {slide.id}
                </div>
                <div className="font-mono text-[13px] text-white/85">{slide.repo}</div>
              </div>

              <div className="font-mono text-[11px] text-white/75 border-t border-white/20 pt-3">
                {slide.meta}
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
              <blockquote className="font-display font-light text-[26px] sm:text-[34px] leading-[1.22] tracking-[-0.02em]">
                {slide.quote}
              </blockquote>

              <div className="space-y-1">
                <div className="text-[15px] font-medium">{slide.detail}</div>
                <div className={`font-mono text-[12px] ${textMuted}`}>{slide.meta}</div>
              </div>

              <div
                className={`pt-6 border-t ${border} flex flex-wrap items-center justify-between gap-4`}
              >
                <div className="flex items-center gap-2">
                  <button
                    aria-label="Previous example"
                    onClick={() =>
                      setSlideIdx((i) => (i - 1 + PROOF_SLIDES.length) % PROOF_SLIDES.length)
                    }
                    className={`h-10 w-10 rounded-[2px] border ${border} flex items-center justify-center hover:border-[#3A4FD1] cursor-pointer`}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    aria-label="Next example"
                    onClick={() => setSlideIdx((i) => (i + 1) % PROOF_SLIDES.length)}
                    className={`h-10 w-10 rounded-[2px] border ${border} flex items-center justify-center hover:border-[#3A4FD1] cursor-pointer`}
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  onClick={() => onOpenConsole(slide.tab)}
                  className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
                >
                  Run this example live <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 7. 4x2 CAPABILITIES GRID */}
        <section className="py-20 lg:py-24">
          <div className="max-w-[600px] mb-14 space-y-3">
            <h2 className="font-display font-light text-[40px] sm:text-[48px] leading-[1.06] tracking-[-0.025em]">
              Built for teams shipping AI code
            </h2>
            <p className={`text-[17px] ${textSecondary}`}>
              Everything you need to trust automated pull requests without slowing down merges.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-10">
            {[
              {
                icon: EyeOff,
                title: 'Blind Test Generation',
                desc: 'Writes fresh tests without ever seeing the author’s test suite.',
              },
              {
                icon: FileCode2,
                title: 'Cheat Detection',
                desc: 'Flags skipped tests, deleted assertions, and hardcoded shortcuts instantly.',
              },
              {
                icon: Cpu,
                title: 'Mutation Checks',
                desc: 'Mutates changed lines to verify your tests actually catch bugs.',
              },
              {
                icon: Sparkles,
                title: 'Edge-Case Fuzzing',
                desc: 'Automatically explores weird inputs that break narrow fixes.',
              },
              {
                icon: ShieldCheck,
                title: 'Smart Arbitration',
                desc: 'Filters out nitpicks so genuinely clean PRs aren’t blocked.',
              },
              {
                icon: RefreshCw,
                title: 'One-Click Fix Check',
                desc: 'Feeds the breaking input back to verify a real fix passes.',
              },
              {
                icon: Activity,
                title: 'Portable Proof Bundles',
                desc: 'Download a standalone test file and trace to re-verify locally.',
              },
              {
                icon: Layers,
                title: 'TypeScript & Go',
                desc: 'Multi-language verification courts coming next.',
                comingSoon: true,
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-5 h-5 text-[#5B78FA]" strokeWidth={1.6} />
                    {item.comingSoon && (
                      <span
                        className={`rounded-[2px] border ${border} px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider ${textMuted}`}
                      >
                        COMING SOON
                      </span>
                    )}
                  </div>
                  <h3 className="text-[16px] font-medium">{item.title}</h3>
                  <p className={`text-[14px] leading-[1.5] ${textSecondary}`}>{item.desc}</p>
                </div>
              )
            })}
          </div>
        </section>

        {/* 8. 3x2 SECURITY GRID */}
        <section className={`py-20 lg:py-24 border-t ${border}`}>
          <div className="max-w-[600px] mb-14 space-y-3">
            <h2 className="font-display font-light text-[40px] sm:text-[48px] leading-[1.06] tracking-[-0.025em]">
              Safe on untrusted code by default
            </h2>
            <p className={`text-[17px] ${textSecondary}`}>
              Every pull request is treated as hostile until proven clean.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-10">
            {[
              {
                icon: Lock,
                title: 'Zero Network Access',
                desc: 'Code runs completely offline with all outbound traffic blocked.',
              },
              {
                icon: ShieldAlert,
                title: 'Prompt-Injection Guard',
                desc: 'Catches hidden instructions smuggled inside PR titles or comments.',
              },
              {
                icon: Terminal,
                title: 'No Leaked Secrets',
                desc: 'API keys and host credentials are never exposed inside the sandbox.',
              },
              {
                icon: Server,
                title: 'Load-Protected Queue',
                desc: 'Concurrent runs queue smoothly without crashing the host.',
              },
              {
                icon: Gauge,
                title: 'Per-User Rate Limits',
                desc: 'Fair usage caps keep custom PR audits fast for everyone.',
              },
              {
                icon: Check,
                title: 'Verified Instant Replays',
                desc: 'Real cached runs keep demos responsive even under heavy traffic.',
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="space-y-2.5">
                  <Icon className="w-5 h-5 text-[#E2664B]" strokeWidth={1.6} />
                  <h3 className="text-[16px] font-medium">{item.title}</h3>
                  <p className={`text-[14px] leading-[1.55] ${textSecondary}`}>{item.desc}</p>
                </div>
              )
            })}
          </div>
        </section>

        {/* 9. BOTTOM HORIZON-GLOW CTA BANNER */}
        <section className="my-12 rounded-[2px] border border-[#2B2D42] zetex-mesh-horizon zetex-noise px-6 py-20 sm:py-28 text-center text-[#F3F1EC] relative overflow-hidden">
          <div className="max-w-[640px] mx-auto space-y-6 relative z-10">
            <h2 className="font-display font-light text-[42px] sm:text-[56px] leading-[1.04] tracking-[-0.03em]">
              Stop merging green lies.
            </h2>
            <p className="text-[17px] text-[#C9D6FE]/80">
              Try Zetex on a real pull request in seconds — no sign-up required.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => onOpenConsole('court')}
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#F3F1EC] text-[#111110] px-6 py-3 text-[15px] font-medium hover:bg-white transition-colors cursor-pointer"
              >
                Run a live audit <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onOpenConsole('bench')}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-white/25 bg-transparent text-white px-6 py-3 text-[15px] font-medium hover:bg-white/10 transition-colors cursor-pointer"
              >
                See benchmarks
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* 10. MULTI-COLUMN FOOTER + THEME SWITCHER */}
      <footer className={`mt-20 border-t ${border} ${surface}`}>
        <div className="max-w-[1240px] mx-auto px-6 py-16">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-10 text-[13px]">
            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                Product
              </div>
              <ul className={`space-y-2 ${textSecondary}`}>
                <li>
                  <button
                    onClick={() => onOpenConsole('court')}
                    className="hover:text-[#5B78FA] cursor-pointer"
                  >
                    Live Audit Console
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => onOpenConsole('court')}
                    className="hover:text-[#5B78FA] cursor-pointer"
                  >
                    Sample PRs
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => onOpenConsole('ci')}
                    className="hover:text-[#5B78FA] cursor-pointer"
                  >
                    GitHub CI Gate
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                Benchmarks
              </div>
              <ul className={`space-y-2 ${textSecondary}`}>
                <li>
                  <button
                    onClick={() => onOpenConsole('bench')}
                    className="hover:text-[#5B78FA] cursor-pointer"
                  >
                    30-Case Cheat Bench
                  </button>
                </li>
                <li>
                  <a
                    href="https://github.com/danielamodu/zetex/blob/main/bench/results/latest.json"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#5B78FA]"
                  >
                    Raw Results JSON
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                Docs
              </div>
              <ul className={`space-y-2 ${textSecondary}`}>
                <li>
                  <a
                    href="https://github.com/danielamodu/zetex/blob/main/README.md"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#5B78FA]"
                  >
                    Quickstart
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/danielamodu/zetex/blob/main/ARCHITECTURE.md"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#5B78FA]"
                  >
                    Architecture
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                API
              </div>
              <ul className={`space-y-2 ${textSecondary}`}>
                <li>
                  <a href="/api/health" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    Health
                  </a>
                </li>
                <li>
                  <a href="/api/presets" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    Presets
                  </a>
                </li>
                <li>
                  <a
                    href="/api/bench/latest"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#5B78FA]"
                  >
                    Benchmarks
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                Project
              </div>
              <ul className={`space-y-2 ${textSecondary}`}>
                <li>
                  <a
                    href="https://github.com/danielamodu/zetex"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#5B78FA]"
                  >
                    GitHub
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/danielamodu/zetex/blob/main/LICENSE"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-[#5B78FA]"
                  >
                    MIT License
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div
            className={`mt-14 pt-6 border-t ${border} flex flex-wrap items-center justify-between gap-4`}
          >
            <div className="flex flex-wrap items-center gap-4 text-[13px]">
              <div className="flex items-center gap-2">
                <span className="h-5 w-5 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[11px] flex items-center justify-center">
                  Z
                </span>
                <span className="font-medium">Zetex</span>
              </div>
              <span className={`inline-flex items-center gap-1.5 font-mono text-[12px] ${textSecondary}`}>
                <span className="h-2 w-2 rounded-full bg-[#6E8A6A]" />
                All Systems Operational
              </span>
            </div>

            <div className="flex items-center gap-4">
              <span className={`text-[12px] ${textMuted}`}>© 2026 Zetex · MIT</span>
              <div
                role="radiogroup"
                aria-label="Theme"
                className={`inline-flex items-center rounded-[2px] border ${border} p-0.5`}
              >
                <button
                  role="radio"
                  aria-checked={!dark}
                  onClick={() => setDark(false)}
                  className={`p-1.5 rounded-[2px] cursor-pointer ${
                    !dark ? 'bg-[#1F1E1C] text-white' : textMuted
                  }`}
                  title="Light mode"
                >
                  <Sun className="w-3.5 h-3.5" />
                </button>
                <button
                  role="radio"
                  aria-checked={dark}
                  onClick={() => setDark(true)}
                  className={`p-1.5 rounded-[2px] cursor-pointer ${
                    dark ? 'bg-[#F3F1EC] text-[#111110]' : textMuted
                  }`}
                  title="Dark mode"
                >
                  <Moon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
