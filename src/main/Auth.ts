import { shell } from 'electron'
import { Authflow } from 'prismarine-auth'
import { Context, Effect, FileSystem, Layer, Schema } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { accountFile, authDir } from './paths'
import { MainWindow } from './MainWindow'

export const Account = Schema.Struct({ id: Schema.String, name: Schema.String })
export type Account = typeof Account.Type
const AccountJson = Schema.fromJsonString(Account)

export class AuthError extends Schema.TaggedError<AuthError>()('AuthError', {
  message: Schema.String
}) {}

export class Auth extends Context.Service<
  Auth,
  {
    // the last signed in account, without touching the network
    readonly account: Effect.Effect<Account | null>
    // a minecraft token, from the cache when it can be refreshed, else through a device code shown in the window
    readonly login: Effect.Effect<{ token: string; account: Account }, AuthError>
    readonly openLoginPage: Effect.Effect<void>
    readonly logout: Effect.Effect<void, PlatformError>
  }
>()('mc-launcher/main/Auth') {
  static readonly layer = Layer.effect(
    Auth,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const window = yield* MainWindow
      let loginUrl: string | undefined

      const account = fs.readFileString(accountFile).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(AccountJson)),
        Effect.orElseSucceed(() => null)
      )

      const login = Effect.gen(function* () {
        const flow = new Authflow('account', authDir, undefined, (res) => {
          loginUrl = res.verification_uri
          Effect.runSync(window.send('loginCode', { code: res.user_code, url: res.verification_uri }))
        })
        const { token, profile } = yield* Effect.tryPromise({
          try: () => flow.getMinecraftJavaToken({ fetchProfile: true }),
          catch: (cause) => new AuthError({ message: `Microsoft sign-in failed: ${cause instanceof Error ? cause.message : cause}` })
        }).pipe(Effect.ensuring(window.send('loginCode', null)))
        if (!profile?.id) {
          return yield* new AuthError({ message: 'This Microsoft account does not own Minecraft: Java Edition' })
        }
        const account: Account = { id: profile.id, name: profile.name }
        yield* Schema.encodeEffect(AccountJson)(account).pipe(
          Effect.flatMap((json) => fs.writeFileString(accountFile, json)),
          Effect.orDie
        )
        return { token, account }
      }).pipe(Effect.withSpan('Auth.login'))

      const openLoginPage = Effect.promise(async () => {
        if (loginUrl) await shell.openExternal(loginUrl)
      })

      const logout = Effect.gen(function* () {
        yield* fs.remove(authDir, { recursive: true, force: true })
        yield* fs.remove(accountFile, { force: true })
      })

      return Auth.of({ account, login, openLoginPage, logout })
    })
  )
}
