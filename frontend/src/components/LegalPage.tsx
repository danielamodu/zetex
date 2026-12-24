import { ArrowLeft, Moon, Sun } from 'lucide-react'
import { ZetexLogo } from './ZetexLogo'

interface LegalPageProps {
  mode: 'privacy' | 'terms'
  dark: boolean
  onToggleTheme: () => void
  onNavigate: (path: string) => void
}

export function LegalPage({ mode, dark, onToggleTheme, onNavigate }: LegalPageProps) {
  const bg = dark ? 'bg-black' : 'bg-white'
  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'

  const isPrivacy = mode === 'privacy'

  return (
    <div className={`min-h-[100dvh] ${bg} ${textPrimary} transition-colors duration-200`}>
      <header
        className={`sticky top-0 z-40 h-[64px] ${
          dark ? 'bg-black/90' : 'bg-white/90'
        } backdrop-blur-md border-b ${border}`}
      >
        <div className="max-w-[960px] mx-auto px-6 h-full flex items-center justify-between gap-4">
          <button
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <ZetexLogo className="h-5 w-5 shrink-0" />
            <span className="text-[16px] font-medium tracking-[-0.02em]">Zetex</span>
          </button>

          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('/')}
              className={`inline-flex items-center gap-1.5 text-[13px] ${textSecondary} hover:text-[#5B78FA] cursor-pointer`}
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
          </div>
        </div>
      </header>

      <main className="max-w-[820px] mx-auto px-6 py-16 space-y-10">
        <div className="space-y-3 border-b pb-8 border-inherit">
          <div className={`font-mono text-[11px] uppercase tracking-[0.12em] text-[#5B78FA]`}>
            Legal · Last updated December 24, 2026
          </div>
          <h1 className="font-display font-light text-[42px] sm:text-[52px] leading-[1.05] tracking-[-0.03em]">
            {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
          </h1>
          <p className={`text-[16px] ${textSecondary}`}>
            {isPrivacy
              ? 'How Zetex handles submitted pull requests, audit traces, and third-party inference.'
              : 'Plain-English rules for using Zetex, its live verification court, and its public API.'}
          </p>
        </div>

        {isPrivacy ? (
          <div className={`space-y-8 text-[15px] leading-[1.7] ${textSecondary}`}>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>1. No Accounts or Tracking</h2>
              <p>
                Zetex does not require sign-up, does not collect email addresses, and does not run
                advertising trackers or third-party analytics cookies.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>2. Ephemeral Code Handling</h2>
              <p>
                When you submit a public GitHub pull request URL, Zetex performs a shallow clone into
                an isolated temporary directory, runs checks inside an offline Linux sandbox
                (<code className="font-mono text-[13px]">bwrap --unshare-net</code>), and deletes the
                cloned repository immediately after the audit completes.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>3. Audit Logs &amp; Traces</h2>
              <p>
                Structured verdict summaries, OpenTelemetry span metadata, and generated
                counterexample snippets are stored in a local SQLite database so you can stream
                results and download SHA-256 Proof Bundles.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>4. Third-Party LLM Inference</h2>
              <p>
                Code diffs and relevant source files from submitted public PRs are sent to our
                configured LLM inference provider (Groq, running{' '}
                <code className="font-mono text-[13px]">openai/gpt-oss-120b</code> and fallback
                models) solely to generate blind tests and arbitrate verdicts. Do not submit private,
                proprietary, or secret-bearing code to the public demo instance.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>5. Rate-Limiting &amp; Security</h2>
              <p>
                Your IP address is processed transiently behind our reverse proxy strictly for
                per-IP rate limiting and abuse prevention.
              </p>
            </section>
          </div>
        ) : (
          <div className={`space-y-8 text-[15px] leading-[1.7] ${textSecondary}`}>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>1. Open-Source Software</h2>
              <p>
                Zetex is released under the MIT License. The source code is provided &ldquo;as
                is&rdquo;, without warranty of any kind.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>2. Acceptable Use</h2>
              <p>
                You may submit public Python GitHub pull requests and run the included sample
                presets. Do not attempt to escape the sandbox, flood the API beyond fair rate
                limits, submit malware, or audit private repositories containing secrets.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>3. Automated Verdicts</h2>
              <p>
                Zetex provides automated engineering evidence (counterexamples, AST findings, and
                traces) to assist human review. You remain responsible for reviewing and merging code
                in your repositories.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className={`text-[20px] font-medium ${textPrimary}`}>4. Availability</h2>
              <p>
                The public deployment at <code className="font-mono text-[13px]">usezetex.cv</code>{' '}
                uses bounded queues and cached replay fallbacks to stay responsive under load. For
                guaranteed throughput or private repos, self-host Zetex from the GitHub repository.
              </p>
            </section>
          </div>
        )}

        <div className={`pt-8 border-t ${border} flex flex-wrap items-center justify-between gap-4 text-[13px] ${textMuted}`}>
          <div className="flex items-center gap-4">
            <button
              onClick={() => onNavigate('/privacy')}
              className={`cursor-pointer ${isPrivacy ? textPrimary + ' font-medium' : 'hover:text-[#5B78FA]'}`}
            >
              Privacy Policy
            </button>
            <button
              onClick={() => onNavigate('/terms')}
              className={`cursor-pointer ${!isPrivacy ? textPrimary + ' font-medium' : 'hover:text-[#5B78FA]'}`}
            >
              Terms of Service
            </button>
            <button
              onClick={() => onNavigate('/docs')}
              className="hover:text-[#5B78FA] cursor-pointer"
            >
              Documentation
            </button>
          </div>
          <div className={`rounded-[2px] border ${border} ${surface} px-2.5 py-1 font-mono text-[11px]`}>
            © 2026 Zetex · MIT
          </div>
        </div>
      </main>
    </div>
  )
}
