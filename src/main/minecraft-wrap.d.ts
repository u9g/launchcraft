declare module 'minecraft-wrap' {
  import { EventEmitter } from 'events'
  import { ChildProcess } from 'child_process'

  export interface VersionInfo {
    type: string
    mainClass: string
    javaVersion?: { majorVersion: number }
  }

  export class LauncherDownload {
    constructor(mcPath: string, os?: 'linux' | 'osx' | 'windows')
    getVersionsList(): Promise<{
      latest: { release: string; snapshot: string }
      versions: { id: string; type: string; releaseTime: string }[]
    }>
    getVersionInfos(version: string): Promise<VersionInfo>
    getAssetIndex(version: string): Promise<{ objects: Record<string, { hash: string; size: number }> }>
    getAsset(assetFile: string, version: string): Promise<string>
  }

  export class WrapClient extends EventEmitter {
    constructor(
      clientPath: string,
      version: string,
      maxMem?: number,
      doneRegex?: RegExp,
      options?: { gameDir?: string; javaPath?: string; os?: 'linux' | 'osx' | 'windows' }
    )
    javaPath: string
    client: ChildProcess | null
    prepare(): Promise<void>
    setAuthInfo(playerName: string, uuid: string, accessToken: string, userProperties?: unknown, userType?: 'legacy' | 'msa'): void
    start(): Promise<void>
    stop(): Promise<void>
  }
}
