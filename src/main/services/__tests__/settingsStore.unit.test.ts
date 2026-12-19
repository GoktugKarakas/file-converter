import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'

import { DEFAULT_KEYBINDS, DEFAULT_SETTINGS } from '../../../shared/settings'
import { SettingsStore } from '../settingsStore'

describe('SettingsStore', () => {
  let root: string
  let filePath: string

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'settings-store-test-'))
    filePath = path.join(root, 'settings.json')
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  test('returns defaults when settings file does not exist', async () => {
    const store = new SettingsStore(filePath)
    assert.deepEqual(await store.load(), DEFAULT_SETTINGS)
    assert.deepEqual(store.loadSync(), DEFAULT_SETTINGS)
  })

  test('persists and reloads user settings and custom keybinds across instances', async () => {
    const outputDir = path.resolve(root, 'out')
    const storeA = new SettingsStore(filePath)

    const updated = await storeA.update({
      preferredEngine: 'ms-office',
      defaultOutputDirectory: outputDir,
      zoomPercent: 115,
      theme: 'light',
      keybinds: {
        addFiles: 'Ctrl+Shift+A',
        toggleSettings: 'Ctrl+K'
      }
    })

    assert.equal(updated.preferredEngine, 'ms-office')
    assert.equal(updated.defaultOutputDirectory, outputDir)
    assert.equal(updated.zoomPercent, 115)
    assert.equal(updated.theme, 'light')
    assert.equal(updated.keybinds.addFiles, 'Ctrl+Shift+A')
    assert.equal(updated.keybinds.toggleSettings, 'Ctrl+K')
    assert.equal(updated.keybinds.startConversion, DEFAULT_KEYBINDS.startConversion)

    const storeB = new SettingsStore(filePath)
    assert.deepEqual(await storeB.load(), updated)

    const storeC = new SettingsStore(filePath)
    assert.deepEqual(storeC.loadSync(), updated)
  })

  test('recovers safely from corrupted JSON and invalid field values', async () => {
    await writeFile(filePath, '{not valid json', 'utf8')
    const corrupted = new SettingsStore(filePath)
    assert.deepEqual(await corrupted.load(), DEFAULT_SETTINGS)

    await writeFile(
      filePath,
      JSON.stringify({
        preferredEngine: 'unknown-engine',
        defaultOutputDirectory: 'relative/path',
        zoomPercent: 999,
        theme: 'purple',
        keybinds: {
          addFiles: 'Ctrl',
          zoomIn: 'Ctrl+Shift+Z'
        }
      }),
      'utf8'
    )

    const invalid = new SettingsStore(filePath)
    const loaded = await invalid.load()
    assert.equal(loaded.preferredEngine, DEFAULT_SETTINGS.preferredEngine)
    assert.equal(loaded.defaultOutputDirectory, '')
    assert.equal(loaded.zoomPercent, DEFAULT_SETTINGS.zoomPercent)
    assert.equal(loaded.theme, DEFAULT_SETTINGS.theme)
    assert.equal(loaded.keybinds.addFiles, DEFAULT_KEYBINDS.addFiles)
    assert.equal(loaded.keybinds.zoomIn, 'Ctrl+Shift+Z')
  })

  test('serializes concurrent updates without losing fields', async () => {
    const store = new SettingsStore(filePath)
    const outputDir = path.resolve(root, 'converted')

    await Promise.all([
      store.update({ theme: 'light' }),
      store.update({ zoomPercent: 110 }),
      store.update({ defaultOutputDirectory: outputDir }),
      store.update({ preferredEngine: 'libre-office' }),
      store.update({ keybinds: { openKeybinds: 'Ctrl+Shift+K' } })
    ])

    const reloaded = new SettingsStore(filePath)
    const loaded = await reloaded.load()
    assert.equal(loaded.theme, 'light')
    assert.equal(loaded.zoomPercent, 110)
    assert.equal(loaded.defaultOutputDirectory, outputDir)
    assert.equal(loaded.preferredEngine, 'libre-office')
    assert.equal(loaded.keybinds.openKeybinds, 'Ctrl+Shift+K')
  })
})
