import { ipcMain, shell } from 'electron'
import { Effect, Layer, Schema, type Scope } from 'effect'
import { Auth } from './Auth'
import { Fabric } from './Fabric'
import { Instances } from './Instances'
import { Launcher } from './Launcher'
import { Modrinth } from './Modrinth'
import { MainWindow } from './MainWindow'

const NewInstance = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  loader: Schema.Literals(['vanilla', 'fabric'])
})

// Registers every channel the preload exposes, then shows the window
export const IpcLive = Layer.effectDiscard(
  Effect.gen(function* () {
    type Services = Instances | Auth | Launcher | Fabric | Modrinth
    const context = yield* Effect.context<Services>()
    const run = Effect.runPromiseWith(context)

    // arguments come from the renderer: decode them before use
    const handle = <S extends Schema.Top & { readonly DecodingServices: never }, A, E>(
      channel: string,
      args: S,
      f: (args: S['Type']) => Effect.Effect<A, E, Services>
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
    const fabric = yield* Fabric
    const modrinth = yield* Modrinth

    yield* handle('versions', none, () => launcher.versions)
    yield* handle('list', none, () =>
      instances.list.pipe(
        Effect.flatMap(
          Effect.forEach((i) => launcher.isRunning(i.id).pipe(Effect.map((running) => ({ ...i, running }))))
        )
      )
    )
    yield* handle('fabricVersions', none, () => fabric.gameVersions)
    yield* handle('create', Schema.Tuple([NewInstance]), ([{ name, version, loader }]) =>
      loader === 'fabric'
        ? Effect.flatMap(fabric.latestLoader(version), (loaderVersion) =>
            instances.create({ name, version, loader: { type: 'fabric', version: loaderVersion }, mods: [] })
          )
        : instances.create({ name, version, mods: [] })
    )
    yield* handle('modCategories', none, () => modrinth.categories)
    yield* handle('modSearch', Schema.Tuple([Schema.String, Schema.String, Schema.NullOr(Schema.String)]), ([id, query, category]) =>
      modrinth.search(id, query, category)
    )
    yield* handle('modInstall', Schema.Tuple([Schema.String, Schema.String]), ([id, project]) => modrinth.install(id, project))
    yield* handle('modRemove', Schema.Tuple([Schema.String, Schema.String]), ([id, project]) => modrinth.remove(id, project))
    yield* handle('rename', Schema.Tuple([Schema.String, Schema.NonEmptyString]), ([id, name]) =>
      Effect.asVoid(instances.update(id, (config) => ({ ...config, name })))
    )
    yield* handle('remove', id, ([id]) => Effect.andThen(launcher.kill(id), instances.remove(id)))
    yield* handle('folder', id, ([id]) => Effect.promise(() => shell.openPath(instances.dir(id))))
    yield* handle('launch', id, ([id]) => launcher.launch(id))
    yield* handle('kill', id, ([id]) => launcher.kill(id))
    yield* handle('account', none, () => auth.account)
    yield* handle('login', none, () => Effect.map(auth.login, ({ account }) => account))
    yield* handle('openLoginPage', none, () => auth.openLoginPage)
    yield* handle('logout', none, () => auth.logout)
    yield* handle('renameAccount', Schema.Tuple([Schema.NonEmptyString]), ([name]) => auth.rename(name))

    yield* (yield* MainWindow).show
  })
)
