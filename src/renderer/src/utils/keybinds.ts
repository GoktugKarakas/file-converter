import {
  DEFAULT_KEYBINDS,
  KEYBIND_ACTIONS,
  splitShortcutTokens,
  type KeybindAction,
  type KeybindMap
} from '../../../shared/settings'

export type KeybindCategory = 'Files & Conversion' | 'Queue' | 'Navigation & View'

export interface KeybindDefinition {
  action: KeybindAction
  category: KeybindCategory
  label: string
  description: string
}

export const KEYBIND_DEFINITIONS: readonly KeybindDefinition[] = [
  {
    action: 'addFiles',
    category: 'Files & Conversion',
    label: 'Add files',
    description: 'Open the file picker to add documents to the queue'
  },
  {
    action: 'startConversion',
    category: 'Files & Conversion',
    label: 'Start conversion / Retry',
    description: 'Start converting queued files or retry failed ones'
  },
  {
    action: 'openOutputDirectory',
    category: 'Files & Conversion',
    label: 'Open output folder',
    description: 'Reveal the destination directory in your file manager'
  },
  {
    action: 'selectAllQueue',
    category: 'Queue',
    label: 'Select all items',
    description: 'Select every file when the conversion queue is focused'
  },
  {
    action: 'deleteSelected',
    category: 'Queue',
    label: 'Remove selected items',
    description: 'Delete selected files when the conversion queue is focused'
  },
  {
    action: 'toggleSettings',
    category: 'Navigation & View',
    label: 'Toggle settings',
    description: 'Open or close the settings drawer'
  },
  {
    action: 'openKeybinds',
    category: 'Navigation & View',
    label: 'Keyboard shortcuts',
    description: 'Open this keyboard shortcuts menu'
  },
  {
    action: 'dismiss',
    category: 'Navigation & View',
    label: 'Dismiss / Close',
    description: 'Close open dialogs, settings, notices, or clear selection'
  },
  {
    action: 'zoomIn',
    category: 'Navigation & View',
    label: 'Zoom in',
    description: 'Increase interface scale'
  },
  {
    action: 'zoomOut',
    category: 'Navigation & View',
    label: 'Zoom out',
    description: 'Decrease interface scale'
  },
  {
    action: 'resetZoom',
    category: 'Navigation & View',
    label: 'Reset zoom',
    description: 'Restore interface scale to 100%'
  }
]

export interface KeyboardEventLike {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

const IGNORED_KEYS = new Set<string>(['Control', 'Shift', 'Alt', 'Meta', 'Tab', 'Dead'])

const SHIFTED_SYMBOLS = new Set<string>([
  '+',
  '!',
  '@',
  '#',
  '$',
  '%',
  '^',
  '&',
  '*',
  '(',
  ')',
  '_',
  '{',
  '}',
  '|',
  ':',
  '"',
  '<',
  '>',
  '?',
  '~'
])

function normalizeKeyToken(key: string, hasPrimaryModifier: boolean): string {
  if (key === ' ') return 'Space'
  if (key === '=' && hasPrimaryModifier) return '+'
  if (key.length === 1) {
    return /^[a-z]$/i.test(key) ? key.toUpperCase() : key
  }
  return key
}

export function eventToShortcut(event: KeyboardEventLike): string | null {
  if (!event.key || IGNORED_KEYS.has(event.key)) {
    return null
  }

  const hasCtrl = event.ctrlKey || event.metaKey
  const keyToken = normalizeKeyToken(event.key, hasCtrl)
  const parts: string[] = []

  if (hasCtrl) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey && !SHIFTED_SYMBOLS.has(keyToken)) {
    parts.push('Shift')
  }

  parts.push(keyToken)
  return parts.join('+')
}

export function matchesShortcut(event: KeyboardEventLike, shortcut: string): boolean {
  if (!shortcut) return false
  const tokens = splitShortcutTokens(shortcut.trim())
  if (tokens.length === 0) return false

  const expectedKey = tokens[tokens.length - 1]
  const modifierSet = new Set(tokens.slice(0, -1))
  const expectCtrl = modifierSet.has('Ctrl')
  const expectAlt = modifierSet.has('Alt')
  const expectShift = modifierSet.has('Shift')

  const actualCtrl = event.ctrlKey || event.metaKey
  if (actualCtrl !== expectCtrl || event.altKey !== expectAlt) {
    return false
  }

  const normalizedActual = normalizeKeyToken(event.key, actualCtrl)
  const keyMatches =
    normalizedActual.toLowerCase() === expectedKey.toLowerCase() ||
    (expectedKey === 'Delete' &&
      !expectCtrl &&
      !expectAlt &&
      !expectShift &&
      event.key === 'Backspace')

  if (!keyMatches) {
    return false
  }

  if (SHIFTED_SYMBOLS.has(expectedKey) && !expectShift) {
    return true
  }

  return event.shiftKey === expectShift
}

export function findKeybindConflict(
  keybinds: KeybindMap,
  targetAction: KeybindAction,
  candidate: string
): KeybindAction | null {
  const normalizedCandidate = candidate.trim().toLowerCase()
  for (const action of KEYBIND_ACTIONS) {
    if (action === targetAction) continue
    if (keybinds[action].trim().toLowerCase() === normalizedCandidate) {
      return action
    }
  }
  return null
}

export function formatShortcutDisplay(shortcut: string, platform?: string): string {
  const globalWindow = (globalThis as { window?: { api?: { platform?: string } } }).window
  const resolvedPlatform = platform ?? globalWindow?.api?.platform
  const isMac = resolvedPlatform === 'darwin'
  const tokens = splitShortcutTokens(shortcut)

  const formatted = tokens.map((token) => {
    if (token === 'Ctrl') return isMac ? '⌘' : 'Ctrl'
    if (token === 'Shift') return isMac ? '⇧' : 'Shift'
    if (token === 'Alt') return isMac ? '⌥' : 'Alt'
    if (token === 'Escape') return 'Esc'
    if (token === 'Delete') return 'Del'
    return token
  })

  return isMac ? formatted.join('') : formatted.join('+')
}

export function areKeybindsDefault(keybinds: KeybindMap): boolean {
  return KEYBIND_ACTIONS.every((action) => keybinds[action] === DEFAULT_KEYBINDS[action])
}
