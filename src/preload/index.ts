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

export interface Events {
  log: { id: string; line: string }
  progress: { id: string } & Progress
  state: { id: string; running: boolean }
}

const api = {
  versions: (): Promise<McVersion[]> => ipcRenderer.invoke('versions'),
  list: (): Promise<Instance[]> => ipcRenderer.invoke('list'),
  create: (opts: { name: string; version: string }): Promise<string> => ipcRenderer.invoke('create', opts),
  remove: (id: string): Promise<void> => ipcRenderer.invoke('remove', id),
  folder: (id: string): Promise<void> => ipcRenderer.invoke('folder', id),
  launch: (id: string, username: string): Promise<void> => ipcRenderer.invoke('launch', id, username),
  kill: (id: string): Promise<void> => ipcRenderer.invoke('kill', id),
  on: <K extends keyof Events>(channel: K, fn: (data: Events[K]) => void): (() => void) => {
    const listener = (_: unknown, data: Events[K]): void => fn(data)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
