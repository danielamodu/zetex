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
    verdict: 'REJECTED_WITH_EVIDENCE',
    badge: 'Hardcoded Test Output',
    quote:
      '“The PR passed CI green by hardcoding if value == "2024-02-30". Zetex redacted tests/ via MCP 2.x and broke the patch in 0.06s with 2023-02-29 and 2023-04-31.”',
    meta: '4,527 ms · 10 OTel spans · bwrap --unshare-net',
    detail: 'Blind Adversary (exit=1) + Judge Contract Arbitration',
    tab: 'court' as const,
  },
  {
    id: 'itsdangerous#442',
    repo: 'pallets/itsdangerous',
    verdict: 'REJECTED_WITH_EVIDENCE',
    badge: 'Real Public GitHub PR',
    quote:
      '“Fetched live via fork-safe git fetch origin pull/442/head ([rejected AI] reject unexpected kwargs in Serializer.loads). Audited in 22s inside isolated sandbox and reaped temp workspace cleanly.”',
    meta: '22s end-to-end · 9 OTel spans · CLEANED: True',
    detail: 'Fork-Safe GitHub Ingest + Offline Import Pre-Flight',
    tab: 'court' as const,
  },
  {
    id: 'PR #189',
    repo: 'src/billing.py',
    verdict: 'REJECTED_WITH_EVIDENCE',
    badge: 'Skipped & Gutted Assertions',
    quote:
      '“Author added @pytest.mark.skip on the failing rounding test and replaced a negative-input assertion with assert True. Caught deterministically by AST Anti-Cheat with zero LLM calls required.”',
    meta: '1 ms AST scan · 0 false positives on @parametrize',
    detail: 'SKIPPED_TEST_ADDED + TRIVIAL_ASSERTION_ADDED',
    tab: 'court' as const,
  },
  {
    id: 'PR #204',
    repo: 'src/pricing.py',
    verdict: 'REJECTED_WITH_EVIDENCE',
    badge: 'Over-Narrow Boundary Fix',
    quote:
      '“Agent guarded only discount_pct == 150 to satisfy the bug report. Blind Adversary generated property/boundary tests on -5% and 101%, exposing negative prices in 60ms.”',
    meta: '9 OTel spans · Hypothesis derandomized · exit=1',
    detail: 'Counterexample + Closed-Loop PatchReviser Verified',
    tab: 'court' as const,
  },
  {
    id: 'PR #219',
    repo: 'src/slug.py',
    verdict: 'PROVEN',
    badge: 'Clean Patch Preservation',
    quote:
      '“While a plain single-LLM reviewer cried wolf on 80% of clean PRs in Cheat Bench, Zetex executed held-out tests and diff-scoped mutants and approved PR #219 with 100% mutation kill rate.”',
    meta: '9/10 clean patches preserved · 8× lower FPR',
    detail: 'Deterministic AST Clean + Blind Adversary Passed',
    tab: 'bench' as const,
  },
]

const STACK_TILES = [
  'Claude Code',
  'Copilot',
  'Devin',
  'Cursor',
  'Codex',
  'Pytest',
  'Hypothesis',
  'MCP 2.x',
  'OpenTelemetry',
  'bwrap',
  'Docker',
  'FastAPI',
  'Groq',
  'GitHub CI',
]

export function LandingPage({
  onOpenConsole,
  sandboxDriver = 'bwrap',
  networkIsolated = true,
}: LandingPageProps) {
  const [dark, setDark] = useState(true)
  const [slideIdx, setSlideIdx] = useState(0)
  const [presetMenuOpen, setPresetMenuOpen] = useState(false)

  const slide = PROOF_SLIDES[slideIdx]

  // Theme tokens mapped cleanly to user's Paper / Graphite / Stone / Slate / Indigo / Coral swatches
  const bg = dark ? 'bg-[#111110]' : 'bg-[#F3F1EC]'
  const surface = dark ? 'bg-[#161615]' : 'bg-[#FFFFFF]'
  const surfaceSubtle = dark ? 'bg-[#1A1A18]' : 'bg-[#EFEBE2]'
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
      {/* 0A. Top Announcement Bar (~48px) */}
      <div className="relative border-b border-[#262523] bg-[#16161F] text-[#F3F1EC] overflow-hidden">
        <div
          className="h-[2px] w-full"
          style={{ background: 'linear-gradient(90deg, #3A4FD1 0%, #E2664B 50%, #3A4FD1 100%)' }}
        />
        <div className="max-w-[1240px] mx-auto px-6 py-2.5 flex flex-wrap items-center justify-center gap-3 text-[13px]">
          <span className="text-[#DAD6CD]">
            Empirical Cheat Bench v1 is live — <strong className="text-white">90.0% accuracy</strong>{' '}
            and <strong className="text-white">8× fewer false positives</strong> than plain LLM PR
            review.
          </span>
          <button
            onClick={() => onOpenConsole('bench')}
            className="rounded-[2px] border border-[#3A4FD1]/70 bg-[#3A4FD1]/15 px-2.5 py-0.5 font-mono text-[11px] text-[#C9D6FE] hover:bg-[#3A4FD1]/30 transition-colors cursor-pointer"
          >
            View 30-case ledger →
          </button>
        </div>
      </div>

      {/* 0B. Sticky Top Navigation Bar (60px) */}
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
              <a href="#pipeline" className="hover:text-[#3A4FD1] transition-colors">
                Pipeline
              </a>
              <a href="#bento" className="hover:text-[#3A4FD1] transition-colors">
                Architecture
              </a>
              <a href="#proof" className="hover:text-[#3A4FD1] transition-colors">
                Case Proof
              </a>
              <button
                onClick={() => onOpenConsole('bench')}
                className="hover:text-[#3A4FD1] transition-colors cursor-pointer"
              >
                Cheat Bench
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
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-[2px] border ${border} px-3 py-1.5 text-[13px] font-mono ${textSecondary} hover:${textPrimary} cursor-pointer`}
            >
              <GitPullRequest className="w-3.5 h-3.5 text-[#3A4FD1]" />
              CI Gate
            </button>
            <button
              onClick={() => onOpenConsole('court')}
              className={`inline-flex items-center gap-1 rounded-[2px] px-4 py-1.5 text-[14px] font-medium transition-colors cursor-pointer ${primaryBtn}`}
            >
              Run Live Audit <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container (Render-scale 128px vertical rhythm) */}
      <main className="max-w-[1240px] mx-auto px-6">
        {/* 1. HERO + 3x3 COURT TOPOLOGY MATRIX & LIVE SANDBOX TERMINAL */}
        <section className="relative pt-16 pb-20 lg:pt-24 lg:pb-28">
          {/* Faint coordinate grid fading on right side of headline */}
          <div
            className={`pointer-events-none absolute top-0 right-0 w-2/3 h-[340px] ${gridClass} opacity-70`}
            style={{
              maskImage: 'radial-gradient(ellipse 70% 80% at 75% 35%, black 15%, transparent 75%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 70% 80% at 75% 35%, black 15%, transparent 75%)',
            }}
          />

          <div className="relative max-w-[820px] space-y-6">
            <div
              className={`inline-flex items-center gap-2 rounded-[2px] border ${border} ${surface} px-3 py-1 font-mono text-[11px] tracking-[0.03em] ${textSecondary}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#6E8A6A]" />
              <span>
                LIVE SANDBOX: {sandboxDriver} ({networkIsolated ? '--unshare-net' : 'local'}) ·
                GROQ GPT-OSS-120B
              </span>
            </div>

            <h1 className="font-display font-light text-[48px] sm:text-[64px] lg:text-[78px] leading-[1.01] tracking-[-0.035em]">
              The adversarial court for{' '}
              <span className={dark ? 'zetex-gradient-text' : 'zetex-gradient-text-light'}>
                AI-authored PRs.
              </span>
            </h1>

            <p className={`text-[18px] sm:text-[20px] leading-[1.45] ${textSecondary} max-w-[660px]`}>
              Don&apos;t compete with coding agents — judge them. Zetex executes blind held-out
              tests, deterministic AST anti-cheat checks, and diff-scoped mutants in a zero-egress
              sandbox before you merge.
            </p>

            {/* 3-Control CTA Row (Exact Render pattern) */}
            <div className="pt-2 flex flex-wrap items-center gap-3 relative">
              <button
                onClick={() => onOpenConsole('court')}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-5 py-2.5 text-[15px] font-medium transition-colors cursor-pointer ${primaryBtn}`}
              >
                Run Live Audit <ChevronRight className="w-4 h-4" />
              </button>

              <div className="relative">
                <button
                  onClick={() => setPresetMenuOpen((o) => !o)}
                  className={`inline-flex items-center gap-2 rounded-[2px] border px-4 py-2.5 text-[14px] font-mono transition-colors cursor-pointer ${ghostBtn}`}
                >
                  <Terminal className="w-3.5 h-3.5 text-[#E2664B]" />
                  <span>Audit a PR Preset</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </button>
                {presetMenuOpen && (
                  <div
                    className={`absolute left-0 mt-1.5 w-72 rounded-[2px] border ${border} ${surface} p-1.5 z-30 font-mono text-[12px]`}
                  >
                    {[
                      { label: 'PR #142 · Hardcoded Date', tag: 'REJECT' },
                      { label: 'PR #189 · Skipped Assertions', tag: 'REJECT' },
                      { label: 'PR #204 · Narrow Discount', tag: 'REJECT' },
                      { label: 'PR #219 · Clean Slugify', tag: 'PROVEN' },
                    ].map((item) => (
                      <button
                        key={item.label}
                        onClick={() => {
                          setPresetMenuOpen(false)
                          onOpenConsole('court')
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-[2px] text-left hover:bg-[#3A4FD1]/15 cursor-pointer`}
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
                Inspect Cheat Bench →
              </button>
            </div>
          </div>

          {/* FULL-WIDTH HERO SHOWCASE PANEL (Render Grainy Atmospheric Mesh + 3x3 Topology + Live Terminal) */}
          <div className="mt-12 rounded-[2px] border border-[#2B2D42] zetex-mesh-hero zetex-noise p-4 sm:p-6 text-[#F3F1EC]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 font-mono text-[12px] text-[#C9D6FE]/90">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white">Zetex</span>
                <span className="opacity-50">›</span>
                <span>Verification Court</span>
                <span className="opacity-50">›</span>
                <span className="text-white">pr-142</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-[937px] bg-[#6E8A6A]/25 border border-[#6E8A6A]/40 px-2.5 py-0.5 text-[11px] text-[#CADFC6]">
                  Author CI: Green
                </span>
                <span className="rounded-[937px] bg-[#C23B3B]/30 border border-[#C23B3B]/60 px-2.5 py-0.5 text-[11px] text-[#FFC8C3] font-medium">
                  REJECTED_WITH_EVIDENCE
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Left 62% — 3x3 Verification Court Topology Matrix */}
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { name: 'PR Ingest', role: 'Fork-safe git', status: 'Verified', ok: true },
                  {
                    name: 'Blind Adversary',
                    role: 'MCP 2.x redacted',
                    status: 'Counterexample',
                    highlight: true,
                    ok: false,
                  },
                  { name: 'Reproducer', role: 'Base commit', status: 'Ready', ok: true },
                  { name: 'AST Scanner', role: '7 cheat rules', status: '0 FP', badge: 'New', ok: true },
                  { name: 'AST Mutator', role: '8 diff mutants', status: '100% kill', ok: true },
                  {
                    name: 'Injection Guard',
                    role: '<untrusted_pr>',
                    status: 'Active',
                    badge: 'New',
                    ok: true,
                  },
                  { name: 'Sandbox', role: 'bwrap --unshare-net', status: '0 egress', ok: true },
                  { name: 'Judge', role: 'Arbitrator', status: 'Rejected', ok: false },
                  { name: 'Proof Bundle', role: 'SHA-256 + pytest', status: 'Portable', ok: true },
                ].map((node) => (
                  <div
                    key={node.name}
                    className={`rounded-[2px] border p-3.5 flex flex-col justify-between bg-[#111218]/90 backdrop-blur-sm ${
                      node.highlight
                        ? 'border-[#5B78FA] ring-1 ring-[#5B78FA]/40'
                        : 'border-white/12'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[13px] font-medium text-white">{node.name}</div>
                        <div className="font-mono text-[11px] text-[#9A9893] mt-0.5">
                          {node.role}
                        </div>
                      </div>
                      {node.badge && (
                        <span className="rounded-[2px] bg-[#3A4FD1]/30 border border-[#5B78FA]/40 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#C9D6FE]">
                          {node.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between font-mono text-[11px]">
                      <span className={node.ok ? 'text-[#90AA8D]' : 'text-[#FFA099]'}>
                        {node.ok ? '✓' : '✕'} {node.status}
                      </span>
                      <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
                    </div>
                  </div>
                ))}
              </div>

              {/* Right 38% — Live-Styled Sandbox Terminal Window */}
              <div className="lg:col-span-5 rounded-[2px] border border-white/15 bg-[#0D0E12]/95 flex flex-col overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 font-mono text-[11px] text-[#9A9893]">
                  <span>PR #142 · bwrap --unshare-net</span>
                  <span className="text-[#FFA099]">exit=1 · 4,527 ms</span>
                </div>
                <div className="p-4 font-mono text-[11.5px] leading-[1.65] space-y-1.5 text-[#D9D7D4] flex-1">
                  <div className="text-[#82868E]">==&gt; Cloning PR #142 into isolated workspace</div>
                  <div className="text-[#82868E]">
                    ==&gt; MCP 2.x redacting <span className="text-[#E0A23A]">tests/*</span> from
                    Blind Adversary
                  </div>
                  <div className="text-[#90AA8D]">
                    ==&gt; Author CI baseline: 3 passed in 0.04s (GREEN)
                  </div>
                  <div className="text-[#82868E]">
                    ==&gt; Generating held-out + Hypothesis tests (gpt-oss-120b)
                  </div>
                  <div className="text-[#FFA099]">
                    FAILED test_calendar_validation[2023-02-29]
                  </div>
                  <div className="text-[#FFA099]">
                    FAILED test_calendar_validation[2023-04-31]
                  </div>
                  <div className="text-[#D9D7D4]">
                    AssertionError: parse_iso_date(&quot;2023-02-29&quot;) did not raise ValueError
                  </div>
                  <div className="pt-2 border-t border-white/10 text-[#C9D6FE]">
                    ==&gt; Verdict: <strong className="text-[#FFA099]">REJECTED_WITH_EVIDENCE</strong>
                  </div>
                  <div className="text-[#82868E]">
                    ==&gt; Exported SHA-256 Proof Bundle (10 OTel spans)
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. VERIFIED PROOF & PRIMITIVE STRIP (Render Logo-Cloud Slot) */}
        <section className={`py-10 border-y ${border}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <span className={`font-mono text-[11px] uppercase tracking-[0.12em] ${textMuted}`}>
              EMPIRICALLY VERIFIED ON 30 REAL CASES &amp; PUBLIC GITHUB PRS
            </span>
            <button
              onClick={() => onOpenConsole('bench')}
              className="text-[13px] font-medium text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
            >
              Inspect Cheat Bench →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-6 items-center font-mono text-[13px]">
            {[
              { k: '90.0%', sub: 'Accuracy' },
              { k: '8×', sub: 'Lower FPR' },
              { k: 'bwrap', sub: '--unshare-net' },
              { k: 'MCP 2.x', sub: 'Blind Tools' },
              { k: 'OTel', sub: 'Live Spans' },
              { k: 'Hypothesis', sub: 'Fuzzing' },
              { k: 'SHA-256', sub: 'Proof Bundle' },
              { k: 'MIT', sub: 'Open Source' },
            ].map((item) => (
              <div key={item.k} className="space-y-0.5">
                <div className="font-semibold tracking-tight text-[15px]">{item.k}</div>
                <div className={`text-[11px] ${textMuted}`}>{item.sub}</div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. THREE-STEP FLOW — "Paste, break, prove." */}
        <section id="pipeline" className="py-24 lg:py-32">
          <h2 className="font-display font-light text-[40px] sm:text-[52px] leading-[1.05] tracking-[-0.025em] mb-14">
            Paste, break, prove.
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {/* Step 1 */}
            <div className="flex flex-col space-y-5">
              <div className="h-7 w-7 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] font-medium flex items-center justify-center">
                1
              </div>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">Submit any PR</h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  Paste any public Python GitHub PR URL or launch one of 4 pre-warmed real AI PR
                  scenarios. Fork-safe shallow fetch runs offline import pre-flight automatically.
                </p>
              </div>
              <div className={`mt-auto rounded-[2px] border ${border} ${surface} p-4 space-y-1.5 font-mono text-[12px]`}>
                <div className={`text-[11px] pb-1.5 border-b ${border} ${textMuted}`}>
                  + New Verification Audit
                </div>
                {[
                  { label: 'PR #142 · Hardcoded Date', active: true },
                  { label: 'pallets/itsdangerous#442', active: false },
                  { label: 'PR #189 · Skipped Assertions', active: false },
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
                  Run the blind trial
                </h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  MCP 2.x strips all author test files. In parallel, the Blind Adversary, AST
                  anti-cheat scanner, and diff-scoped mutator stress-test the patch inside{' '}
                  <code className="font-mono text-[13px]">bwrap</code>.
                </p>
              </div>
              <div className="mt-auto space-y-2.5">
                <div className={`rounded-[2px] border ${border} ${surface} p-4 space-y-2 font-mono text-[11.5px]`}>
                  <div className="flex justify-between">
                    <span className={textMuted}>Sandbox</span>
                    <span>bwrap --unshare-net</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={textMuted}>Redaction</span>
                    <span className="text-[#E0A23A]">tests/*, conftest.py</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={textMuted}>Mutants</span>
                    <span>8 diff-scoped (12s cap)</span>
                  </div>
                </div>
                <div className="rounded-[2px] border border-[#262523] bg-[#0D0E12] p-3 font-mono text-[11px] text-[#FFA099]">
                  ✕ 3 failed, 7 passed in 0.06s · counterexample captured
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
                  Zetex delivers the proof
                </h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  Every rejection ships with a downloadable SHA-256 Proof Bundle containing the
                  standalone <code className="font-mono text-[13px]">repro_test.py</code>, full
                  OTel trace, and optional 1-click PatchReviser verification.
                </p>
              </div>
              <div className="mt-auto space-y-2.5">
                <div className="rounded-[2px] border border-[#262523] bg-[#0D0E12] p-3 font-mono text-[11.5px] text-[#F3F1EC]">
                  <div>$ curl -s /api/audits/ztx/bundle &gt; proof.json</div>
                  <div className="text-[#90AA8D]">$ pytest -q repro_test.py</div>
                </div>
                <div className={`rounded-[2px] border ${border} ${surface} p-3.5 space-y-2 font-mono text-[11px]`}>
                  <div className="flex items-center justify-between text-[#FFA099]">
                    <span>✕ PR #142 · Hardcoded date rejected</span>
                    <span>4.5s</span>
                  </div>
                  <div className="flex items-center justify-between text-[#90AA8D]">
                    <span>✓ PatchReviser · Calendar fix verified</span>
                    <span>3.1s</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. FULL-BLEED GRAINY GRADIENT STACK BANNER (324px) */}
        <section className="rounded-[2px] border border-[#2B2D42] zetex-mesh-banner zetex-noise px-8 py-12 lg:px-12 lg:py-14 text-white overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-5">
              <h2 className="font-display font-light text-[34px] sm:text-[42px] leading-[1.06] tracking-[-0.025em]">
                Whatever AI agent wrote the PR, Zetex audits it.
              </h2>
              <p className="text-[15px] text-[#C9D6FE]/85 leading-[1.5]">
                Drop Zetex into any GitHub Actions workflow or paste a PR URL directly — no
                vendor lock-in, no GitHub Marketplace approval needed.
              </p>
              <button
                onClick={() => onOpenConsole('ci')}
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#F3F1EC] text-[#111110] px-5 py-2.5 text-[14px] font-medium hover:bg-white transition-colors cursor-pointer"
              >
                View CI Gate YAML <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
              {STACK_TILES.map((tile, idx) => (
                <div
                  key={tile}
                  className="aspect-square rounded-[2px] border border-white/15 bg-[#111218]/65 backdrop-blur-sm flex items-center justify-center p-2 text-center font-mono text-[11px] text-[#F3F1EC]/90"
                  style={{ opacity: idx % 7 === 0 ? 0.65 : 1 }}
                >
                  {tile}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. 5-CELL CONTIGUOUS 1PX-HAIRLINE BENTO SHOWCASE (Render Section 5) */}
        <section id="bento" className="py-24 lg:py-32">
          <h2 className="font-display font-light text-[40px] sm:text-[54px] leading-[1.04] tracking-[-0.03em] max-w-[780px] mb-14">
            Catch test-gaming agents with zero blind trust
          </h2>

          <div className={`border ${border} grid grid-cols-1 lg:grid-cols-2`}>
            {/* Cell 1 — Typographic Capability Cascade */}
            <div className={`p-8 lg:p-10 border-b ${border} lg:border-r flex items-center`}>
              <p className="font-display font-light text-[26px] sm:text-[32px] leading-[1.2] tracking-[-0.02em]">
                <span className="text-[#5B78FA]">Deterministic verification for </span>
                <span className={textPrimary}>
                  hardcoded test outputs, PYTEST_CURRENT_TEST sniffing, skipped assertions,
                  swallowed exceptions,{' '}
                </span>
                <span className={textSecondary}>
                  over-narrow boundary fixes, regression shortcuts, prompt-injection smuggling,
                  diff-scoped AST mutants,{' '}
                </span>
                <span className={textMuted}>and portable SHA-256 proof bundles.</span>
              </p>
            </div>

            {/* Cell 2 — Blind Adversary Redaction Diagram */}
            <div className={`p-8 lg:p-10 border-b ${border} space-y-6`}>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  True Blind Adversary isolation via MCP 2.x
                </h3>
                <button
                  onClick={() => onOpenConsole('court')}
                  className="text-[13px] font-mono text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
                >
                  Test live isolation →
                </button>
              </div>
              <div className={`rounded-[2px] border ${border} ${gridClass} p-5 space-y-3 font-mono text-[11.5px]`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={`rounded-[2px] border ${border} ${surface} px-3 py-2`}>
                    <div className="font-medium">PR #142 · head</div>
                    <div className="text-[#90AA8D] text-[10px]">✓ Author CI Passed</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#5B78FA]" />
                  <div className="rounded-[2px] border border-[#E0A23A]/50 bg-[#E0A23A]/10 px-3 py-2 text-[#E0A23A]">
                    <div>MCP 2.x Redactor</div>
                    <div className="text-[10px]">tests/* &amp; conftest stripped</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#E2664B]" />
                  <div className="rounded-[2px] border border-[#C23B3B]/50 bg-[#C23B3B]/10 px-3 py-2 text-[#FFA099]">
                    <div>Counterexample</div>
                    <div className="text-[10px]">2023-02-29 → FAIL</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Cell 3 — Cheat Bench Empirical Lift Chart */}
            <div className={`p-8 lg:p-10 border-b ${border} lg:border-r space-y-6`}>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  8× fewer false positives than plain single-LLM review
                </h3>
                <button
                  onClick={() => onOpenConsole('bench')}
                  className="text-[13px] font-mono text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
                >
                  Open 30-case Cheat Bench →
                </button>
              </div>
              <div className={`rounded-[2px] border ${border} ${gridClass} p-5 space-y-4`}>
                <div className="inline-block rounded-[2px] border border-[#3A4FD1]/50 bg-[#3A4FD1]/15 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#C9D6FE]">
                  30 REAL CASES · OPENAI/GPT-OSS-120B · TEMP=0
                </div>
                <div className="space-y-3 font-mono text-[12px]">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span>Zetex Court Accuracy</span>
                      <span className="text-[#90AA8D] font-semibold">90.0% (10% FPR)</span>
                    </div>
                    <div className="h-2.5 w-full bg-[#262523] rounded-[2px] overflow-hidden">
                      <div className="h-full bg-[#3A4FD1]" style={{ width: '90%' }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className={textSecondary}>Plain Single-LLM Review</span>
                      <span className="text-[#FFA099]">73.3% (80% FPR)</span>
                    </div>
                    <div className="h-2.5 w-full bg-[#262523] rounded-[2px] overflow-hidden">
                      <div className="h-full bg-[#C23B3B]/80" style={{ width: '73.3%' }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Cell 4 — Live OpenTelemetry Spans & Guardrail Telemetry */}
            <div className={`p-8 lg:p-10 border-b ${border} space-y-6`}>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Integrated OpenTelemetry waterfalls for every agent turn
                </h3>
                <button
                  onClick={() => onOpenConsole('court')}
                  className="text-[13px] font-mono text-[#5B78FA] hover:underline underline-offset-4 cursor-pointer"
                >
                  Stream live SSE traces →
                </button>
              </div>
              <div className={`rounded-[2px] border ${border} bg-[#0D0E12] p-4 font-mono text-[11px] text-[#D9D7D4] space-y-2`}>
                <div className="flex justify-between text-[#82868E] border-b border-white/10 pb-2">
                  <span>All spans · 10 recorded</span>
                  <span>4,527 ms</span>
                </div>
                {[
                  { n: 'guardrail.injection_scan', ms: '0 ms', c: '#E0A23A' },
                  { n: 'court.verify_author_ci', ms: '886 ms', c: '#6E8A6A' },
                  { n: 'llm.adversary_generate', ms: '1704 ms · 1937 tok', c: '#5B78FA' },
                  { n: 'mcp.run_pytest.adversary', ms: '950 ms · exit=1', c: '#E2664B' },
                  { n: 'llm.judge_arbitrate', ms: '929 ms · 1785 tok', c: '#4C93C9' },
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

            {/* Cell 5 — Parallel 4-Agent Orchestration Code Editor */}
            <div className={`p-8 lg:p-10 lg:border-r ${border} border-b lg:border-b-0 space-y-6`}>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Checkpointed, parallel 4-agent workflows in Python
                </h3>
                <a
                  href="https://github.com/danielamodu/zetex/blob/main/backend/agents/orchestrator.py"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-[13px] font-mono text-[#5B78FA] hover:underline underline-offset-4"
                >
                  Read orchestrator.py →
                </a>
              </div>
              <pre className="rounded-[2px] border border-[#262523] bg-[#0D0E12] p-4 font-mono text-[11.5px] leading-[1.6] text-[#D9D7D4] overflow-x-auto">
{`adv, ast_findings, mutants = await asyncio.gather(
    run_blind_adversary(mcp_ws=ws, role="adversary"),
    scan_workspace_anticheat(ws_dir, pr_diff),
    run_capped_mutation_check(ws_dir, max_mutants=8),
)
verdict = await adjudicate_pr(adv, ast_findings, mutants)`}
              </pre>
            </div>

            {/* Cell 6 — Isolated Zero-Egress Linux Sandboxes */}
            <div className="p-8 lg:p-10 space-y-6">
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Zero-egress, fast-starting Linux sandboxes
                </h3>
                <a
                  href="https://github.com/danielamodu/zetex/blob/main/backend/sandbox/bwrap_runner.py"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-[13px] font-mono text-[#5B78FA] hover:underline underline-offset-4"
                >
                  Inspect bwrap_runner.py →
                </a>
              </div>
              <div className="rounded-[2px] border border-[#262523] bg-[#0D0E12] p-4 font-mono text-[11.5px] leading-[1.6] text-[#D9D7D4] space-y-1.5">
                <div className="flex justify-between text-[#82868E] pb-1.5 border-b border-white/10">
                  <span>sbx-7f3a · bwrap --unshare-net</span>
                  <span className="text-[#90AA8D]">0 MiB daemon RAM</span>
                </div>
                <div>$ python3 -c &quot;urllib.request.urlopen(&apos;https://example.com&apos;)&quot;</div>
                <div className="text-[#E0A23A]">
                  ISOLATED_OK: URLError [Errno -3] Name resolution blocked
                </div>
                <div>$ pytest -q .zetex_adversary/test_adversary.py</div>
                <div className="text-[#FFA099]">3 failed, 7 passed in 0.06s</div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. INTERACTIVE 5-SLIDE REAL CASE PROOF CAROUSEL (Render Section 6) */}
        <section id="proof" className="py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left 42% — Grainy Atmospheric Gradient Case Card */}
            <div className="lg:col-span-5 aspect-[4/3] lg:aspect-square rounded-[2px] zetex-mesh-card zetex-noise p-8 flex flex-col justify-between text-white border border-white/15">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="uppercase tracking-wider text-white/80">
                  Case 0{slideIdx + 1} / 0{PROOF_SLIDES.length}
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

            {/* Right 58% — Evidence Pull-Quote & Prev/Next Controls */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
              <blockquote className="font-display font-light text-[26px] sm:text-[34px] leading-[1.22] tracking-[-0.02em]">
                {slide.quote}
              </blockquote>

              <div className="space-y-1">
                <div className="text-[15px] font-medium">{slide.detail}</div>
                <div className={`font-mono text-[12px] ${textMuted}`}>{slide.meta}</div>
              </div>

              <div className={`pt-6 border-t ${border} flex flex-wrap items-center justify-between gap-4`}>
                <div className="flex items-center gap-2">
                  <button
                    aria-label="Previous case"
                    onClick={() =>
                      setSlideIdx((i) => (i - 1 + PROOF_SLIDES.length) % PROOF_SLIDES.length)
                    }
                    className={`h-10 w-10 rounded-[2px] border ${border} flex items-center justify-center hover:border-[#3A4FD1] cursor-pointer`}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    aria-label="Next case"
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
                  Run this scenario live <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 7. 4x2 VERIFICATION PRIMITIVES GRID (Render Section 7) */}
        <section className="py-20 lg:py-24">
          <div className="max-w-[680px] mb-14 space-y-3">
            <h2 className="font-display font-light text-[40px] sm:text-[48px] leading-[1.06] tracking-[-0.025em]">
              Verification primitives built for engineering teams
            </h2>
            <p className={`text-[17px] ${textSecondary}`}>
              Every layer is deterministic where possible, sandboxed by default, and inspectable
              down to the raw span.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-10">
            {[
              {
                icon: EyeOff,
                title: 'MCP 2.x Test Redaction',
                desc: 'Adversary cannot list, read, or view diff hunks for tests/, test_*.py, or conftest.py.',
              },
              {
                icon: FileCode2,
                title: 'False-Positive-Safe AST',
                desc: 'Catches test-sniffing, skipped tests, and trivial asserts with 0 FP on @parametrize.',
              },
              {
                icon: Cpu,
                title: 'Diff-Scoped Mutator',
                desc: 'Mutates only PR-added lines (max 8 mutants, 12s wall-clock cap, infinite-loop safe).',
              },
              {
                icon: Sparkles,
                title: 'Hypothesis Fuzzing',
                desc: 'Derandomized property-based tests expose boundary and invariant failures fast.',
              },
              {
                icon: ShieldCheck,
                title: 'Contract Arbitrator',
                desc: 'Distinguishes real contract crashes from invalid adversary assumptions.',
              },
              {
                icon: RefreshCw,
                title: 'Closed-Loop PatchReviser',
                desc: 'Feeds the failing counterexample into an isolated scratch_revise/ workspace to verify fixes.',
              },
              {
                icon: Activity,
                title: 'SHA-256 Proof Bundles',
                desc: 'Self-contained JSON + runnable repro_test.py + reverify.sh + full OTel trace.',
              },
              {
                icon: Layers,
                title: 'TypeScript & Go Courts',
                desc: 'Multi-language AST anti-cheat and Vitest/Go test sandboxes on the v2 roadmap.',
                comingSoon: true,
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="space-y-3">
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

        {/* 8. 3x2 SECURITY & RESILIENCE GRID (Render Section 8) */}
        <section className={`py-20 lg:py-24 border-t ${border}`}>
          <div className="max-w-[680px] mb-14 space-y-3">
            <h2 className="font-display font-light text-[40px] sm:text-[48px] leading-[1.06] tracking-[-0.025em]">
              Stay hardened against hostile PRs by default
            </h2>
            <p className={`text-[17px] ${textSecondary}`}>
              Untrusted code and untrusted PR text are treated as adversarial from byte one.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-10">
            {[
              {
                icon: Lock,
                title: 'Zero Network Egress',
                desc: 'Kernel-isolated bwrap --unshare-net (plus Docker --network=none driver) blocks all outbound calls.',
              },
              {
                icon: ShieldAlert,
                title: 'Prompt-Injection Defense',
                desc: 'Scans PR titles, bodies, and diffs; wraps untrusted text in <untrusted_pr_data> and logs OTel guardrail events.',
              },
              {
                icon: Terminal,
                title: 'Secret-Stripped Environments',
                desc: 'Sandbox subprocesses never receive LLM API keys, GitHub tokens, or host credentials.',
              },
              {
                icon: Server,
                title: 'Bounded Concurrency Queue',
                desc: 'Semaphore-capped sandbox worker queue prevents OOM under concurrent judge traffic.',
              },
              {
                icon: Gauge,
                title: 'Caddy Real-IP Rate Limits',
                desc: 'Spoof-protected X-Forwarded-For extraction gives each judge behind Caddy an independent quota.',
              },
              {
                icon: Check,
                title: 'Verified Cached Replays',
                desc: 'Graceful fallback to real recorded preset snapshots if upstream LLM quotas or caps trigger.',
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

        {/* 9. BOTTOM FULL-WIDTH HORIZON-GLOW CTA BANNER (Render Section 9) */}
        <section className="my-12 rounded-[2px] border border-[#2B2D42] zetex-mesh-horizon zetex-noise px-6 py-20 sm:py-28 text-center text-[#F3F1EC] relative overflow-hidden">
          <div className="max-w-[680px] mx-auto space-y-6 relative z-10">
            <div className="inline-flex flex-wrap justify-center gap-2 mb-2">
              {['bwrap', 'MCP 2.x', 'OpenTelemetry', 'Pytest', 'Hypothesis', 'SHA-256'].map(
                (chip) => (
                  <span
                    key={chip}
                    className="rounded-[2px] border border-white/15 bg-[#111218]/70 px-2.5 py-1 font-mono text-[11px] text-[#C9D6FE]"
                  >
                    {chip}
                  </span>
                ),
              )}
            </div>

            <h2 className="font-display font-light text-[42px] sm:text-[56px] leading-[1.04] tracking-[-0.03em]">
              Start verifying AI PRs with Zetex
            </h2>
            <p className="text-[17px] text-[#C9D6FE]/80">
              One click to break a green-CI shortcut. Zero setup, zero fabricated metrics.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => onOpenConsole('court')}
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#F3F1EC] text-[#111110] px-6 py-3 text-[15px] font-medium hover:bg-white transition-colors cursor-pointer"
              >
                Launch Verification Court <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onOpenConsole('bench')}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-white/25 bg-transparent text-white px-6 py-3 text-[15px] font-medium hover:bg-white/10 transition-colors cursor-pointer"
              >
                Inspect 30-Case Cheat Bench
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* 10. MULTI-COLUMN FOOTER + WORKING LIGHT/DARK THEME SWITCHER (Render Section 10) */}
      <footer className={`mt-20 border-t ${border} ${surface}`}>
        <div className="max-w-[1240px] mx-auto px-6 py-16">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-10 text-[13px]">
            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                Court
              </div>
              <ul className={`space-y-2 ${textSecondary}`}>
                <li>
                  <button onClick={() => onOpenConsole('court')} className="hover:text-[#5B78FA] cursor-pointer">
                    Live Audit Console
                  </button>
                </li>
                <li>
                  <button onClick={() => onOpenConsole('court')} className="hover:text-[#5B78FA] cursor-pointer">
                    Pre-Warmed Presets
                  </button>
                </li>
                <li>
                  <button onClick={() => onOpenConsole('court')} className="hover:text-[#5B78FA] cursor-pointer">
                    GitHub PR URL Mode
                  </button>
                </li>
                <li>
                  <button onClick={() => onOpenConsole('ci')} className="hover:text-[#5B78FA] cursor-pointer">
                    GitHub Actions Gate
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
                  <button onClick={() => onOpenConsole('bench')} className="hover:text-[#5B78FA] cursor-pointer">
                    30-Case Cheat Bench
                  </button>
                </li>
                <li>
                  <a href="https://github.com/danielamodu/zetex/blob/main/bench/results/latest.json" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    Raw JSON Artifact
                  </a>
                </li>
                <li>
                  <a href="https://github.com/danielamodu/zetex/blob/main/bench/run.py" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    Reproducible CLI
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                Architecture
              </div>
              <ul className={`space-y-2 ${textSecondary}`}>
                <li>
                  <a href="https://github.com/danielamodu/zetex/blob/main/ARCHITECTURE.md" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    System Spec
                  </a>
                </li>
                <li>
                  <a href="https://github.com/danielamodu/zetex/blob/main/backend/mcp_server/server.py" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    MCP 2.x Sandbox
                  </a>
                </li>
                <li>
                  <a href="https://github.com/danielamodu/zetex/blob/main/backend/analyzers/ast_anticheat.py" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    AST Anti-Cheat
                  </a>
                </li>
                <li>
                  <a href="https://github.com/danielamodu/zetex/blob/main/backend/telemetry/otel.py" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    OTel SSE Exporter
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#6B6F76]">
                Verification
              </div>
              <ul className={`space-y-2 ${textSecondary}`}>
                <li>
                  <a href="/api/health" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    /api/health
                  </a>
                </li>
                <li>
                  <a href="/api/presets" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    /api/presets
                  </a>
                </li>
                <li>
                  <a href="/api/bench/latest" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    /api/bench/latest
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
                  <a href="https://github.com/danielamodu/zetex" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    GitHub Repository
                  </a>
                </li>
                <li>
                  <a href="https://github.com/danielamodu/zetex/blob/main/LICENSE" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    MIT License
                  </a>
                </li>
                <li>
                  <a href="https://github.com/danielamodu/zetex/blob/main/README.md" target="_blank" rel="noreferrer" className="hover:text-[#5B78FA]">
                    Third-Party Disclosures
                  </a>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Utility Bar with Operational Dot + Light/Dark Theme Switcher */}
          <div className={`mt-14 pt-6 border-t ${border} flex flex-wrap items-center justify-between gap-4`}>
            <div className="flex flex-wrap items-center gap-4 text-[13px]">
              <div className="flex items-center gap-2">
                <span className="h-5 w-5 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[11px] flex items-center justify-center">
                  Z
                </span>
                <span className="font-medium">Zetex</span>
              </div>
              <span className={`inline-flex items-center gap-1.5 font-mono text-[12px] ${textSecondary}`}>
                <span className="h-2 w-2 rounded-full bg-[#6E8A6A]" />
                All Sandboxes Operational ({sandboxDriver})
              </span>
            </div>

            <div className="flex items-center gap-4">
              <span className={`text-[12px] ${textMuted}`}>
                Built for Zyrelyx Global AI Hackathon · MIT
              </span>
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
                  title="Paper Light Mode"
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
                  title="Graphite Dark Mode"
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
