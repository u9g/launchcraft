import path from 'path'
import { Clock, Context, Effect, FileSystem, Layer, Option, Schema } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { instancesDir } from './paths'

export const Loader = Schema.Struct({ type: Schema.Literal('fabric'), version: Schema.String })

export const InstalledMod = Schema.Struct({
  projectId: Schema.String,
  versionId: Schema.String,
  title: Schema.String,
  filename: Schema.String,
  iconUrl: Schema.NullOr(Schema.String)
})
export type InstalledMod = typeof InstalledMod.Type

export const InstanceConfig = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  loader: Schema.optionalKey(Loader),
  mods: Schema.Array(InstalledMod).pipe(Schema.withDecodingDefaultKey(Effect.succeed([])))
})
export type InstanceConfig = typeof InstanceConfig.Type
const InstanceJson = Schema.fromJsonString(InstanceConfig)

export class InstanceNotFound extends Schema.TaggedError<InstanceNotFound>()('InstanceNotFound', {
  id: Schema.String,
  message: Schema.String
}) {}

export class Instances extends Context.Service<
  Instances,
  {
    readonly list: Effect.Effect<Array<InstanceConfig & { id: string }>, PlatformError>
    readonly read: (id: string) => Effect.Effect<InstanceConfig, InstanceNotFound>
    readonly create: (config: InstanceConfig) => Effect.Effect<string, PlatformError>
    readonly update: (
      id: string,
      f: (config: InstanceConfig) => InstanceConfig
    ) => Effect.Effect<InstanceConfig, InstanceNotFound | PlatformError>
    readonly remove: (id: string) => Effect.Effect<void, PlatformError>
    readonly dir: (id: string) => string
    readonly gameDir: (id: string) => string
  }
>()('launchcraft/main/Instances') {
  static readonly layer = Layer.effect(
    Instances,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const dir = (id: string): string => path.join(instancesDir, path.basename(id))
      const configFile = (id: string): string => path.join(dir(id), 'instance.json')

      const read = Effect.fn('Instances.read')(function* (id: string) {
        return yield* fs.readFileString(configFile(id)).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(InstanceJson)),
          Effect.mapError((cause) => new InstanceNotFound({ id, message: `Instance ${id} is missing or broken: ${cause.message}` }))
        )
      })

      const list = Effect.gen(function* () {
        yield* fs.makeDirectory(instancesDir, { recursive: true })
        const ids = yield* fs.readDirectory(instancesDir)
        const found = yield* Effect.forEach(
          ids,
          (id) => read(id).pipe(Effect.map((config) => ({ id, ...config })), Effect.option),
          { concurrency: 'unbounded' }
        )
        return found.filter(Option.isSome).map((o) => o.value).sort((a, b) => a.name.localeCompare(b.name))
      }).pipe(Effect.withSpan('Instances.list'))

      const write = Effect.fn('Instances.write')(function* (id: string, config: InstanceConfig) {
        yield* fs.writeFileString(configFile(id), yield* Schema.encodeEffect(InstanceJson)(config).pipe(Effect.orDie))
      })

      const create = Effect.fn('Instances.create')(function* (config: InstanceConfig) {
        const id = config.name.replace(/[^\w.-]+/g, '_') + '-' + (yield* Clock.currentTimeMillis).toString(36)
        yield* fs.makeDirectory(dir(id), { recursive: true })
        yield* write(id, config)
        return id
      })

      // read-modify-write: callers that can race serialize themselves
      const update = Effect.fn('Instances.update')(function* (id: string, f: (config: InstanceConfig) => InstanceConfig) {
        const config = f(yield* read(id))
        yield* write(id, config)
        return config
      })

      const remove = (id: string): Effect.Effect<void, PlatformError> =>
        fs.remove(dir(id), { recursive: true, force: true })

      return Instances.of({ list, read, create, update, remove, dir, gameDir: (id) => path.join(dir(id), 'minecraft') })
    })
  )
}
