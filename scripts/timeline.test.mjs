import assert from 'node:assert/strict'
import test from 'node:test'
import { clusters, parseSession } from '../src/renderer/src/timeline.ts'

test('associates retries across threads and clusters repeated handshake failures', () => {
  const log = ['[12:36:55] [main/INFO]: Loading Minecraft']
  for (const [second, delay] of [[46, 1187], [47, 3757], [51, 6742], [58, 15172]]) {
    const stamp = '[12:37:' + second + '] '
    log.push(
      stamp + '[Signaling/WARN]: Signaling connection failed',
      'java.util.concurrent.CompletionException: java.net.http.WebSocketHandshakeException',
      '\tat java.base/example',
      'Caused by: CheckFailedException: Unexpected HTTP response status code 429',
      stamp + '[Render thread/INFO]: Sound engine started',
      stamp + '[Signaling/INFO]: Signaling reconnecting in ' + delay + ' ms'
    )
  }
  log.push('[12:38:13] [Render thread/INFO]: Stopping!', 'Process exited with code 0')
  const { events, duration } = parseSession(log)
  assert.equal(duration, 78)
  const groups = clusters(events.filter(e => e.lane === 'Signaling'))
  assert.equal(groups.length, 1)
  assert.deepEqual(groups[0].map(e => e.retry), [1187, 3757, 6742, 15172])
  assert.ok(groups[0].every(e => e.http === '429' && e.level === 'warn' && e.lines.length === 5))
  assert.equal(events.at(-1).level, 'info')
})

test('preserves mod lists and native warnings across midnight', () => {
  const { events, duration } = parseSession([
    '[23:59:59] [main/INFO]: Loading 57 mods:\n\t- entityculling\n\n   |-- transition',
    '[mvk-warn] Metal warning', '[mvk-warn] Metal warning',
    '[00:00:02] [Render thread/INFO]: Created: minecraft:textures/atlas/items.png-atlas'
  ])
  assert.equal(duration, 3)
  assert.equal(events[0].lines.length, 3)
  assert.deepEqual(events.map(e => e.lane), ['Startup', 'Graphics', 'Graphics', 'Resources'])
  assert.equal(clusters(events)[1].length, 2)
})

test('separates distinct causes and long gaps', () => {
  const { events } = parseSession(['01', '02', '25'].flatMap(second => [
    '[12:00:' + second + '] [Signaling/WARN]: Signaling connection failed',
    'Caused by: Unexpected HTTP response status code ' + (second === '01' ? 429 : 503)
  ]))
  assert.equal(clusters(events).length, 3)
})

test('distinguishes errors from warnings in the same lane and detects nonzero exits', () => {
  const { events } = parseSession([
    '[09:02:58] [main/INFO]: Loading',
    '[09:02:59] [main/WARN]: Missing resource',
    '[09:02:59] [main/ERROR]: Missing resource',
    '[09:03:00] [main/FATAL]: Could not start',
    'Error: launcher failed',
    'Process exited with code 1'
  ])
  assert.deepEqual(events.map(e => e.level), ['info', 'warn', 'error', 'error', 'error', 'error'])
  assert.equal(clusters(events.slice(1, 3)).length, 2)
})
