import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Terminal } from 'lucide-react'
import { clusters, colors, parseSession, type Lane, type LogEvent } from './timeline'

function elapsed(seconds: number) {
  return seconds < 60 ? seconds + 's' : Math.floor(seconds / 60) + 'm ' + seconds % 60 + 's'
}

function EventRows({ events }: { events: LogEvent[] }) {
  const max = events.reduce((n, e) => Math.max(n, e.retry ?? 0), 1)
  return events.map((event) => (
    <details key={event.id} className="group">
      <summary className="flex h-8 cursor-pointer items-center gap-2 px-3 hover:bg-card">
        <ChevronRight className="size-3 shrink-0 text-muted-foreground group-open:rotate-90" />
        <time className="shrink-0 font-mono text-muted-foreground">{event.time || '—'}</time>
        <span className={event.warning ? 'truncate text-[#ffc681]' : 'truncate'}>
          {event.http ? 'HTTP ' + event.http : event.message}
        </span>
        {event.retry !== undefined && (
          <div className="ml-auto flex w-1/2 shrink-0 items-center gap-2 text-muted-foreground">
            Retry delay
            <div className="flex-1">
              <div className="h-1.5 rounded-full bg-current" style={{
                width: (100 * event.retry / max) + '%', color: event.warning ? '#ffc681' : colors.Signaling
              }} />
            </div>
            <span className="w-17 text-right text-foreground tabular-nums">{event.retry.toLocaleString()} ms</span>
          </div>
        )}
      </summary>
      <pre className="bg-background/50 px-4 py-2 leading-relaxed wrap-anywhere whitespace-pre-wrap">{event.lines.join('\n')}</pre>
    </details>
  ))
}

export function GameConsole({ log, status }: { log: string[]; status: string }) {
  const [raw, setRaw] = useState(false)
  const [selection, select] = useState<Lane | number | null>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const { events, duration } = useMemo(() => parseSession(log), [log])
  const lanes = useMemo(() => (Object.keys(colors) as Lane[]).map((lane) => {
    const items = events.filter(e => e.lane === lane)
    return { lane, items, groups: clusters(items) }
  }).filter(row => row.items.length), [events])
  const last = events.at(-1)
  const exit = last?.message.match(/^Process exited with code (.+)$/)?.[1]
  const active = selection ?? (exit ? events.findLast(e => e.warning)?.id : undefined)
  const row = lanes.find(r => r.lane === active || (typeof active === 'number' && events[active]?.lane === r.lane))
  const group = row?.groups.find(g => g.some(e => e.id === active))
  const shown = group ?? row?.items ?? events
  const first = shown[0]
  const end = shown.at(-1)
  const position = (event: LogEvent) => 100 * event.offset / (duration || 1)

  useEffect(() => {
    follow.current = true
    if (scroll.current) scroll.current.scrollTop = 0
  }, [raw, active])
  useEffect(() => {
    const el = scroll.current
    if (el && follow.current && (raw || !group)) el.scrollTop = el.scrollHeight
  }, [log, raw, active, group])

  return (
    <section className="flex min-h-72 flex-1 flex-col overflow-hidden rounded-xl border bg-sidebar text-xs">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b bg-card px-4">
        <Terminal className="size-4 text-primary" />
        <h2 className="mr-auto text-sm font-medium">Game console</h2>
        <button aria-pressed={!raw} className={!raw ? 'text-primary' : 'text-muted-foreground'} onClick={() => setRaw(false)}>Session timeline</button>
        <button aria-pressed={raw} className={raw ? 'text-primary' : 'text-muted-foreground'} onClick={() => setRaw(true)}>Raw</button>
        <span className="border-l pl-3 text-muted-foreground">{exit ? 'Exited · ' + exit : status}</span>
      </header>
      {!raw && first && (
        <>
          <div className="shrink-0 px-4 py-2">
            <div className="ml-22 flex justify-between text-[10px] tabular-nums text-muted-foreground">
              {duration ? Array.from({ length: Math.min(5, duration + 1) }, (_, i) =>
                <span key={i}>{elapsed(Math.round(duration * i / Math.min(4, duration)))}</span>
              ) : <span>{last?.time || 'No timestamps yet'}</span>}
            </div>
            {lanes.map(({ lane, groups }) => (
              <div key={lane} className="flex h-6 items-center">
                <button className={'w-22 text-left hover:underline ' + (row?.lane === lane ? 'text-primary' : '')}
                  onClick={() => select(lane)}>{lane}</button>
                <div className="relative mx-1 h-2 flex-1 rounded bg-card">
                  {groups.map(g => {
                    const a = g[0]
                    const b = g[g.length - 1]
                    const color = a.warning ? '#ffc681' : colors[lane]
                    const title = lane + ' · ' + a.time + ' · ' + a.message + ' (' + g.length + ')'
                    return (
                      <button key={a.id} title={title} aria-label={title} aria-pressed={group === g}
                        onClick={() => select(a.id)}
                        className="absolute -top-1.5 h-5 min-w-2 rounded hover:bg-white/15 focus-visible:z-30 aria-pressed:ring-1 aria-pressed:ring-primary"
                        style={{ left: 'calc(' + position(a) + '% - 4px)', width: 'calc(' + (position(b) - position(a)) + '% + 8px)', zIndex: a.warning ? 2 : 1 }}>
                        {lane === 'Signaling' || a.warning ? g.map(e => (
                          <span key={e.id} className="absolute top-1 h-3 w-1 rounded" style={{
                            background: color, left: 'calc(2px + (100% - 8px) * ' + ((e.offset - a.offset) / (b.offset - a.offset || 1)) + ')'
                          }} />
                        )) : <span className="block h-2 rounded" style={{ background: color }} />}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="flex h-8 shrink-0 items-center gap-3 border-y bg-primary/10 px-4">
            <strong className="shrink-0 font-medium">{row?.lane ?? 'All events'}</strong>
            {group && <span className={first.warning ? 'truncate text-[#ffc681]' : 'truncate'}>
              {first.http && first.lane === 'Signaling' ? 'Handshake failures · HTTP ' + first.http : first.message}
            </span>}
            <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
              {shown.length} {shown.length === 1 ? 'event' : 'events'}　{first.time}{end?.time !== first.time && ' – ' + end?.time}
            </span>
            {row && <button className="shrink-0 text-primary" onClick={() => select(-1)}>Show all</button>}
          </div>
        </>
      )}
      <div ref={scroll} className="min-h-0 flex-1 overflow-auto overscroll-contain"
        onScroll={({currentTarget: el}) => {
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 20
        }}>
        {!log.length ? <p className="p-4 text-muted-foreground">Waiting for game output…</p> :
          raw ? <pre className="p-4 leading-relaxed wrap-anywhere whitespace-pre-wrap">{log.join('\n')}</pre> :
          <EventRows events={shown} />}
      </div>
    </section>
  )
}
