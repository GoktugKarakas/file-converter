import { ipcMain } from 'electron'

import type { AppSettings } from '../../shared/settings'
import type { SettingsStore } from '../services/settingsStore'

export function registerSettingsHandlers(store: SettingsStore): void {
  ipcMain.handle('settings:get', async (): Promise<AppSettings> => {
    return store.load()
  })

  ipcMain.handle('settings:update', async (_event, patch: unknown): Promise<AppSettings> => {
    if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
      throw new Error('Invalid settings patch')
    }
    return store.update(patch)
  })
}
