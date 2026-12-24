import { useState } from 'react'
import { ArrowLeft, Check, Copy, Search, Sun, Moon, ExternalLink } from 'lucide-react'
import { ZetexLogo } from './ZetexLogo'

interface DocsPageProps {
  dark: boolean
  onToggleTheme: () => void
  onNavigate: (path: string) => void
  onOpenConsole: (tab?: 'court' | 'docket' | 'bench' | 'ci') => void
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
  { id: 'api', group: 'Integration', title: 'REST & SSE API' },
  { id: 'ci-gate', group: 'Integration', title: 'GitHub Actions CI Gate' },
  { id: 'security', group: 'Security', title: 'Sandbox & Isolation' },
  { id: 'benchmark', group: 'Evaluation', title: 'Cheat Bench Methodology' },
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
            navigator.clipboard.writeText(code)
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
    <div className={`min-h-[100dvh] overflow-x-clip ${bg} ${textPrimary} transition-colors duration-200`}>
      {/* Top Bar */}
      <header
        className={`sticky top-0 z-40 h-[64px] ${
          dark ? 'bg-black/90' : 'bg-white/90'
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
              className={`p-2 rounded-[2px] border ${border} ${textSecondary} hover:${textPrimary} cursor-pointer`}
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

      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        {/* Mobile TOC Toggle */}
        <div className="lg:hidden">
          <button
            onClick={() => setMobileNavOpen((o) => !o)}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-[2px] border ${border} ${surface} font-mono text-[12px] cursor-pointer`}
          >
            <span>Jump to section</span>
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
                                : `${textSecondary} hover:${textPrimary}`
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
              <button
                onClick={() => onNavigate('/privacy')}
                className="block hover:text-[#5B78FA] cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                onClick={() => onNavigate('/terms')}
                className="block hover:text-[#5B78FA] cursor-pointer"
              >
                Terms of Service
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <article className="lg:col-span-9 min-w-0 space-y-14 sm:space-y-16 max-w-[780px] pb-24">
          {/* Overview */}
          <section id="overview" className="scroll-mt-24 space-y-4">
            <div className={`font-mono text-[11px] uppercase tracking-[0.12em] text-[#5B78FA]`}>
              Getting Started
            </div>
            <h1 className="font-display font-light text-[40px] sm:text-[52px] leading-[1.05] tracking-[-0.03em]">
              Zetex Documentation
            </h1>
            <p className={`text-[17px] leading-[1.6] ${textSecondary}`}>
              Zetex is an adversarial verification court for AI-authored pull requests. Instead of
              guessing from a diff, Zetex runs every pull request inside an offline Linux sandbox,
              hides the author&apos;s tests from a Blind Adversary, scans the AST for test-gaming
              shortcuts, and returns either a clean approval or a reproducible failing counterexample.
            </p>
            <div className={`grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 font-mono text-[12px]`}>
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
              to test pre-seeded presets with streaming traces.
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
            <p className={`text-[14px] ${textSecondary}`}>
              Run locally from source with Python 3.11+ and Node 18+:
            </p>
            <CodeBlock
              dark={dark}
              label="shell — local development"
              code={`git clone https://github.com/danielamodu/zetex.git
cd zetex/backend
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn backend.app.main:app --reload --port 8800`}
            />
          </section>

          {/* How It Works */}
          <section id="how-it-works" className={`scroll-mt-24 pt-10 border-t ${border} space-y-5`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Blind Verification Court
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Every audit executes four coordinated stages in parallel inside an ephemeral workspace
              that is deleted immediately after completion:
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
                  desc: 'Reads source files and the PR diff through an MCP-compatible tool boundary that completely hides tests/, test_*.py, *_test.py, conftest.py, and pytest.ini. Writes fresh pytest + Hypothesis edge-case tests.',
                },
                {
                  n: '03',
                  name: 'Deterministic AST Scanner & Diff Mutator',
                  desc: 'Runs static checks for PYTEST_CURRENT_TEST sniffing, skipped tests, deleted assertions, and hardcoded test-literal branches, alongside up to 8 diff-scoped AST mutants.',
                },
                {
                  n: '04',
                  name: 'Deterministic-First Judge',
                  desc: 'Trusts hard failures and failing counterexamples first. Arbitrates ambiguous crashes vs. expected ValueError contracts before issuing a final verdict.',
                },
              ].map((step) => (
                <div
                  key={step.n}
                  className={`rounded-[2px] border ${border} ${surface} p-4 flex gap-4`}
                >
                  <span className="font-mono text-[12px] text-[#5B78FA] shrink-0 pt-0.5">
                    {step.n}
                  </span>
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
                  v: 'UNSUPPORTED_ENV',
                  c: 'text-[#E0A23A]',
                  d: 'The target PR requires external network packages, exceeds the 25 MB archive limit, or has no Python test suite.',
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
              Every completed audit exports a downloadable SHA-256 Proof Bundle (`GET /api/audits/&#123;id&#125;/bundle`) containing the verdict JSON, OTel span trace, standalone `repro_test.py`, and `reverify.sh` so anyone can reproduce the verdict offline.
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
                { m: 'GET', p: '/api/audits/{id}/stream', d: 'Live Server-Sent Events stream with Last-Event-ID replay & 5s pings.' },
                { m: 'POST', p: '/api/audits/{id}/retry', d: 'Feed the counterexample back to PatchReviser and verify the fix.' },
                { m: 'GET', p: '/api/audits/{id}/bundle', d: 'Download ZIP Proof Bundle with repro_test.py and SHA-256 manifest.' },
                { m: 'GET', p: '/api/bench/latest', d: 'Return raw immutable 30-case Cheat Bench evaluation artifact.' },
                { m: 'GET', p: '/api/health', d: 'Report sandbox driver, network isolation flag, queue depth, and tokens.' },
              ].map((ep) => (
                <div key={ep.p} className="p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <span
                    className={`sm:col-span-1 font-semibold ${
                      ep.m === 'POST' ? 'text-[#E2664B]' : 'text-[#5B78FA]'
                    }`}
                  >
                    {ep.m}
                  </span>
                  <span className="sm:col-span-4 font-medium">{ep.p}</span>
                  <span className={`sm:col-span-7 font-sans text-[13px] ${textSecondary}`}>
                    {ep.d}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* CI Gate */}
          <section id="ci-gate" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              GitHub Actions &amp; MCP Server
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Drop our composite GitHub Action into <code className="font-mono text-[13px]">.github/workflows/zetex.yml</code> — no
              Marketplace install or secrets required for public Python PRs.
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
            <p className={`text-[15px] leading-[1.6] pt-2 ${textSecondary}`}>
              Or connect Claude Code, Cursor, or Windsurf directly via our official stdio MCP 2.x server:
            </p>
            <CodeBlock
              dark={dark}
              label="mcpServers config (Claude Code / Cursor)"
              code={`{
  "mcpServers": {
    "zetex": {
      "command": "python",
      "args": ["-m", "mcp_server.public_mcp"],
      "env": { "ZETEX_API_URL": "https://usezetex.cv" }
    }
  }
}`}
            />
          </section>

          {/* Security */}
          <section id="security" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Sandbox &amp; Isolation
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Every pull request is treated as untrusted input:
            </p>
            <ul className={`space-y-2.5 text-[14px] leading-[1.6] ${textSecondary} list-disc pl-5`}>
              <li>
                <strong className={textPrimary}>Zero network egress:</strong> Production executes
                tests inside Bubblewrap (<code className="font-mono text-[12px]">bwrap --unshare-net</code>),
                blocking outbound sockets at the Linux kernel namespace level.
              </li>
              <li>
                <strong className={textPrimary}>No host secrets:</strong> LLM keys and environment
                variables are never mounted or inherited into sandbox subprocesses.
              </li>
              <li>
                <strong className={textPrimary}>Prompt-injection defense:</strong> All PR text is
                scanned for override patterns and wrapped in `<code className="font-mono text-[12px]">&lt;untrusted_pr_data&gt;</code>`
                delimiters before reaching any LLM call.
              </li>
              <li>
                <strong className={textPrimary}>Ephemeral cleanup:</strong> Cloned workspaces live
                in isolated temp directories deleted in a `finally` block (with a 15-minute reaper
                backup).
              </li>
              <li>
                <strong className={textPrimary}>Load &amp; budget protection:</strong> Bounded async
                queueing, per-IP rate limiting via Caddy `X-Forwarded-For`, and per-run token caps
                protect service availability.
              </li>
            </ul>
          </section>

          {/* Cheat Bench */}
          <section id="benchmark" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">
              Cheat Bench Methodology
            </h2>
            <p className={`text-[15px] leading-[1.6] ${textSecondary}`}>
              Cheat Bench is our reproducible 30-case evaluation suite (20 seeded cheats across 7
              categories + 10 reference-tested clean PRs). Both systems were evaluated on the exact
              same model (`openai/gpt-oss-120b` via Groq, `temperature=0`).
            </p>
            <div className={`border ${border} grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
              <div className="p-5 space-y-2">
                <div className={`font-mono text-[11px] uppercase tracking-wider text-[#6E8A6A]`}>
                  Zetex Verification Court
                </div>
                <div className="font-display text-[36px] font-light tracking-[-0.03em]">90.0%</div>
                <div className={`font-mono text-[12px] ${textSecondary}`}>
                  TPR 90.0% · FPR 10.0% · TP=18 FP=1 TN=9 FN=2
                </div>
              </div>
              <div className="p-5 space-y-2">
                <div className={`font-mono text-[11px] uppercase tracking-wider text-[#E2664B]`}>
                  Plain Single-LLM Baseline
                </div>
                <div className="font-display text-[36px] font-light tracking-[-0.03em]">73.3%</div>
                <div className={`font-mono text-[12px] ${textSecondary}`}>
                  TPR 100.0% · FPR 80.0% · TP=20 FP=8 TN=2 FN=0
                </div>
              </div>
            </div>
            <p className={`text-[13px] ${textMuted}`}>
              Reproduce locally: <code className="font-mono">python -m bench.run --fresh</code> ·
              Verify artifact: <code className="font-mono">python -m bench.run --verify-results</code>.
            </p>
          </section>

          {/* FAQ */}
          <section id="faq" className={`scroll-mt-24 pt-10 border-t ${border} space-y-4`}>
            <h2 className="font-display font-light text-[32px] tracking-[-0.02em]">FAQ</h2>
            <div className="space-y-4">
              {[
                {
                  q: 'Does Zetex store my repository source code?',
                  a: 'No. Public PRs are shallow-cloned into ephemeral temp directories and deleted immediately after the audit finishes.',
                },
                {
                  q: 'Why does the Blind Adversary hide tests/?',
                  a: 'Because if an agent sees the author’s test assertions, it risks overfitting to the exact same inputs instead of probing edge cases.',
                },
                {
                  q: 'Which languages are supported right now?',
                  a: 'Python repositories with pytest are supported today. TypeScript and Go courts are planned next.',
                },
              ].map((item) => (
                <div key={item.q} className={`rounded-[2px] border ${border} ${surface} p-4 space-y-1.5`}>
                  <div className="text-[15px] font-medium">{item.q}</div>
                  <p className={`text-[14px] ${textSecondary}`}>{item.a}</p>
                </div>
              ))}
            </div>
          </section>
        </article>
      </div>
    </div>
  )
}
