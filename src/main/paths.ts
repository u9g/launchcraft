import { app } from 'electron'
import path from 'path'

export const root = app.getPath('userData')
export const sharedDir = path.join(root, 'shared') // versions, libraries, assets shared by every instance
export const instancesDir = path.join(root, 'instances')
export const authDir = path.join(root, 'auth') // prismarine-auth token cache
export const accountFile = path.join(root, 'account.json')
