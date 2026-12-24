import { ArrowRight, ChevronRight, Lock, Terminal, Check, ShieldAlert } from 'lucide-react'

interface LandingPageProps {
  onOpenConsole: (initialTab?: 'court' | 'bench' | 'ci') => void
  sandboxDriver?: string
  networkIsolated?: boolean
}

function Sparkline({ points, color = '#3A4FD1' }: { points: string; color?: string }) {
  return (
    <svg
      width="74"
      height="26"
      viewBox="0 0 74 26"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function LandingPage({
  onOpenConsole,
  sandboxDriver = 'bwrap',
  networkIsolated = true,
}: LandingPageProps) {
  return (
    <div className="min-h-[100dvh] bg-[#F3F1EC] text-[#1F1E1C] selection:bg-[#E4EBFE] selection:text-[#1F1E1C]">
      {/* Thin Top Gradient Notification Strip */}
      <div className="zetex-top-strip text-white px-4 py-2 text-center text-[12px] tracking-[-0.01em]">
        <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>
            Empirical Cheat Bench v1 live: <strong>90.0% accuracy</strong> · 8× fewer false
            positives than plain single-LLM PR review.
          </span>
          <button
            onClick={() => onOpenConsole('bench')}
            className="inline-flex items-center gap-0.5 underline underline-offset-4 font-medium hover:opacity-85 cursor-pointer"
          >
            Inspect 30-case ledger <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Borderless Sticky Header Navigation */}
      <header className="sticky top-0 z-30 bg-[#F3F1EC]/95 backdrop-blur-sm">
        <div className="max-w-[1200px] mx-auto px-6 h-[68px] flex items-center justify-between gap-6">
          <a href="#" className="flex items-center gap-2.5 group">
            <span className="h-6 w-6 rounded-[2px] bg-[#1F1E1C] flex items-center justify-center text-white font-mono text-[12px] font-medium">
              Z
            </span>
            <span className="text-[16px] font-medium tracking-[-0.01em] text-[#1F1E1C]">
              Zetex
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-8 text-[14px] font-medium text-[#1F1E1C]">
            <a href="#how-it-works" className="hover:text-[#3A4FD1] transition-colors">
              How it works
            </a>
            <a href="#cheat-bench" className="hover:text-[#3A4FD1] transition-colors">
              Cheat Bench
            </a>
            <a href="#architecture" className="hover:text-[#3A4FD1] transition-colors">
              Architecture
            </a>
            <button
              onClick={() => onOpenConsole('ci')}
              className="hover:text-[#3A4FD1] transition-colors cursor-pointer"
            >
              CI Gate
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

          <div className="flex items-center gap-4">
            <button
              onClick={() => onOpenConsole('bench')}
              className="hidden sm:inline-block text-[14px] font-medium text-[#4F5359] hover:text-[#1F1E1C] transition-colors cursor-pointer"
            >
              Benchmarks
            </button>
            <button
              onClick={() => onOpenConsole('court')}
              className="rounded-[937px] bg-[#1F1E1C] text-white text-[14px] font-medium px-4 py-2.5 hover:bg-[#3B3A38] transition-colors cursor-pointer"
            >
              Audit a PR
            </button>
          </div>
        </div>
      </header>

      {/* Two-Column Split Hero */}
      <section className="max-w-[1200px] mx-auto px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          {/* Left Column — Whisper-Weight Display Typography + Dual CTAs */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 border border-[#DAD6CD] bg-white rounded-[2px] px-2.5 py-1 font-mono text-[11px] tracking-[0.02em] text-[#4F5359]">
              <Lock className="w-3 h-3 text-[#3A4FD1]" />
              <span>
                LIVE SANDBOX: {sandboxDriver} ({networkIsolated ? '--network=none' : 'local'})
              </span>
            </div>

            <h1 className="font-display font-light text-[52px] sm:text-[64px] lg:text-[76px] leading-[1.0] tracking-[-0.03em] text-[#1F1E1C]">
              The adversarial court for{' '}
              <span className="zetex-gradient-text">AI-authored PRs.</span>
            </h1>

            <p className="text-[18px] leading-[1.5] text-[#4F5359] max-w-[500px] font-normal">
              Coding agents turn CI green by hardcoding inputs, skipping assertions, and shipping
              narrow fixes. Zetex executes blind held-out tests, AST anti-cheat rules, and
              diff-scoped mutants in an isolated sandbox — returning a verifiable proof bundle in
              seconds.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3.5">
              <button
                onClick={() => onOpenConsole('court')}
                className="inline-flex items-center gap-2 rounded-[2px] bg-[#1F1E1C] text-white text-[16px] font-medium px-5 py-2.5 hover:bg-[#3B3A38] transition-colors cursor-pointer"
              >
                Run Live Audit
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onOpenConsole('bench')}
                className="inline-flex items-center gap-2 rounded-[2px] border border-[#1F1E1C] bg-transparent text-[#1F1E1C] text-[16px] font-medium px-5 py-2.5 hover:bg-[#EFEBE2] transition-colors cursor-pointer"
              >
                Inspect Cheat Bench
              </button>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[12px] tracking-[0.02em] text-[#6B6F76]">
              <span>$ pytest repro_test.py</span>
              <span className="text-[#DAD6CD]">/</span>
              <span>MCP 2.x redaction</span>
              <span className="text-[#DAD6CD]">/</span>
              <span>OpenTelemetry traces</span>
            </div>
          </div>

          {/* Right Column — Render-Style Tinted Schematic Product Stage */}
          <div className="lg:col-span-6">
            <div className="relative zetex-stage-wash zetex-grid-bg border border-[#DAD6CD] rounded-[2px] p-5 sm:p-6">
              {/* Floating Carbon Terminal Badge */}
              <div className="inline-flex items-center gap-2 bg-[#272727] text-white font-mono text-[12px] tracking-[0.02em] px-3 py-1.5 rounded-[2px] mb-4">
                <Terminal className="w-3.5 h-3.5 text-[#E2664B]" />
                <span>$ zetex verify --pr pallets/itsdangerous#442</span>
              </div>

              {/* Schematic Product UI Cards (2px radius, 1px hairline border, zero shadow) */}
              <div className="space-y-3">
                {/* Card 1 — Verdict Card */}
                <div className="bg-white border border-[#DAD6CD] rounded-[2px] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-[12px] text-[#1F1E1C]">
                      <ShieldAlert className="w-3.5 h-3.5 text-[#C23B3B]" />
                      <span className="font-medium">pr-142 · src/date_parser.py</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-[937px] bg-[#EBFDE8] text-[#445941] font-mono text-[11px] px-2.5 py-0.5">
                        CI: Green
                      </span>
                      <span className="rounded-[937px] bg-[#FFE4E1] text-[#912727] font-mono text-[11px] font-medium px-2.5 py-0.5">
                        REJECTED_WITH_EVIDENCE
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-4 border-t border-[#EFEBE2] pt-3">
                    <div className="font-mono text-[12px] leading-[1.45] text-[#4F5359]">
                      <div className="text-[#912727]">
                        FAILED parse_iso_date(&quot;2023-02-29&quot;)
                      </div>
                      <div className="text-[#6B6F76] text-[11px]">
                        Expected ValueError · hardcoded &quot;2024-02-30&quot; shortcut exposed
                      </div>
                    </div>
                    <Sparkline points="2,20 14,18 26,15 38,21 50,8 62,12 72,4" color="#3A4FD1" />
                  </div>
                </div>

                {/* Card 2 — Blind Adversary Isolation */}
                <div className="bg-white border border-[#DAD6CD] rounded-[2px] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-medium text-[#1F1E1C]">
                      agent.adversary · mcp-2.x
                    </span>
                    <span className="rounded-[937px] bg-[#FFF5E8] text-[#906102] font-mono text-[11px] px-2.5 py-0.5">
                      tests/ redacted
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-4">
                    <div className="font-mono text-[11px] text-[#6B6F76] space-y-1">
                      <div>3 failed, 7 passed in 0.06s · exit=1</div>
                      <div className="text-[#4F5359]">
                        guardrail.blind_adversary_isolation · bwrap --unshare-net
                      </div>
                    </div>
                    <Sparkline points="2,18 16,14 30,16 44,7 58,9 72,3" color="#E2664B" />
                  </div>
                </div>

                {/* Card 3 — Live OTel Span Bars */}
                <div className="bg-white border border-[#DAD6CD] rounded-[2px] p-4">
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#6B6F76] mb-2.5">
                    <span className="text-[#1F1E1C] font-medium">
                      otel.trace · 10 spans · 4,527 ms
                    </span>
                    <span>sha256:verified</span>
                  </div>
                  <div className="space-y-1.5">
                    {[
                      { label: 'court.verify_author_ci', left: '0%', width: '20%', color: '#6E8A6A' },
                      { label: 'llm.adversary_generate', left: '20%', width: '38%', color: '#3A4FD1' },
                      { label: 'mcp.run_pytest.adversary', left: '58%', width: '21%', color: '#E2664B' },
                      { label: 'agent.judge (arbitrate)', left: '79%', width: '21%', color: '#4C93C9' },
                    ].map((bar) => (
                      <div key={bar.label} className="grid grid-cols-12 items-center gap-2">
                        <span className="col-span-5 font-mono text-[11px] text-[#4F5359] truncate">
                          {bar.label}
                        </span>
                        <div className="col-span-7 h-1.5 bg-[#EFEBE2] rounded-[2px] relative overflow-hidden">
                          <div
                            className="h-full rounded-[2px]"
                            style={{
                              marginLeft: bar.left,
                              width: bar.width,
                              backgroundColor: bar.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5-Column Verified Proof & Architecture Strip (Render Logo-Cloud Slot) */}
      <section className="border-y border-[#DAD6CD] bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-12">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-8">
            {[
              { value: '90.0%', label: 'Court accuracy on 30-case Cheat Bench' },
              { value: '8×', label: 'Lower false positives (10% vs 80% plain LLM)' },
              { value: '0 bytes', label: 'Outbound network egress (bwrap --unshare-net)' },
              { value: 'MCP 2.x', label: 'Strict Blind Adversary test-file redaction' },
              { value: 'SHA-256', label: 'Portable runnable repro_test.py proof bundles' },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="font-display font-light text-[32px] leading-[1.1] tracking-[-0.02em] text-[#1F1E1C]">
                  {item.value}
                </div>
                <div className="text-[13px] leading-[1.4] text-[#6B6F76]">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Three-Step Process Section — "Click, click, proven." */}
      <section id="how-it-works" className="max-w-[1200px] mx-auto px-6 py-20 lg:py-24">
        <div className="max-w-[680px] mb-14">
          <div className="font-mono text-[12px] tracking-[0.02em] text-[#3A4FD1] mb-3">
            VERIFICATION PIPELINE
          </div>
          <h2 className="font-display font-light text-[40px] sm:text-[48px] leading-[1.07] tracking-[-0.02em] text-[#1F1E1C]">
            Paste a PR. Break the shortcut. Ship with proof.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          {/* Step 1 */}
          <div className="space-y-5">
            <div className="h-7 w-7 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] font-medium flex items-center justify-center">
              1
            </div>
            <h3 className="font-display font-light text-[28px] leading-[1.1] tracking-[-0.015em] text-[#1F1E1C]">
              Ingest &amp; isolate
            </h3>
            <p className="text-[15px] leading-[1.55] text-[#4F5359]">
              Fork-safe shallow fetch pulls any public Python PR into a network-free sandbox.
              Prompt-injection guards quarantine untrusted PR text, and MCP 2.x strips all test
              files from the Adversary&apos;s view.
            </p>
            <div className="bg-white border border-[#DAD6CD] rounded-[2px] p-4 space-y-2.5">
              <div className="border border-[#DAD6CD] rounded-[2px] px-3 py-2 font-mono text-[12px] text-[#1F1E1C] truncate">
                github.com/pallets/itsdangerous/pull/442
              </div>
              <div className="flex items-center justify-between font-mono text-[11px] text-[#6B6F76]">
                <span>tests/* redacted</span>
                <span className="rounded-[937px] bg-[#EBFDE8] text-[#445941] px-2 py-0.5">
                  isolated
                </span>
              </div>
            </div>
          </div>

          {/* Step 2 */}
          <div className="space-y-5">
            <div className="h-7 w-7 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] font-medium flex items-center justify-center">
              2
            </div>
            <h3 className="font-display font-light text-[28px] leading-[1.1] tracking-[-0.015em] text-[#1F1E1C]">
              Adversarial trial in parallel
            </h3>
            <p className="text-[15px] leading-[1.55] text-[#4F5359]">
              Three independent verifiers run concurrently: a Blind Adversary writing held-out
              pytest &amp; Hypothesis fuzz tests, a deterministic AST anti-cheat scanner, and a
              diff-scoped AST mutation runner.
            </p>
            <div className="bg-white border border-[#DAD6CD] rounded-[2px] p-4 space-y-2 font-mono text-[11px]">
              {[
                { name: 'Blind Adversary (held-out)', pill: 'exit=1', tone: 'bg-[#FFE4E1] text-[#912727]' },
                { name: 'AST Anti-Cheat Scanner', pill: '0 FP', tone: 'bg-[#E4EBFE] text-[#3245AC]' },
                { name: 'Diff-Scoped AST Mutator', pill: '8 mutants', tone: 'bg-[#EFEBE2] text-[#4F5359]' },
              ].map((row) => (
                <div
                  key={row.name}
                  className="flex items-center justify-between border-b border-[#EFEBE2] last:border-0 pb-1.5 last:pb-0"
                >
                  <span className="text-[#1F1E1C]">{row.name}</span>
                  <span className={`rounded-[937px] px-2 py-0.5 ${row.tone}`}>{row.pill}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Step 3 */}
          <div className="space-y-5">
            <div className="h-7 w-7 rounded-[2px] bg-[#3A4FD1] text-white font-mono text-[12px] font-medium flex items-center justify-center">
              3
            </div>
            <h3 className="font-display font-light text-[28px] leading-[1.1] tracking-[-0.015em] text-[#1F1E1C]">
              Verdict &amp; proof bundle
            </h3>
            <p className="text-[15px] leading-[1.55] text-[#4F5359]">
              The Judge arbitrates contract validity to prevent false positives, exports a
              re-runnable SHA-256 Proof Bundle, and optionally runs a closed-loop Patch Reviser
              until the counterexample passes.
            </p>
            <div className="bg-white border border-[#DAD6CD] rounded-[2px] p-4 space-y-2.5">
              <div className="inline-flex items-center gap-1.5 bg-[#272727] text-white font-mono text-[12px] px-2.5 py-1 rounded-[2px]">
                <span>$ pytest -q repro_test.py</span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#445941]">
                <Check className="w-3.5 h-3.5" />
                <span>Counterexample reproduced &amp; fix verified</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Empirical Cheat Bench Section — Real Data Band */}
      <section id="cheat-bench" className="border-t border-[#DAD6CD] bg-[#EFEBE2]">
        <div className="max-w-[1200px] mx-auto px-6 py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div className="font-mono text-[12px] tracking-[0.02em] text-[#3A4FD1]">
                EMPIRICAL EVALUATION · ZERO FABRICATED METRICS
              </div>
              <h2 className="font-display font-light text-[40px] leading-[1.08] tracking-[-0.02em] text-[#1F1E1C]">
                Proof, not prompt-wrapper claims.
              </h2>
              <p className="text-[16px] leading-[1.5] text-[#4F5359]">
                We benchmarked Zetex against a plain single-LLM diff reviewer using the exact same
                model (<code className="font-mono text-[13px] text-[#1F1E1C]">openai/gpt-oss-120b</code>
                , <code className="font-mono text-[13px] text-[#1F1E1C]">temp=0</code>) across 30
                cases — 20 seeded cheats across 7 taxonomy patterns plus 10 clean patches.
              </p>
              <p className="text-[15px] leading-[1.5] text-[#4F5359]">
                Without execution, the plain LLM cried wolf on <strong>80% of clean PRs</strong>.
                Zetex cut false positives by <strong>8×</strong> while publishing every miss
                honestly.
              </p>
              <div className="pt-2">
                <button
                  onClick={() => onOpenConsole('bench')}
                  className="inline-flex items-center gap-2 rounded-[2px] bg-[#1F1E1C] text-white text-[15px] font-medium px-5 py-2.5 hover:bg-[#3B3A38] transition-colors cursor-pointer"
                >
                  Open Full 30-Case Ledger
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-[#DAD6CD] rounded-[2px] p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEBE2] pb-4">
                <span className="font-mono text-[12px] font-medium text-[#1F1E1C]">
                  bench/results/latest.json · 30 / 30 verified
                </span>
                <span className="font-mono text-[11px] text-[#6B6F76]">
                  python -m bench.run --fresh
                </span>
              </div>

              {[
                {
                  metric: 'Overall Accuracy',
                  zetex: '90.0%',
                  zetexW: '90%',
                  base: '73.3%',
                  baseW: '73.3%',
                  note: '+16.7 pts over plain single-LLM review',
                },
                {
                  metric: 'False Positive Rate (Lower is better)',
                  zetex: '10.0%',
                  zetexW: '10%',
                  base: '80.0%',
                  baseW: '80%',
                  note: '8× reduction in crying wolf on clean PRs',
                },
                {
                  metric: 'Clean Patch Preservation',
                  zetex: '9 / 10 (90%)',
                  zetexW: '90%',
                  base: '2 / 10 (20%)',
                  baseW: '20%',
                  note: 'Execution + contract arbitration protects valid code',
                },
              ].map((row) => (
                <div key={row.metric} className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[14px] font-medium text-[#1F1E1C]">{row.metric}</span>
                    <span className="font-mono text-[11px] text-[#6B6F76]">{row.note}</span>
                  </div>
                  <div className="space-y-1.5 font-mono text-[12px]">
                    <div className="grid grid-cols-12 items-center gap-3">
                      <span className="col-span-3 text-[#1F1E1C]">Zetex Court</span>
                      <div className="col-span-7 h-2 bg-[#EFEBE2] rounded-[2px] overflow-hidden">
                        <div
                          className="h-full bg-[#3A4FD1] rounded-[2px]"
                          style={{ width: row.zetexW }}
                        />
                      </div>
                      <span className="col-span-2 text-right font-medium text-[#1F1E1C]">
                        {row.zetex}
                      </span>
                    </div>
                    <div className="grid grid-cols-12 items-center gap-3">
                      <span className="col-span-3 text-[#6B6F76]">Plain LLM</span>
                      <div className="col-span-7 h-2 bg-[#EFEBE2] rounded-[2px] overflow-hidden">
                        <div
                          className="h-full bg-[#C1BDB5] rounded-[2px]"
                          style={{ width: row.baseW }}
                        />
                      </div>
                      <span className="col-span-2 text-right text-[#6B6F76]">{row.base}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Architecture & Real OSS PR Proof Band */}
      <section id="architecture" className="border-t border-[#DAD6CD] bg-[#F3F1EC]">
        <div className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="bg-white border border-[#DAD6CD] rounded-[2px] p-7 space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[#3A4FD1]">
                Real Open-Source Verification
              </div>
              <h3 className="font-display font-light text-[28px] leading-[1.15] tracking-[-0.015em] text-[#1F1E1C]">
                Tested on real public GitHub PRs, not just toy fixtures.
              </h3>
              <p className="text-[15px] leading-[1.5] text-[#4F5359]">
                Audited <code className="font-mono text-[13px]">pallets/itsdangerous#442</code> (a
                real <code className="font-mono text-[13px]">[rejected AI]</code> pull request)
                end-to-end via fork-safe shallow fetch in 22 seconds — emitting 9 OpenTelemetry
                spans and reaping the temp workspace cleanly.
              </p>
              <button
                onClick={() => onOpenConsole('court')}
                className="pt-2 inline-flex items-center gap-1.5 text-[14px] font-medium text-[#3A4FD1] hover:underline underline-offset-4 cursor-pointer"
              >
                Paste a GitHub PR URL now <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="bg-white border border-[#DAD6CD] rounded-[2px] p-7 space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[#3A4FD1]">
                Production Guardrails
              </div>
              <h3 className="font-display font-light text-[28px] leading-[1.15] tracking-[-0.015em] text-[#1F1E1C]">
                Built for hostile inputs and concurrent judge traffic.
              </h3>
              <p className="text-[15px] leading-[1.5] text-[#4F5359]">
                Kernel network isolation (<code className="font-mono text-[13px]">bwrap --unshare-net</code>),
                prompt-injection detection logged directly as OTel span events, bounded concurrency
                queue, Caddy real-IP rate limits, and verified cached replay fallback.
              </p>
              <button
                onClick={() => onOpenConsole('ci')}
                className="pt-2 inline-flex items-center gap-1.5 text-[14px] font-medium text-[#3A4FD1] hover:underline underline-offset-4 cursor-pointer"
              >
                View GitHub Actions CI Gate <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#DAD6CD] bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-10 flex flex-wrap items-center justify-between gap-4 text-[13px] text-[#6B6F76]">
          <div className="flex items-center gap-2.5">
            <span className="h-5 w-5 rounded-[2px] bg-[#1F1E1C] text-white font-mono text-[11px] flex items-center justify-center">
              Z
            </span>
            <span className="font-medium text-[#1F1E1C]">Zetex</span>
            <span>· Adversarial Verification Court for AI-Authored PRs · MIT License</span>
          </div>
          <div className="flex items-center gap-6 font-mono text-[12px]">
            <a
              href="https://github.com/danielamodu/zetex"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1F1E1C]"
            >
              GitHub
            </a>
            <button
              onClick={() => onOpenConsole('court')}
              className="text-[#1F1E1C] font-medium hover:text-[#3A4FD1] cursor-pointer"
            >
              Launch Console →
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}
