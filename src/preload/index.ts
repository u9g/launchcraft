import { contextBridge, ipcRenderer } from 'electron'

export interface InstalledMod {
  projectId: string
  versionId: string
  title: string
  filename: string
  iconUrl: string | null
}

export interface Instance {
  id: string
  name: string
  version: string
  loader?: { type: 'fabric'; version: string }
  mods: ReadonlyArray<InstalledMod>
  running: boolean
}

export interface ModHit {
  project_id: string
  title: string
  description: string
  author: string
  downloads: number
  icon_url: string | null
}

export type LoaderType = 'vanilla' | 'fabric'

export interface McVersion {
  id: string
  type: string
  releaseTime: string
}

export interface Progress {
  stage: string
  done: number
  total: number
}

export interface Account {
  id: string
  name: string
}

export interface Events {
  loginCode: { code: string; url: string } | null
  log: { id: string; line: string }
  progress: { id: string } & Progress
  state: { id: string; running: boolean }
}

const api = {
  isMac: process.platform === 'darwin',
  versions: (): Promise<McVersion[]> => ipcRenderer.invoke('versions'),
  list: (): Promise<Instance[]> => ipcRenderer.invoke('list'),
  fabricVersions: (): Promise<string[]> => ipcRenderer.invoke('fabricVersions'),
  create: (opts: { name: string; version: string; loader: LoaderType }): Promise<string> =>
    ipcRenderer.invoke('create', opts),
  modCategories: (): Promise<string[]> => ipcRenderer.invoke('modCategories'),
  modSearch: (id: string, query: string, category: string | null): Promise<ModHit[]> =>
    ipcRenderer.invoke('modSearch', id, query, category),
  modInstall: (id: string, projectId: string): Promise<InstalledMod[]> => ipcRenderer.invoke('modInstall', id, projectId),
  modRemove: (id: string, projectId: string): Promise<InstalledMod[]> => ipcRenderer.invoke('modRemove', id, projectId),
  rename: (id: string, name: string): Promise<void> => ipcRenderer.invoke('rename', id, name),
  remove: (id: string): Promise<void> => ipcRenderer.invoke('remove', id),
  folder: (id: string): Promise<void> => ipcRenderer.invoke('folder', id),
  launch: (id: string): Promise<void> => ipcRenderer.invoke('launch', id),
  account: (): Promise<Account | null> => ipcRenderer.invoke('account'),
  login: (): Promise<Account> => ipcRenderer.invoke('login'),
  openLoginPage: (): Promise<void> => ipcRenderer.invoke('openLoginPage'),
  logout: (): Promise<void> => ipcRenderer.invoke('logout'),
  renameAccount: (name: string): Promise<Account> => ipcRenderer.invoke('renameAccount', name),
  kill: (id: string): Promise<void> => ipcRenderer.invoke('kill', id),
  on: <K extends keyof Events>(channel: K, fn: (data: Events[K]) => void): (() => void) => {
    const listener = (_: unknown, data: Events[K]): void => fn(data)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
