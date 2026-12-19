import { ENGINE_PREFERENCES } from '../../../shared/conversion'
import type { AppSettings, ThemePreference } from '../types/ui'

const STORAGE_KEY = 'file-converter.settings.v1'

export const ZOOM_STEPS = [85, 90, 100, 110, 115, 125] as const

const VALID_THEMES = new Set<string>(['light', 'dark', 'system'])
const VALID_ENGINES = new Set<string>(ENGINE_PREFERENCES)

export const DEFAULT_SETTINGS: AppSettings = {
  preferredEngine: 'auto',
  defaultOutputDirectory: '',
  language: 'en',
  zoomPercent: 100,
  theme: 'dark'
}

export function loadSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return { ...DEFAULT_SETTINGS }
    }
    const parsed = JSON.parse(raw) as Partial<Record<keyof AppSettings, unknown>>
    const preferredEngine =
      typeof parsed.preferredEngine === 'string' && VALID_ENGINES.has(parsed.preferredEngine)
        ? (parsed.preferredEngine as AppSettings['preferredEngine'])
        : DEFAULT_SETTINGS.preferredEngine
    const defaultOutputDirectory =
      typeof parsed.defaultOutputDirectory === 'string' ? parsed.defaultOutputDirectory : ''
    const zoomPercent =
      typeof parsed.zoomPercent === 'number' &&
      Number.isFinite(parsed.zoomPercent) &&
      ZOOM_STEPS.some((step) => step === parsed.zoomPercent)
        ? parsed.zoomPercent
        : DEFAULT_SETTINGS.zoomPercent
    const theme =
      typeof parsed.theme === 'string' && VALID_THEMES.has(parsed.theme)
        ? (parsed.theme as ThemePreference)
        : DEFAULT_SETTINGS.theme

    return {
      preferredEngine,
      defaultOutputDirectory,
      language: 'en',
      zoomPercent,
      theme
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage errors (e.g. quota exceeded or disabled storage).
  }
}
