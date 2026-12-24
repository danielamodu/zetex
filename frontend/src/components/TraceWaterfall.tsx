import { Activity } from 'lucide-react'

export interface OTelSpan {
  span_id: string
  parent_span_id: string | null
  name: string
  status: string
  start_ms: number
  duration_ms: number
  attributes: Record<string, unknown>
  events: Array<{ name: string; attributes: Record<string, unknown> }>
}

function spanColor(name: string, status: string): string {
  if (status === 'error') return 'bg-red-500'
  if (name.startsWith('guardrail.')) return 'bg-amber-400'
  if (name.startsWith('llm.')) return 'bg-sky-400'
  if (name.startsWith('mcp.')) return 'bg-emerald-400'
  if (name.startsWith('analyzer.')) return 'bg-cyan-400'
  return 'bg-zinc-300'
}

export function TraceWaterfall({ spans }: { spans: OTelSpan[] }) {
  if (spans.length === 0) return null

  const minStart = Math.min(...spans.map((s) => s.start_ms))
  const maxEnd = Math.max(...spans.map((s) => s.start_ms + Math.max(s.duration_ms, 1)))
  const totalWindow = Math.max(1, maxEnd - minStart)

  return (
    <section className="border border-zinc-800 bg-zinc-900/40 rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-zinc-400">
          <Activity className="w-4 h-4 text-sky-400" />
          OpenTelemetry Trace Waterfall ({spans.length} spans · {totalWindow} ms total)
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-400" /> LLM
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" /> MCP Sandbox
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-cyan-400" /> Analyzer
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" /> Guardrail
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {spans.map((sp) => {
          const leftPct = ((sp.start_ms - minStart) / totalWindow) * 100
          const widthPct = Math.max(1.5, (Math.max(sp.duration_ms, 1) / totalWindow) * 100)
          const model = sp.attributes['gen_ai.request.model']
          const exitCode = sp.attributes['zetex.sandbox.exit_code']
          const inTok = sp.attributes['gen_ai.usage.input_tokens']
          const outTok = sp.attributes['gen_ai.usage.output_tokens']

          return (
            <div
              key={sp.span_id}
              className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2.5"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs font-mono">
                <div className="md:col-span-4 flex items-center gap-2 min-w-0">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${spanColor(sp.name, sp.status)}`} />
                  <span className="text-zinc-100 truncate">{sp.name}</span>
                </div>
                <div className="md:col-span-4">
                  <div className="h-2 w-full rounded bg-zinc-900 overflow-hidden relative">
                    <div
                      className={`h-full rounded ${spanColor(sp.name, sp.status)}`}
                      style={{
                        marginLeft: `${Math.min(96, leftPct)}%`,
                        width: `${Math.min(100 - leftPct, widthPct)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="md:col-span-4 text-right text-[11px] text-zinc-400 whitespace-nowrap">
                  {sp.duration_ms} ms
                  {model ? ` · ${String(model).split('/').pop()}` : ''}
                  {inTok !== undefined && outTok !== undefined
                    ? ` · ${Number(inTok) + Number(outTok)} tok`
                    : ''}
                  {exitCode !== undefined ? ` · exit=${String(exitCode)}` : ''}
                </div>
              </div>
              {sp.events.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {sp.events.map((ev, i) => (
                    <span
                      key={i}
                      className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20"
                    >
                      event: {ev.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
