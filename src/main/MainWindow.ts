import { app, BrowserWindow } from 'electron'
import path from 'path'
import { Context, Effect, Layer } from 'effect'
import icon from '../../build/icon.png?asset'
import type { Events } from '../preload'

export class MainWindow extends Context.Service<
  MainWindow,
  {
    readonly window: BrowserWindow
    readonly send: <K extends keyof Events>(channel: K, data: Events[K]) => Effect.Effect<void>
    // load the UI, once every ipc handler it calls is registered
    readonly show: Effect.Effect<void>
  }
>()('launchcraft/main/MainWindow') {
  static readonly layer = Layer.effect(
    MainWindow,
    Effect.gen(function* () {
      yield* Effect.promise(() => app.whenReady())
      if (!app.isPackaged) app.dock?.setIcon(icon)
      const window = yield* Effect.acquireRelease(
        Effect.sync(
          () =>
            new BrowserWindow({
              icon,
              titleBarStyle: process.platform === 'darwin' ? 'hidden' : 'default',
              trafficLightPosition: process.platform === 'darwin' ? { x: 20, y: 29 } : undefined,
              width: 1000,
              height: 650,
              backgroundColor: '#202936',
              webPreferences: { preload: path.join(__dirname, '../preload/index.js') }
            })
        ),
        (window) => Effect.sync(() => window.isDestroyed() || window.destroy())
      )

      const send = <K extends keyof Events>(channel: K, data: Events[K]): Effect.Effect<void> =>
        Effect.sync(() => window.isDestroyed() || window.webContents.send(channel, data))

      const show = Effect.promise(() =>
        !app.isPackaged && process.env['ELECTRON_RENDERER_URL']
          ? window.loadURL(process.env['ELECTRON_RENDERER_URL'])
          : window.loadFile(path.join(__dirname, '../renderer/index.html'))
      )

      return MainWindow.of({ window, send, show })
    })
  )
}
