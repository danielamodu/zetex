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
  if (status === 'error') return '#C23B3B'
  if (name.startsWith('guardrail.')) return '#E0A23A'
  if (name.startsWith('llm.')) return '#5B78FA'
  if (name.startsWith('mcp.')) return '#6E8A6A'
  if (name.startsWith('analyzer.')) return '#4C93C9'
  return '#71717A'
}

export function TraceWaterfall({
  spans,
  dark = true,
}: {
  spans: OTelSpan[]
  dark?: boolean
}) {
  if (spans.length === 0) return null

  const minStart = Math.min(...spans.map((s) => s.start_ms))
  const maxEnd = Math.max(...spans.map((s) => s.start_ms + Math.max(s.duration_ms, 1)))
  const totalWindow = Math.max(1, maxEnd - minStart)

  const border = dark ? 'border-[#1F1F23]' : 'border-[#E4E4E7]'
  const surface = dark ? 'bg-[#09090B]' : 'bg-[#F6F6F7]'
  const rowBg = dark ? 'bg-black' : 'bg-white'
  const textPrimary = dark ? 'text-[#F4F4F5]' : 'text-[#09090B]'
  const textMuted = dark ? 'text-[#71717A]' : 'text-[#52525B]'

  return (
    <section className={`border rounded-[2px] overflow-hidden ${border} ${surface}`}>
      <div className={`px-4 sm:px-5 py-3.5 border-b ${border} flex flex-wrap items-center justify-between gap-2`}>
        <div className={`flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.1em] ${textMuted}`}>
          <Activity className="w-3.5 h-3.5 text-[#5B78FA]" />
          Trace Waterfall · {spans.length} spans · {totalWindow} ms
        </div>
        <div className={`flex flex-wrap items-center gap-3 text-[11px] font-mono ${textMuted}`}>
          {[
            { label: 'LLM', color: '#5B78FA' },
            { label: 'Sandbox', color: '#6E8A6A' },
            { label: 'Analyzer', color: '#4C93C9' },
            { label: 'Guard', color: '#E0A23A' },
          ].map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5" style={{ backgroundColor: item.color }} />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      <div className={`divide-y ${dark ? 'divide-[#1F1F23]' : 'divide-[#E4E4E7]'}`}>
        {spans.map((sp) => {
          const leftPct = ((sp.start_ms - minStart) / totalWindow) * 100
          const widthPct = Math.max(1.8, (Math.max(sp.duration_ms, 1) / totalWindow) * 100)
          const model = sp.attributes['gen_ai.request.model']
          const exitCode = sp.attributes['zetex.sandbox.exit_code']
          const inTok = sp.attributes['gen_ai.usage.input_tokens']
          const outTok = sp.attributes['gen_ai.usage.output_tokens']
          const color = spanColor(sp.name, sp.status)

          return (
            <div key={sp.span_id} className={`${rowBg} px-4 sm:px-5 py-3`}>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center text-[12px] font-mono">
                <div className="md:col-span-4 flex items-center gap-2.5 min-w-0">
                  <span className="h-1.5 w-1.5 shrink-0" style={{ backgroundColor: color }} />
                  <span className={`${textPrimary} truncate`}>{sp.name}</span>
                </div>
                <div className="md:col-span-4">
                  <div
                    className={`h-1.5 w-full rounded-[1px] overflow-hidden ${
                      dark ? 'bg-[#18181B]' : 'bg-[#E4E4E7]'
                    }`}
                  >
                    <div
                      className="h-full rounded-[1px]"
                      style={{
                        backgroundColor: color,
                        marginLeft: `${Math.min(96, leftPct)}%`,
                        width: `${Math.min(100 - leftPct, widthPct)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className={`md:col-span-4 md:text-right text-[11px] ${textMuted} whitespace-nowrap overflow-x-auto`}>
                  {sp.duration_ms} ms
                  {model ? ` · ${String(model).split('/').pop()}` : ''}
                  {inTok !== undefined && outTok !== undefined
                    ? ` · ${Number(inTok) + Number(outTok)} tok`
                    : ''}
                  {exitCode !== undefined ? ` · exit=${String(exitCode)}` : ''}
                </div>
              </div>
              {sp.events.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {sp.events.map((ev, i) => (
                    <span
                      key={i}
                      className="text-[10px] font-mono px-2 py-0.5 rounded-[2px] border border-[#E0A23A]/40 bg-[#E0A23A]/10 text-[#E0A23A]"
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
