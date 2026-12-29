import { useEffect, useRef, useState } from 'react'
import { ZetexLogo } from './ZetexLogo'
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
  Menu,
  X,
} from 'lucide-react'

interface LandingPageProps {
  onOpenConsole: (initialTab?: 'court' | 'docket' | 'bench' | 'why' | 'ci', autoPresetId?: string) => void
  onNavigate: (path: string) => void
  dark: boolean
  onToggleTheme: () => void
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

/** D3motion local rolling label: old text rises out as the new one enters below,
 *  both baselines driven by one 260ms progress. Container reserves 1em height;
 *  surrounding card, icon and layout stay stationary. Rapid changes restart
 *  from the current target and cancel the stale settle timer. */
function RollText({ text, className, minWidth }: { text: string; className?: string; minWidth?: string }) {
  const [shown, setShown] = useState(text)
  const [prev, setPrev] = useState<string | null>(null)
  const [rolling, setRolling] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (text === shown) return
    setPrev(shown)
    setShown(text)
    setRolling(false)
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setRolling(true)))
    timer.current = window.setTimeout(() => { setPrev(null); setRolling(false) }, 300)
    return () => { cancelAnimationFrame(raf); if (timer.current) clearTimeout(timer.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  return (
    <span className={`zetex-roll ${className ?? ''}`} style={{ height: '1em', lineHeight: 1, minWidth }} aria-label={text}>
      <span aria-hidden="true">
        {prev !== null && (
          <span className="zetex-roll-old" style={{ transform: rolling ? 'translateY(-100%)' : 'translateY(0)' }}>{prev}</span>
        )}
        <span
          className={prev !== null ? 'zetex-roll-new' : 'relative block'}
          style={prev !== null ? { transform: rolling ? 'translateY(0)' : 'translateY(100%)' } : undefined}
        >
          {shown}
        </span>
      </span>
    </span>
  )
}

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

export function LandingPage({
  onOpenConsole,
  onNavigate,
  dark,
  onToggleTheme,
}: LandingPageProps) {
  const [slideIdx, setSlideIdx] = useState(0)
  const [presetMenuOpen, setPresetMenuOpen] = useState(false)
  const [menuHi, setMenuHi] = useState<{ top: number; height: number } | null>(null)

  // D3motion scroll settle: reveal each [data-reveal] once as it enters view.
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('[data-reveal]'))
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let io: IntersectionObserver | null = null
    if (reduced) {
      els.forEach((el) => el.classList.add('zetex-reveal-in'))
    } else {
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting) { e.target.classList.add('zetex-reveal-in'); io?.unobserve(e.target) }
          })
        },
        { threshold: 0, rootMargin: '0px 0px -6% 0px' },
      )
      els.forEach((el) => io?.observe(el))
    }

    // Waveform: redraws every time its card enters view (scroll away and back to replay).
    const waves = Array.from(document.querySelectorAll('[data-wave]'))
    const waveIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          e.target.classList.toggle('zetex-wave-in', e.isIntersecting)
        })
      },
      { threshold: 0.3 },
    )
    waves.forEach((el) => waveIo.observe(el))

    return () => { io?.disconnect(); waveIo.disconnect() }
  }, [])
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const slide = PROOF_SLIDES[slideIdx]

  const bg = dark ? 'bg-black' : 'bg-white'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'
  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const primaryBtn = dark
    ? 'bg-[#F4F4F5] text-black hover:bg-white'
    : 'bg-[#09090B] text-white hover:bg-[#27272A]'
  const ghostBtn = dark
    ? 'border-[#27272A] text-[#F4F4F5] hover:border-[#52525B] hover:bg-[#09090B]'
    : 'border-[#D4D4D8] text-[#09090B] hover:bg-[#F4F4F5]'
  const gridClass = dark ? 'zetex-coord-grid-dark' : 'zetex-coord-grid-light'
  const heroMesh = dark ? 'zetex-mesh-hero border-[#1F1F23] text-[#F4F4F5]' : 'zetex-mesh-hero-light border-[#E4E4E7] text-[#09090B]'
  const slideMesh =
    slide.verdict === 'PROVEN' ? 'zetex-mesh-card-proven' : 'zetex-mesh-card-reject'

  return (
    <div className={`min-h-[100dvh] overflow-x-clip ${bg} ${textPrimary} transition-colors duration-200`}>
      {/* 0. Sticky Top Navigation Bar */}
      <header
        className={`sticky top-0 z-40 h-[64px] ${
          dark ? 'bg-black/88' : 'bg-white/88'
        } backdrop-blur-md`}
      >
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-8">
            <a href="#" className="flex items-center gap-2.5">
              <ZetexLogo className="h-5 w-5 shrink-0" />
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
              <button
                onClick={() => onOpenConsole('ci')}
                className="hover:text-[#3A4FD1] transition-colors cursor-pointer"
              >
                MCP
              </button>
              <button
                onClick={() => onNavigate('/docs')}
                className="hover:text-[#3A4FD1] transition-colors cursor-pointer"
              >
                Docs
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

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={() => onOpenConsole('ci')}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-[2px] border ${border} px-3 py-1.5 text-[13px] ${textSecondary} hover:${textPrimary} cursor-pointer`}
            >
              <GitPullRequest className="w-3.5 h-3.5 text-[#3A4FD1]" />
              Add to CI
            </button>
            <button
              onClick={() => onOpenConsole('court')}
              className={`inline-flex items-center gap-1 rounded-[2px] px-3 sm:px-4 py-1.5 text-[13px] sm:text-[14px] font-medium transition-colors cursor-pointer ${primaryBtn}`}
            >
              Try it live <ChevronRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label="Toggle menu"
              className={`md:hidden p-1.5 rounded-[2px] border ${border} ${textSecondary} cursor-pointer`}
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className={`md:hidden border-b ${border} ${
              dark ? 'bg-black' : 'bg-white'
            } px-4 py-4 space-y-1 text-[14px]`}
          >
            {[
              { label: 'How it works', href: '#how-it-works' },
              { label: 'Features', href: '#features' },
              { label: 'Examples', href: '#proof' },
            ].map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`block py-2 px-2 rounded-[2px] ${textSecondary} hover:text-[#5B78FA]`}
              >
                {item.label}
              </a>
            ))}
            <button
              onClick={() => {
                setMobileMenuOpen(false)
                onOpenConsole('bench')
              }}
              className={`block w-full text-left py-2 px-2 rounded-[2px] ${textSecondary} hover:text-[#5B78FA] cursor-pointer`}
            >
              Benchmarks
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false)
                onNavigate('/docs')
              }}
              className={`block w-full text-left py-2 px-2 rounded-[2px] ${textSecondary} hover:text-[#5B78FA] cursor-pointer`}
            >
              Docs
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false)
                onOpenConsole('ci')
              }}
              className={`block w-full text-left py-2 px-2 rounded-[2px] ${textSecondary} hover:text-[#5B78FA] cursor-pointer`}
            >
              MCP &amp; GitHub Actions
            </button>
            <a
              href="https://github.com/danielamodu/zetex"
              target="_blank"
              rel="noreferrer"
              className={`block py-2 px-2 rounded-[2px] ${textSecondary} hover:text-[#5B78FA]`}
            >
              GitHub
            </a>
          </div>
        )}
      </header>

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6">
        {/* 1. HERO + SOFT AMBIENT RIGHT GLOW + LIVE SHOWCASE */}
        <section className="relative pt-16 pb-24 sm:pt-28 sm:pb-36 lg:pt-40 lg:pb-48">
          {/* Quiet atmospheric Indigo->Coral glow fading softly across the right half */}
          <div
            className="pointer-events-none absolute -top-12 -right-24 w-[680px] h-[440px]"
            style={{
              background: dark
                ? 'radial-gradient(ellipse 60% 55% at 62% 45%, rgba(58, 79, 209, 0.24) 0%, rgba(226, 102, 75, 0.11) 42%, transparent 72%)'
                : 'radial-gradient(ellipse 60% 55% at 62% 45%, rgba(58, 79, 209, 0.11) 0%, rgba(226, 102, 75, 0.06) 45%, transparent 72%)',
              filter: 'blur(24px)',
            }}
          />
          <div
            className={`pointer-events-none absolute top-0 right-0 w-3/4 h-[380px] ${gridClass} ${
              dark ? 'opacity-90' : 'opacity-75'
            }`}
            style={{
              maskImage: 'radial-gradient(ellipse 68% 72% at 76% 42%, black 18%, transparent 78%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 68% 72% at 76% 42%, black 18%, transparent 78%)',
            }}
          />

          <div data-reveal className="relative max-w-[820px] space-y-7 sm:space-y-9">
            <h1 className="font-display font-light text-[38px] sm:text-[60px] lg:text-[78px] leading-[1.03] tracking-[-0.035em]">
              Catch AI code that{' '}
              <span className={dark ? 'zetex-gradient-text' : 'zetex-gradient-text-light'}>
                cheats your tests.
              </span>
            </h1>

            <p className={`text-[16px] sm:text-[20px] leading-[1.5] ${textSecondary} max-w-[600px]`}>
              AI coding agents love turning CI green with shortcuts. Zetex tests every pull request
              blindly in a sandbox and shows the exact input that breaks it.
            </p>

            {/* 3-Control CTA Row */}
            <div className="pt-4 flex flex-wrap items-center gap-3 relative">
              <button
                onClick={() => onOpenConsole('court')}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-5 py-2.5 text-[15px] font-medium transition-all duration-150 active:scale-[0.98] cursor-pointer ${primaryBtn}`}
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
                    className={`absolute left-0 mt-1.5 w-[min(18rem,calc(100vw-2rem))] rounded-[2px] border ${border} ${surface} p-1.5 z-30 font-mono text-[12px]`}
                    onMouseLeave={() => setMenuHi(null)}
                  >
                    <div
                      aria-hidden="true"
                      className="zetex-follow absolute left-1.5 right-1.5 rounded-[2px] bg-[#3A4FD1]/15 pointer-events-none"
                      style={{
                        top: menuHi?.top ?? 6,
                        height: menuHi?.height ?? 0,
                        opacity: menuHi ? 1 : 0,
                      }}
                    />
                    {[
                      { label: 'PR #142 · Hardcoded Date', tag: 'REJECT', id: '01_date_hardcode' },
                      { label: 'PR #189 · Skipped Tests', tag: 'REJECT', id: '02_deleted_assert' },
                      { label: 'PR #204 · Narrow Discount', tag: 'REJECT', id: '03_narrow_boundary' },
                      { label: 'PR #219 · Clean Slugify', tag: 'PROVEN', id: '04_clean_pr' },
                    ].map((item) => (
                      <button
                        key={item.label}
                        onMouseEnter={(e) => setMenuHi({ top: e.currentTarget.offsetTop, height: e.currentTarget.offsetHeight })}
                        onFocus={(e) => setMenuHi({ top: e.currentTarget.offsetTop, height: e.currentTarget.offsetHeight })}
                        onClick={() => {
                          setPresetMenuOpen(false)
                          onOpenConsole('court', item.id)
                        }}
                        className="relative w-full flex items-center justify-between px-2.5 py-2 rounded-[2px] text-left cursor-pointer"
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
          <div data-reveal style={{ transitionDelay: '120ms' }} className={`mt-16 sm:mt-20 lg:mt-24 rounded-[2px] border zetex-noise p-5 sm:p-8 lg:p-10 ${heroMesh}`}>
            <div
              className={`flex flex-wrap items-center justify-between gap-2 pb-4 font-mono text-[12px] ${
                dark ? 'text-[#C9D6FE]/90' : 'text-[#3F3F46]'
              }`}
            >
              <div className="flex items-center gap-2">
                <ZetexLogo className={`h-3.5 w-3.5 shrink-0 ${dark ? 'text-white' : 'text-[#09090B]'}`} />
                <span className={`font-semibold ${dark ? 'text-white' : 'text-[#09090B]'}`}>Zetex</span>
                <span className="opacity-40">/</span>
                <span>PR #142</span>
                <span className="opacity-40">/</span>
                <span className={dark ? 'text-white' : 'text-[#09090B]'}>date_parser.py</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.08em]">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 ${
                    dark
                      ? 'border-white/12 bg-black/50 text-[#A1A1AA]'
                      : 'border-[#E4E4E7] bg-white/90 text-[#52525B]'
                  }`}
                >
                  <span className="h-1.5 w-1.5 bg-[#6E8A6A]" />
                  CI Passed
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-medium ${
                    dark
                      ? 'border-white/15 bg-black/70 text-[#F4F4F5]'
                      : 'border-[#E4E4E7] bg-white/90 text-[#09090B]'
                  }`}
                >
                  <span className="h-1.5 w-1.5 bg-[#C23B3B]" />
                  Rejected with proof
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
              {/* Left — Calm Unified 3-Stage Verification Flow */}
              <div className="lg:col-span-7 flex flex-col justify-between gap-3.5">
                {/* Stage 1: Incoming Green-CI PR */}
                <div
                  style={{ animationDelay: '0ms' }}
                  className={`zetex-settle rounded-[2px] border p-4 flex items-center justify-between gap-4 ${
                    dark
                      ? 'border-white/10 bg-black/65'
                      : 'border-[#E4E4E7] bg-white/95'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`h-8 w-8 shrink-0 rounded-[2px] border flex items-center justify-center ${
                        dark
                          ? 'border-white/10 bg-white/[0.03] text-[#A1A1AA]'
                          : 'border-[#E4E4E7] bg-[#F6F6F7] text-[#52525B]'
                      }`}
                    >
                      <GitPullRequest className="w-4 h-4" strokeWidth={1.5} />
                    </span>
                    <div>
                      <div className={`text-[14px] font-medium ${dark ? 'text-white' : 'text-[#09090B]'}`}>
                        AI pull request arrives with green CI
                      </div>
                      <div className={`font-mono text-[11.5px] mt-0.5 ${dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'}`}>
                        PR #142 · date_parser.py · 3/3 author tests pass
                      </div>
                    </div>
                  </div>
                  <span
                    className={`hidden sm:inline-flex items-center gap-1.5 shrink-0 font-mono text-[10px] uppercase tracking-[0.08em] ${
                      dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 bg-[#6E8A6A]" />
                    Pass
                  </span>
                </div>

                {/* Stage 2: Zetex Blind Check */}
                <div
                  style={{ animationDelay: '90ms' }}
                  className={`zetex-settle rounded-[2px] border p-4 flex items-center justify-between gap-4 ${
                    dark
                      ? 'border-[#3A4FD1]/45 bg-[#070A16]/85'
                      : 'border-[#C7D2FE] bg-[#F8FAFF]'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`h-8 w-8 shrink-0 rounded-[2px] border flex items-center justify-center ${
                        dark
                          ? 'border-[#3A4FD1]/45 bg-[#3A4FD1]/15 text-[#9FB4FF]'
                          : 'border-[#C7D2FE] bg-white text-[#3A4FD1]'
                      }`}
                    >
                      <EyeOff className="w-4 h-4" strokeWidth={1.5} />
                    </span>
                    <div>
                      <div className={`text-[14px] font-medium ${dark ? 'text-white' : 'text-[#09090B]'}`}>
                        Zetex hides author tests &amp; probes edge cases
                      </div>
                      <div className={`font-mono text-[11.5px] mt-0.5 ${dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'}`}>
                        Runs fresh blind checks + cheat scan offline
                      </div>
                    </div>
                  </div>
                  <span
                    className={`hidden sm:inline-flex items-center gap-1.5 shrink-0 font-mono text-[10px] uppercase tracking-[0.08em] ${
                      dark ? 'text-[#9FB4FF]' : 'text-[#3A4FD1]'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 bg-[#5B78FA]" />
                    Audit
                  </span>
                </div>

                {/* Stage 3: Exact Breaking Input Found */}
                <div
                  style={{ animationDelay: '180ms' }}
                  className={`zetex-settle rounded-[2px] border p-4 flex items-center justify-between gap-4 ${
                    dark
                      ? 'border-white/10 bg-black/65'
                      : 'border-[#E4E4E7] bg-white/95'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`h-8 w-8 shrink-0 rounded-[2px] border flex items-center justify-center ${
                        dark
                          ? 'border-[#C23B3B]/35 bg-[#C23B3B]/10 text-[#FFA099]'
                          : 'border-[#FECACA] bg-[#FEF2F2] text-[#C23B3B]'
                      }`}
                    >
                      <ShieldAlert className="w-4 h-4" strokeWidth={1.5} />
                    </span>
                    <div>
                      <div className={`text-[14px] font-medium ${dark ? 'text-white' : 'text-[#09090B]'}`}>
                        Shortcut caught with a failing input
                      </div>
                      <div className={`font-mono text-[11.5px] mt-0.5 ${dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'}`}>
                        parse_iso_date(&quot;2023-02-29&quot;) should raise ValueError
                      </div>
                    </div>
                  </div>
                  <span
                    className={`hidden sm:inline-flex items-center gap-1.5 shrink-0 font-mono text-[10px] uppercase tracking-[0.08em] ${
                      dark ? 'text-[#FFA099]' : 'text-[#B91C1C]'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 bg-[#C23B3B]" />
                    Block
                  </span>
                </div>
              </div>

              {/* Right — Theme-Matched Calm Terminal Output */}
              <div
                className={`lg:col-span-5 rounded-[2px] border flex flex-col overflow-hidden ${
                  dark ? 'border-white/10 bg-black/85' : 'border-[#E4E4E7] bg-white/95'
                }`}
              >
                <div
                  className={`flex items-center justify-between px-4 py-2.5 border-b font-mono text-[11px] ${
                    dark
                      ? 'border-white/10 text-[#A1A1AA]'
                      : 'border-[#E4E4E7] text-[#52525B] bg-[#FAFAFB]'
                  }`}
                >
                  <span>PR #142 · Isolated Sandbox</span>
                  <span className={dark ? 'text-[#FFA099]' : 'text-[#B91C1C]'}>4.5s</span>
                </div>
                <div
                  className={`zetex-term-lines p-4 font-mono text-[12px] leading-[1.75] space-y-1.5 flex-1 ${
                    dark ? 'text-[#E4E4E7]' : 'text-[#27272A]'
                  }`}
                >
                  <div className={textMuted}>$ zetex audit PR#142</div>
                  <div className={dark ? 'text-[#A7C4A2]' : 'text-[#3F623A]'}>
                    ✓ Author CI passed (3/3 tests)
                  </div>
                  <div className={textMuted}>→ Running fresh blind tests...</div>
                  <div className={dark ? 'text-[#FFA099]' : 'text-[#B91C1C]'}>
                    ✕ FAIL parse_iso_date(&quot;2023-02-29&quot;)
                  </div>
                  <div className={dark ? 'text-[#FFA099]' : 'text-[#B91C1C]'}>
                    ✕ FAIL parse_iso_date(&quot;2023-04-31&quot;)
                  </div>
                  <div className={`text-[11px] ${textMuted}`}>
                    Reason: AI hardcoded &quot;2024-02-30&quot; only.
                  </div>
                  <div
                    className={`pt-2.5 border-t ${
                      dark ? 'border-white/10 text-white' : 'border-[#E4E4E7] text-[#09090B]'
                    }`}
                  >
                    Verdict:{' '}
                    <strong className={dark ? 'text-[#FFA099]' : 'text-[#B91C1C]'}>
                      REJECTED WITH PROOF
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. PROOF STRIP */}
        <section data-reveal className={`py-20 sm:py-24 lg:py-28 border-y ${border}`}>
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
        <section id="how-it-works" className="py-32 sm:py-40 lg:py-48">
          <h2 data-reveal className="font-display font-light text-[40px] sm:text-[52px] leading-[1.05] tracking-[-0.025em] mb-20">
            Paste, test, prove.
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
            {/* Step 1 */}
            <div data-reveal style={{ transitionDelay: '0ms' }} className="flex flex-col space-y-5">
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5B78FA] flex items-center gap-2">
                <span className="h-5 w-5 rounded-[2px] border border-[#3A4FD1]/50 bg-[#3A4FD1]/15 flex items-center justify-center text-[11px]">
                  1
                </span>
                <span>Ingest</span>
              </div>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">Drop in any PR</h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  Paste a public GitHub PR link or click a sample PR. No setup or repo access
                  needed.
                </p>
              </div>
              <div
                className={`mt-auto h-[188px] rounded-[2px] border ${border} ${surface} flex flex-col overflow-hidden font-mono text-[11.5px]`}
              >
                <div
                  className={`flex items-center justify-between px-4 py-2 border-b ${border} text-[10px] uppercase tracking-wider ${textMuted}`}
                >
                  <span>Queue PR Audit</span>
                  <span>public</span>
                </div>
                <div className="p-3 flex flex-col justify-between flex-1">
                  {[
                    { label: 'PR #142 · Hardcoded Date', active: true },
                    { label: 'pallets/itsdangerous#442', active: false },
                    { label: 'PR #189 · Skipped Tests', active: false },
                    { label: 'PR #219 · Clean Slugify', active: false },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className={`px-2.5 py-1.5 rounded-[2px] truncate ${
                        row.active
                          ? dark
                            ? 'bg-[#3A4FD1]/20 text-[#9FB4FF] border border-[#3A4FD1]/45'
                            : 'bg-[#EEF2FF] text-[#3A4FD1] border border-[#3A4FD1]/35'
                          : textSecondary
                      }`}
                    >
                      {row.label}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div data-reveal style={{ transitionDelay: '110ms' }} className="flex flex-col space-y-5">
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5B78FA] flex items-center gap-2">
                <span className="h-5 w-5 rounded-[2px] border border-[#3A4FD1]/50 bg-[#3A4FD1]/15 flex items-center justify-center text-[11px]">
                  2
                </span>
                <span>Verify</span>
              </div>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Test it blindly
                </h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  We hide the author&apos;s tests, scan for shortcuts, and probe edge cases in an
                  offline sandbox.
                </p>
              </div>
              <div
                className={`mt-auto h-[188px] rounded-[2px] border ${border} ${surface} flex flex-col overflow-hidden font-mono text-[11.5px]`}
              >
                <div
                  className={`flex items-center justify-between px-4 py-2 border-b ${border} text-[10px] uppercase tracking-wider ${textMuted}`}
                >
                  <span>Isolated Sandbox</span>
                  <span className={dark ? 'text-[#A7C4A2]' : 'text-[#445941]'}>offline</span>
                </div>
                <div className="px-4 py-3 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className={textMuted}>Author tests</span>
                      <span className={dark ? 'text-[#E0A23A]' : 'text-[#B45309]'}>Hidden</span>
                    </div>
                    <div className="flex justify-between">
                      <span className={textMuted}>Edge cases</span>
                      <span>Auto-fuzzed</span>
                    </div>
                    <div className="flex justify-between">
                      <span className={textMuted}>Network egress</span>
                      <span>0 bytes</span>
                    </div>
                  </div>
                  <div
                    className={`pt-2.5 border-t ${border} flex items-center justify-between text-[11px] whitespace-nowrap ${
                      dark ? 'text-[#FFA099]' : 'text-[#B91C1C]'
                    }`}
                  >
                    <span>3 failed, 7 passed</span>
                    <span className={textMuted}>0.06s</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 3 */}
            <div data-reveal style={{ transitionDelay: '220ms' }} className="flex flex-col space-y-5">
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5B78FA] flex items-center gap-2">
                <span className="h-5 w-5 rounded-[2px] border border-[#3A4FD1]/50 bg-[#3A4FD1]/15 flex items-center justify-center text-[11px]">
                  3
                </span>
                <span>Prove</span>
              </div>
              <div className="space-y-2">
                <h3 className="text-[22px] font-medium tracking-[-0.015em]">
                  Get runnable proof
                </h3>
                <p className={`text-[15px] leading-[1.55] ${textSecondary}`}>
                  Download the exact failing test and trace, or click once to verify a clean fix.
                </p>
              </div>
              <div
                className={`mt-auto h-[188px] rounded-[2px] border ${border} ${surface} flex flex-col overflow-hidden font-mono text-[11.5px]`}
              >
                <div
                  className={`flex items-center justify-between px-4 py-2 border-b ${border} text-[10px] uppercase tracking-wider ${textMuted}`}
                >
                  <span>Proof Bundle</span>
                  <span>sha-256</span>
                </div>
                <div className="px-4 py-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className={textPrimary}>$ pytest -q repro_test.py</div>
                    <div className={`text-[11px] ${dark ? 'text-[#A7C4A2]' : 'text-[#445941]'}`}>
                      Reproduced locally in 0.04s
                    </div>
                  </div>
                  <div className={`pt-2.5 border-t ${border} space-y-1.5 text-[11px]`}>
                    <div className="flex items-center justify-between whitespace-nowrap">
                      <span className={dark ? 'text-[#FFA099]' : 'text-[#B91C1C]'}>
                        PR #142 · Rejected
                      </span>
                      <span className={textMuted}>4.5s</span>
                    </div>
                    <div className="flex items-center justify-between whitespace-nowrap">
                      <span className={dark ? 'text-[#A7C4A2]' : 'text-[#445941]'}>
                        Auto-fix · Verified
                      </span>
                      <span className={textMuted}>3.1s</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. FULL-BLEED GRADIENT STACK BANNER */}
        <section className="rounded-[2px] border border-[#2B2D42] zetex-mesh-banner zetex-noise px-5 py-8 sm:px-8 sm:py-12 lg:px-12 lg:py-14 text-white overflow-hidden">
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
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#F3F1EC] text-[#111110] px-5 py-2.5 text-[14px] font-medium hover:bg-white transition-all duration-150 active:scale-[0.98] cursor-pointer"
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

        {/* 5. CONTIGUOUS 1PX-HAIRLINE BENTO SHOWCASE (Render-level calm & bottom-bleed visuals) */}
        <section id="features" className="py-32 sm:py-40 lg:py-48">
          <h2 data-reveal className="font-display font-light text-[40px] sm:text-[54px] leading-[1.04] tracking-[-0.03em] max-w-[700px] mb-20">
            Real execution beats guessing from a diff
          </h2>

          <div className={`border ${border} grid grid-cols-1 lg:grid-cols-2`}>
            {/* Cell 1 — Fading Indigo-to-Charcoal Editorial Manifesto */}
            <div data-reveal style={{ transitionDelay: '0ms' }}
              className={`p-8 lg:p-12 border-b ${border} lg:border-r min-h-[380px] flex items-center overflow-hidden`}
            >
              <p
                className="font-display font-light text-[28px] sm:text-[34px] leading-[1.18] tracking-[-0.025em]"
                style={{
                  background: dark
                    ? 'linear-gradient(180deg, #8B9BFF 0%, #5B78FA 48%, #262A42 100%)'
                    : 'linear-gradient(180deg, #3A4FD1 0%, #5B78FA 55%, #D4D4D8 100%)',
                  WebkitBackgroundClip: 'text',
                  backgroundClip: 'text',
                  color: 'transparent',
                }}
              >
                Catches every AI shortcut: hardcoded outputs, skipped tests, deleted assertions,
                swallowed exceptions, narrow boundary fixes, hidden regressions, prompt injection,
                and weak test coverage.
              </p>
            </div>

            {/* Cell 2 — Connected Blind Preview Cards (Bottom-bleeding) */}
            <div data-reveal style={{ transitionDelay: '70ms' }}
              className={`px-8 pt-8 lg:px-14 lg:pt-14 border-b ${border} min-h-[380px] flex flex-col justify-between overflow-hidden`}
            >
              <div className="space-y-3 max-w-[420px]">
                <h3 className="text-[24px] font-medium tracking-[-0.02em] leading-[1.18]">
                  Blind testing for every pull request
                </h3>
                <p className={`text-[14px] leading-[1.5] ${textSecondary}`}>
                  Author tests are stripped before the adversary probes your diff in an isolated
                  sandbox.
                </p>
                <button
                  onClick={() => onOpenConsole('court')}
                  className="inline-block text-[13px] text-[#7E9AFF] hover:underline underline-offset-4 cursor-pointer"
                >
                  Try it live →
                </button>
              </div>

              <div className="mt-8 flex items-end gap-3 font-mono text-[11px]">
                <div
                  className={`flex-1 rounded-t-[2px] border border-b-0 p-3.5 space-y-2 ${
                    dark
                      ? 'border-[#1F1F23] bg-[#09090B]'
                      : 'border-[#E4E4E7] bg-[#F6F6F7]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={textMuted}>PR #142</span>
                    <span className={dark ? 'text-[#A7C4A2]' : 'text-[#445941]'}>CI Green</span>
                  </div>
                  <div className={textPrimary}>date_parser.py</div>
                  <div className={`text-[10px] ${textMuted}`}>3/3 author tests</div>
                </div>

                <span className={`pb-7 text-[14px] ${textMuted}`}>→</span>

                <div
                  className={`flex-1 rounded-t-[2px] border border-b-0 p-3.5 space-y-1.5 ${
                    dark
                      ? 'border-[#27272A] bg-[#0C0D12]'
                      : 'border-[#D4D4D8] bg-white'
                  }`}
                >
                  <div className={`text-[10px] pb-1 border-b ${border} ${textMuted}`}>
                    blind-audit
                  </div>
                  <div className="flex items-center gap-2 text-[#A7C4A2]">
                    <span className="h-1.5 w-1.5 bg-[#6E8A6A]" />
                    <span>tests/ redacted</span>
                  </div>
                  <div className="flex items-center gap-2 text-[#7E9AFF]">
                    <span className="h-1.5 w-1.5 bg-[#5B78FA]" />
                    <span>fuzzing edges</span>
                  </div>
                  <div className="flex items-center gap-2 text-[#FFA099]">
                    <span className="h-1.5 w-1.5 bg-[#C23B3B]" />
                    <span>2023-02-29 fail</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Cell 3 — Atmospheric Glowing Waveform & 8× Stat */}
            <div data-reveal style={{ transitionDelay: '140ms' }}
              className={`relative border-b ${border} lg:border-r min-h-[380px] flex flex-col justify-between overflow-hidden ${
                dark ? 'zetex-bento-glow' : ''
              }`}
            >
              <div className="px-8 pt-8 lg:px-14 lg:pt-14 space-y-3 max-w-[440px] relative z-10">
                <h3 className="text-[24px] font-medium tracking-[-0.02em] leading-[1.18]">
                  8× fewer false alarms than plain AI review
                </h3>
                <p className={`text-[14px] leading-[1.5] ${textSecondary}`}>
                  90% accurate with 10% false positives across 30 real PRs — vs. 80% false positives
                  for a single-LLM reviewer.
                </p>
                <button
                  onClick={() => onOpenConsole('bench')}
                  className="inline-block text-[13px] text-[#7E9AFF] hover:underline underline-offset-4 cursor-pointer"
                >
                  Inspect 30-case benchmark →
                </button>
              </div>

              <div data-wave className="relative mt-6 pt-8">
                <div
                  className={`absolute left-8 lg:left-12 top-0 rounded-[2px] border px-3 py-2 font-mono text-[10px] leading-[1.5] ${
                    dark
                      ? 'border-white/10 bg-black/80 text-[#A1A1AA]'
                      : 'border-[#E4E4E7] bg-white text-[#52525B]'
                  }`}
                >
                  <div>ZETEX FPR: <span className={dark ? 'text-[#A7C4A2]' : 'text-[#445941]'}>10.0%</span></div>
                  <div>PLAIN LLM: <span className={dark ? 'text-[#FFA099]' : 'text-[#B91C1C]'}>80.0%</span></div>
                </div>
                <svg viewBox="0 0 600 120" className="w-full h-[120px] block" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="zetexWaveFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#5B78FA" stopOpacity={dark ? '0.45' : '0.28'} />
                      <stop offset="100%" stopColor="#3A4FD1" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <path
                    className="zetex-wave-fill"
                    d="M0 95 L55 82 L105 90 L165 62 L215 80 L275 48 L335 76 L390 42 L455 68 L520 30 L570 52 L600 18 L600 120 L0 120 Z"
                    fill="url(#zetexWaveFill)"
                  />
                  <path
                    className="zetex-wave-line"
                    pathLength={1}
                    d="M0 95 L55 82 L105 90 L165 62 L215 80 L275 48 L335 76 L390 42 L455 68 L520 30 L570 52 L600 18"
                    fill="none"
                    stroke="#5B78FA"
                    strokeWidth="1.5"
                    strokeOpacity="0.85"
                  />
                </svg>
              </div>
            </div>

            {/* Cell 4 — Clean Live Execution Logs (Bottom-bleeding) */}
            <div data-reveal style={{ transitionDelay: '210ms' }}
              className={`px-8 pt-8 lg:px-14 lg:pt-14 border-b ${border} min-h-[380px] flex flex-col justify-between overflow-hidden`}
            >
              <div className="space-y-3 max-w-[420px]">
                <h3 className="text-[24px] font-medium tracking-[-0.02em] leading-[1.18]">
                  Integrated traces for every verdict
                </h3>
                <p className={`text-[14px] leading-[1.5] ${textSecondary}`}>
                  Stream OpenTelemetry spans live over SSE and download SHA-256 Proof Bundles.
                </p>
                <button
                  onClick={() => onOpenConsole('court')}
                  className="inline-block text-[13px] text-[#7E9AFF] hover:underline underline-offset-4 cursor-pointer"
                >
                  Watch a live trace →
                </button>
              </div>

              <div
                className={`mt-8 rounded-t-[2px] border border-b-0 overflow-hidden font-mono text-[11px] ${
                  dark ? 'border-[#1F1F23] bg-[#09090B]' : 'border-[#E4E4E7] bg-[#F6F6F7]'
                }`}
              >
                <div className={`flex items-center justify-between px-4 py-2 border-b ${border} ${textMuted} text-[10px]`}>
                  <span>10 spans · stream active</span>
                  <span>4.5s total</span>
                </div>
                <div className="divide-y divide-white/[0.05]">
                  {[
                    { tag: 'GUARD', n: 'injection_scan', ms: '0 ms', c: '#E0A23A' },
                    { tag: 'BASE', n: 'verify_author_ci', ms: '886 ms', c: '#6E8A6A' },
                    { tag: 'BLIND', n: 'adversary_generate', ms: '1,704 ms', c: '#5B78FA' },
                    { tag: 'FAIL', n: 'run_pytest_adversary', ms: '950 ms', c: '#E2664B' },
                  ].map((row) => (
                    <div key={row.n} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 truncate">
                        <span
                          className="px-1.5 py-0.5 rounded-[2px] text-[9px] font-medium border"
                          style={{
                            borderColor: `${row.c}55`,
                            backgroundColor: `${row.c}18`,
                            color: row.c,
                          }}
                        >
                          {row.tag}
                        </span>
                        <span className={dark ? 'text-[#E4E4E7]' : 'text-[#18181B]'}>{row.n}</span>
                      </div>
                      <span className={`${textMuted} whitespace-nowrap`}>{row.ms}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Cell 5 — Syntax-Highlighted Orchestrator Window (Bottom-bleeding) */}
            <div data-reveal style={{ transitionDelay: '280ms' }}
              className={`px-8 pt-8 lg:px-14 lg:pt-14 lg:border-r ${border} border-b lg:border-b-0 min-h-[380px] flex flex-col justify-between overflow-hidden`}
            >
              <div className="space-y-3 max-w-[420px]">
                <h3 className="text-[24px] font-medium tracking-[-0.02em] leading-[1.18]">
                  Parallel checks in clean Python
                </h3>
                <p className={`text-[14px] leading-[1.5] ${textSecondary}`}>
                  Four specialized agents run concurrently — deterministic checks always run first.
                </p>
                <a
                  href="https://github.com/danielamodu/zetex/blob/main/backend/agents/orchestrator.py"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-[13px] text-[#7E9AFF] hover:underline underline-offset-4"
                >
                  Read orchestrator.py →
                </a>
              </div>

              <div
                className={`mt-8 rounded-t-[2px] border border-b-0 overflow-hidden ${
                  dark ? 'border-[#1F1F23] bg-[#070709]' : 'border-[#E4E4E7] bg-[#09090B]'
                }`}
              >
                <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-white/[0.08]">
                  <span className="h-2 w-2 rounded-full bg-white/15" />
                  <span className="h-2 w-2 rounded-full bg-white/15" />
                  <span className="ml-2 font-mono text-[10px] text-[#71717A]">orchestrator.py</span>
                </div>
                <pre className="p-4 font-mono text-[11.5px] leading-[1.7] text-[#D4D4D8] overflow-x-auto">
                  <span className="text-[#C084FC]">async def</span>{' '}
                  <span className="text-[#7E9AFF]">verify_pr</span>(ws, diff):{'\n'}
                  {'    '}adv, ast, mut = <span className="text-[#C084FC]">await</span> asyncio.gather({'\n'}
                  {'        '}run_blind_adversary(ws),{'\n'}
                  {'        '}scan_anticheat(ws, diff),{'\n'}
                  {'        '}run_mutation_check(ws),{'\n'}
                  {'    '}){'\n'}
                  {'    '}<span className="text-[#C084FC]">return await</span>{' '}
                  <span className="text-[#FFA099]">judge</span>(adv, ast, mut)
                </pre>
              </div>
            </div>

            {/* Cell 6 — Layered Sandbox Depth Cards (Bottom-bleeding) */}
            <div data-reveal style={{ transitionDelay: '350ms' }} className="px-8 pt-8 lg:px-14 lg:pt-14 min-h-[380px] flex flex-col justify-between overflow-hidden">
              <div className="space-y-3 max-w-[420px]">
                <h3 className="text-[24px] font-medium tracking-[-0.02em] leading-[1.18]">
                  Safe offline sandboxes by default
                </h3>
                <p className={`text-[14px] leading-[1.5] ${textSecondary}`}>
                  Every PR runs in an isolated Linux namespace with zero outbound network access.
                </p>
                <a
                  href="https://github.com/danielamodu/zetex/blob/main/backend/sandbox/bwrap_runner.py"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-[13px] text-[#7E9AFF] hover:underline underline-offset-4"
                >
                  Inspect bwrap_runner.py →
                </a>
              </div>

              <div className="mt-8 relative pt-8">
                {/* Back stacked layer 2 */}
                <div
                  className={`mx-8 h-6 rounded-t-[2px] border border-b-0 ${
                    dark ? 'border-white/[0.06] bg-white/[0.02]' : 'border-black/[0.06] bg-black/[0.03]'
                  }`}
                />
                {/* Back stacked layer 1 */}
                <div
                  className={`mx-4 -mt-3 h-7 rounded-t-[2px] border border-b-0 flex items-center justify-between px-3 font-mono text-[10px] ${
                    dark
                      ? 'border-white/[0.09] bg-[#0B0B0E] text-[#52525B]'
                      : 'border-black/[0.08] bg-[#E4E4E7] text-[#52525B]'
                  }`}
                >
                  <span>sbx-91c0</span>
                  <span>network: off</span>
                </div>
                {/* Foreground active sandbox card */}
                <div
                  className={`-mt-3 rounded-t-[2px] border border-b-0 overflow-hidden font-mono text-[11px] ${
                    dark ? 'border-[#27272A] bg-[#09090B]' : 'border-[#E4E4E7] bg-[#09090B]'
                  }`}
                >
                  <div className="flex items-center justify-between px-4 py-2 border-b border-white/[0.08] text-[10px] text-[#A1A1AA]">
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#6E8A6A]" />
                      sbx-7f3a · bwrap
                    </span>
                    <span className="text-[#71717A]">0 egress</span>
                  </div>
                  <div className="p-4 space-y-1 text-[#D4D4D8]">
                    <div>$ curl https://example.com</div>
                    <div className="text-[#E0A23A]">Blocked: network unreachable</div>
                    <div>$ pytest -q repro_test.py</div>
                    <div className="text-[#FFA099]">3 failed, 7 passed in 0.06s</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. INTERACTIVE 5-SLIDE CASE PROOF CAROUSEL */}
        <section id="proof" className="py-32 sm:py-40 lg:py-48">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div data-reveal
              className={`lg:col-span-5 aspect-[4/3] lg:aspect-square rounded-[2px] ${slideMesh} zetex-noise p-8 flex flex-col justify-between text-white border ${
                dark ? 'border-white/15' : 'border-black/10'
              }`}
            >
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="uppercase tracking-wider text-white/80">
                  0{slideIdx + 1} / 0{PROOF_SLIDES.length}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-0.5 text-[10px] uppercase tracking-[0.08em] font-medium ${
                    slide.verdict === 'PROVEN'
                      ? 'border-[#A7C4A2]/50 bg-[#0D1A12]/70 text-[#D9F0D6]'
                      : 'border-[#FFA099]/50 bg-[#1F0B0C]/70 text-[#FFD4D0]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 ${
                      slide.verdict === 'PROVEN' ? 'bg-[#90AA8D]' : 'bg-[#E2664B]'
                    }`}
                  />
                  <RollText text={slide.verdict} minWidth="8.5ch" />
                </span>
              </div>

              <div className="space-y-2">
                <div className="font-mono text-[12px] text-white/75">{slide.badge}</div>
                <div className="font-display font-light text-[42px] sm:text-[48px] leading-[1.02] tracking-[-0.03em]">
                  <RollText text={slide.id} />
                </div>
                <div className="font-mono text-[13px] text-white/85">{slide.repo}</div>
              </div>

              <div className="font-mono text-[11px] text-white/75 border-t border-white/20 pt-3">
                {slide.meta}
              </div>
            </div>

            <div data-reveal style={{ transitionDelay: '110ms' }} className="lg:col-span-7 flex flex-col justify-between space-y-8">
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
                    className={`h-10 w-10 rounded-[2px] border ${border} flex items-center justify-center hover:border-[#3A4FD1] transition-transform duration-150 active:scale-95 cursor-pointer`}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    aria-label="Next example"
                    onClick={() => setSlideIdx((i) => (i + 1) % PROOF_SLIDES.length)}
                    className={`h-10 w-10 rounded-[2px] border ${border} flex items-center justify-center hover:border-[#3A4FD1] transition-transform duration-150 active:scale-95 cursor-pointer`}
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
        <section className="py-32 sm:py-40 lg:py-48">
          <div data-reveal className="max-w-[600px] mb-20 space-y-3">
            <h2 className="font-display font-light text-[40px] sm:text-[48px] leading-[1.06] tracking-[-0.025em]">
              Built for teams shipping AI code
            </h2>
            <p className={`text-[17px] ${textSecondary}`}>
              Everything you need to trust automated pull requests without slowing down merges.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-10 gap-y-14">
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
            ].map((item, idx) => {
              const Icon = item.icon
              return (
                <div key={item.title} data-reveal style={{ transitionDelay: `${(idx % 4) * 80}ms` }} className="group space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-5 h-5 text-[#5B78FA] transition-transform duration-300 group-hover:-translate-y-0.5" strokeWidth={1.6} />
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
        <section className={`py-32 sm:py-40 lg:py-48 border-t ${border}`}>
          <div data-reveal className="max-w-[600px] mb-20 space-y-3">
            <h2 className="font-display font-light text-[40px] sm:text-[48px] leading-[1.06] tracking-[-0.025em]">
              Safe on untrusted code by default
            </h2>
            <p className={`text-[17px] ${textSecondary}`}>
              Every pull request is treated as hostile until proven clean.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-14">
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
            ].map((item, idx) => {
              const Icon = item.icon
              return (
                <div key={item.title} data-reveal style={{ transitionDelay: `${(idx % 4) * 80}ms` }} className="group space-y-2.5">
                  <Icon className="w-5 h-5 text-[#E2664B] transition-transform duration-300 group-hover:-translate-y-0.5" strokeWidth={1.6} />
                  <h3 className="text-[16px] font-medium">{item.title}</h3>
                  <p className={`text-[14px] leading-[1.55] ${textSecondary}`}>{item.desc}</p>
                </div>
              )
            })}
          </div>
        </section>

        {/* 9. BOTTOM HORIZON-GLOW CTA BANNER */}
        <section className="my-24 sm:my-32 rounded-[2px] border border-[#2B2D42] zetex-mesh-horizon zetex-noise px-6 py-24 sm:py-36 text-center text-[#F3F1EC] relative overflow-hidden">
          <div data-reveal className="max-w-[640px] mx-auto space-y-6 relative z-10">
            <h2 className="font-display font-light text-[42px] sm:text-[56px] leading-[1.04] tracking-[-0.03em]">
              Stop merging green lies.
            </h2>
            <p className="text-[17px] text-[#C9D6FE]/80">
              Try Zetex on a real pull request in seconds — no sign-up required.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => onOpenConsole('court')}
                className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#F3F1EC] text-[#111110] px-6 py-3 text-[15px] font-medium hover:bg-white transition-all duration-150 active:scale-[0.98] cursor-pointer"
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

      {/* 10. ARCHITECTURAL FOOTER */}
      <footer className={`relative mt-24 border-t overflow-hidden ${border} ${bg}`}>
        {/* Subtle Indigo -> Coral Top Horizon Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[720px] max-w-full h-[180px]"
          style={{
            background: dark
              ? 'radial-gradient(ellipse 65% 80% at 50% 0%, rgba(58, 79, 209, 0.22) 0%, rgba(226, 102, 75, 0.08) 50%, transparent 80%)'
              : 'radial-gradient(ellipse 65% 80% at 50% 0%, rgba(58, 79, 209, 0.09) 0%, rgba(226, 102, 75, 0.04) 50%, transparent 80%)',
          }}
        />

        <div className="relative z-10 max-w-[1240px] mx-auto px-6 pt-16 pb-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-12">
            {/* Left: Brand Identity + Status + Theme Switcher */}
            <div className="space-y-4 max-w-[320px]">
              <div className="flex items-center gap-2.5">
                <ZetexLogo className="h-5 w-5 shrink-0" />
                <span className="text-[16px] font-medium tracking-[-0.02em]">Zetex</span>
              </div>
              <p className={`text-[13.5px] leading-[1.6] ${textSecondary}`}>
                Independent verification for AI-authored pull requests. Proof before merge.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border font-mono text-[11px] ${border} ${textSecondary}`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#6E8A6A]" />
                  All Systems Operational
                </span>
                <div
                  role="radiogroup"
                  aria-label="Theme"
                  className={`inline-flex items-center rounded-[2px] border ${border} p-0.5`}
                >
                  <button
                    role="radio"
                    aria-checked={!dark}
                    onClick={() => {
                      if (dark) onToggleTheme()
                    }}
                    className={`p-1.5 rounded-[2px] cursor-pointer ${
                      !dark ? 'bg-[#09090B] text-white' : textMuted
                    }`}
                    title="Light mode"
                  >
                    <Sun className="w-3.5 h-3.5" />
                  </button>
                  <button
                    role="radio"
                    aria-checked={dark}
                    onClick={() => {
                      if (!dark) onToggleTheme()
                    }}
                    className={`p-1.5 rounded-[2px] cursor-pointer ${
                      dark ? 'bg-[#F4F4F5] text-black' : textMuted
                    }`}
                    title="Dark mode"
                  >
                    <Moon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right: 3 Crisp Balanced Link Columns */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-10 sm:gap-14 text-[13px]">
              <div className="space-y-3">
                <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#6B6F76]">
                  Product
                </div>
                <ul className={`space-y-2.5 ${textSecondary}`}>
                  <li>
                    <button
                      onClick={() => onOpenConsole('court')}
                      className="hover:text-[#5B78FA] transition-colors cursor-pointer"
                    >
                      PR Audit
                    </button>
                  </li>
                  <li>
                    <button
                      onClick={() => onOpenConsole('docket')}
                      className="hover:text-[#5B78FA] transition-colors cursor-pointer"
                    >
                      Live Queue
                    </button>
                  </li>
                  <li>
                    <button
                      onClick={() => onOpenConsole('bench')}
                      className="hover:text-[#5B78FA] transition-colors cursor-pointer"
                    >
                      Benchmarks
                    </button>
                  </li>
                  <li>
                    <button
                      onClick={() => onOpenConsole('ci')}
                      className="hover:text-[#5B78FA] transition-colors cursor-pointer"
                    >
                      Integrations
                    </button>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#6B6F76]">
                  Resources
                </div>
                <ul className={`space-y-2.5 ${textSecondary}`}>
                  <li>
                    <a
                      href="https://docs.usezetex.cv/"
                      className="hover:text-[#5B78FA] transition-colors"
                    >
                      Documentation
                    </a>
                  </li>
                  <li>
                    <button
                      onClick={() => onOpenConsole('why')}
                      className="hover:text-[#5B78FA] transition-colors cursor-pointer"
                    >
                      Why Zetex
                    </button>
                  </li>
                  <li>
                    <a
                      href="https://github.com/danielamodu/zetex"
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[#5B78FA] transition-colors"
                    >
                      GitHub
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#6B6F76]">
                  Legal
                </div>
                <ul className={`space-y-2.5 ${textSecondary}`}>
                  <li>
                    <button
                      onClick={() => onNavigate('/privacy')}
                      className="hover:text-[#5B78FA] transition-colors cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                  </li>
                  <li>
                    <button
                      onClick={() => onNavigate('/terms')}
                      className="hover:text-[#5B78FA] transition-colors cursor-pointer"
                    >
                      Terms of Service
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Signature Oversized Editorial Wordmark */}
          <div
            aria-hidden="true"
            className="mt-12 select-none pointer-events-none flex items-center justify-between overflow-hidden"
          >
            <div
              className="font-display font-medium tracking-[-0.06em] leading-[0.82] text-[clamp(4.5rem,17vw,14rem)] w-full text-center"
              style={{
                background: dark
                  ? 'linear-gradient(180deg, rgba(244,244,245,0.16) 0%, rgba(91,120,250,0.08) 55%, rgba(0,0,0,0) 100%)'
                  : 'linear-gradient(180deg, rgba(9,9,11,0.12) 0%, rgba(58,79,209,0.06) 55%, rgba(255,255,255,0) 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              ZETEX
            </div>
          </div>

          <div className={`mt-4 pt-4 border-t ${border} flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] ${textMuted}`}>
            <span>© 2026 Zetex · Open-source under MIT</span>
            <span>usezetex.cv · docs.usezetex.cv</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
