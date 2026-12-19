import { app, BrowserWindow } from 'electron'
import { Layer } from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import { Auth } from './Auth'
import { Fabric } from './Fabric'
import { Instances } from './Instances'
import { IpcLive } from './Ipc'
import { Launcher } from './Launcher'
import { MainWindow } from './MainWindow'
import { Modrinth } from './Modrinth'

const ServicesLive = Layer.mergeAll(Launcher.layer, Modrinth.layer).pipe(
  Layer.provideMerge(Layer.mergeAll(Auth.layer, Instances.layer, Fabric.layer)),
  Layer.provideMerge(MainWindow.layer),
  Layer.provideMerge(NodeFileSystem.layer)
)

app.on('window-all-closed', () => app.quit())
// the window lives in a layer, so if it is ever gone without the app quitting, start over
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    app.relaunch()
    app.exit()
  }
})

NodeRuntime.runMain(Layer.launch(IpcLive.pipe(Layer.provide(ServicesLive))))
