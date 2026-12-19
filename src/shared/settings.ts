import { ENGINE_PREFERENCES, type EnginePreference } from './conversion'

export type ThemePreference = 'light' | 'dark' | 'system'

export const ZOOM_STEPS = [85, 90, 100, 110, 115, 125] as const

export const KEYBIND_ACTIONS = [
  'addFiles',
  'startConversion',
  'openOutputDirectory',
  'toggleSettings',
  'openKeybinds',
  'selectAllQueue',
  'deleteSelected',
  'dismiss',
  'zoomIn',
  'zoomOut',
  'resetZoom'
] as const

export type KeybindAction = (typeof KEYBIND_ACTIONS)[number]

export type KeybindMap = Record<KeybindAction, string>

export const DEFAULT_KEYBINDS: KeybindMap = {
  addFiles: 'Ctrl+O',
  startConversion: 'Ctrl+Enter',
  openOutputDirectory: 'Ctrl+Shift+O',
  toggleSettings: 'Ctrl+,',
  openKeybinds: 'Ctrl+/',
  selectAllQueue: 'Ctrl+A',
  deleteSelected: 'Delete',
  dismiss: 'Escape',
  zoomIn: 'Ctrl++',
  zoomOut: 'Ctrl+-',
  resetZoom: 'Ctrl+0'
}

export interface AppSettings {
  preferredEngine: EnginePreference
  defaultOutputDirectory: string
  language: 'en'
  zoomPercent: number
  theme: ThemePreference
  keybinds: KeybindMap
}

export const DEFAULT_SETTINGS: AppSettings = {
  preferredEngine: 'auto',
  defaultOutputDirectory: '',
  language: 'en',
  zoomPercent: 100,
  theme: 'dark',
  keybinds: { ...DEFAULT_KEYBINDS }
}

const VALID_THEMES = new Set<string>(['light', 'dark', 'system'])
const VALID_ENGINES = new Set<string>(ENGINE_PREFERENCES)
const MODIFIER_TOKENS = new Set<string>(['Ctrl', 'Alt', 'Shift'])

export function splitShortcutTokens(shortcut: string): string[] {
  if (shortcut.endsWith('++')) {
    const prefix = shortcut.slice(0, -2)
    return prefix ? [...prefix.split('+'), '+'] : ['+']
  }
  return shortcut.split('+')
}

export function isValidShortcutString(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > 40) return false
  // Reject control characters
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i)
    if (code < 32 || code === 127) return false
  }

  const tokens = splitShortcutTokens(trimmed)
  if (tokens.length === 0 || tokens.some((token) => token.length === 0)) {
    return false
  }

  const keyToken = tokens[tokens.length - 1]
  if (MODIFIER_TOKENS.has(keyToken)) {
    return false
  }

  const seenModifiers = new Set<string>()
  for (let i = 0; i < tokens.length - 1; i++) {
    const mod = tokens[i]
    if (!MODIFIER_TOKENS.has(mod) || seenModifiers.has(mod)) {
      return false
    }
    seenModifiers.add(mod)
  }

  return true
}

export function sanitizeSettings(raw: unknown, base: AppSettings = DEFAULT_SETTINGS): AppSettings {
  const baseKeybinds: KeybindMap = { ...DEFAULT_KEYBINDS, ...base.keybinds }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...base, keybinds: baseKeybinds }
  }

  const record = raw as Record<string, unknown>

  const preferredEngine =
    typeof record.preferredEngine === 'string' && VALID_ENGINES.has(record.preferredEngine)
      ? (record.preferredEngine as EnginePreference)
      : base.preferredEngine

  const defaultOutputDirectory =
    typeof record.defaultOutputDirectory === 'string' &&
    !record.defaultOutputDirectory.includes('\0')
      ? record.defaultOutputDirectory
      : base.defaultOutputDirectory

  const zoomPercent =
    typeof record.zoomPercent === 'number' &&
    Number.isFinite(record.zoomPercent) &&
    ZOOM_STEPS.some((step) => step === record.zoomPercent)
      ? record.zoomPercent
      : base.zoomPercent

  const theme =
    typeof record.theme === 'string' && VALID_THEMES.has(record.theme)
      ? (record.theme as ThemePreference)
      : base.theme

  const nextKeybinds: KeybindMap = { ...baseKeybinds }
  if (
    typeof record.keybinds === 'object' &&
    record.keybinds !== null &&
    !Array.isArray(record.keybinds)
  ) {
    const rawKeybinds = record.keybinds as Record<string, unknown>
    for (const action of KEYBIND_ACTIONS) {
      const candidate = rawKeybinds[action]
      if (isValidShortcutString(candidate)) {
        nextKeybinds[action] = candidate.trim()
      }
    }
  }

  return {
    preferredEngine,
    defaultOutputDirectory,
    language: 'en',
    zoomPercent,
    theme,
    keybinds: nextKeybinds
  }
}

export function stepZoomPercent(current: number, direction: 'in' | 'out'): number {
  const index = ZOOM_STEPS.findIndex((step) => step === current)
  const fallbackIndex = ZOOM_STEPS.indexOf(100)
  const currentIndex = index === -1 ? fallbackIndex : index
  const nextIndex =
    direction === 'in'
      ? Math.min(ZOOM_STEPS.length - 1, currentIndex + 1)
      : Math.max(0, currentIndex - 1)
  return ZOOM_STEPS[nextIndex]
}
