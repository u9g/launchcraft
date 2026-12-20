export const colors = {
  Startup: '#89dfbb',
  Graphics: '#89abdc',
  Resources: '#b6a3eb',
  Signaling: '#89dfbb',
  Game: '#9eb4cd'
}

export type Lane = keyof typeof colors
export type LogEvent = {
  id: number
  lane: Lane
  time: string
  offset: number
  message: string
  level: 'info' | 'warn' | 'error'
  lines: string[]
  retry?: number
  http?: string
}

function levelFor(level: string | undefined, line: string): LogEvent['level'] {
  if (level === 'ERROR' || level === 'FATAL' || /^(Error:|\[mvk-error\]|Process exited with code (?!0$))/.test(line)) {
    return 'error'
  }
  if (level?.startsWith('WARN') || /^(WARNING:|\[mvk-warn\])/.test(line)) return 'warn'
  return 'info'
}

function classify(thread: string, message: string): Lane {
  if (thread === 'Signaling' || /^Signaling /i.test(message)) return 'Signaling'
  if (/ResourceManager|textures\/atlas|unifont|resource pack/i.test(message)) return 'Resources'
  if (/Vulkan|MoltenVK|FeatureSet|graphics|LWJGL|\bSDL\b|\[mvk-|\[Indigo\]|\[TRender\]|sodium/i.test(message)) return 'Graphics'
  if (thread === 'main' || thread.startsWith('Datafixer') || message.startsWith('> ')) return 'Startup'
  return 'Game'
}

export function parseSession(log: string[]) {
  const events: LogEvent[] = []
  let start: number | undefined
  let clock = 0
  let time = ''
  let lastSignal: LogEvent | undefined
  for (const chunk of log) {
    for (const line of chunk.split(/\r?\n/)) {
      if (!line.trim()) continue
      const header = /^\[(\d\d):(\d\d):(\d\d)\] \[(.+?)\/(\w+)\]:\s*(.*)/.exec(line)
      const prev = events.at(-1)
      if (!header && prev && (/^\s|^(Caused by:|Suppressed:|[\w.$]+(?:Exception|Error)\b)/.test(line) ||
          (line.startsWith('WARNING:') && prev.message.startsWith('WARNING:')))) {
        prev.lines.push(line)
        prev.http = /HTTP response status code (\d+)/.exec(line)?.[1] ?? prev.http
        if (/sodium/i.test(line) && prev.message.startsWith('WARNING:')) prev.lane = 'Graphics'
        continue
      }
      if (header) {
        const seconds = +header[1] * 3600 + +header[2] * 60 + +header[3]
        let next = Math.floor(clock / 86400) * 86400 + seconds
        if (next < clock - 43200) next += 86400
        clock = Math.max(clock, next)
        start ??= clock
        time = line.slice(1, 9)
      }
      const message = header?.[6] ?? line
      const lane = classify(header?.[4] ?? '', message)
      const offset = clock - (start ?? clock)
      const retry = /^Signaling reconnecting in (\d+) ms/.exec(message)
      // Other threads may log between a failure and its retry.
      if (retry && lastSignal && /connection failed|disconnected/i.test(lastSignal.message) &&
          lastSignal.retry === undefined && offset - lastSignal.offset <= 2) {
        lastSignal.retry = +retry[1]
        lastSignal.lines.push(line)
        continue
      }
      const event: LogEvent = {
        id: events.length, lane, offset, time, message, lines: [line],
        level: levelFor(header?.[5], line)
      }
      events.push(event)
      if (lane === 'Signaling') lastSignal = event
    }
  }
  return { events, duration: events.at(-1)?.offset ?? 0 }
}

// Correlate nearby occurrences within a lane, even across unrelated output.
export function clusters(events: LogEvent[]) {
  const groups: LogEvent[][] = []
  for (const event of events) {
    const group = groups.at(-1)
    const prev = group?.at(-1)
    if (group && prev && event.level === prev.level && event.offset - prev.offset <= 10 &&
        (event.level === 'info' || (event.message === prev.message && event.http === prev.http))) {
      group.push(event)
    } else groups.push([event])
  }
  return groups
}
