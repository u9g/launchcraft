import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { LauncherDownload, WrapClient } from 'minecraft-wrap'
import { Authflow } from 'prismarine-auth'
import { execFileSync, type ChildProcess } from 'child_process'
import fs from 'fs'
import path from 'path'
import type { Account, Events, Instance } from '../preload'

const OS = ({ darwin: 'osx', win32: 'windows' } as const)[process.platform as string] ?? 'linux'
const root = app.getPath('userData')
const shared = path.join(root, 'shared') // versions, libraries, assets shared by every instance
const instancesDir = path.join(root, 'instances')
const authDir = path.join(root, 'auth') // prismarine-auth token cache
const accountFile = path.join(root, 'account.json')
const dl = new LauncherDownload(shared, OS)
const running = new Map<string, ChildProcess>()
let win: BrowserWindow | undefined

const instanceDir = (id: string): string => path.join(instancesDir, id)
const instanceFile = (id: string): string => path.join(instanceDir(id), 'instance.json')
const send = <K extends keyof Events>(channel: K, data: Events[K]): void => win?.webContents.send(channel, data)

function listInstances(): Instance[] {
  fs.mkdirSync(instancesDir, { recursive: true })
  return fs
    .readdirSync(instancesDir)
    .filter((id) => fs.existsSync(instanceFile(id)))
    .map((id) => ({ id, ...JSON.parse(fs.readFileSync(instanceFile(id), 'utf8')), running: running.has(id) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

let loginUrl: string | undefined

// Device code flow: the renderer shows the code, the token cache makes later calls silent
async function minecraftToken(): Promise<{ token: string; account: Account }> {
  const flow = new Authflow('account', authDir, undefined, (res) => {
    loginUrl = res.verification_uri
    send('loginCode', { code: res.user_code, url: res.verification_uri })
  })
  const { token, profile } = await flow.getMinecraftJavaToken({ fetchProfile: true }).finally(() => send('loginCode', null))
  if (!profile?.id) throw new Error('This Microsoft account does not own Minecraft: Java Edition')
  const account = { id: profile.id, name: profile.name }
  fs.writeFileSync(accountFile, JSON.stringify(account))
  return { token, account }
}

function javaFor(major: number): string {
  if (process.platform !== 'darwin') return 'java'
  try {
    return path.join(execFileSync('/usr/libexec/java_home', ['-v', String(major)]).toString().trim(), 'bin/java')
  } catch {
    return 'java'
  }
}

async function launch(id: string): Promise<void> {
  const { version } = JSON.parse(fs.readFileSync(instanceFile(id), 'utf8'))
  const gameDir = path.join(instanceDir(id), 'minecraft')
  fs.mkdirSync(gameDir, { recursive: true })
  const progress = (stage: string, done = 0, total = 0): void => send('progress', { id, stage, done, total })

  progress('Signing in')
  const { token, account } = await minecraftToken()
  progress('Fetching version info')
  const info = await dl.getVersionInfos(version)
  // download assets here only to report progress; prepare() reuses the files
  const assets = Object.keys((await dl.getAssetIndex(version)).objects)
  let done = 0
  await Promise.all(
    assets.map((a) => dl.getAsset(a, version).then(() => progress('Downloading assets', ++done, assets.length)))
  )
  progress('Downloading client and libraries')
  const major = info.javaVersion?.majorVersion ?? 8
  const client = new WrapClient(shared, version, 2048, undefined, { gameDir, javaPath: javaFor(major) })
  await client.prepare()
  client.setAuthInfo(account.name, account.id, token, undefined, 'msa')
  progress('Launching')

  send('log', { id, line: `> ${client.javaPath} (Java ${major} requested)` })
  client.on('line', (line: string) => send('log', { id, line }))
  client.start()
  const proc = client.client!
  running.set(id, proc)
  send('state', { id, running: true })
  proc.on('error', (e) => send('log', { id, line: 'Failed to start java: ' + e.message }))
  proc.on('close', (code) => {
    running.delete(id)
    send('log', { id, line: `Process exited with code ${code}` })
    send('state', { id, running: false })
  })
}

ipcMain.handle('versions', async () =>
  (await dl.getVersionsList()).versions.map(({ id, type, releaseTime }) => ({ id, type, releaseTime }))
)
ipcMain.handle('list', () => listInstances())
ipcMain.handle('create', (_, { name, version }: { name: string; version: string }) => {
  const id = name.replace(/[^\w.-]+/g, '_') + '-' + Date.now().toString(36)
  fs.mkdirSync(instanceDir(id), { recursive: true })
  fs.writeFileSync(instanceFile(id), JSON.stringify({ name, version }, null, 2))
  return id
})
ipcMain.handle('remove', (_, id: string) => fs.rmSync(instanceDir(id), { recursive: true, force: true }))
ipcMain.handle('folder', (_, id: string) => shell.openPath(instanceDir(id)))
ipcMain.handle('kill', (_, id: string) => running.get(id)?.kill())
ipcMain.handle('account', (): Account | null =>
  fs.existsSync(accountFile) ? JSON.parse(fs.readFileSync(accountFile, 'utf8')) : null
)
ipcMain.handle('login', async () => (await minecraftToken()).account)
ipcMain.handle('openLoginPage', () => loginUrl && shell.openExternal(loginUrl))
ipcMain.handle('logout', () => {
  fs.rmSync(authDir, { recursive: true, force: true })
  fs.rmSync(accountFile, { force: true })
})
ipcMain.handle('launch', (_, id: string) =>
  launch(id).catch((err) => {
    send('log', { id, line: 'Error: ' + (err.stack || err) })
    send('state', { id, running: false })
  })
)

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1000,
    height: 650,
    backgroundColor: '#0a0a0a',
    webPreferences: { preload: path.join(__dirname, '../preload/index.js') }
  })
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(path.join(__dirname, '../renderer/index.html'))
})
app.on('window-all-closed', () => app.quit())
