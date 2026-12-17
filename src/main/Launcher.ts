import { execFileSync } from 'child_process'
import path from 'path'
import { LauncherDownload, WrapClient } from 'minecraft-wrap'
import { Cause, Context, Effect, Exit, FiberMap, FileSystem, Layer, Queue, Ref, Schema, Stream } from 'effect'
import type { McVersion } from '../preload'
import { Auth } from './Auth'
import { Fabric } from './Fabric'
import { Instances } from './Instances'
import { MainWindow } from './MainWindow'
import { sharedDir } from './paths'

export class DownloadError extends Schema.TaggedError<DownloadError>()('DownloadError', {
  message: Schema.String,
  cause: Schema.Defect()
}) {}

export class LaunchError extends Schema.TaggedError<LaunchError>()('LaunchError', {
  message: Schema.String
}) {}

const OS = ({ darwin: 'osx', win32: 'windows' } as const)[process.platform as string] ?? 'linux'

const download = <A>(what: string, f: () => Promise<A>): Effect.Effect<A, DownloadError> =>
  Effect.tryPromise({ try: f, catch: (cause) => new DownloadError({ message: `Failed to download ${what}`, cause }) })

// the JDK matching the version's requirement, else whatever `java` is on the PATH
const javaFor = (major: number): Effect.Effect<string> =>
  process.platform !== 'darwin'
    ? Effect.succeed('java')
    : Effect.try(() =>
        path.join(execFileSync('/usr/libexec/java_home', ['-v', String(major)]).toString().trim(), 'bin/java')
      ).pipe(Effect.orElseSucceed(() => 'java'))

export class Launcher extends Context.Service<
  Launcher,
  {
    readonly versions: Effect.Effect<Array<McVersion>, DownloadError>
    // starts downloading then playing in the background, a no-op if the instance is already running
    readonly launch: (id: string) => Effect.Effect<void>
    // stops a launch, whether it is still downloading or playing
    readonly kill: (id: string) => Effect.Effect<void>
    readonly isRunning: (id: string) => Effect.Effect<boolean>
  }
>()('mc-launcher/main/Launcher') {
  static readonly layer = Layer.effect(
    Launcher,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const window = yield* MainWindow
      const instances = yield* Instances
      const auth = yield* Auth
      const fabric = yield* Fabric
      const running = yield* FiberMap.make<string>()
      const dl = new LauncherDownload(sharedDir, OS)

      const versions = download('the version list', () => dl.getVersionsList()).pipe(
        Effect.map((m) => m.versions.map(({ id, type, releaseTime }) => ({ id, type, releaseTime })))
      )

      const play = Effect.fn('Launcher.play')(function* (id: string) {
        const progress = (stage: string, done = 0, total = 0): Effect.Effect<void> =>
          window.send('progress', { id, stage, done, total })
        const log = (line: string): Effect.Effect<void> => window.send('log', { id, line })

        const config = yield* instances.read(id)
        const gameDir = instances.gameDir(id)
        yield* fs.makeDirectory(gameDir, { recursive: true })

        yield* progress('Signing in')
        const { token, account } = yield* auth.login

        yield* progress('Fetching version info')
        // a fabric instance launches the fabric version, which inherits from the vanilla one
        const version = config.loader ? yield* fabric.install(config.version, config.loader.version) : config.version
        const info = yield* download('version info', () => dl.getVersionInfos(version))
        // download assets here only to report progress; prepare() reuses the files
        const assets = Object.keys((yield* download('the asset index', () => dl.getAssetIndex(version))).objects)
        const done = yield* Ref.make(0)
        yield* Effect.forEach(
          assets,
          (asset) =>
            download(asset, () => dl.getAsset(asset, version)).pipe(
              Effect.andThen(Ref.updateAndGet(done, (n) => n + 1)),
              Effect.flatMap((n) => progress('Downloading assets', n, assets.length))
            ),
          { concurrency: 'unbounded', discard: true }
        )

        yield* progress('Downloading client and libraries')
        const major = info.javaVersion?.majorVersion ?? 8
        const client = new WrapClient(sharedDir, version, 2048, undefined, { gameDir, javaPath: yield* javaFor(major) })
        yield* download('the client and libraries', () => client.prepare())
        client.setAuthInfo(account.name, account.id, token, undefined, 'msa')

        yield* progress('Launching')
        yield* log(`> ${client.javaPath} (Java ${major} requested)`)
        // the game lives as long as this fiber: killing the fiber kills the game
        const proc = yield* Effect.acquireRelease(
          Effect.sync(() => {
            client.start()
            return client.client!
          }),
          (proc) => Effect.sync(() => proc.exitCode === null && proc.kill())
        )
        yield* window.send('state', { id, running: true })

        yield* Stream.callback<string>(
          Effect.fnUntraced(function* (queue) {
            const onLine = (line: string): void => void Queue.offerUnsafe(queue, line)
            yield* Effect.acquireRelease(
              Effect.sync(() => client.on('line', onLine)),
              () => Effect.sync(() => client.off('line', onLine))
            )
          })
        ).pipe(Stream.runForEach(log), Effect.forkScoped)

        const code = yield* Effect.callback<number | null, LaunchError>((resume) => {
          proc.once('error', (e) => resume(Effect.fail(new LaunchError({ message: `Failed to start java: ${e.message}` }))))
          proc.once('close', (code) => resume(Effect.succeed(code)))
        })
        yield* log(`Process exited with code ${code}`)
      }, Effect.scoped)

      const launch = Effect.fn('Launcher.launch')(function* (id: string) {
        yield* FiberMap.run(
          running,
          id,
          play(id).pipe(
            // onExit, unlike catchCause, also runs when a kill interrupts the fiber
            Effect.onExit((exit) =>
              Effect.andThen(
                Exit.isFailure(exit)
                  ? window.send('log', {
                      id,
                      line: Cause.hasInterruptsOnly(exit.cause) ? 'Stopped' : 'Error: ' + Cause.pretty(exit.cause)
                    })
                  : Effect.void,
                window.send('state', { id, running: false })
              )
            ),
            Effect.ignore
          ),
          { onlyIfMissing: true }
        )
      })

      return Launcher.of({
        versions,
        launch,
        kill: (id) => FiberMap.remove(running, id),
        isRunning: (id) => FiberMap.has(running, id)
      })
    })
  )
}
