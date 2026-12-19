import { app } from 'electron'
import { existsSync } from 'fs'
import path from 'path'

// Electron derives userData from the app name. Keep existing profiles in place after the rename.
const userData = app.getPath('userData')
const legacyProfiles = ['mc-launcher', 'MC Launcher'].map((name) => path.join(app.getPath('appData'), name))
const hasProfile = (dir: string): boolean =>
  existsSync(path.join(dir, 'instances')) || existsSync(path.join(dir, 'account.json'))
export const root = app.commandLine.hasSwitch('user-data-dir') || hasProfile(userData)
  ? userData
  : legacyProfiles.find(hasProfile) ?? userData
export const sharedDir = path.join(root, 'shared') // versions, libraries, assets shared by every instance
export const instancesDir = path.join(root, 'instances')
export const authDir = path.join(root, 'auth') // prismarine-auth token cache
export const accountFile = path.join(root, 'account.json')
