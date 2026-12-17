import { contextBridge, ipcRenderer } from 'electron'

export interface Instance {
  id: string
  name: string
  version: string
  running: boolean
}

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
  create: (opts: { name: string; version: string }): Promise<string> => ipcRenderer.invoke('create', opts),
  remove: (id: string): Promise<void> => ipcRenderer.invoke('remove', id),
  folder: (id: string): Promise<void> => ipcRenderer.invoke('folder', id),
  launch: (id: string): Promise<void> => ipcRenderer.invoke('launch', id),
  account: (): Promise<Account | null> => ipcRenderer.invoke('account'),
  login: (): Promise<Account> => ipcRenderer.invoke('login'),
  openLoginPage: (): Promise<void> => ipcRenderer.invoke('openLoginPage'),
  logout: (): Promise<void> => ipcRenderer.invoke('logout'),
  kill: (id: string): Promise<void> => ipcRenderer.invoke('kill', id),
  on: <K extends keyof Events>(channel: K, fn: (data: Events[K]) => void): (() => void) => {
    const listener = (_: unknown, data: Events[K]): void => fn(data)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
