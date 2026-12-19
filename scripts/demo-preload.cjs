// The demo window has no production IPC handlers or access to launcher accounts.
const { contextBridge } = require('electron')
const instances = [{ id: 'creative', name: 'Creative', version: '1.20.6', mods: [], running: false }]
const listeners = new Map()
const emit = (event, data) => listeners.get(event)?.(data)
let id
contextBridge.exposeInMainWorld('api', {
  account: async () => ({ name: 'Demo Player' }),
  list: async () => instances,
  versions: async () => [
    ['1.21.5', '2025-03-25'], ['1.21.4', '2024-12-03'], ['1.21.3', '2024-10-23'],
    ['1.21.2', '2024-10-22'], ['1.21.1', '2024-08-08'], ['1.21', '2024-06-13'], ['1.20.6', '2024-04-29']
  ].map(([id, releaseTime]) => ({ id, releaseTime, type: 'release' })),
  create: async ({ name, version }) => {
    instances.push({ id: 'demo', name, version, mods: [], running: false })
    return 'demo'
  },
  on: (event, fn) => {
    listeners.set(event, fn)
    return () => listeners.delete(event)
  },
  launch: (selected) => { id = selected },
  advance: (done) => {
    if (!id) throw Error('Launch did not start')
    const line = ['Checking libraries', 'Preparing assets', 'Starting Minecraft', 'Game started'][done - 1]
    emit('log', { id, line: '[Demo] ' + line })
    if (done < 4) emit('progress', { id, stage: line, done, total: 4 })
    else emit('state', { id, running: true })
  }
})
