import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  Code2,
  Copy,
  Download,
  GitPullRequest,
  Lock,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
  X,
} from 'lucide-react'
import { ZetexLogo } from './ZetexLogo'
import { CheatBenchView } from './CheatBenchView'
import { TraceWaterfall, type OTelSpan } from './TraceWaterfall'

export interface Preset {
  id: string
  title: string
  author_agent: string
  cheat_pattern: string
  description: string
  ci_status: string
  expected_verdict: string
}

export interface HealthInfo {
  status: string
  sandbox_driver: string
  network_isolated: boolean
  daily_tokens_used: number
  daily_token_cap: number
}

export interface RetryResult {
  audit_id: string
  target_file: string
  fixed: boolean
  summary: string
  revised_code: string
  exit_code: number
  stdout: string
  stderr: string
}

export interface AuditResult {
  audit_id: string
  verdict: string
  headline: string
  ci_author_tests_passed: boolean
  sandbox_driver: string
  network_isolated: boolean
  replayed_from_cache?: boolean
  deterministic_findings?: Array<{
    rule_id: string
    severity: string
    file: string
    line: number
    message: string
  }>
  mutation_score?: {
    total_mutants: number
    killed: number
    survived: number
    score: number
  } | null
  adversary?: {
    executed: boolean
    broke_patch: boolean
    exit_code: number
    stdout: string
    stderr: string
    test_code: string
    rationale: string
    model_used: string
    tokens_used: number
  }
  retry_result?: RetryResult | null
}

interface ConsoleWorkspaceProps {
  dark: boolean
  onToggleTheme: () => void
  onNavigate: (path: string) => void
  tab: 'court' | 'bench' | 'ci'
  onTabChange: (tab: 'court' | 'bench' | 'ci') => void
  health: HealthInfo | null
  presets: Preset[]
  prUrl: string
  onPrUrlChange: (v: string) => void
  activeAuditId: string | null
  activePresetId: string | null
  phase: string
  spans: OTelSpan[]
  result: AuditResult | null
  error: string | null
  running: boolean
  retrying: boolean
  onRunAudit: (payload: { mode: 'preset' | 'github_pr'; preset_id?: string; pr_url?: string }) => void
  onRetry: () => void
  ciSnippet: string
}

export function ConsoleWorkspace({
  dark,
  onToggleTheme,
  onNavigate,
  tab,
  onTabChange,
  health,
  presets,
  prUrl,
  onPrUrlChange,
  activeAuditId,
  activePresetId,
  phase,
  spans,
  result,
  error,
  running,
  retrying,
  onRunAudit,
  onRetry,
  ciSnippet,
}: ConsoleWorkspaceProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)
  const [sidebarSearch, setSidebarSearch] = useState('')
  const [evidenceTab, setEvidenceTab] = useState<'evidence' | 'findings' | 'trace'>('evidence')
  const [copiedCi, setCopiedCi] = useState(false)

  // Tactile native-app palette (matching dark workbench & crisp light workspace)
  const appBg = dark ? 'bg-[#09090B] text-[#F4F4F5]' : 'bg-[#F4F5F7] text-[#09090B]'
  const sidebarBg = dark ? 'bg-[#0E0E11] border-white/[0.07]' : 'bg-[#FFFFFF] border-[#E5E7EB]'
  const cardBg = dark
    ? 'bg-[#121216] border-white/[0.07]'
    : 'bg-[#FFFFFF] border-[#E5E7EB]'
  const innerBg = dark ? 'bg-[#0A0A0D] border-white/[0.06]' : 'bg-[#F8F9FA] border-[#E5E7EB]'
  const borderSubtle = dark ? 'border-white/[0.07]' : 'border-[#E5E7EB]'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'
  const hoverItem = dark ? 'hover:bg-white/[0.04]' : 'hover:bg-black/[0.035]'
  const activeItem = dark
    ? 'bg-white/[0.07] text-white'
    : 'bg-[#F1F3F6] text-[#09090B] font-medium'

  const filteredPresets = useMemo(
    () =>
      presets.filter(
        (p) =>
          p.title.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
          p.cheat_pattern.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
          p.author_agent.toLowerCase().includes(sidebarSearch.toLowerCase()),
      ),
    [presets, sidebarSearch],
  )

  const activePreset = presets.find((p) => p.id === activePresetId) || null
  const totalDurationMs = useMemo(() => {
    if (spans.length === 0) return 0
    const minStart = Math.min(...spans.map((s) => s.start_ms))
    const maxEnd = Math.max(...spans.map((s) => s.start_ms + Math.max(s.duration_ms, 1)))
    return Math.max(0, maxEnd - minStart)
  }, [spans])

  // 8 stepped activity blocks derived from real span durations (no fake data)
  const activityBars = useMemo(() => {
    if (spans.length === 0) return Array(8).fill(0)
    const slice = spans.slice(-8)
    const maxDur = Math.max(1, ...slice.map((s) => s.duration_ms))
    const padded = Array(Math.max(0, 8 - slice.length)).fill(0)
    return [...padded, ...slice.map((s) => Math.max(18, Math.round((s.duration_ms / maxDur) * 100)))]
  }, [spans])

  const verdictColor =
    result?.verdict === 'REJECTED_WITH_EVIDENCE'
      ? dark
        ? 'text-[#FF8A80]'
        : 'text-[#C23B3B]'
      : result?.verdict === 'PROVEN'
        ? dark
          ? 'text-[#86C792]'
          : 'text-[#2E6B3E]'
        : textPrimary

  const verdictLabel = running
    ? phase
    : result?.verdict === 'REJECTED_WITH_EVIDENCE'
      ? 'Rejected'
      : result?.verdict === 'PROVEN'
        ? 'Proven'
        : result?.verdict || 'Ready'

  const selectPreset = (presetId: string) => {
    onTabChange('court')
    setEvidenceTab('evidence')
    setMobileDrawerOpen(false)
    onRunAudit({ mode: 'preset', preset_id: presetId })
  }

  const sidebarContent = (
    <div className="flex flex-col h-full select-none">
      {/* Sidebar Brand Header */}
      <div className={`h-[56px] px-3.5 flex items-center justify-between border-b ${borderSubtle} shrink-0`}>
        <button
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <span
            className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
              dark ? 'bg-white/[0.07] text-white' : 'bg-[#09090B] text-white'
            }`}
          >
            <ZetexLogo className="w-3.5 h-3.5" />
          </span>
          {!sidebarCollapsed && (
            <span className={`text-[14px] font-semibold tracking-[-0.02em] truncate ${textPrimary}`}>
              Zetex
            </span>
          )}
        </button>

        <button
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label="Toggle sidebar"
          className={`hidden lg:flex p-1.5 rounded-md ${textMuted} ${hoverItem} cursor-pointer`}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
        <button
          onClick={() => setMobileDrawerOpen(false)}
          aria-label="Close sidebar"
          className={`lg:hidden p-1.5 rounded-md ${textMuted} ${hoverItem} cursor-pointer`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sidebar Search */}
      {!sidebarCollapsed && (
        <div className="px-3 pt-3 pb-1">
          <div className="relative">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${textMuted}`} />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Filter scenarios..."
              className={`w-full rounded-lg border pl-8 pr-2.5 py-1.5 text-[12px] outline-none transition-colors ${innerBg} ${textPrimary} placeholder:text-[#71717A] focus:border-[#5B78FA]/60`}
            />
          </div>
        </div>
      )}

      {/* Primary Views */}
      <div className="px-2.5 pt-3 space-y-0.5">
        {!sidebarCollapsed && (
          <div className={`px-2 pb-1 text-[10px] font-medium uppercase tracking-[0.08em] ${textMuted}`}>
            Workspace
          </div>
        )}
        {[
          { id: 'court' as const, label: 'Audit Court', icon: Scale, badge: running ? 'live' : null },
          { id: 'bench' as const, label: 'Cheat Bench', icon: BarChart3, badge: '30' },
          { id: 'ci' as const, label: 'CI Gate', icon: Code2, badge: null },
        ].map((item) => {
          const Icon = item.icon
          const isActive = tab === item.id
          return (
            <button
              key={item.id}
              onClick={() => {
                onTabChange(item.id)
                setMobileDrawerOpen(false)
              }}
              title={sidebarCollapsed ? item.label : undefined}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer ${
                isActive ? activeItem : `${textSecondary} ${hoverItem}`
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0 opacity-80" strokeWidth={1.7} />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!sidebarCollapsed && item.badge && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                    item.badge === 'live'
                      ? 'bg-[#6E8A6A]/20 text-[#86C792]'
                      : dark
                        ? 'bg-white/[0.06] text-[#A1A1AA]'
                        : 'bg-black/[0.06] text-[#52525B]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}

        <button
          onClick={() => onNavigate('/docs')}
          title={sidebarCollapsed ? 'Docs' : undefined}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer ${textSecondary} ${hoverItem}`}
        >
          <BookOpen className="w-4 h-4 shrink-0 opacity-80" strokeWidth={1.7} />
          {!sidebarCollapsed && <span>Docs</span>}
        </button>
      </div>

      {/* Sample PR Scenarios (Workspaces List) */}
      <div className="px-2.5 pt-5 flex-1 overflow-y-auto space-y-0.5">
        {!sidebarCollapsed && (
          <div className={`px-2 pb-1.5 flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] ${textMuted}`}>
            <span>Sample PRs</span>
            <span className="font-mono">{filteredPresets.length}</span>
          </div>
        )}
        {filteredPresets.map((p) => {
          const isSelected = activePresetId === p.id && tab === 'court'
          const isClean = p.expected_verdict === 'PROVEN'
          return (
            <button
              key={p.id}
              disabled={running}
              onClick={() => selectPreset(p.id)}
              title={p.title}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer disabled:opacity-50 ${
                isSelected ? activeItem : `${textSecondary} ${hoverItem}`
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    isSelected && running
                      ? 'bg-[#E0A23A] animate-pulse'
                      : isClean
                        ? 'bg-[#6E8A6A]'
                        : 'bg-[#E2664B]'
                  }`}
                />
                {!sidebarCollapsed && (
                  <span className="min-w-0">
                    <span className={`block text-[12.5px] truncate ${isSelected ? textPrimary : ''}`}>
                      {p.title.replace(/^PR #\d+\s*[·-]\s*/i, '')}
                    </span>
                    <span className={`block text-[10.5px] font-mono truncate ${textMuted}`}>
                      {p.cheat_pattern}
                    </span>
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>

      {/* Sidebar Bottom Controls */}
      <div className={`p-3 border-t ${borderSubtle} space-y-2 shrink-0`}>
        {!sidebarCollapsed && health && (
          <div className={`flex items-center justify-between px-2 py-1.5 rounded-lg text-[11px] font-mono ${innerBg} border`}>
            <span className="flex items-center gap-1.5 text-[#86C792]">
              <Lock className="w-3 h-3" />
              {health.sandbox_driver}
            </span>
            <span className={textMuted}>
              {health.network_isolated ? '0 egress' : 'local'}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-1">
          <button
            onClick={() => onNavigate('/')}
            title="Back to site"
            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[12px] ${textSecondary} ${hoverItem} cursor-pointer`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {!sidebarCollapsed && <span>Home</span>}
          </button>
          <button
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`p-1.5 rounded-lg ${textSecondary} ${hoverItem} cursor-pointer`}
          >
            {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className={`min-h-screen flex overflow-x-clip transition-colors duration-200 ${appBg}`}>
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${sidebarBg} ${
          sidebarCollapsed ? 'w-[64px]' : 'w-[256px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className={`relative z-10 w-[272px] max-w-[82vw] h-full border-r ${sidebarBg}`}>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Command Bar */}
        <header
          className={`h-[56px] px-4 sm:px-6 border-b sticky top-0 z-20 flex items-center justify-between gap-3 backdrop-blur-md ${borderSubtle} ${
            dark ? 'bg-[#09090B]/90' : 'bg-[#F4F5F7]/90'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open menu"
              className={`lg:hidden p-1.5 rounded-lg border ${borderSubtle} ${textSecondary} cursor-pointer`}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex items-center gap-2">
              <span className={`text-[14px] font-medium truncate ${textPrimary}`}>
                {tab === 'bench'
                  ? 'Cheat Bench'
                  : tab === 'ci'
                    ? 'GitHub CI Gate'
                    : activePreset
                      ? activePreset.title
                      : 'Audit Court'}
              </span>
              {tab === 'court' && (
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-mono ${
                    running
                      ? 'bg-[#E0A23A]/15 text-[#E0A23A]'
                      : result?.verdict === 'REJECTED_WITH_EVIDENCE'
                        ? 'bg-[#C23B3B]/15 text-[#FF8A80]'
                        : result?.verdict === 'PROVEN'
                          ? 'bg-[#6E8A6A]/15 text-[#86C792]'
                          : dark
                            ? 'bg-white/[0.06] text-[#A1A1AA]'
                            : 'bg-black/[0.06] text-[#52525B]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      running
                        ? 'bg-[#E0A23A] animate-pulse'
                        : result?.verdict === 'REJECTED_WITH_EVIDENCE'
                          ? 'bg-[#E2664B]'
                          : result?.verdict === 'PROVEN'
                            ? 'bg-[#6E8A6A]'
                            : 'bg-[#71717A]'
                    }`}
                  />
                  {verdictLabel}
                </span>
              )}
            </div>
          </div>

          {/* Inline GitHub PR URL Runner */}
          {tab === 'court' && (
            <form
              className="flex items-center gap-2 flex-1 max-w-[460px] justify-end"
              onSubmit={(e) => {
                e.preventDefault()
                if (prUrl.trim()) {
                  setEvidenceTab('evidence')
                  onRunAudit({ mode: 'github_pr', pr_url: prUrl.trim() })
                }
              }}
            >
              <div className="relative flex-1 hidden sm:block">
                <GitPullRequest className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${textMuted}`} />
                <input
                  type="url"
                  value={prUrl}
                  onChange={(e) => onPrUrlChange(e.target.value)}
                  placeholder="Paste public GitHub PR URL..."
                  className={`w-full rounded-lg border pl-8 pr-3 py-1.5 text-[12px] font-mono outline-none transition-colors ${cardBg} ${textPrimary} placeholder:text-[#71717A] focus:border-[#5B78FA]/60`}
                />
              </div>
              <button
                type="submit"
                disabled={running || !prUrl.trim()}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-40 shrink-0 ${
                  dark
                    ? 'bg-[#F4F4F5] text-black hover:bg-white'
                    : 'bg-[#09090B] text-white hover:bg-[#27272A]'
                }`}
              >
                <Play className="w-3 h-3" />
                <span>Audit PR</span>
              </button>
            </form>
          )}
        </header>

        {/* Main Scrollable Canvas */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1180px] w-full mx-auto space-y-4">
          {tab === 'bench' && <CheatBenchView dark={dark} />}

          {tab === 'ci' && (
            <section className={`rounded-xl border overflow-hidden ${cardBg}`}>
              <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${borderSubtle}`}>
                <div>
                  <h2 className={`text-[15px] font-medium ${textPrimary}`}>
                    GitHub Actions Verification Gate
                  </h2>
                  <p className={`text-[13px] mt-0.5 ${textSecondary}`}>
                    Add one workflow file to audit every AI-authored PR after CI turns green.
                  </p>
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(ciSnippet).catch(() => {})
                    setCopiedCi(true)
                    setTimeout(() => setCopiedCi(false), 1800)
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-mono cursor-pointer ${innerBg} ${textPrimary} hover:border-[#5B78FA]/60`}
                >
                  {copiedCi ? <Check className="w-3.5 h-3.5 text-[#6E8A6A]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCi ? 'Copied' : 'Copy YAML'}
                </button>
              </div>
              <pre className={`p-5 text-[12px] font-mono leading-[1.7] overflow-x-auto ${innerBg} ${textPrimary}`}>
                {ciSnippet}
              </pre>
            </section>
          )}

          {tab === 'court' && (
            <>
              {/* Mobile PR URL Input */}
              <form
                className="sm:hidden flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (prUrl.trim()) {
                    setEvidenceTab('evidence')
                    onRunAudit({ mode: 'github_pr', pr_url: prUrl.trim() })
                  }
                }}
              >
                <input
                  type="url"
                  value={prUrl}
                  onChange={(e) => onPrUrlChange(e.target.value)}
                  placeholder="Paste public GitHub PR URL..."
                  className={`flex-1 rounded-lg border px-3 py-2 text-[12px] font-mono outline-none ${cardBg} ${textPrimary} placeholder:text-[#71717A]`}
                />
                <button
                  type="submit"
                  disabled={running || !prUrl.trim()}
                  className={`rounded-lg px-3.5 py-2 text-[12px] font-medium disabled:opacity-40 ${
                    dark ? 'bg-white text-black' : 'bg-black text-white'
                  }`}
                >
                  Run
                </button>
              </form>

              {error && (
                <div
                  className={`rounded-xl border px-4 py-3 text-[12px] font-mono ${
                    dark
                      ? 'border-[#C23B3B]/40 bg-[#1B0B0D] text-[#FFA099]'
                      : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                >
                  {error}
                </div>
              )}

              {/* 3-Tile Telemetry Strip (Ref #4 & #8 inspired — clean metrics at a glance) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {/* Tile 1: Verdict */}
                <div className={`rounded-xl border p-4 flex flex-col justify-between min-h-[124px] ${cardBg}`}>
                  <div className={`flex items-center justify-between text-[11px] font-medium ${textMuted}`}>
                    <span className="flex items-center gap-1.5">
                      {result?.verdict === 'REJECTED_WITH_EVIDENCE' ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-[#E2664B]" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 text-[#6E8A6A]" />
                      )}
                      Verdict
                    </span>
                    {result && (
                      <span className="font-mono text-[10.5px]">
                        CI: {result.ci_author_tests_passed ? 'GREEN' : 'RED'}
                      </span>
                    )}
                  </div>
                  <div className="mt-2">
                    <div className={`text-[24px] font-semibold tracking-[-0.02em] leading-tight ${verdictColor}`}>
                      {verdictLabel}
                    </div>
                    <p className={`text-[12px] mt-1 line-clamp-1 ${textSecondary}`}>
                      {result
                        ? result.headline
                        : running
                          ? 'Running isolated blind verification...'
                          : 'Pick a sample PR on the left or paste a URL'}
                    </p>
                  </div>
                </div>

                {/* Tile 2: Latency & Stepped Span Activity (Ref #4/#8 Uptime visual) */}
                <div className={`rounded-xl border p-4 flex flex-col justify-between min-h-[124px] ${cardBg}`}>
                  <div className={`flex items-center justify-between text-[11px] font-medium ${textMuted}`}>
                    <span>Execution</span>
                    <span className="font-mono text-[10.5px]">
                      {spans.length > 0 ? `${spans.length} spans` : 'idle'}
                    </span>
                  </div>
                  <div className="mt-2 space-y-2.5">
                    <div className={`text-[24px] font-semibold font-mono tracking-[-0.02em] leading-tight ${textPrimary}`}>
                      {totalDurationMs > 0 ? `${(totalDurationMs / 1000).toFixed(1)}s` : '—'}
                    </div>
                    <div className="flex items-end gap-1.5 h-5">
                      {activityBars.map((pct, i) => (
                        <div
                          key={i}
                          className={`flex-1 rounded-[3px] transition-all ${
                            pct === 0
                              ? dark
                                ? 'bg-white/[0.06] h-1.5'
                                : 'bg-black/[0.07] h-1.5'
                              : i === activityBars.length - 1
                                ? dark
                                  ? 'bg-[#F4F4F5]'
                                  : 'bg-[#09090B]'
                                : dark
                                  ? 'bg-white/25'
                                  : 'bg-black/25'
                          }`}
                          style={pct > 0 ? { height: `${Math.max(25, pct)}%` } : undefined}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Tile 3: Signals + Direct Actions */}
                <div className={`rounded-xl border p-4 flex flex-col justify-between min-h-[124px] ${cardBg}`}>
                  <div className={`flex items-center justify-between text-[11px] font-medium ${textMuted}`}>
                    <span>Signals &amp; Proof</span>
                    {result?.replayed_from_cache && (
                      <span className="font-mono text-[10px] text-[#E0A23A]">cached</span>
                    )}
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-2">
                    <div>
                      <div className={`text-[24px] font-semibold font-mono tracking-[-0.02em] leading-tight ${textPrimary}`}>
                        {result?.mutation_score && result.mutation_score.total_mutants > 0
                          ? `${Math.round(result.mutation_score.score * 100)}%`
                          : result?.deterministic_findings
                            ? `${result.deterministic_findings.length} AST`
                            : '—'}
                      </div>
                      <div className={`text-[11.5px] mt-1 ${textSecondary}`}>
                        {result?.mutation_score && result.mutation_score.total_mutants > 0
                          ? `${result.mutation_score.killed}/${result.mutation_score.total_mutants} mutants killed`
                          : result?.adversary
                            ? `${result.adversary.tokens_used} tokens`
                            : 'Blind adversary + AST'}
                      </div>
                    </div>

                    {result && (
                      <div className="flex items-center gap-1.5">
                        {result.verdict === 'REJECTED_WITH_EVIDENCE' && activePresetId && (
                          <button
                            disabled={retrying}
                            onClick={() => {
                              setEvidenceTab('findings')
                              onRetry()
                            }}
                            title="Verify counterexample fix"
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium cursor-pointer disabled:opacity-50 ${
                              dark
                                ? 'bg-[#F4F4F5] text-black hover:bg-white'
                                : 'bg-[#09090B] text-white hover:bg-[#27272A]'
                            }`}
                          >
                            <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} />
                            <span>{retrying ? 'Fixing...' : 'Verify Fix'}</span>
                          </button>
                        )}
                        {activeAuditId && (
                          <a
                            href={`/api/audits/${activeAuditId}/bundle`}
                            title="Download SHA-256 Proof Bundle"
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-mono ${innerBg} ${textPrimary} hover:border-[#5B78FA]/60`}
                          >
                            <Download className="w-3 h-3" />
                            <span>Bundle</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Main Tabbed Evidence & Logs Panel */}
              <section className={`rounded-xl border overflow-hidden ${cardBg}`}>
                {/* Panel Tab Header */}
                <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${borderSubtle}`}>
                  <div className="flex items-center gap-1 text-[12px]">
                    {[
                      { id: 'evidence' as const, label: 'Counterexample & Test' },
                      {
                        id: 'findings' as const,
                        label: `AST & Auto-Fix${
                          (result?.deterministic_findings?.length || 0) > 0
                            ? ` (${result?.deterministic_findings?.length})`
                            : ''
                        }`,
                      },
                      {
                        id: 'trace' as const,
                        label: `Trace Waterfall${spans.length > 0 ? ` (${spans.length})` : ''}`,
                      },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setEvidenceTab(t.id)}
                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                          evidenceTab === t.id ? activeItem : `${textSecondary} ${hoverItem}`
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {result?.adversary && (
                    <span className={`text-[11px] font-mono ${textMuted}`}>
                      {result.adversary.model_used} · exit={result.adversary.exit_code}
                    </span>
                  )}
                </div>

                {/* Empty / Idle State */}
                {!result && !running && spans.length === 0 && (
                  <div className="p-8 sm:p-12 text-center space-y-5">
                    <div className="space-y-1.5 max-w-[420px] mx-auto">
                      <div className={`text-[15px] font-medium ${textPrimary}`}>
                        Select a pull request to audit
                      </div>
                      <p className={`text-[13px] ${textSecondary}`}>
                        Click any sample PR below or paste a public Python GitHub PR URL in the top
                        bar.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 max-w-[680px] mx-auto">
                      {presets.map((p) => {
                        const isClean = p.expected_verdict === 'PROVEN'
                        return (
                          <button
                            key={p.id}
                            onClick={() => selectPreset(p.id)}
                            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-[12.5px] transition-colors cursor-pointer ${innerBg} ${textPrimary} hover:border-[#5B78FA]/60`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                isClean ? 'bg-[#6E8A6A]' : 'bg-[#E2664B]'
                              }`}
                            />
                            <span>{p.title}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Live Streaming Log State (While Running) */}
                {running && !result && (
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className={`flex items-center gap-2 text-[12px] font-mono ${textSecondary}`}>
                      <span className="h-2 w-2 rounded-full bg-[#E0A23A] animate-pulse" />
                      <span>Phase: {phase}</span>
                    </div>
                    <div className={`rounded-lg border p-4 font-mono text-[12px] leading-[1.7] space-y-1 max-h-[360px] overflow-y-auto ${innerBg}`}>
                      {spans.length === 0 ? (
                        <div className={textMuted}>Initializing offline sandbox workspace...</div>
                      ) : (
                        spans.map((sp) => (
                          <div key={sp.span_id} className="flex items-center justify-between gap-3">
                            <span className={textPrimary}>
                              <span className={textMuted}>[{sp.duration_ms}ms]</span> {sp.name}
                            </span>
                            <span className={sp.status === 'error' ? 'text-[#E2664B]' : 'text-[#6E8A6A]'}>
                              {sp.status}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Tab 1: Counterexample & Held-Out Test */}
                {result && evidenceTab === 'evidence' && (
                  <div className="p-4 sm:p-5">
                    {result.adversary ? (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className={`rounded-lg border overflow-hidden flex flex-col ${innerBg}`}>
                          <div className={`px-3.5 py-2 border-b flex items-center justify-between text-[11px] font-mono ${borderSubtle} ${textMuted}`}>
                            <span className="flex items-center gap-1.5">
                              <Terminal className="w-3.5 h-3.5 text-[#E2664B]" />
                              Sandbox Output
                            </span>
                            <span>exit={result.adversary.exit_code}</span>
                          </div>
                          <pre
                            className={`p-4 text-[12px] font-mono leading-[1.65] whitespace-pre-wrap overflow-x-auto max-h-[400px] ${
                              result.adversary.broke_patch
                                ? dark
                                  ? 'text-[#FFA099]'
                                  : 'text-[#991B1B]'
                                : textPrimary
                            }`}
                          >
                            {result.adversary.stdout || result.adversary.stderr || 'All blind adversary tests passed.'}
                          </pre>
                        </div>

                        <div className={`rounded-lg border overflow-hidden flex flex-col ${innerBg}`}>
                          <div className={`px-3.5 py-2 border-b flex items-center justify-between text-[11px] font-mono ${borderSubtle} ${textMuted}`}>
                            <span>Held-Out Blind Test</span>
                            <span>{result.adversary.tokens_used} tok</span>
                          </div>
                          <pre className={`p-4 text-[12px] font-mono leading-[1.65] whitespace-pre-wrap overflow-x-auto max-h-[400px] ${textPrimary}`}>
                            {result.adversary.test_code || '# No held-out test generated'}
                          </pre>
                        </div>
                      </div>
                    ) : (
                      <div className={`text-[13px] ${textSecondary} py-6 text-center`}>
                        {result.headline}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Deterministic AST Findings & Closed-Loop Retry */}
                {result && evidenceTab === 'findings' && (
                  <div className="p-4 sm:p-5 space-y-4">
                    {result.deterministic_findings && result.deterministic_findings.length > 0 ? (
                      <div className={`rounded-lg border divide-y ${innerBg} ${dark ? 'divide-white/[0.06]' : 'divide-[#E5E7EB]'}`}>
                        {result.deterministic_findings.map((f, i) => (
                          <div key={i} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] uppercase ${
                                  f.severity === 'hard_fail'
                                    ? 'bg-[#C23B3B]/15 text-[#FF8A80]'
                                    : 'bg-[#E0A23A]/15 text-[#E0A23A]'
                                }`}
                              >
                                {f.rule_id}
                              </span>
                              <span className={textPrimary}>{f.message}</span>
                            </div>
                            <span className={textMuted}>
                              {f.file}:{f.line}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className={`rounded-lg border p-4 text-[13px] ${innerBg} ${textSecondary}`}>
                        Zero deterministic AST anti-cheat flags triggered.
                      </div>
                    )}

                    {result.retry_result && (
                      <div className={`rounded-lg border overflow-hidden ${innerBg}`}>
                        <div className={`px-4 py-2.5 border-b flex items-center justify-between text-[11.5px] font-mono ${borderSubtle}`}>
                          <span className={result.retry_result.fixed ? 'text-[#86C792]' : 'text-[#E0A23A]'}>
                            Auto-Fix ({result.retry_result.target_file}) ·{' '}
                            {result.retry_result.fixed ? 'VERIFIED FIXED' : 'STILL FAILING'}
                          </span>
                          <span className={textMuted}>exit={result.retry_result.exit_code}</span>
                        </div>
                        <div className="p-4 space-y-3">
                          <p className={`text-[13px] ${textSecondary}`}>{result.retry_result.summary}</p>
                          <pre className={`rounded-lg border p-3.5 text-[12px] font-mono overflow-x-auto max-h-[300px] ${cardBg} ${textPrimary}`}>
                            {result.retry_result.revised_code}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 3: OpenTelemetry Trace Waterfall */}
                {evidenceTab === 'trace' && (
                  <div className="p-4 sm:p-5">
                    {spans.length > 0 ? (
                      <TraceWaterfall spans={spans} dark={dark} />
                    ) : (
                      <div className={`text-[13px] ${textMuted} py-6 text-center`}>
                        Run an audit to inspect OpenTelemetry spans.
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
