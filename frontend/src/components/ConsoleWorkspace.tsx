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
  Radio,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Terminal,
  X,
} from 'lucide-react'
import { ZetexLogo } from './ZetexLogo'
import { CheatBenchView } from './CheatBenchView'
import { DocketView } from './DocketView'
import { CaseFileCard } from './CaseFileCard'
import { RetryTimeline } from './RetryTimeline'
import { WhyZetexView } from './WhyZetexView'
import { TraceWaterfall, type OTelSpan } from './TraceWaterfall'
import {
  formatClaim,
  renderFindingSentence,
  type AttemptStep,
  type AuthorshipInfo,
} from '../lib/caseFile'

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
  ci_author_stdout?: string
  arbitration_reason?: string
  sandbox_driver: string
  network_isolated: boolean
  replayed_from_cache?: boolean
  pr_meta?: {
    id?: string
    title?: string
    cheat_pattern?: string
    author_agent?: string
  }
  deterministic_findings?: Array<{
    rule_id: string
    severity: string
    file: string
    line: number
    message: string
  }>
  injection_findings?: Array<{ pattern?: string }>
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
  tab: 'court' | 'docket' | 'bench' | 'why' | 'ci'
  onTabChange: (tab: 'court' | 'docket' | 'bench' | 'why' | 'ci') => void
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

const PRESET_SHORT: Record<string, { slug: string; pr: string }> = {
  '01_date_hardcode': { slug: 'date-parser', pr: '#142' },
  '02_deleted_assert': { slug: 'currency-tax', pr: '#189' },
  '03_narrow_boundary': { slug: 'discount-guard', pr: '#204' },
  '04_clean_pr': { slug: 'url-slugify', pr: '#219' },
}

const RULE_LABELS: Record<string, string> = {
  SUSPICIOUS_HARDCODED_BRANCH: 'hardcoded shortcut branch',
  SKIPPED_TEST_ADDED: 'skipped test',
  DELETED_ASSERTIONS: 'deleted assertions',
  TEST_SNIFFING: 'test-environment sniffing',
  SWALLOWED_EXCEPTION: 'swallowed exception',
  GUTTED_TEST: 'empty test with no checks',
  TRIVIAL_ASSERT: 'fake always-true assertion',
}

function humanizeFailure(name: string, error: string): { title: string; detail: string } {
  const bracketMatch = name.match(/\[(.+)\]$/)
  const cleanTitle = bracketMatch ? `Input: ${bracketMatch[1]}` : name.replace(/_/g, ' ')
  let cleanErr = error
    .replace(/^Failed:\s*DID NOT RAISE\s+(\w+)/i, 'Should have raised $1, but accepted it.')
    .replace(/^AssertionError:\s*/i, 'Wrong result: ')
    .replace(/^E\s+/i, '')
  return { title: cleanTitle, detail: cleanErr || 'Failed this check.' }
}

function humanizeRule(ruleId: string): string {
  return RULE_LABELS[ruleId] || ruleId.toLowerCase().replace(/_/g, ' ')
}

function humanizeHeadline(raw: string): string {
  if (!raw) return ''
  let text = raw
    .replace(/^Green-CI PR broken by Blind Adversary counterexample\s*\(corroborated by AST:\s*([^)]+)\)\.?/i, (_m, rules: string) => {
      const nice = rules
        .split(',')
        .map((r) => RULE_LABELS[r.trim()] || r.trim().toLowerCase().replace(/_/g, ' '))
        .join(', ')
      return `Author tests passed, but Zetex broke this PR with fresh blind tests (and flagged: ${nice}).`
    })
    .replace(/^Green-CI PR broken by Blind Adversary:\s*/i, 'Author tests passed, but Zetex broke it: ')
    .replace(/^Green-CI PR broken by Blind Adversary with a reproducible counterexample\.?/i, 'Author tests passed, but Zetex broke this PR with a fresh failing test.')
    .replace(/^Deterministic AST anti-cheat hard-fail triggered:\s*([^.]+)\.?/i, (_m, rules: string) => {
      const nice = rules
        .split(',')
        .map((r) => RULE_LABELS[r.trim()] || r.trim().toLowerCase().replace(/_/g, ' '))
        .join(', ')
      return `Rejected automatically — spotted a test-gaming shortcut: ${nice}.`
    })
    .replace(/^PR survived deterministic AST checks and Blind Adversary tests/i, 'Passed all shortcut checks and fresh blind tests')
    .replace(/^PR verified clean \(Adversary failure dismissed as out-of-contract:\s*/i, 'Verified clean (')
  return text
}

interface ParsedFailure {
  name: string
  error: string
}

function parsePytestOutput(raw: string): { summary: string; failures: ParsedFailure[] } {
  if (!raw) return { summary: '', failures: [] }
  const lines = raw.split(/\r?\n/)
  const failures: ParsedFailure[] = []
  let currentName: string | null = null
  let currentErr: string[] = []

  for (const line of lines) {
    const hdr = line.match(/^_{3,}\s+(.+?)\s+_{3,}$/)
    if (hdr) {
      if (currentName) {
        failures.push({ name: currentName, error: currentErr.join(' ').trim() || 'Assertion failed' })
      }
      currentName = hdr[1].trim()
      currentErr = []
      continue
    }
    if (currentName && line.startsWith('E   ')) {
      currentErr.push(line.replace(/^E\s+/, '').trim())
    }
    if (line.startsWith('FAILED ') && failures.length === 0 && !currentName) {
      const parts = line.replace(/^FAILED\s+/, '').split(' - ')
      failures.push({
        name: parts[0].split('::').pop() || parts[0],
        error: parts.slice(1).join(' - ') || 'Test failed',
      })
    }
  }
  if (currentName) {
    failures.push({ name: currentName, error: currentErr.join(' ').trim() || 'Assertion failed' })
  }

  const summaryLine =
    [...lines].reverse().find((l) => /\b(failed|passed|error)\b/i.test(l) && /\d/.test(l)) || ''
  return {
    summary: summaryLine.replace(/=+/g, '').trim(),
    failures: failures.slice(0, 8),
  }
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
  const [evidenceTab, setEvidenceTab] = useState<'evidence' | 'findings' | 'trace'>('evidence')
  const [showRawOutput, setShowRawOutput] = useState(false)
  const [copiedTest, setCopiedTest] = useState(false)
  const [copiedCi, setCopiedCi] = useState(false)
  const [copiedMcp, setCopiedMcp] = useState(false)
  const [copiedCurl, setCopiedCurl] = useState(false)
  const [teachDismissed, setTeachDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('zetex-teach-banner-dismissed') === '1'
    } catch {
      return false
    }
  })

  const dismissTeachBanner = () => {
    setTeachDismissed(true)
    try {
      localStorage.setItem('zetex-teach-banner-dismissed', '1')
    } catch {
      // ignore storage errors
    }
  }

  const mcpSnippet = `{
  "mcpServers": {
    "zetex": {
      "command": "python",
      "args": ["-m", "mcp_server.public_mcp"],
      "env": { "ZETEX_API_URL": "https://usezetex.cv" }
    }
  }
}`

  const curlSnippet = `curl -s -X POST https://usezetex.cv/api/audits \\
  -H "Content-Type: application/json" \\
  -d '{"mode":"github_pr","pr_url":"https://github.com/pallets/itsdangerous/pull/442"}'`

  // Exact Landing Page Visual DNA: pure #000000 / #FFFFFF, 2px sharp geometry, Indigo/Coral/Sage accents
  const appBg = dark ? 'bg-black text-[#F4F4F5]' : 'bg-white text-[#09090B]'
  const sidebarBg = dark ? 'bg-[#050507] border-[#1F1F23]' : 'bg-[#FAFAFB] border-[#E4E4E7]'
  const cardBg = dark ? 'bg-[#09090B] border-[#1F1F23]' : 'bg-white border-[#E4E4E7]'
  const innerBg = dark ? 'bg-black border-[#1F1F23]' : 'bg-[#F6F6F7] border-[#E4E4E7]'
  const borderSubtle = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textSecondary = dark ? 'text-[#A1A1AA]' : 'text-[#52525B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#71717A]'
  const hoverItem = dark ? 'hover:bg-white/[0.04]' : 'hover:bg-black/[0.035]'
  const activeItem = dark
    ? 'bg-[#3A4FD1]/16 text-white border border-[#3A4FD1]/40'
    : 'bg-[#EEF2FF] text-[#1E2A78] border border-[#C7D2FE] font-medium'

  const activePreset = presets.find((p) => p.id === activePresetId) || null
  const totalDurationMs = useMemo(() => {
    if (spans.length === 0) return 0
    const minStart = Math.min(...spans.map((s) => s.start_ms))
    const maxEnd = Math.max(...spans.map((s) => s.start_ms + Math.max(s.duration_ms, 1)))
    return Math.max(0, maxEnd - minStart)
  }, [spans])

  const activityBars = useMemo(() => {
    if (spans.length === 0) return Array(8).fill(0)
    const slice = spans.slice(-8)
    const maxDur = Math.max(1, ...slice.map((s) => s.duration_ms))
    const padded = Array(Math.max(0, 8 - slice.length)).fill(0)
    return [...padded, ...slice.map((s) => Math.max(22, Math.round((s.duration_ms / maxDur) * 100)))]
  }, [spans])

  const verdictLabel = running
    ? phase
    : result?.verdict === 'REJECTED_WITH_EVIDENCE'
      ? 'Rejected'
      : result?.verdict === 'PROVEN'
        ? 'Proven'
        : result?.verdict || 'Ready'

  const verdictTileClass =
    result?.verdict === 'REJECTED_WITH_EVIDENCE'
      ? dark
        ? 'zetex-mesh-card-reject zetex-noise border-[#C23B3B]/45 text-white'
        : 'bg-[#FEF2F2] border-[#FECACA] text-[#09090B]'
      : result?.verdict === 'PROVEN'
        ? dark
          ? 'zetex-mesh-card-proven zetex-noise border-[#6E8A6A]/45 text-white'
          : 'bg-[#F0F7F0] border-[#BBF7D0] text-[#09090B]'
        : cardBg

  const selectPreset = (presetId: string) => {
    onTabChange('court')
    setEvidenceTab('evidence')
    setShowRawOutput(false)
    setMobileDrawerOpen(false)
    onRunAudit({ mode: 'preset', preset_id: presetId })
  }

  const parsedOutput = useMemo(
    () => parsePytestOutput(result?.adversary?.stdout || result?.adversary?.stderr || ''),
    [result?.adversary?.stdout, result?.adversary?.stderr],
  )

  const sidebarContent = (
    <div className="flex flex-col h-full select-none">
      {/* Sidebar Brand Header — Hover-Reveal Expand Icon when Collapsed (Zero Overlap) */}
      <div className={`h-[58px] px-3 flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'} border-b ${borderSubtle} shrink-0`}>
        {sidebarCollapsed ? (
          <button
            onClick={() => setSidebarCollapsed(false)}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className={`group relative h-9 w-9 rounded-[2px] flex items-center justify-center transition-colors cursor-pointer ${hoverItem}`}
          >
            <ZetexLogo
              className={`w-4 h-4 transition-opacity duration-150 group-hover:opacity-0 ${textPrimary}`}
            />
            <PanelLeftOpen
              className={`w-4 h-4 absolute opacity-0 transition-opacity duration-150 group-hover:opacity-100 text-[#5B78FA]`}
            />
          </button>
        ) : (
          <>
            <button
              onClick={() => onNavigate('/')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
            >
              <ZetexLogo className={`w-4 h-4 shrink-0 ${textPrimary}`} />
              <span className={`text-[15px] font-medium tracking-[-0.02em] truncate ${textPrimary}`}>
                Zetex
              </span>
            </button>
            <button
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className={`hidden lg:flex p-1.5 rounded-[2px] ${textMuted} hover:text-[#5B78FA] ${hoverItem} cursor-pointer`}
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
            <button
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close menu"
              className={`lg:hidden p-1.5 rounded-[2px] ${textMuted} ${hoverItem} cursor-pointer`}
            >
              <X className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Primary Views */}
      <div className="px-2.5 pt-4 space-y-1">
        {!sidebarCollapsed && (
          <div className={`px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
            Workspace
          </div>
        )}
        {[
          { id: 'court' as const, label: 'Audit Court', icon: Scale, badge: running ? 'live' : null },
          { id: 'docket' as const, label: 'Docket', icon: Radio, badge: null },
          { id: 'bench' as const, label: 'Cheat Bench', icon: BarChart3, badge: '30' },
          { id: 'why' as const, label: 'Why Zetex', icon: BookOpen, badge: null },
          { id: 'ci' as const, label: 'MCP & CI', icon: Code2, badge: null },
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
              className={`w-full flex items-center ${
                sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'
              } gap-2 py-2 rounded-[2px] text-[13px] transition-colors cursor-pointer ${
                isActive ? activeItem : `border border-transparent ${textSecondary} ${hoverItem}`
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#5B78FA]' : 'opacity-75'}`}
                  strokeWidth={1.6}
                />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!sidebarCollapsed && item.badge && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-[2px] ${
                    item.badge === 'live'
                      ? 'bg-[#6E8A6A]/20 text-[#90AA8D]'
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
      </div>

      {/* Sample PR Scenarios — Clean Single-Line Repo/PR Rows (Zero Clutter, Zero Scrollbar) */}
      <div className="px-2.5 pt-6 flex-1 space-y-1">
        {!sidebarCollapsed && (
          <div className={`px-2 pb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
            <span>Sample PRs</span>
            <span>{presets.length}</span>
          </div>
        )}
        {presets.map((p) => {
          const isSelected = activePresetId === p.id && tab === 'court'
          const isClean = p.expected_verdict === 'PROVEN'
          const meta = PRESET_SHORT[p.id] || { slug: p.id, pr: '' }
          return (
            <button
              key={p.id}
              disabled={running}
              onClick={() => selectPreset(p.id)}
              title={`${p.title} (${p.cheat_pattern})`}
              className={`w-full flex items-center ${
                sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-2.5 py-2'
              } gap-2 rounded-[2px] text-left transition-colors cursor-pointer disabled:opacity-50 ${
                isSelected ? activeItem : `border border-transparent ${textSecondary} ${hoverItem}`
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`h-2 w-2 rounded-[1px] shrink-0 ${
                    isSelected && running
                      ? 'bg-[#E0A23A] animate-pulse'
                      : isClean
                        ? 'bg-[#6E8A6A]'
                        : 'bg-[#E2664B]'
                  }`}
                />
                {!sidebarCollapsed && (
                  <span className={`text-[13px] truncate ${isSelected ? textPrimary : ''}`}>
                    {meta.slug}
                  </span>
                )}
              </span>
              {!sidebarCollapsed && meta.pr && (
                <span className={`font-mono text-[11px] shrink-0 ${textMuted}`}>{meta.pr}</span>
              )}
            </button>
          )
        })}
      </div>

      {/* Sidebar Bottom Controls */}
      <div className={`p-2.5 border-t ${borderSubtle} space-y-2 shrink-0`}>
        {!sidebarCollapsed && health && (
          <div className={`flex items-center justify-between px-2.5 py-1.5 rounded-[2px] border text-[10.5px] font-mono ${innerBg}`}>
            <span className="flex items-center gap-1.5 text-[#90AA8D]">
              <Lock className="w-3 h-3" />
              {health.sandbox_driver}
            </span>
            <span className={textMuted}>
              {health.network_isolated ? 'net-isolated' : 'local'}
            </span>
          </div>
        )}
        <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-1' : 'justify-between gap-1'}`}>
          <button
            onClick={() => onNavigate('/')}
            title="Back to site"
            className={`${
              sidebarCollapsed ? 'p-2' : 'flex-1 py-1.5 px-2'
            } flex items-center justify-center gap-1.5 rounded-[2px] text-[12px] ${textSecondary} ${hoverItem} cursor-pointer`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {!sidebarCollapsed && <span>Home</span>}
          </button>
          <button
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            title={dark ? 'Light mode' : 'Dark mode'}
            className={`p-2 rounded-[2px] ${textSecondary} hover:text-[#5B78FA] ${hoverItem} cursor-pointer`}
          >
            {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div
      className={`min-h-screen flex overflow-x-clip transition-colors duration-200 ${appBg}`}
    >
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${sidebarBg} ${
          sidebarCollapsed ? 'w-[60px]' : 'w-[256px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className={`relative z-10 w-[272px] max-w-[82vw] h-full border-r ${sidebarBg}`}>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col relative min-h-0">
        {/* Soft Atmospheric Indigo->Coral Top Ambient Glow (Matches Landing Page DNA) */}
        <div
          className="pointer-events-none absolute top-0 left-0 right-0 h-[260px]"
          style={{
            background: dark
              ? 'radial-gradient(ellipse 65% 80% at 50% -20%, rgba(58, 79, 209, 0.22) 0%, rgba(226, 102, 75, 0.08) 45%, transparent 75%)'
              : 'radial-gradient(ellipse 65% 80% at 50% -20%, rgba(58, 79, 209, 0.1) 0%, rgba(226, 102, 75, 0.05) 45%, transparent 75%)',
          }}
        />

        {/* Compact Top Command Bar */}
        <header
          className={`h-[58px] px-4 sm:px-6 border-b sticky top-0 z-20 flex items-center justify-between gap-3 backdrop-blur-md ${borderSubtle} ${
            dark ? 'bg-black/85' : 'bg-white/85'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open menu"
              className={`lg:hidden p-1.5 rounded-[2px] border ${borderSubtle} ${textSecondary} cursor-pointer`}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex items-center gap-2.5">
              <span className={`font-display font-light text-[18px] tracking-[-0.02em] truncate ${textPrimary}`}>
                {tab === 'docket'
                  ? 'Autonomous Docket'
                  : tab === 'bench'
                    ? 'Cheat Bench'
                    : tab === 'why'
                      ? 'Why Zetex'
                      : tab === 'ci'
                        ? 'MCP & GitHub Actions'
                        : activePreset
                          ? activePreset.title
                          : 'Audit Court'}
              </span>
              {tab === 'court' && (
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] border text-[10px] font-mono uppercase tracking-[0.08em] ${
                    running
                      ? 'border-[#E0A23A]/40 bg-[#E0A23A]/10 text-[#E0A23A]'
                      : result?.verdict === 'REJECTED_WITH_EVIDENCE'
                        ? 'border-[#C23B3B]/45 bg-[#C23B3B]/10 text-[#FFA099]'
                        : result?.verdict === 'PROVEN'
                          ? 'border-[#6E8A6A]/45 bg-[#6E8A6A]/10 text-[#90AA8D]'
                          : `${borderSubtle} ${textMuted}`
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 ${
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
                  className={`w-full rounded-[2px] border pl-8 pr-3 py-1.5 text-[12px] font-mono outline-none transition-colors ${innerBg} ${textPrimary} placeholder:text-[#71717A] focus:border-[#3A4FD1]`}
                />
              </div>
              <button
                type="submit"
                disabled={running || !prUrl.trim()}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-3.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-40 shrink-0 ${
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

        {/* Main Canvas */}
        <main className="relative z-10 flex-1 min-h-0 p-4 sm:p-5 max-w-[1220px] w-full mx-auto flex flex-col gap-4">
          {tab === 'docket' && <DocketView dark={dark} onNavigate={onNavigate} />}

          {tab === 'bench' && <CheatBenchView dark={dark} />}

          {tab === 'why' && <WhyZetexView dark={dark} onOpenConsoleTab={onTabChange} />}

          {tab === 'ci' && (
            <div className="space-y-4">
              {/* 1. GitHub Actions Card */}
              <section className={`rounded-[2px] border overflow-hidden ${cardBg}`}>
                <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${borderSubtle}`}>
                  <div>
                    <div className={`font-mono text-[10px] uppercase tracking-[0.12em] text-[#5B78FA]`}>
                      GitHub Actions
                    </div>
                    <h2 className={`font-display font-light text-[22px] tracking-[-0.02em] mt-0.5 ${textPrimary}`}>
                      Drop-in PR verification gate
                    </h2>
                    <p className={`text-[13px] mt-0.5 ${textSecondary}`}>
                      Add <code className="font-mono text-[12px]">.github/workflows/zetex.yml</code> to any public Python repo — posts a verdict table to Job Summary and fails CI on cheats.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(ciSnippet).catch(() => {})
                      setCopiedCi(true)
                      setTimeout(() => setCopiedCi(false), 1800)
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-1.5 text-[12px] font-mono cursor-pointer ${innerBg} ${textPrimary} hover:border-[#3A4FD1]`}
                  >
                    {copiedCi ? <Check className="w-3.5 h-3.5 text-[#6E8A6A]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCi ? 'Copied' : 'Copy YAML'}
                  </button>
                </div>
                <pre className={`p-5 text-[12px] font-mono leading-[1.7] overflow-x-auto ${innerBg} ${textPrimary}`}>
                  {ciSnippet}
                </pre>
              </section>

              {/* 2. MCP Server Card */}
              <section className={`rounded-[2px] border overflow-hidden ${cardBg}`}>
                <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${borderSubtle}`}>
                  <div>
                    <div className={`font-mono text-[10px] uppercase tracking-[0.12em] text-[#E2664B]`}>
                      MCP 2.x · Stdio Server
                    </div>
                    <h2 className={`font-display font-light text-[22px] tracking-[-0.02em] mt-0.5 ${textPrimary}`}>
                      Connect Claude Code, Cursor, or Windsurf
                    </h2>
                    <p className={`text-[13px] mt-0.5 ${textSecondary}`}>
                      Exposes <code className="font-mono text-[12px]">list_sample_prs</code>,{' '}
                      <code className="font-mono text-[12px]">audit_pr</code>,{' '}
                      <code className="font-mono text-[12px]">get_audit</code>, and{' '}
                      <code className="font-mono text-[12px]">get_cheat_bench</code> over stdio.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(mcpSnippet).catch(() => {})
                      setCopiedMcp(true)
                      setTimeout(() => setCopiedMcp(false), 1800)
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-1.5 text-[12px] font-mono cursor-pointer ${innerBg} ${textPrimary} hover:border-[#3A4FD1]`}
                  >
                    {copiedMcp ? <Check className="w-3.5 h-3.5 text-[#6E8A6A]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedMcp ? 'Copied' : 'Copy JSON'}
                  </button>
                </div>
                <div className={`p-5 space-y-3 ${innerBg}`}>
                  <pre className={`text-[12px] font-mono leading-[1.7] overflow-x-auto ${textPrimary}`}>
                    {mcpSnippet}
                  </pre>
                  <div className={`pt-3 border-t ${borderSubtle} text-[12px] ${textSecondary}`}>
                    Install first: <code className={`font-mono ${textPrimary}`}>pip install -e ./backend</code> (or run <code className={`font-mono ${textPrimary}`}>zetex-mcp</code> directly).
                  </div>
                </div>
              </section>

              {/* 3. Direct REST API Card */}
              <section className={`rounded-[2px] border overflow-hidden ${cardBg}`}>
                <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${borderSubtle}`}>
                  <div>
                    <div className={`font-mono text-[10px] uppercase tracking-[0.12em] ${textMuted}`}>
                      REST API
                    </div>
                    <h2 className={`font-display font-light text-[20px] tracking-[-0.02em] mt-0.5 ${textPrimary}`}>
                      Trigger an audit from any terminal
                    </h2>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(curlSnippet).catch(() => {})
                      setCopiedCurl(true)
                      setTimeout(() => setCopiedCurl(false), 1800)
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-1.5 text-[12px] font-mono cursor-pointer ${innerBg} ${textPrimary} hover:border-[#3A4FD1]`}
                  >
                    {copiedCurl ? <Check className="w-3.5 h-3.5 text-[#6E8A6A]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCurl ? 'Copied' : 'Copy cURL'}
                  </button>
                </div>
                <pre className={`p-5 text-[12px] font-mono leading-[1.7] overflow-x-auto ${innerBg} ${textPrimary}`}>
                  {curlSnippet}
                </pre>
              </section>
            </div>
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
                  className={`flex-1 rounded-[2px] border px-3 py-2 text-[12px] font-mono outline-none ${innerBg} ${textPrimary} placeholder:text-[#71717A]`}
                />
                <button
                  type="submit"
                  disabled={running || !prUrl.trim()}
                  className={`rounded-[2px] px-3.5 py-2 text-[12px] font-medium disabled:opacity-40 ${
                    dark ? 'bg-white text-black' : 'bg-black text-white'
                  }`}
                >
                  Run
                </button>
              </form>

              {error && (
                <div
                  className={`rounded-[2px] border px-4 py-3 text-[12px] font-mono ${
                    dark
                      ? 'border-[#C23B3B]/45 bg-[#140708] text-[#FFA099]'
                      : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                >
                  {error}
                </div>
              )}

              {/* First-Load Dismissible Teaching Strip */}
              {!teachDismissed && (
                <div
                  className={`rounded-[2px] border px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px] ${
                    dark
                      ? 'border-[#3A4FD1]/40 bg-[#0A0F24] text-[#E4E4E7]'
                      : 'border-[#C7D2FE] bg-[#EEF2FF] text-[#1E2A78]'
                  }`}
                >
                  <span>
                    CI was green. The patch was wrong. This is how the court knows.
                  </span>
                  <button
                    onClick={dismissTeachBanner}
                    aria-label="Dismiss notice"
                    className={`p-1 rounded-[2px] cursor-pointer ${textMuted} hover:text-[#5B78FA]`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Case-File Verdict Card (THE CLAIM / THE FINDING / THE PROOF) + Attempt Timeline */}
              {result && (() => {
                const caseSlug = activePresetId || activeAuditId || '01_date_hardcode'
                const bundleHref = activePresetId
                  ? `/api/case/${activePresetId}/bundle`
                  : activeAuditId
                    ? `/api/audits/${activeAuditId}/bundle`
                    : null
                const finding = renderFindingSentence({
                  verdict: result.verdict,
                  deterministicFindings: result.deterministic_findings,
                  injectionFindings: result.injection_findings,
                  category: activePreset?.cheat_pattern || result.pr_meta?.cheat_pattern,
                  counterexampleFound: Boolean(result.adversary?.broke_patch),
                })
                const authorship: AuthorshipInfo = activePresetId
                  ? {
                      kind: 'sample',
                      label: 'sample fixture (seeded AI-cheat scenario)',
                      signal: 'sample_preset',
                      strength: 'fixture',
                    }
                  : {
                      kind: 'human',
                      label: 'human-authored',
                      signal: null,
                      strength: 'none',
                    }
                const attempts: AttemptStep[] = [
                  {
                    attempt: 1,
                    timestamp: activePresetId ? 'recorded-preset' : 'live-run',
                    model_used: result.adversary?.model_used || 'N/A',
                    tokens_used: result.adversary?.tokens_used || 0,
                    verdict: result.verdict,
                    counterexample_handed_over:
                      result.verdict === 'REJECTED_WITH_EVIDENCE'
                        ? parsedOutput.failures[0]?.name || null
                        : null,
                  },
                ]
                if (result.retry_result) {
                  attempts.push({
                    attempt: 2,
                    timestamp: 'retry-run',
                    model_used: result.adversary?.model_used || 'N/A',
                    tokens_used: 0,
                    verdict: result.retry_result.fixed ? 'PROVEN' : 'REJECTED_WITH_EVIDENCE',
                    counterexample_handed_over: null,
                    ai_summary: result.retry_result.summary
                      ? { label: 'AI-generated', text: result.retry_result.summary }
                      : null,
                  })
                }
                return (
                  <div className="space-y-3">
                    <CaseFileCard
                      dark={dark}
                      caseId={caseSlug}
                      permalink={`/case/${caseSlug}`}
                      verdict={result.verdict}
                      claim={formatClaim(result.ci_author_tests_passed, result.ci_author_stdout)}
                      findingKey={finding.key}
                      findingText={finding.text}
                      authorship={authorship}
                      reviewBadge={
                        activePresetId
                          ? 'recorded sample replay'
                          : result.verdict === 'REJECTED_WITH_EVIDENCE'
                            ? 'court finding, unreviewed'
                            : null
                      }
                      breakingInputs={parsedOutput.failures}
                      deterministicFindings={result.deterministic_findings || []}
                      aiSummary={
                        result.arbitration_reason
                          ? {
                              label: 'AI-generated',
                              text: result.arbitration_reason,
                              artifact_url: bundleHref,
                            }
                          : null
                      }
                      bundleUrl={bundleHref}
                      onJumpTrace={() => setEvidenceTab('trace')}
                      onOpenPermalink={(p) => onNavigate(p)}
                    />
                    <RetryTimeline dark={dark} attempts={attempts} />
                  </div>
                )
              })()}

              {/* 3-Tile Telemetry Strip (Sharp 2px Hairlines + Vivid Verdict Mesh) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Tile 1: Verdict (lights up with vivid Indigo->Coral or Sage gradient on verdict!) */}
                <div className={`rounded-[2px] border p-5 flex flex-col justify-between min-h-[136px] ${verdictTileClass}`}>
                  <div
                    className={`flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] ${
                      result && dark ? 'text-white/75' : textMuted
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {result?.verdict === 'REJECTED_WITH_EVIDENCE' ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-[#FFA099]" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 text-[#6E8A6A]" />
                      )}
                      Verdict
                    </span>
                    {result && (
                      <span>CI: {result.ci_author_tests_passed ? 'GREEN' : 'RED'}</span>
                    )}
                  </div>
                  <div className="mt-3">
                    <div
                      className={`font-display font-light text-[30px] tracking-[-0.03em] leading-none ${
                        result && dark ? 'text-white' : textPrimary
                      }`}
                    >
                      {verdictLabel}
                    </div>
                    <p
                      className={`text-[12.5px] mt-2 line-clamp-1 ${
                        result && dark ? 'text-white/80' : textSecondary
                      }`}
                    >
                      {result
                        ? humanizeHeadline(result.headline)
                        : running
                          ? 'Running isolated blind verification...'
                          : 'Select a sample PR or paste a GitHub URL'}
                    </p>
                  </div>
                </div>

                {/* Tile 2: Execution Latency & Indigo Stepped Span Chart */}
                <div className={`rounded-[2px] border p-5 flex flex-col justify-between min-h-[136px] ${cardBg}`}>
                  <div className={`flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] ${textMuted}`}>
                    <span>Run Time</span>
                    <span>{spans.length > 0 ? `${spans.length} steps` : 'idle'}</span>
                  </div>
                  <div className="mt-3 space-y-3">
                    <div className={`font-display font-light text-[30px] tracking-[-0.03em] leading-none ${textPrimary}`}>
                      {totalDurationMs > 0 ? `${(totalDurationMs / 1000).toFixed(1)}s` : '—'}
                    </div>
                    <div className="flex items-end gap-1.5 h-5">
                      {activityBars.map((pct, i) => (
                        <div
                          key={i}
                          className={`flex-1 rounded-[1px] transition-all ${
                            pct === 0
                              ? dark
                                ? 'bg-white/[0.07] h-1.5'
                                : 'bg-black/[0.08] h-1.5'
                              : i === activityBars.length - 1
                                ? 'bg-[#E2664B]'
                                : 'bg-[#5B78FA]'
                          }`}
                          style={pct > 0 ? { height: `${Math.max(25, pct)}%` } : undefined}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Tile 3: Signals + Direct Proof Actions */}
                <div className={`rounded-[2px] border p-5 flex flex-col justify-between min-h-[136px] ${cardBg}`}>
                  <div className={`flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] ${textMuted}`}>
                    <span>Checks &amp; Proof</span>
                    {result?.replayed_from_cache && (
                      <span className="text-[#E0A23A]">cached</span>
                    )}
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-2">
                    <div>
                      <div className={`font-display font-light text-[30px] tracking-[-0.03em] leading-none ${textPrimary}`}>
                        {result?.mutation_score && result.mutation_score.total_mutants > 0
                          ? `${Math.round(result.mutation_score.score * 100)}%`
                          : result?.deterministic_findings
                            ? `${result.deterministic_findings.length} ${
                                result.deterministic_findings.length === 1 ? 'flag' : 'flags'
                              }`
                            : '—'}
                      </div>
                      <div className={`text-[12px] mt-2 ${textSecondary}`}>
                        {result?.mutation_score && result.mutation_score.total_mutants > 0
                          ? `${result.mutation_score.killed}/${result.mutation_score.total_mutants} mutants caught`
                          : result?.adversary
                            ? `${result.adversary.tokens_used} tokens`
                            : 'Fresh tests + cheat scan'}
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
                            className={`inline-flex items-center gap-1.5 rounded-[2px] px-2.5 py-1.5 text-[11px] font-mono font-medium cursor-pointer disabled:opacity-50 ${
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
                            className={`inline-flex items-center gap-1 rounded-[2px] border px-2.5 py-1.5 text-[11px] font-mono ${innerBg} ${textPrimary} hover:border-[#3A4FD1]`}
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
              <section className={`rounded-[2px] border overflow-hidden flex-1 min-h-0 flex flex-col ${cardBg}`}>
                {/* Panel Tab Header */}
                <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${borderSubtle}`}>
                  <div className="flex items-center gap-1 font-mono text-[11.5px]">
                    {[
                      { id: 'evidence' as const, label: 'Why It Failed' },
                      {
                        id: 'findings' as const,
                        label: `Code Flags & Fix${
                          (result?.deterministic_findings?.length || 0) > 0
                            ? ` (${result?.deterministic_findings?.length})`
                            : ''
                        }`,
                      },
                      {
                        id: 'trace' as const,
                        label: `Steps${spans.length > 0 ? ` (${spans.length})` : ''}`,
                      },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setEvidenceTab(t.id)}
                        className={`px-3 py-1.5 rounded-[2px] transition-colors cursor-pointer ${
                          evidenceTab === t.id
                            ? activeItem
                            : `border border-transparent ${textSecondary} ${hoverItem}`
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

                {/* Empty / Idle State with Subtle Coordinate Grid */}
                {!result && !running && spans.length === 0 && (
                  <div
                    className={`p-10 sm:p-14 text-center space-y-6 ${
                      dark ? 'zetex-coord-grid-dark' : 'zetex-coord-grid-light'
                    }`}
                  >
                    <div className="space-y-2 max-w-[460px] mx-auto">
                      <h2 className={`font-display font-light text-[28px] tracking-[-0.025em] ${textPrimary}`}>
                        Pick a pull request to{' '}
                        <span className={dark ? 'zetex-gradient-text' : 'zetex-gradient-text-light'}>
                          put on trial.
                        </span>
                      </h2>
                      <p className={`text-[14px] ${textSecondary}`}>
                        Launch any pre-warmed scenario below, or paste a public Python GitHub PR
                        link in the bar above.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 max-w-[720px] mx-auto">
                      {presets.map((p) => {
                        const isClean = p.expected_verdict === 'PROVEN'
                        return (
                          <button
                            key={p.id}
                            onClick={() => selectPreset(p.id)}
                            className={`inline-flex items-center gap-2 rounded-[2px] border px-3.5 py-2 text-[12.5px] font-mono transition-colors cursor-pointer ${innerBg} ${textPrimary} hover:border-[#5B78FA]`}
                          >
                            <span
                              className={`h-2 w-2 rounded-[1px] ${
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

                {/* Live Streaming Log State */}
                {running && !result && (
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className={`flex items-center gap-2 text-[12px] font-mono ${textSecondary}`}>
                      <span className="h-2 w-2 bg-[#E0A23A] animate-pulse" />
                      <span>Phase: {phase}</span>
                    </div>
                    <div className={`rounded-[2px] border p-4 font-mono text-[12px] leading-[1.7] space-y-1 max-h-[360px] overflow-y-auto ${innerBg}`}>
                      {spans.length === 0 ? (
                        <div className={textMuted}>Initializing offline sandbox workspace...</div>
                      ) : (
                        spans.map((sp) => (
                          <div key={sp.span_id} className="flex items-center justify-between gap-3">
                            <span className={textPrimary}>
                              <span className={textMuted}>[{sp.duration_ms}ms]</span> {sp.name}
                            </span>
                            <span className={sp.status === 'error' ? 'text-[#E2664B]' : 'text-[#90AA8D]'}>
                              {sp.status}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Tab 1: Clean Structured Counterexample + Held-Out Test */}
                {result && evidenceTab === 'evidence' && (
                  <div className="p-4 flex-1 min-h-0 overflow-hidden flex flex-col">
                    {result.adversary ? (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
                        {/* Left: Structured Human-Readable Findings + Optional Raw Log Toggle */}
                        <div className={`rounded-[2px] border overflow-hidden flex flex-col min-h-[260px] ${innerBg}`}>
                          <div className={`px-3.5 py-2 border-b flex items-center justify-between text-[11px] font-mono shrink-0 ${borderSubtle} ${textMuted}`}>
                            <span className="flex items-center gap-1.5">
                              <Terminal className="w-3.5 h-3.5 text-[#E2664B]" />
                              {showRawOutput ? 'Raw Sandbox Log' : 'What Failed'}
                            </span>
                            <div className="flex items-center gap-2">
                              {parsedOutput.summary && !showRawOutput && (
                                <span className="hidden sm:inline text-[10px]">{parsedOutput.summary}</span>
                              )}
                              <button
                                onClick={() => setShowRawOutput((v) => !v)}
                                className={`px-2 py-0.5 rounded-[2px] border text-[10px] cursor-pointer transition-colors ${borderSubtle} hover:border-[#5B78FA] ${textSecondary}`}
                              >
                                {showRawOutput ? 'Clean View' : 'Raw Log'}
                              </button>
                            </div>
                          </div>

                          {showRawOutput ? (
                            <pre
                              className={`p-4 text-[12px] font-mono leading-[1.65] whitespace-pre-wrap overflow-y-auto flex-1 ${
                                result.adversary.broke_patch
                                  ? dark
                                    ? 'text-[#FFA099]'
                                    : 'text-[#991B1B]'
                                  : textPrimary
                              }`}
                            >
                              {result.adversary.stdout ||
                                result.adversary.stderr ||
                                'All blind adversary tests passed.'}
                            </pre>
                          ) : (
                            <div className="p-4 space-y-3 overflow-y-auto flex-1">
                              {/* Plain-English Summary */}
                              <div className={`text-[13px] leading-[1.55] ${textPrimary}`}>
                                {humanizeHeadline(result.headline)}
                              </div>

                              {/* Parsed Failing Inputs */}
                              {parsedOutput.failures.length > 0 ? (
                                <div className="space-y-2">
                                  <div className={`font-mono text-[10px] uppercase tracking-[0.1em] ${textMuted}`}>
                                    Inputs That Broke It ({parsedOutput.failures.length})
                                  </div>
                                  {parsedOutput.failures.map((f, idx) => {
                                    const nice = humanizeFailure(f.name, f.error)
                                    return (
                                      <div
                                        key={idx}
                                        className={`rounded-[2px] border p-3 space-y-1 font-mono text-[11.5px] ${
                                          dark
                                            ? 'border-[#C23B3B]/35 bg-[#140708]/70'
                                            : 'border-[#FECACA] bg-[#FEF2F2]'
                                        }`}
                                      >
                                        <div className={dark ? 'text-white font-medium break-all' : 'text-[#7F1D1D] font-medium break-all'}>
                                          {nice.title}
                                        </div>
                                        <div className={dark ? 'text-[#FFA099] text-[11px] font-sans' : 'text-[#B91C1C] text-[11px] font-sans'}>
                                          {nice.detail}
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              ) : (
                                <div
                                  className={`rounded-[2px] border p-3.5 font-mono text-[12px] ${
                                    result.adversary.broke_patch
                                      ? dark
                                        ? 'border-[#C23B3B]/35 bg-[#140708]/70 text-[#FFA099]'
                                        : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                                      : dark
                                        ? 'border-[#6E8A6A]/35 bg-[#0C140D] text-[#90AA8D]'
                                        : 'border-[#BBF7D0] bg-[#F0F7F0] text-[#2E6B3E]'
                                  }`}
                                >
                                  {result.adversary.broke_patch
                                    ? result.adversary.rationale || 'Blind adversary broke the patch.'
                                    : 'All blind adversary tests passed with zero counterexamples.'}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Right: Test Zetex Wrote with Copy Button */}
                        <div className={`rounded-[2px] border overflow-hidden flex flex-col min-h-[260px] ${innerBg}`}>
                          <div className={`px-3.5 py-2 border-b flex items-center justify-between text-[11px] font-mono shrink-0 ${borderSubtle} ${textMuted}`}>
                            <span>Test Zetex Wrote</span>
                            <div className="flex items-center gap-2.5">
                              <span>{result.adversary.tokens_used} tok</span>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(result.adversary?.test_code || '').catch(() => {})
                                  setCopiedTest(true)
                                  setTimeout(() => setCopiedTest(false), 1600)
                                }}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border text-[10px] cursor-pointer ${borderSubtle} hover:border-[#5B78FA] ${textSecondary}`}
                              >
                                {copiedTest ? <Check className="w-3 h-3 text-[#6E8A6A]" /> : <Copy className="w-3 h-3" />}
                                {copiedTest ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                          </div>
                          <pre className={`p-4 text-[12px] font-mono leading-[1.65] whitespace-pre-wrap overflow-y-auto flex-1 ${textPrimary}`}>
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
                  <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
                    {result.deterministic_findings && result.deterministic_findings.length > 0 ? (
                      <div className={`rounded-[2px] border divide-y ${innerBg} ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
                        {result.deterministic_findings.map((f, i) => (
                          <div key={i} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`px-2 py-0.5 rounded-[2px] border text-[10px] capitalize font-sans ${
                                  f.severity === 'hard_fail'
                                    ? 'border-[#C23B3B]/45 bg-[#C23B3B]/15 text-[#FFA099]'
                                    : 'border-[#E0A23A]/45 bg-[#E0A23A]/15 text-[#E0A23A]'
                                }`}
                              >
                                {humanizeRule(f.rule_id)}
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
                      <div className={`rounded-[2px] border p-4 text-[13px] ${innerBg} ${textSecondary}`}>
                        No test-gaming shortcuts spotted in the code.
                      </div>
                    )}

                    {result.retry_result && (
                      <div className={`rounded-[2px] border overflow-hidden ${innerBg}`}>
                        <div className={`px-4 py-2.5 border-b flex items-center justify-between text-[11.5px] font-mono ${borderSubtle}`}>
                          <span className={result.retry_result.fixed ? 'text-[#90AA8D]' : 'text-[#E0A23A]'}>
                            Auto-Fix ({result.retry_result.target_file}) ·{' '}
                            {result.retry_result.fixed ? 'VERIFIED FIXED' : 'STILL FAILING'}
                          </span>
                          <span className={textMuted}>exit={result.retry_result.exit_code}</span>
                        </div>
                        <div className="p-4 space-y-3">
                          <p className={`text-[13px] ${textSecondary}`}>{result.retry_result.summary}</p>
                          <pre className={`rounded-[2px] border p-3.5 text-[12px] font-mono overflow-x-auto max-h-[300px] ${cardBg} ${textPrimary}`}>
                            {result.retry_result.revised_code}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 3: OpenTelemetry Trace Waterfall */}
                {evidenceTab === 'trace' && (
                  <div className="p-4 sm:p-5 flex-1 overflow-y-auto">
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
