import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { DEFAULT_KEYBINDS, DEFAULT_SETTINGS, sanitizeSettings } from '../../../../shared/settings'
import {
  areKeybindsDefault,
  eventToShortcut,
  findKeybindConflict,
  formatShortcutDisplay,
  matchesShortcut
} from '../keybinds'

describe('keybinds utilities', () => {
  test('normalizes keyboard events into canonical shortcut strings', () => {
    assert.equal(
      eventToShortcut({ key: 'o', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }),
      'Ctrl+O'
    )
    assert.equal(
      eventToShortcut({ key: 'o', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true }),
      'Ctrl+Shift+O'
    )
    assert.equal(
      eventToShortcut({ key: '=', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }),
      'Ctrl++'
    )
    assert.equal(
      eventToShortcut({ key: '+', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true }),
      'Ctrl++'
    )
    assert.equal(
      eventToShortcut({
        key: 'Control',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false
      }),
      null
    )
    assert.equal(
      eventToShortcut({
        key: 'Tab',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false
      }),
      null
    )
  })

  test('matches shortcuts across Ctrl/Meta, zoom plus variants, and Delete/Backspace', () => {
    assert.equal(
      matchesShortcut(
        { key: 'o', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false },
        'Ctrl+O'
      ),
      true
    )
    assert.equal(
      matchesShortcut(
        { key: 'o', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true },
        'Ctrl+O'
      ),
      false
    )
    assert.equal(
      matchesShortcut(
        { key: '=', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
        'Ctrl++'
      ),
      true
    )
    assert.equal(
      matchesShortcut(
        { key: '+', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true },
        'Ctrl++'
      ),
      true
    )
    assert.equal(
      matchesShortcut(
        { key: 'Backspace', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false },
        'Delete'
      ),
      true
    )
  })

  test('detects conflicts and formats display labels per platform', () => {
    assert.equal(findKeybindConflict(DEFAULT_KEYBINDS, 'addFiles', 'Ctrl+Enter'), 'startConversion')
    assert.equal(findKeybindConflict(DEFAULT_KEYBINDS, 'addFiles', 'Ctrl+O'), null)
    assert.equal(findKeybindConflict(DEFAULT_KEYBINDS, 'addFiles', 'Ctrl+Alt+P'), null)

    assert.equal(formatShortcutDisplay('Ctrl+Shift+O', 'win32'), 'Ctrl+Shift+O')
    assert.equal(formatShortcutDisplay('Ctrl+Shift+O', 'darwin'), '⌘⇧O')
    assert.equal(formatShortcutDisplay('Escape', 'win32'), 'Esc')
    assert.equal(formatShortcutDisplay('Delete', 'win32'), 'Del')
    assert.equal(formatShortcutDisplay('Ctrl++', 'win32'), 'Ctrl++')

    assert.equal(areKeybindsDefault(DEFAULT_KEYBINDS), true)
    assert.equal(areKeybindsDefault({ ...DEFAULT_KEYBINDS, addFiles: 'Ctrl+Alt+O' }), false)
  })

  test('sanitizeSettings preserves valid fields and rejects invalid shortcuts', () => {
    const sanitized = sanitizeSettings(
      {
        theme: 'light',
        zoomPercent: 125,
        keybinds: {
          addFiles: 'Ctrl+Shift+A',
          openKeybinds: 'Shift'
        }
      },
      DEFAULT_SETTINGS
    )

    assert.equal(sanitized.theme, 'light')
    assert.equal(sanitized.zoomPercent, 125)
    assert.equal(sanitized.keybinds.addFiles, 'Ctrl+Shift+A')
    assert.equal(sanitized.keybinds.openKeybinds, DEFAULT_KEYBINDS.openKeybinds)
  })
})
