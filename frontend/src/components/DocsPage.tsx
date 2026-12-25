import { useState } from 'react'
import {
  ArrowLeft,
  Check,
  Copy,
  Search,
  Sun,
  Moon,
  ExternalLink,
  ShieldCheck,
  Terminal,
  GitPullRequest,
  Radio,
  FileCode2,
  Server,
  BarChart3,
  BookOpen,
} from 'lucide-react'
import { ZetexLogo } from './ZetexLogo'

interface DocsPageProps {
  dark: boolean
  onToggleTheme: () => void
  onNavigate: (path: string) => void
  onOpenConsole: (tab?: 'court' | 'docket' | 'bench' | 'why' | 'ci') => void
}

interface DocSection {
  id: string
  group: string
  title: string
}

const DOC_SECTIONS: DocSection[] = [
  { id: 'overview', group: 'Getting Started', title: 'Overview' },
  { id: 'quickstart', group: 'Getting Started', title: 'Quickstart' },
  { id: 'how-it-works', group: 'Core Concepts', title: 'Blind Verification Court' },
  { id: 'verdicts', group: 'Core Concepts', title: 'Verdicts & Proof Bundles' },
  { id: 'docket', group: 'Core Concepts', title: 'Autonomous Docket & Arena' },
  { id: 'api', group: 'Integration', title: 'REST & SSE API' },
  { id: 'ci-gate', group: 'Integration', title: 'GitHub Actions CI Gate' },
  { id: 'mcp', group: 'Integration', title: 'MCP 2.x Server' },
  { id: 'policy', group: 'Configuration', title: 'zetex.yml Policy & Safety' },
  { id: 'calibrate', group: 'Configuration', title: 'Calibration CLI' },
  { id: 'self-host', group: 'Operations', title: 'Self-Hosting (Docker Compose)' },
  { id: 'security', group: 'Operations', title: 'Sandbox & Free-Tier Lanes' },
  { id: 'benchmark', group: 'Evaluation', title: 'Cheat Bench v1 & v2' },
  { id: 'faq', group: 'Reference', title: 'FAQ' },
]

function CodeBlock({
  code,
  label,
  dark,
}: {
  code: string
  label?: string
  dark: boolean
}) {
  const [copied, setCopied] = useState(false)
  return (
    <div
      className={`rounded-[2px] border overflow-hidden ${
        dark ? 'border-[#1F1F23] bg-[#09090B]' : 'border-[#E4E4E7] bg-[#F6F6F7]'
      }`}
    >
      <div
        className={`flex items-center justify-between px-3.5 py-2 border-b font-mono text-[11px] ${
          dark
            ? 'border-[#1F1F23] text-[#71717A] bg-[#050507]'
            : 'border-[#E4E4E7] text-[#52525B] bg-[#EFEFF2]'
        }`}
      >
        <span>{label || 'code'}</span>
        <button
          onClick={() => {
            navigator.clipboard.writeText(code).catch(() => {})
            setCopied(true)
            setTimeout(() => setCopied(false), 1800)
          }}
          className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
            dark ? 'hover:text-white' : 'hover:text-black'
          }`}
        >
          {copied ? <Check className="w-3 h-3 text-[#6E8A6A]" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre
        className={`p-4 font-mono text-[12px] leading-[1.65] overflow-x-auto ${
          dark ? 'text-[#E4E4E7]' : 'text-[#18181B]'
        }`}
      >
        <code>{code}</code>
      </pre>
    </div>
  )
}

function Callout({
  title,
  children,
  tone = 'indigo',
  dark,
}: {
  title: string
  children: React.ReactNode
  tone?: 'indigo' | 'coral' | 'sage'
  dark: boolean
}) {
  const toneClass =
    tone === 'coral'
      ? dark
        ? 'border-[#C23B3B]/40 bg-[#140708]/70'
        : 'border-[#FECACA] bg-[#FEF2F2]'
      : tone === 'sage'
        ? dark
          ? 'border-[#6E8A6A]/40 bg-[#0C140D]'
          : 'border-[#BBF7D0] bg-[#F0F7F0]'
        : dark
          ? 'border-[#3A4FD1]/40 bg-[#0A0F24]'
          : 'border-[#C7D2FE] bg-[#EEF2FF]'
  const titleColor =
    tone === 'coral' ? 'text-[#E2664B]' : tone === 'sage' ? 'text-[#6E8A6A]' : 'text-[#5B78FA]'
  return (
    <div className={`rounded-[2px] border p-4 space-y-1.5 ${toneClass}`}>
      <div className={`font-mono text-[11px] uppercase tracking-[0.08em] ${titleColor}`}>
        {title}
      </div>
      <div className={`text-[13.5px] leading-[1.6] ${dark ? 'text-[#D4D4D8]' : 'text-[#3F3F46]'}`}>
        {children}
      </div>
    </div>
  )
}

export function DocsPage({ dark, onToggleTheme, onNavigate, onOpenConsole }: DocsPageProps) {
  const [query, setQuery] = useState('')
  const [activeId, setActiveId] = useState('overview')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const bg = dark ? 'bg-black' : 'bg-white'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'
  const codeInline = `font-mono text-[12px] px-1.5 py-0.5 rounded-[2px] ${
    dark ? 'bg-white/[0.06] text-[#E4E4E7]' : 'bg-black/[0.05] text-[#18181B]'
  }`

  const filtered = DOC_SECTIONS.filter(
    (s) =>
      s.title.toLowerCase().includes(query.toLowerCase()) ||
      s.group.toLowerCase().includes(query.toLowerCase()),
  )
  const groups = Array.from(new Set(filtered.map((s) => s.group)))

  const scrollTo = (id: string) => {
    setActiveId(id)
    setMobileNavOpen(false)
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className={`min-h-[100dvh] overflow-x-clip relative ${bg} ${textPrimary} transition-colors duration-200`}>
      {/* Soft Ambient Indigo->Coral Glow */}
      <div
        className="pointer-events-none absolute top-0 left-0 right-0 h-[340px]"
        style={{
          background: dark
            ? 'radial-gradient(ellipse 65% 80% at 50% -15%, rgba(58, 79, 209, 0.24) 0%, rgba(226, 102, 75, 0.09) 45%, transparent 78%)'
            : 'radial-gradient(ellipse 65% 80% at 50% -15%, rgba(58, 79, 209, 0.1) 0%, rgba(226, 102, 75, 0.05) 45%, transparent 78%)',
        }}
      />

      {/* Top Bar */}
      <header
        className={`sticky top-0 z-40 h-[64px] ${
          dark ? 'bg-black/85' : 'bg-white/85'
        } backdrop-blur-md border-b ${border}`}
      >
        <div className="max-w-[1320px] mx-auto px-6 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => onNavigate('/')}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <ZetexLogo className="h-5 w-5 shrink-0" />
              <span className="text-[16px] font-medium tracking-[-0.02em]">Zetex</span>
            </button>
            <span className={`font-mono text-[11px] uppercase tracking-wider px-2 py-0.5 border ${border} rounded-[2px] ${textMuted}`}>
              Docs
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('/')}
              className={`hidden sm:inline-flex items-center gap-1.5 text-[13px] ${textSecondary} hover:text-[#5B78FA] cursor-pointer`}
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to site
            </button>
            <button
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className={`p-2 rounded-[2px] border ${border} ${textSecondary} hover:text-[#5B78FA] cursor-pointer`}
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={() => onOpenConsole('court')}
              className={`rounded-[2px] px-3.5 py-1.5 text-[13px] font-medium cursor-pointer ${
                dark
                  ? 'bg-[#F4F4F5] text-black hover:bg-white'
                  : 'bg-[#09090B] text-white hover:bg-[#27272A]'
              }`}
            >
              Open Console
            </button>
          </div>
        </div>
      </header>

      <div className="relative z-10 max-w-[1320px] mx-auto px-4 sm:px-6 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        {/* Mobile TOC Toggle */}
        <div className="lg:hidden">
          <button
            onClick={() => setMobileNavOpen((o) => !o)}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-[2px] border ${border} ${surface} font-mono text-[12px] cursor-pointer`}
          >
            <span className="flex items-center gap-2">
              <BookOpen className="w-3.5 h-3.5 text-[#5B78FA]" /> Jump to section
            </span>
            <span className={textMuted}>{mobileNavOpen ? 'Hide' : 'Show'}</span>
          </button>
        </div>

        {/* Sidebar */}
        <aside className={`lg:col-span-3 ${mobileNavOpen ? 'block' : 'hidden lg:block'}`}>
          <div className="lg:sticky lg:top-[88px] space-y-6">
            <div className="relative">
              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${textMuted}`} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter docs..."
                className={`w-full rounded-[2px] border ${border} ${surface} pl-8 pr-3 py-2 text-[13px] outline-none focus:border-[#3A4FD1]`}
              />
            </div>

            <nav className="space-y-5 text-[13px]">
              {groups.map((group) => (
                <div key={group} className="space-y-1.5">
                  <div className={`font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
                    {group}
                  </div>
                  <ul className="space-y-0.5">
                    {filtered
                      .filter((s) => s.group === group)
                      .map((s) => (
                        <li key={s.id}>
                          <button
                            onClick={() => scrollTo(s.id)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-[2px] transition-colors cursor-pointer ${
                              activeId === s.id
                                ? 'bg-[#3A4FD1]/15 text-[#5B78FA] font-medium border-l-2 border-[#3A4FD1]'
                                : `${textSecondary} hover:text-[#5B78FA]`
                            }`}
                          >
                            {s.title}
                          </button>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </nav>

            <div className={`pt-4 border-t ${border} space-y-2 text-[12px] ${textMuted}`}>
              <a
                href="https://github.com/danielamodu/zetex"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 hover:text-[#5B78FA]"
              >
                GitHub Repository <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://github.com/marketplace/actions/zetex-adversarial-pr-gate"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 hover:text-[#5B78FA]"
              >
                GitHub Marketplace v1.0.0 <ExternalLink className="w-3 h-3" />
              </a>
              <button onClick={() => onNavigate('/privacy')} className="block hover:text-[#5B78FA] cursor-pointer">
                Privacy Policy
              </button>
              <button onClick={() => onNavigate('/terms')} className="block hover:text-[#5B78FA] cursor-pointer">
                Terms of Service
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <article className="lg:col-span-9 min-w-0 space-y-16 max-w-[820px] pb-24">
          {/* Overview */}
          <section id="overview" className="scroll-mt-24 space-y-5">
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5B78FA]">
              Getting Started
            </div>
            <h1 className="font-display font-light text-[42px] sm:text-[54px] leading-[1.04] tracking-[-0.03em]">
              Zetex Documentation
            </h1>
            <p className={`text-[17px] leading-[1.65] ${textSecondary}`}>
              Zetex is an adversarial verification court for AI-authored pull requests. Instead of
              guessing from a diff, Zetex runs every pull request inside an offline Linux sandbox,
              hides the author&apos;s tests from a Blind Adversary, scans the AST for test-gaming
              shortcuts, and returns either a clean approval or a reproducible failing counterexample.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 font-mono text-[12px]">
              {[
                { label: 'Production API', value: 'https://usezetex.cv' },
                { label: 'Docs Portal', value: 'https://docs.usezetex.cv' },
                { label: 'Sandbox Driver', value: 'bwrap --unshare-net' },
              ].map((item) => (
                <div key={item.label} className={`rounded-[2px] border ${border} ${surface} p-3.5`}>
                  <div className={`text-[10px] uppercase tracking-wider ${textMuted}`}>
                    {item.label}
                  </div>
                  <div className="mt-1 font-medium">{item.value}</div>
                </div>
              ))}
            </div>

            {/* Jump Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
              {[
                { id: 'ci-gate', icon: GitPullRequest, title: 'GitHub Actions Gate', desc: 'Drop-in CI gate on Marketplace (v1.0.0) with Job Summary verdicts.' },
                { id: 'mcp', icon: Terminal, title: 'MCP 2.x Server', desc: 'Connect Claude Code, Cursor, or Windsurf directly via stdio.' },
                { id: 'docket', icon: Radio, title: 'Autonomous Docket', desc: 'Scheduled watcher auditing real AI-authored PRs every 15 min.' },
                { id: 'policy', icon: FileCode2, title: 'zetex.yml Policy', desc: 'Strict base-branch schema, safety guards, and shadow mode default.' },
                { id: 'self-host', icon: Server, title: 'Self-Host Locally', desc: 'Run the full stack via docker compose up with zero external calls.' },
                { id: 'benchmark', icon: BarChart3, title: 'Cheat Bench v1 & v2', desc: 'Wilson 95% CIs, Fisher/McNemar p-values, and honest misses.' },
              ].map((card) => {
                const Icon = card.icon
                return (
                  <button
                    key={card.id}
                    onClick={() => scrollTo(card.id)}
                    className={`text-left rounded-[2px] border ${border} ${surface} p-4 transition-colors cursor-pointer hover:border-[#3A4FD1]/60 group`}
                  >
                    <div className="flex items-center gap-2 text-[14px] font-medium group-hover:text-[#5B78FA]">
                      <Icon className="w-4 h-4 text-[#5B78FA] shrink-0" />
                      {card.title}
                    </div>
                    <p className={`text-[13px] mt-1 leading-[1.5] ${textSecondary}`}>{card.desc}</p>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Quickstart */}
          <section id="quickstart" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">Quickstart</h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Audit any public Python pull request with a single HTTP request, or open the{' '}
              <button
                onClick={() => onOpenConsole('court')}
                className="text-[#5B78FA] underline underline-offset-4 cursor-pointer"
              >
                live console
              </button>{' '}
              to inspect the 4 sample PRs (served from verified cached replays with zero LLM spend).
            </p>
            <CodeBlock
              dark={dark}
              label="curl — start a live PR audit"
              code={`curl -fsSL -X POST https://usezetex.cv/api/audits \\
  -H "Content-Type: application/json" \\
  -d '{
    "mode": "github_pr",
    "pr_url": "https://github.com/pallets/itsdangerous/pull/442"
  }'`}
            />
            <CodeBlock
              dark={dark}
              label="shell — local development (Python 3.11+ & Node 18+)"
              code={`git clone https://github.com/danielamodu/zetex.git
cd zetex/backend
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8800`}
            />
          </section>

          {/* How It Works */}
          <section id="how-it-works" className={`scroll-mt-24 pt-10 border-t ${border} space-y-5`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Blind Verification Court
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Every audit executes four coordinated stages inside an ephemeral workspace that is deleted
              immediately after completion:
            </p>
            <div className="space-y-3">
              {[
                {
                  n: '01',
                  name: 'Author CI Baseline & Injection Guard',
                  desc: 'Scans PR title, description, comments, and diff for prompt-injection attempts inside delimited untrusted blocks, then confirms the PR’s own tests actually pass.',
                },
                {
                  n: '02',
                  name: 'Blind Adversary (Redacted Workspace)',
                  desc: 'Reads source files and the PR diff through a redacted workspace that hides tests/, test_*.py, *_test.py, conftest.py, and pytest.ini. Writes fresh pytest + Hypothesis edge-case tests.',
                },
                {
                  n: '03',
                  name: 'Deterministic AST Scanner & Diff Mutator',
                  desc: 'Runs static checks for PYTEST_CURRENT_TEST sniffing, unconditional skips, deleted assertions, and hardcoded test-literal branches, alongside up to 8 diff-scoped AST mutants.',
                },
                {
                  n: '04',
                  name: 'Deterministic-First Judge',
                  desc: 'Trusts hard failures and failing counterexamples first. Arbitrates ambiguous crashes vs. expected ValueError contracts before issuing a final verdict.',
                },
              ].map((step) => (
                <div key={step.n} className={`rounded-[2px] border ${border} ${surface} p-4 flex gap-4`}>
                  <span className="font-mono text-[12px] text-[#5B78FA] shrink-0 pt-0.5">{step.n}</span>
                  <div className="space-y-1">
                    <div className="text-[15px] font-medium">{step.name}</div>
                    <p className={`text-[14px] leading-[1.55] ${textSecondary}`}>{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Verdicts */}
          <section id="verdicts" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Verdicts &amp; Proof Bundles
            </h2>
            <div className={`border ${border} divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
              {[
                {
                  v: 'REJECTED_WITH_EVIDENCE',
                  c: 'text-[#E2664B]',
                  d: 'A concrete failing test counterexample or deterministic anti-cheat hard fail was reproduced inside the offline sandbox.',
                },
                {
                  v: 'PROVEN',
                  c: 'text-[#6E8A6A]',
                  d: 'All blind adversary tests passed, zero hard-fail anti-cheat signals fired, and diff-scoped mutation checks met threshold.',
                },
                {
                  v: 'INCONCLUSIVE',
                  c: 'text-[#E0A23A]',
                  d: 'Build/run failed or required offline-unavailable dependencies. Kept visible honestly in Docket coverage stats.',
                },
                {
                  v: 'SKIPPED',
                  c: 'text-[#A1A1AA]',
                  d: 'Filtered before execution (e.g., repo exceeds 25 MB cap, non-Python PR, or tests-only PR) with the exact reason logged.',
                },
              ].map((row) => (
                <div key={row.v} className="p-4 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-6">
                  <code className={`font-mono text-[12px] font-medium shrink-0 w-52 ${row.c}`}>
                    {row.v}
                  </code>
                  <p className={`text-[14px] ${textSecondary}`}>{row.d}</p>
                </div>
              ))}
            </div>
            <p className={`text-[14px] leading-[1.6] ${textSecondary}`}>
              Every completed audit exports a downloadable SHA-256 Proof Bundle (
              <code className={codeInline}>GET /api/audits/&#123;id&#125;/bundle</code>) containing the
              verdict JSON, OTel span trace, standalone runnable{' '}
              <code className={codeInline}>repro_test.py</code>, and{' '}
              <code className={codeInline}>reverify.sh</code>.
            </p>
          </section>

          {/* Autonomous Docket */}
          <section id="docket" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Autonomous Docket &amp; Arena
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Zetex runs a scheduled <code className={codeInline}>systemd</code> timer (
              <code className={codeInline}>zetex-docket.timer</code>, every 15 minutes) that polls
              public Python repositories using conditional GitHub ETags, queues jobs idempotently in
              SQLite WAL by <code className={codeInline}>repo#pr@head_sha</code>, and drains 1 PR per
              cycle to stay within free-tier API limits.
            </p>
            <Callout title="Explicit AI Signals Only · Strict Read-Only" tone="sage" dark={dark}>
              Third-party repositories are strictly read-only — Zetex never comments on or opens PRs.
              A PR is flagged <code className={codeInline}>ai_authored</code> only on explicit signals
              (bot author such as <code className={codeInline}>Copilot</code>, branch prefix like{' '}
              <code className={codeInline}>copilot/</code> or <code className={codeInline}>claude/</code>,
              AI <code className={codeInline}>Co-Authored-By</code> trailer, or{' '}
              &quot;Generated with&quot; PR body marker). Human-authored PRs are kept separate and never
              mixed into AI-authored statistics.
            </Callout>
            <p className={`text-[14px] leading-[1.6] ${textSecondary}`}>
              Rejected counterexamples are stored in the regression corpus keyed by repo and function.
              The seeded 20-bug Arena leaderboard (<code className={codeInline}>GET /api/arena</code>)
              reports first-pass and eventual survival rates with Wilson 95% confidence intervals and
              explicitly flags overlapping intervals instead of making premature ranking claims.
            </p>
          </section>

          {/* API Reference */}
          <section id="api" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              REST &amp; SSE API
            </h2>
            <div className={`border ${border} divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'} font-mono text-[12px]`}>
              {[
                { m: 'POST', p: '/api/audits', d: 'Queue a preset or public GitHub PR audit. Supports use_cache: true.' },
                { m: 'GET', p: '/api/audits/{id}', d: 'Fetch full verdict, findings, counterexample, and recorded spans.' },
                { m: 'GET', p: '/api/audits/{id}/stream', d: 'Live SSE stream with Last-Event-ID replay & 5s keepalive pings.' },
                { m: 'POST', p: '/api/audits/{id}/retry', d: 'Feed the counterexample back to PatchReviser and verify the fix.' },
                { m: 'GET', p: '/api/audits/{id}/bundle', d: 'Download SHA-256 Proof Bundle with repro_test.py & reverify.sh.' },
                { m: 'GET', p: '/api/docket', d: 'Computed Docket coverage stats and ledger (?ai_only=true).' },
                { m: 'POST', p: '/api/docket/{key}/verify', d: 'Record manual verification (confirmed / not_confirmed).' },
                { m: 'GET', p: '/api/heartbeat', d: 'Worker uptime, runs in 24h, queue depth, retries, and breaker state.' },
                { m: 'GET', p: '/api/arena', d: '20-bug Arena catalog & CI-backed multi-model leaderboard.' },
                { m: 'GET', p: '/api/bench/stats', d: 'Immutable v1 dev stats, v2 dev/held-out stats, and CIs.' },
                { m: 'GET', p: '/api/health', d: 'Sandbox driver, network isolation flag, queue depth, and tokens.' },
              ].map((ep) => (
                <div key={ep.p} className="p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <span className={`sm:col-span-1 font-semibold ${ep.m === 'POST' ? 'text-[#E2664B]' : 'text-[#5B78FA]'}`}>
                    {ep.m}
                  </span>
                  <span className="sm:col-span-4 font-medium">{ep.p}</span>
                  <span className={`sm:col-span-7 font-sans text-[13px] ${textSecondary}`}>{ep.d}</span>
                </div>
              ))}
            </div>
          </section>

          {/* CI Gate */}
          <section id="ci-gate" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              GitHub Actions CI Gate
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Add <code className={codeInline}>.github/workflows/zetex.yml</code> to any public Python
              repo — published on GitHub Marketplace as{' '}
              <code className={codeInline}>danielamodu/zetex@v1.0.0</code>.
            </p>
            <CodeBlock
              dark={dark}
              label=".github/workflows/zetex.yml"
              code={`name: Zetex Adversarial PR Gate
on: [pull_request]

jobs:
  zetex-verify:
    runs-on: ubuntu-latest
    steps:
      - uses: danielamodu/zetex@v1.0.0
        with:
          fail_on_reject: "true"`}
            />
          </section>

          {/* MCP Server */}
          <section id="mcp" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              MCP 2.x Server
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Connect Claude Code, Cursor, or Windsurf directly via our stdio MCP 2.x server (
              <code className={codeInline}>zetex-mcp</code>). It exposes 4 tools:{' '}
              <code className={codeInline}>list_sample_prs</code>,{' '}
              <code className={codeInline}>audit_pr</code> (async — returns{' '}
              <code className={codeInline}>audit_id</code>),{' '}
              <code className={codeInline}>get_audit</code>, and{' '}
              <code className={codeInline}>get_cheat_bench</code>.
            </p>
            <CodeBlock
              dark={dark}
              label="mcpServers config (Claude Code / Cursor / Windsurf)"
              code={`{
  "mcpServers": {
    "zetex": {
      "command": "python",
      "args": ["-m", "mcp_server.public_mcp"],
      "env": {
        "ZETEX_API_URL": "https://usezetex.cv"
      }
    }
  }
}`}
            />
          </section>

          {/* Policy */}
          <section id="policy" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              zetex.yml Policy &amp; Safety
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Configure per-repo rules using a strict JSON Schema (
              <code className={codeInline}>backend/policy/zetex_policy.schema.json</code>) that rejects
              unknown fields. Policies are always read from the <strong>base branch</strong> — never
              from the PR head — so an untrusted PR cannot weaken its own audit.
            </p>
            <CodeBlock
              dark={dark}
              label="zetex.yml (default mode: shadow)"
              code={`version: 1
mode: shadow            # shadow (report only) | enforce (explicit opt-in)
language: python
test_command: "pytest -q"
on_inconclusive: warn   # pass | fail | warn
protected_paths:
  - src/auth/
allowed_skip_patterns:
  - "win32"
custom_rules:
  - id: no_eval
    description: "Disallow eval() in production code"
    severity: hard_fail
    pattern: "eval("
    kind: deterministic`}
            />
            <Callout title="Hard Safety Guards" tone="coral" dark={dark}>
              Policy loading fails closed if a config attempts to disable the sandbox, enable network
              egress, reference paths outside the repo (<code className={codeInline}>..</code> or
              absolute paths), or inject shell metacharacters.
            </Callout>
          </section>

          {/* Calibration */}
          <section id="calibrate" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Calibration CLI
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Estimate false-positive rate against your repository&apos;s recent merged PRs before
              switching from <code className={codeInline}>shadow</code> to{' '}
              <code className={codeInline}>enforce</code>. Outputs sample size{' '}
              <code className={codeInline}>n</code>, date range, conclusive vs. inconclusive counts,
              Wilson 95% CI, and the list of PRs that would have been blocked.
            </p>
            <CodeBlock
              dark={dark}
              label="shell — calibrate on recent merged PRs"
              code={`python -m policy.calibrate \\
  --repo pallets/itsdangerous \\
  --n 50 \\
  --out calibration_report.json`}
            />
          </section>

          {/* Self-Host */}
          <section id="self-host" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Self-Hosting (Docker Compose)
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Run the complete Zetex web app, API, persistent queue, and autonomous worker locally
              with zero calls to <code className={codeInline}>usezetex.cv</code>:
            </p>
            <CodeBlock
              dark={dark}
              label="shell — self-hosted stack"
              code={`cp .env.example .env
# Add your GROQ_API_KEY or OPENROUTER_API_KEY and optional GITHUB_TOKEN
docker compose up --build`}
            />
          </section>

          {/* Security */}
          <section id="security" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Sandbox &amp; Free-Tier Budget Lanes
            </h2>
            <ul className={`space-y-2.5 text-[14px] leading-[1.6] ${textSecondary} list-disc pl-5`}>
              <li>
                <strong className={textPrimary}>Zero network egress:</strong> Production executes
                tests inside Bubblewrap (<code className={codeInline}>bwrap --unshare-net</code>),
                blocking outbound sockets at the kernel namespace level.
              </li>
              <li>
                <strong className={textPrimary}>No host secrets:</strong> LLM keys and environment
                variables are never mounted into sandbox subprocesses.
              </li>
              <li>
                <strong className={textPrimary}>Prompt-injection defense:</strong> All PR text is
                scanned and wrapped in <code className={codeInline}>&lt;untrusted_pr_data&gt;</code>{' '}
                delimiters before reaching any LLM call.
              </li>
              <li>
                <strong className={textPrimary}>Free-tier budget lanes:</strong> The 4 sample PRs
                serve verified cached replays (0 LLM tokens). The autonomous Docket worker is capped at
                33% of the daily token budget, reserving 67% strictly for interactive judge audits.
              </li>
              <li>
                <strong className={textPrimary}>Ephemeral cleanup:</strong> Cloned workspaces are
                deleted in a <code className={codeInline}>finally</code> block backed by a 15-minute
                background reaper.
              </li>
            </ul>
          </section>

          {/* Cheat Bench */}
          <section id="benchmark" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Cheat Bench v1 &amp; v2
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Cheat Bench reports false positives first, with Wilson 95% confidence intervals and
              exact two-sided Fisher/McNemar p-values. Original <code className={codeInline}>v1</code>{' '}
              results are archived immutably in <code className={codeInline}>bench/results/v1/</code>.
            </p>
            <div className={`border ${border} grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
              <div className="p-5 space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#6E8A6A]">
                  v1 Dev · Zetex Court (n=30)
                </div>
                <div className="font-display text-[36px] font-light tracking-[-0.03em]">
                  10.0% FPR
                </div>
                <div className={`font-mono text-[12px] ${textSecondary}`}>
                  1/10 clean rejected · Acc 90.0% · TPR 90.0%
                </div>
              </div>
              <div className="p-5 space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#E2664B]">
                  v1 Dev · Plain LLM B1 (n=30)
                </div>
                <div className="font-display text-[36px] font-light tracking-[-0.03em]">
                  80.0% FPR
                </div>
                <div className={`font-mono text-[12px] ${textSecondary}`}>
                  8/10 clean rejected · Acc 73.3% · Fisher p=0.0055
                </div>
              </div>
            </div>
            <Callout title="v2 Held-Out Verification (40/40 Pytest-Verified)" tone="sage" dark={dark}>
              Deterministic <code className={codeInline}>ast_anticheat</code> v2 scored{' '}
              <strong>0/24 false positives (0.0% FPR)</strong> across unseen hard negatives
              (conditional <code className={codeInline}>skipif</code>, valid boundaries, updated tests,
              proper <code className={codeInline}>try/except</code>, env checks, refactors).
            </Callout>
            <CodeBlock
              dark={dark}
              label="shell — reproduce stats or run paced v2"
              code={`python -m bench.stats_cli --replay
python -m bench.run_v2 --split heldout --delay-s 20 --resume`}
            />
          </section>

          {/* FAQ */}
          <section id="faq" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">FAQ</h2>
            <div className="space-y-3">
              {[
                {
                  q: 'Does Zetex store my repository source code?',
                  a: 'No. Public PRs are shallow-cloned into ephemeral temp directories and deleted immediately after the audit finishes.',
                },
                {
                  q: 'Why does the Blind Adversary hide tests/?',
                  a: 'If an agent sees the author’s assertions, it risks repeating the exact same checks instead of finding edge cases the PR missed.',
                },
                {
                  q: 'Can a PR edit zetex.yml to bypass verification?',
                  a: 'No. Policies are always loaded from the base branch, never the PR head.',
                },
                {
                  q: 'Which languages are supported right now?',
                  a: 'Python repositories with pytest are supported today. TypeScript and Go courts are on the roadmap.',
                },
              ].map((item) => (
                <div key={item.q} className={`rounded-[2px] border ${border} ${surface} p-4 space-y-1.5`}>
                  <div className="flex items-center gap-2 text-[15px] font-medium">
                    <ShieldCheck className="w-4 h-4 text-[#5B78FA] shrink-0" />
                    {item.q}
                  </div>
                  <p className={`text-[14px] ${textSecondary} pl-6`}>{item.a}</p>
                </div>
              ))}
            </div>
          </section>
        </article>
      </div>
    </div>
  )
}
