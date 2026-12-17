import { ipcMain, shell } from 'electron'
import { Effect, Layer, Schema, type Scope } from 'effect'
import { Auth } from './Auth'
import { InstanceConfig, Instances } from './Instances'
import { Launcher } from './Launcher'
import { MainWindow } from './MainWindow'

// Registers every channel the preload exposes, then shows the window
export const IpcLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const context = yield* Effect.context<Instances | Auth | Launcher>()
    const run = Effect.runPromiseWith(context)

    // arguments come from the renderer: decode them before use
    const handle = <S extends Schema.Top & { readonly DecodingServices: never }, A, E>(
      channel: string,
      args: S,
      f: (args: S['Type']) => Effect.Effect<A, E, Instances | Auth | Launcher>
    ): Effect.Effect<void, never, Scope.Scope> =>
      Effect.acquireRelease(
        Effect.sync(() =>
          ipcMain.handle(channel, (_, ...raw) =>
            run(Schema.decodeUnknownEffect(args)(raw).pipe(Effect.orDie, Effect.flatMap(f)))
          )
        ),
        () => Effect.sync(() => ipcMain.removeHandler(channel))
      )

    const none = Schema.Tuple([])
    const id = Schema.Tuple([Schema.String])
    const instances = yield* Instances
    const auth = yield* Auth
    const launcher = yield* Launcher

    yield* handle('versions', none, () => launcher.versions)
    yield* handle('list', none, () =>
      instances.list.pipe(
        Effect.flatMap(
          Effect.forEach((i) => launcher.isRunning(i.id).pipe(Effect.map((running) => ({ ...i, running }))))
        )
      )
    )
    yield* handle('create', Schema.Tuple([InstanceConfig]), ([config]) => instances.create(config))
    yield* handle('remove', id, ([id]) => Effect.andThen(launcher.kill(id), instances.remove(id)))
    yield* handle('folder', id, ([id]) => Effect.promise(() => shell.openPath(instances.dir(id))))
    yield* handle('launch', id, ([id]) => launcher.launch(id))
    yield* handle('kill', id, ([id]) => launcher.kill(id))
    yield* handle('account', none, () => auth.account)
    yield* handle('login', none, () => Effect.map(auth.login, ({ account }) => account))
    yield* handle('openLoginPage', none, () => auth.openLoginPage)
    yield* handle('logout', none, () => auth.logout)

    yield* (yield* MainWindow).show
  })
)
