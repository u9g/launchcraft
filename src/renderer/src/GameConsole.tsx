import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown, ChartGantt, Check, ChevronRight, CircleX, Copy, FileText,
  Maximize2, Minimize2, Search, Terminal, TriangleAlert, X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { clusters, colors, parseSession, type Lane, type LogEvent } from './timeline'

const views = [['Logs', Terminal], ['Timeline', ChartGantt], ['Raw', FileText]] as const
const levelColor = { info: 'text-[#96b6d8]', warn: 'text-[#ffc681]', error: 'text-destructive' }

function elapsed(seconds: number) {
  return seconds < 60 ? seconds + 's' : Math.floor(seconds / 60) + 'm ' + seconds % 60 + 's'
}

function EventRows({ events }: { events: LogEvent[] }) {
  const max = events.reduce((n, e) => Math.max(n, e.retry ?? 0), 1)
  return events.map((event) => (
    <details key={event.id} onToggle={({ currentTarget }) => {
      if (currentTarget.open) currentTarget.scrollIntoView({ block: 'nearest' })
    }} className={cn('group font-mono',
      event.level === 'warn' && 'bg-amber-400/5 text-[#ffcf95]',
      event.level === 'error' && 'bg-destructive/10 text-destructive'
    )}>
      <summary className="flex h-6 cursor-pointer items-center gap-3 px-4 hover:bg-white/5">
        <time className="w-[8ch] shrink-0 text-[#91a4b9]">{event.time || '—'}</time>
        <span className={cn('w-9 shrink-0 text-[11px] font-semibold uppercase', levelColor[event.level])}>
          {event.level}
        </span>
        <span className="truncate">{event.http ? event.message + ' · HTTP ' + event.http : event.message}</span>
        {event.retry !== undefined && (
          <span className="ml-auto flex shrink-0 items-center gap-2 min-[850px]:w-1/3" title="Retry delay">
            <span className="hidden flex-1 min-[850px]:block">
              <span className="block h-1.5 rounded-full bg-current" style={{ width: (100 * event.retry / max) + '%' }} />
            </span>
            {event.retry.toLocaleString()} ms
          </span>
        )}
        <ChevronRight className={cn('ml-auto size-3 shrink-0 text-muted-foreground group-open:rotate-90',
          event.lines.length === 1 && 'opacity-0 group-open:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100'
        )} />
      </summary>
      <pre className="bg-black/15 px-4 py-2 leading-relaxed wrap-anywhere whitespace-pre-wrap text-foreground">{event.lines.join('\n')}</pre>
    </details>
  ))
}

// A new view or filter remounts this pane. While reading older output, keep the scroll position.
function Output({ events, raw, followLatest = true }: {
  events: LogEvent[]
  raw?: string[]
  followLatest?: boolean
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState(followLatest)
  useLayoutEffect(() => {
    const el = scroll.current
    if (el && follow) el.scrollTop = el.scrollHeight
  }, [events, raw, follow])

  useLayoutEffect(() => {
    const el = scroll.current
    if (!el || !follow) return
    const observer = new ResizeObserver(() => { el.scrollTop = el.scrollHeight })
    observer.observe(el)
    return () => observer.disconnect()
  }, [follow])

  return (
    <div className="relative min-h-0 flex-1 py-2.5">
      <div ref={scroll} className="h-full overflow-auto overscroll-contain"
        onScroll={({ currentTarget: el }) => {
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 12)
        }}>
        {raw ? <pre className="px-4 leading-relaxed wrap-anywhere whitespace-pre-wrap">{raw.join('\n')}</pre> :
          <EventRows events={events} />}
      </div>
      {!follow && followLatest && (
        <Button size="xs" variant="secondary" className="absolute right-4 bottom-3 shadow-md" onClick={() => setFollow(true)}>
          <ArrowDown /> Latest
        </Button>
      )}
    </div>
  )
}

function Timeline({ events, duration }: ReturnType<typeof parseSession>) {
  const [selection, select] = useState<Lane | number | null>(null)
  const lanes = useMemo(() => (Object.keys(colors) as Lane[]).map((lane) => {
    const items = events.filter(e => e.lane === lane)
    return { lane, items, groups: clusters(items) }
  }).filter(row => row.items.length), [events])
  const last = events.at(-1)
  const row = lanes.find(r => r.lane === selection || (typeof selection === 'number' && events[selection]?.lane === r.lane))
  const group = row?.groups.find(g => g.some(e => e.id === selection))
  const shown = group ?? row?.items ?? events
  const first = shown[0]
  const startTime = shown.find(e => e.time)?.time
  const endTime = shown.at(-1)?.time
  const position = (event: LogEvent) => 100 * event.offset / (duration || 1)

  return (
    <>
      <div className="shrink-0 px-4 py-2">
        <div className="ml-22 flex justify-between text-[10px] tabular-nums text-muted-foreground">
          {duration ? Array.from({ length: Math.min(5, duration + 1) }, (_, i) =>
            <span key={i}>{elapsed(Math.round(duration * i / Math.min(4, duration)))}</span>
          ) : <span>{last?.time || 'No timestamps yet'}</span>}
        </div>
        {lanes.map(({ lane, groups }) => (
          <div key={lane} className="flex h-5 items-center">
            <button className={'w-22 text-left hover:underline ' + (row?.lane === lane ? 'text-primary' : '')}
              aria-pressed={row?.lane === lane} onClick={() => select(lane)}>{lane}</button>
            <div className="relative mx-1 h-2 flex-1 rounded bg-secondary">
              {groups.map(g => {
                const a = g[0]
                const b = g[g.length - 1]
                const color = a.level === 'error' ? '#ff9694' : a.level === 'warn' ? '#ffc681' : colors[lane]
                const title = lane + ' · ' + a.time + ' · ' + a.message + ' (' + g.length + ')'
                return (
                  <button key={a.id} title={title} aria-label={title} aria-pressed={group === g}
                    onClick={() => select(a.id)}
                    className="absolute -top-1.5 h-5 min-w-2 rounded hover:bg-white/15 focus-visible:z-30 aria-pressed:ring-1 aria-pressed:ring-primary"
                    style={{ left: 'calc(' + position(a) + '% - 4px)', width: 'calc(' + (position(b) - position(a)) + '% + 8px)', zIndex: a.level !== 'info' ? 2 : 1 }}>
                    {lane === 'Signaling' || a.level !== 'info' ? g.map(e => (
                      <span key={e.id} className="absolute top-1 h-3 w-1 rounded" style={{
                        background: color, left: 'calc(2px + (100% - 8px) * ' + ((e.offset - a.offset) / (b.offset - a.offset || 1)) + ')'
                      }} />
                    )) : <span className="block h-1.5 rounded" style={{ background: color }} />}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="flex h-8 shrink-0 items-center gap-3 border-y bg-card px-4">
        <strong className="shrink-0 font-medium">{row?.lane ?? 'All events'}</strong>
        {group && <span className={cn('truncate', levelColor[first.level])}>
          {first.http && first.lane === 'Signaling' ? 'Handshake failures · HTTP ' + first.http : first.message}
        </span>}
        <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
          {shown.length} {shown.length === 1 ? 'event' : 'events'}
          {startTime && <span className="ml-3 max-[800px]:hidden">{startTime}{endTime !== startTime && ' – ' + endTime}</span>}
        </span>
        {row && <button className="shrink-0 text-primary" onClick={() => select(null)}>Show all</button>}
      </div>
      <Output key={selection} events={shown} followLatest={!group} />
    </>
  )
}

const filters = [
  { level: 'warn', label: 'Warning', icon: TriangleAlert },
  { level: 'error', label: 'Error', icon: CircleX }
] as const

function Logs({ events }: { events: LogEvent[] }) {
  const [query, setQuery] = useState('')
  const [level, setLevel] = useState<LogEvent['level'] | null>(null)
  const needle = query.trim().toLowerCase()
  const matches = needle ? events.filter(e => e.lines.some(line => line.toLowerCase().includes(needle))) : events
  const shown = level ? matches.filter(e => e.level === level) : matches

  return (
    <>
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/70 bg-sidebar pr-2 pl-4">
        <label className="flex min-w-0 flex-1 items-center gap-2 text-muted-foreground focus-within:text-primary">
          <Search className="size-3.5 shrink-0" />
          <input aria-label="Filter logs" placeholder="Filter logs…" className="h-9 min-w-0 flex-1 text-foreground outline-none placeholder:text-muted-foreground"
            value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') setQuery('') }} />
        </label>
        {query && (
          <button className="flex items-center gap-2 text-muted-foreground hover:text-foreground" aria-label="Clear search" onClick={() => setQuery('')}>
            {shown.length} <X className="size-3.5" />
          </button>
        )}
        {filters.map(({ level: value, label, icon: Icon }) => {
          const count = matches.filter(e => e.level === value).length
          return (
            <button key={value} aria-pressed={level === value}
              className={cn('flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 tabular-nums hover:bg-muted aria-pressed:bg-secondary',
                count || level === value ? levelColor[value] : 'text-muted-foreground')}
              onClick={() => setLevel(level === value ? null : value)}>
              <Icon className="size-3.5" /> {count} <span className="max-[800px]:sr-only">{label}{count !== 1 && 's'}</span>
            </button>
          )
        })}
      </div>
      {shown.length ? <Output key={level + "/" + needle} events={shown} /> : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-muted-foreground">
          No matching logs
          <button className="text-primary hover:underline" onClick={() => { setLevel(null); setQuery('') }}>Clear filters</button>
        </div>
      )}
    </>
  )
}

export function GameConsole({ log, status }: { log: string[]; status: string }) {
  const [view, setView] = useState<(typeof views)[number][0]>('Logs')
  const [expanded, setExpanded] = useState(false)
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed' | null>(null)
  const session = useMemo(() => parseSession(log), [log])
  const { events } = session
  const exit = events.at(-1)?.message.match(/^Process exited with code (.+)$/)?.[1]
  const expandLabel = expanded ? 'Restore console' : 'Expand console'

  useEffect(() => {
    if (!copyStatus) return
    const timer = setTimeout(() => setCopyStatus(null), 1500)
    return () => clearTimeout(timer)
  }, [copyStatus])

  async function copyLog() {
    try {
      await navigator.clipboard.writeText(log.join('\n'))
      setCopyStatus('copied')
    } catch {
      setCopyStatus('failed')
    }
  }

  return (
    <section aria-label="Game console" data-expanded={expanded}
      className="flex min-h-72 flex-1 flex-col overflow-hidden rounded-xl border bg-[#161f2a] text-xs">
      <header className="flex h-11 shrink-0 items-center gap-1 border-b bg-card pr-2 pl-4 text-muted-foreground">
        <div className="mr-auto flex h-full items-stretch gap-5 max-[700px]:gap-2">
          {views.map(([name, Icon]) => (
            <button key={name} aria-pressed={view === name} onClick={() => setView(name)}
              className="flex items-center gap-1.5 border-b-2 border-transparent pt-0.5 text-[13px] font-medium hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary">
              <Icon className="size-4 max-[800px]:hidden" /> {name}
              {name === 'Logs' && events.length > 0 && (
                <span className="rounded-md bg-white/8 px-1.5 text-[11px] tabular-nums">{events.length}</span>
              )}
            </button>
          ))}
        </div>
        <span className="mr-1 flex items-center gap-2 border-r pr-3 whitespace-nowrap">
          <span className={cn('size-1.5 rounded-full bg-current', exit ? exit !== '0' && 'text-destructive' : status !== 'Idle' && 'text-primary')} />
          <span className="max-[700px]:sr-only">{exit ? 'Exited · ' + exit : status}</span>
        </span>
        <Button size="icon-sm" variant="ghost" title="Copy full log" aria-label="Copy full log" disabled={!log.length}
          onClick={copyLog}>
          {copyStatus === 'failed' ? <CircleX className="text-destructive" /> :
            copyStatus === 'copied' ? <Check className="text-primary" /> : <Copy className="size-3.5" />}
        </Button>
        <Button size="icon-sm" variant="ghost" title={expandLabel} aria-label={expandLabel} onClick={() => setExpanded(!expanded)}>
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </Button>
      </header>
      {view === 'Raw' && log.length ? <Output events={events} raw={log} /> :
        !events.length ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
            <Terminal className="size-6" />
            {status === 'Idle' ? 'Launch this instance to see game output.' : 'Waiting for game output…'}
          </div>
        ) : view === 'Timeline' ? <Timeline {...session} /> : <Logs events={events} />}
    </section>
  )
}
