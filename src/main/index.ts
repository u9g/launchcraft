import { app } from 'electron'
import { Layer } from 'effect'
import { NodeFileSystem, NodeRuntime } from '@effect/platform-node'
import { Auth } from './Auth'
import { Instances } from './Instances'
import { IpcLive } from './Ipc'
import { Launcher } from './Launcher'
import { MainWindow } from './MainWindow'

const ServicesLive = Launcher.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(Auth.layer, Instances.layer)),
  Layer.provideMerge(MainWindow.layer),
  Layer.provideMerge(NodeFileSystem.layer)
)

app.on('window-all-closed', () => app.quit())

NodeRuntime.runMain(Layer.launch(IpcLive.pipe(Layer.provide(ServicesLive))))
