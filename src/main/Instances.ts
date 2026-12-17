import path from 'path'
import { Clock, Context, Effect, FileSystem, Layer, Option, Schema } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { instancesDir } from './paths'

export const InstanceConfig = Schema.Struct({ name: Schema.String, version: Schema.String })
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
    readonly remove: (id: string) => Effect.Effect<void, PlatformError>
    readonly dir: (id: string) => string
    readonly gameDir: (id: string) => string
  }
>()('mc-launcher/main/Instances') {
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

      const create = Effect.fn('Instances.create')(function* (config: InstanceConfig) {
        const id = config.name.replace(/[^\w.-]+/g, '_') + '-' + (yield* Clock.currentTimeMillis).toString(36)
        yield* fs.makeDirectory(dir(id), { recursive: true })
        yield* fs.writeFileString(configFile(id), yield* Schema.encodeEffect(InstanceJson)(config).pipe(Effect.orDie))
        return id
      })

      const remove = (id: string): Effect.Effect<void, PlatformError> =>
        fs.remove(dir(id), { recursive: true, force: true })

      return Instances.of({ list, read, create, remove, dir, gameDir: (id) => path.join(dir(id), 'minecraft') })
    })
  )
}
