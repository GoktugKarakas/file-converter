import {
  DEFAULT_KEYBINDS,
  DEFAULT_SETTINGS,
  ZOOM_STEPS,
  sanitizeSettings,
  stepZoomPercent,
  type AppSettings
} from '../../../shared/settings'

const STORAGE_KEY = 'file-converter.settings.v1'

export { DEFAULT_KEYBINDS, DEFAULT_SETTINGS, ZOOM_STEPS, stepZoomPercent }

export function loadSettingsCache(): AppSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } }
    }
    const parsed: unknown = JSON.parse(raw)
    return sanitizeSettings(parsed, DEFAULT_SETTINGS)
  } catch {
    return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } }
  }
}

export function saveSettingsCache(settings: AppSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage errors (e.g. quota exceeded or disabled storage).
  }
}
