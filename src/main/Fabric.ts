import path from 'path'
import { Context, Effect, FileSystem, Layer, Schema, flow } from 'effect'
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import { sharedDir } from './paths'

export class FabricError extends Schema.TaggedError<FabricError>()('FabricError', {
  message: Schema.String,
  cause: Schema.Defect()
}) {}

const GameVersions = Schema.Array(Schema.Struct({ version: Schema.String }))
const LoaderVersions = Schema.Array(Schema.Struct({ loader: Schema.Struct({ version: Schema.String, stable: Schema.Boolean }) }))

// Fabric versions from meta.fabricmc.net, installed as versions minecraft-wrap launches like vanilla ones
export class Fabric extends Context.Service<
  Fabric,
  {
    // the minecraft versions fabric supports
    readonly gameVersions: Effect.Effect<Array<string>, FabricError>
    readonly latestLoader: (game: string) => Effect.Effect<string, FabricError>
    // saves the version json under <shared>/versions and returns its id
    readonly install: (game: string, loader: string) => Effect.Effect<string, FabricError>
  }
>()('launchcraft/main/Fabric') {
  static readonly layer = Layer.effect(
    Fabric,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequest(flow(HttpClientRequest.prependUrl('https://meta.fabricmc.net/v2'), HttpClientRequest.acceptJson)),
        HttpClient.filterStatusOk
      )
      const fail = (message: string) => (cause: unknown) => new FabricError({ message, cause })

      const gameVersions = client.get('/versions/game').pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(GameVersions)),
        Effect.map((versions) => versions.map((v) => v.version)),
        Effect.mapError(fail('Could not fetch the versions Fabric supports'))
      )

      const latestLoader = Effect.fn('Fabric.latestLoader')(function* (game: string) {
        const loaders = yield* client.get(`/versions/loader/${encodeURIComponent(game)}`).pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(LoaderVersions)),
          Effect.mapError(fail(`Could not fetch Fabric loaders for ${game}`))
        )
        const loader = loaders.find((l) => l.loader.stable) ?? loaders[0]
        if (!loader) return yield* new FabricError({ message: `Fabric does not support Minecraft ${game}`, cause: null })
        return loader.loader.version
      })

      const install = Effect.fn('Fabric.install')(function* (game: string, loader: string) {
        const id = `fabric-loader-${loader}-${game}`
        const file = path.join(sharedDir, 'versions', id, `${id}.json`)
        if (yield* fs.exists(file).pipe(Effect.orElseSucceed(() => false))) return id
        const profile = yield* client
          .get(`/versions/loader/${encodeURIComponent(game)}/${encodeURIComponent(loader)}/profile/json`)
          .pipe(
            Effect.flatMap((res) => res.text),
            Effect.mapError(fail(`Could not fetch Fabric ${loader} for ${game}`))
          )
        yield* fs.makeDirectory(path.dirname(file), { recursive: true }).pipe(
          Effect.andThen(fs.writeFileString(file, profile)),
          Effect.mapError(fail(`Could not save Fabric ${loader} for ${game}`))
        )
        return id
      })

      return Fabric.of({ gameVersions, latestLoader, install })
    })
  ).pipe(Layer.provide(FetchHttpClient.layer))
}
