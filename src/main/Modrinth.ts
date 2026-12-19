import crypto from 'crypto'
import path from 'path'
import { Context, Effect, FileSystem, Layer, Schema, Semaphore, flow } from 'effect'
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import type { PlatformError } from 'effect/PlatformError'
import { type InstalledMod, InstanceNotFound, Instances } from './Instances'

export class ModrinthError extends Schema.TaggedError<ModrinthError>()('ModrinthError', {
  message: Schema.String,
  cause: Schema.Defect()
}) {}

export const ModHit = Schema.Struct({
  project_id: Schema.String,
  title: Schema.String,
  description: Schema.String,
  author: Schema.String,
  downloads: Schema.Number,
  icon_url: Schema.NullOr(Schema.String)
})
export type ModHit = typeof ModHit.Type
const SearchResult = Schema.Struct({ hits: Schema.Array(ModHit) })

const Categories = Schema.Array(Schema.Struct({ name: Schema.String, project_type: Schema.String, header: Schema.String }))

const Project = Schema.Struct({ id: Schema.String, title: Schema.String, icon_url: Schema.NullOr(Schema.String) })

const ModVersion = Schema.Struct({
  id: Schema.String,
  project_id: Schema.String,
  version_type: Schema.String,
  files: Schema.Array(
    Schema.Struct({
      url: Schema.String,
      filename: Schema.String,
      primary: Schema.Boolean,
      hashes: Schema.Struct({ sha1: Schema.String })
    })
  ),
  dependencies: Schema.Array(
    Schema.Struct({
      project_id: Schema.NullOr(Schema.String),
      version_id: Schema.NullOr(Schema.String),
      dependency_type: Schema.String
    })
  )
})
type ModVersion = typeof ModVersion.Type

// Searches Modrinth and installs mods, with their required dependencies, into a fabric instance
export class Modrinth extends Context.Service<
  Modrinth,
  {
    // mod categories (optimization, utility...) to filter searches by
    readonly categories: Effect.Effect<ReadonlyArray<string>, ModrinthError>
    readonly search: (
      instanceId: string,
      query: string,
      category: string | null
    ) => Effect.Effect<ReadonlyArray<ModHit>, ModrinthError | InstanceNotFound>
    readonly install: (
      instanceId: string,
      projectId: string
    ) => Effect.Effect<ReadonlyArray<InstalledMod>, ModrinthError | InstanceNotFound | PlatformError>
    readonly remove: (
      instanceId: string,
      projectId: string
    ) => Effect.Effect<ReadonlyArray<InstalledMod>, InstanceNotFound | PlatformError>
  }
>()('launchcraft/main/Modrinth') {
  static readonly layer = Layer.effect(
    Modrinth,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const instances = yield* Instances
      // installs and removals rewrite instance.json
      const lock = yield* Semaphore.make(1)
      const http = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk)
      const api = http.pipe(
        HttpClient.mapRequest(
          flow(
            HttpClientRequest.prependUrl('https://api.modrinth.com/v2'),
            HttpClientRequest.acceptJson,
            // modrinth asks every client for a user agent identifying it
            HttpClientRequest.setHeader('User-Agent', 'launchcraft/0.1.0')
          )
        )
      )
      const fail = (message: string) => (cause: unknown) => new ModrinthError({ message, cause })

      const fabricInstance = Effect.fn('Modrinth.fabricInstance')(function* (instanceId: string) {
        const config = yield* instances.read(instanceId)
        if (!config.loader) return yield* new ModrinthError({ message: 'Mods need a Fabric instance', cause: null })
        return config
      })

      // how popular a category is: the downloads of its 10 most downloaded fabric mods
      const popularity = (category: string) =>
        api
          .get('/search', {
            urlParams: {
              index: 'downloads',
              limit: 10,
              facets: JSON.stringify([['project_type:mod'], ['categories:fabric'], [`categories:${category}`]])
            }
          })
          .pipe(
            Effect.flatMap(HttpClientResponse.schemaBodyJson(SearchResult)),
            Effect.map((r) => r.hits.reduce((sum, h) => sum + h.downloads, 0))
          )

      // most popular first
      const categories = api.get('/tag/category').pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Categories)),
        Effect.map((all) => all.filter((c) => c.project_type === 'mod' && c.header === 'categories').map((c) => c.name)),
        Effect.flatMap((names) =>
          Effect.forEach(names, (name) => Effect.map(popularity(name), (count) => ({ name, count })), { concurrency: 'unbounded' })
        ),
        Effect.map((counted) => counted.sort((a, b) => b.count - a.count).map((c) => c.name)),
        Effect.mapError(fail('Could not fetch mod categories'))
      )

      const search = Effect.fn('Modrinth.search')(function* (instanceId: string, query: string, category: string | null) {
        const { version } = yield* fabricInstance(instanceId)
        const facets = [
          ['project_type:mod'],
          ['categories:fabric'],
          [`versions:${version}`],
          // server-only mods do nothing in a client instance
          ['client_side:required', 'client_side:optional'],
          ...(category ? [[`categories:${category}`]] : [])
        ]
        const result = yield* api
          .get('/search', { urlParams: { query, facets: JSON.stringify(facets), index: 'downloads', limit: 30 } })
          .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(SearchResult)), Effect.mapError(fail('Mod search failed')))
        return result.hits
      })

      // the newest release of a project for this minecraft version and fabric, else its newest beta or alpha
      const latestVersion = Effect.fn('Modrinth.latestVersion')(function* (projectId: string, game: string) {
        const versions = yield* api
          .get(`/project/${encodeURIComponent(projectId)}/version`, {
            urlParams: { loaders: JSON.stringify(['fabric']), game_versions: JSON.stringify([game]) }
          })
          .pipe(
            Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(ModVersion))),
            Effect.mapError(fail(`Could not fetch versions of ${projectId}`))
          )
        const latest = versions.find((v) => v.version_type === 'release') ?? versions[0]
        if (!latest) return yield* new ModrinthError({ message: `${projectId} has no Fabric version for ${game}`, cause: null })
        return latest
      })

      const getVersion = (versionId: string): Effect.Effect<ModVersion, ModrinthError> =>
        api.get(`/version/${encodeURIComponent(versionId)}`).pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(ModVersion)),
          Effect.mapError(fail(`Could not fetch mod version ${versionId}`))
        )

      const download = Effect.fn('Modrinth.download')(function* (version: ModVersion, modsDir: string) {
        const file = version.files.find((f) => f.primary) ?? version.files[0]
        if (!file) return yield* new ModrinthError({ message: `Version ${version.id} has no file`, cause: null })
        const bytes = yield* http.get(file.url).pipe(
          Effect.flatMap((res) => res.arrayBuffer),
          Effect.mapError(fail(`Could not download ${file.filename}`))
        )
        const sha1 = crypto.createHash('sha1').update(new Uint8Array(bytes)).digest('hex')
        if (sha1 !== file.hashes.sha1) {
          return yield* new ModrinthError({ message: `${file.filename} failed its checksum`, cause: null })
        }
        yield* fs.writeFile(path.join(modsDir, path.basename(file.filename)), new Uint8Array(bytes))
        const project = yield* api.get(`/project/${encodeURIComponent(version.project_id)}`).pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Project)),
          Effect.mapError(fail(`Could not fetch project ${version.project_id}`))
        )
        return {
          projectId: project.id,
          versionId: version.id,
          title: project.title,
          filename: path.basename(file.filename),
          iconUrl: project.icon_url
        } satisfies InstalledMod
      })

      const install = Effect.fn('Modrinth.install')(function* (instanceId: string, projectId: string) {
        const config = yield* fabricInstance(instanceId)
        const modsDir = path.join(instances.gameDir(instanceId), 'mods')
        yield* fs.makeDirectory(modsDir, { recursive: true })

        // walk required dependencies, skipping projects the instance already has
        const have = new Set(config.mods.map((m) => m.projectId))
        const added: Array<InstalledMod> = []
        const queue: Array<Effect.Effect<ModVersion, ModrinthError>> = [latestVersion(projectId, config.version)]
        while (queue.length) {
          const version = yield* queue.shift()!
          if (have.has(version.project_id)) continue
          have.add(version.project_id)
          added.push(yield* download(version, modsDir))
          for (const dep of version.dependencies) {
            if (dep.dependency_type !== 'required') continue
            if (dep.version_id) queue.push(getVersion(dep.version_id))
            else if (dep.project_id && !have.has(dep.project_id)) queue.push(latestVersion(dep.project_id, config.version))
          }
        }

        const updated = yield* instances.update(instanceId, (c) => ({ ...c, mods: [...c.mods, ...added] }))
        return updated.mods
      }, (effect) => lock.withPermit(effect))

      const remove = Effect.fn('Modrinth.remove')(function* (instanceId: string, projectId: string) {
        const config = yield* instances.read(instanceId)
        for (const mod of config.mods.filter((m) => m.projectId === projectId)) {
          yield* fs.remove(path.join(instances.gameDir(instanceId), 'mods', mod.filename), { force: true })
        }
        const updated = yield* instances.update(instanceId, (c) => ({
          ...c,
          mods: c.mods.filter((m) => m.projectId !== projectId)
        }))
        return updated.mods
      }, (effect) => lock.withPermit(effect))

      return Modrinth.of({ categories, search, install, remove })
    })
  ).pipe(Layer.provide(FetchHttpClient.layer))
}
