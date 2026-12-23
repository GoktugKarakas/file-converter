import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { ConversionState } from '../../../../shared/conversion'
import type { QueueItem } from '../../types/ui'
import { getBatchActions } from '../batchActions'
import {
  type ConversionActionBarPresentation,
  getConversionActionPresentation,
  getConvertButtonLabel
} from '../conversionActions'

const START_SHORTCUT = 'Mod+Enter'
const OPEN_FOLDER_SHORTCUT = 'Mod+Shift+O'

function row(id: string, status: QueueItem['status']): QueueItem {
  return { id, status, path: id, name: id, extension: 'docx', sizeBytes: 1 }
}

const rowsByState: Record<ConversionState, QueueItem[]> = {
  idle: [],
  ready: [row('a', 'pending'), row('b', 'pending')],
  converting: [row('a', 'converting'), row('b', 'failed')],
  completed: [row('a', 'completed')],
  partial: [row('a', 'completed'), row('b', 'failed'), row('c', 'cancelled')],
  failed: [row('a', 'failed')]
}

function present(
  state: ConversionState,
  overrides: {
    items?: QueueItem[]
    removing?: string[]
    outputDirectory?: string
    resultDirectory?: string
    hasAvailableEngine?: boolean
    isCancelling?: boolean
    canClear?: boolean
  } = {}
): ConversionActionBarPresentation {
  const outputDirectory = overrides.outputDirectory ?? 'B'
  const resultDirectory = overrides.resultDirectory ?? 'A'
  const hasAvailableEngine = overrides.hasAvailableEngine ?? true
  const isCancelling = overrides.isCancelling ?? false
  const actions = getBatchActions({
    state,
    queue: {
      items: overrides.items ?? rowsByState[state],
      removingIds: new Set(overrides.removing ?? []),
      hasRunBatch: state !== 'idle' && state !== 'ready'
    },
    outputDirectory,
    resultDirectory,
    hasAvailableEngine,
    isCancelling
  })

  return getConversionActionPresentation({
    state,
    fileCount: actions.editableIds.size,
    hasOutputDirectory: Boolean(outputDirectory),
    hasAvailableEngine,
    resultDirectory: actions.folders.result,
    canConvert: actions.canConvert,
    canRetry: actions.canRetry,
    canCancel: actions.canCancel,
    canClear: overrides.canClear ?? actions.canClear,
    isCancelling,
    startConversionShortcut: START_SHORTCUT,
    openOutputDirectoryShortcut: OPEN_FOLDER_SHORTCUT
  })
}

describe('getConvertButtonLabel', () => {
  test('applies precedence order and pluralization', () => {
    assert.equal(getConvertButtonLabel(0, false, false), 'Select files to convert')
    assert.equal(getConvertButtonLabel(2, false, false), 'Select an output folder')
    assert.equal(getConvertButtonLabel(2, true, false), 'No conversion engine available')
    assert.equal(getConvertButtonLabel(1, true, true), 'Convert 1 file')
    assert.equal(getConvertButtonLabel(3, true, true), 'Convert 3 files')
  })
})

describe('getConversionActionPresentation', () => {
  test('idle shows disabled muted convert action with start shortcut', () => {
    assert.deepEqual(present('idle'), {
      layout: 'single',
      actions: [
        {
          id: 'convert',
          label: 'Select files to convert',
          emphasis: 'primary',
          disabledTone: 'muted',
          disabled: true,
          tooltip: {
            label: 'Start conversion',
            shortcut: START_SHORTCUT
          }
        }
      ]
    })
  })

  test('ready reflects file count, missing config, and pending removals', () => {
    assert.deepEqual(present('ready', { items: [row('a', 'pending')] }), {
      layout: 'single',
      actions: [
        {
          id: 'convert',
          label: 'Convert 1 file',
          emphasis: 'primary',
          disabledTone: 'muted',
          disabled: false,
          tooltip: {
            label: 'Start conversion',
            shortcut: START_SHORTCUT
          }
        }
      ]
    })

    const multiple = present('ready')
    assert.equal(multiple.actions[0].label, 'Convert 2 files')
    assert.equal(multiple.actions[0].disabled, false)

    const missingOutput = present('ready', { outputDirectory: '' })
    assert.equal(missingOutput.actions[0].label, 'Select an output folder')
    assert.equal(missingOutput.actions[0].disabled, true)

    const missingEngine = present('ready', { hasAvailableEngine: false })
    assert.equal(missingEngine.actions[0].label, 'No conversion engine available')
    assert.equal(missingEngine.actions[0].disabled, true)

    const allRemoving = present('ready', { removing: ['a', 'b'] })
    assert.equal(allRemoving.actions[0].label, 'Select files to convert')
    assert.equal(allRemoving.actions[0].disabled, true)
  })

  test('converting shows cancel action and disables it while cancelling', () => {
    assert.deepEqual(present('converting'), {
      layout: 'single',
      actions: [
        {
          id: 'cancel',
          label: 'Cancel conversion',
          emphasis: 'secondary',
          disabledTone: 'opacity',
          disabled: false
        }
      ]
    })

    assert.deepEqual(present('converting', { isCancelling: true }), {
      layout: 'single',
      actions: [
        {
          id: 'cancel',
          label: 'Cancelling...',
          emphasis: 'secondary',
          disabledTone: 'opacity',
          disabled: true
        }
      ]
    })
  })

  test('completed shows Convert more and Open output folder actions', () => {
    assert.deepEqual(present('completed'), {
      layout: 'split',
      actions: [
        {
          id: 'clear',
          label: 'Convert more',
          emphasis: 'secondary',
          disabledTone: 'none',
          disabled: false
        },
        {
          id: 'openOutputFolder',
          label: 'Open output folder',
          emphasis: 'primary',
          disabledTone: 'opacity',
          disabled: false,
          icon: 'folder',
          tooltip: {
            label: 'Open latest successful output folder: A',
            shortcut: OPEN_FOLDER_SHORTCUT
          }
        }
      ]
    })

    const noResultDirectory = present('completed', { resultDirectory: '' })
    assert.equal(noResultDirectory.actions[0].disabled, false)
    assert.equal(noResultDirectory.actions[1].disabled, true)
    assert.deepEqual(noResultDirectory.actions[1].tooltip, {
      label: 'Open latest successful output folder: ',
      shortcut: OPEN_FOLDER_SHORTCUT
    })
  })

  test('partial shows secondary Retry failed and primary Open output folder without clear', () => {
    const normal = present('partial')
    assert.deepEqual(normal, {
      layout: 'split',
      actions: [
        {
          id: 'retry',
          label: 'Retry failed',
          emphasis: 'secondary',
          disabledTone: 'opacity',
          disabled: false,
          icon: 'refresh',
          tooltip: {
            label: 'Retry failed items',
            shortcut: START_SHORTCUT
          }
        },
        {
          id: 'openOutputFolder',
          label: 'Open output folder',
          emphasis: 'primary',
          disabledTone: 'opacity',
          disabled: false,
          icon: 'folder',
          tooltip: {
            label: 'Open latest successful output folder: A',
            shortcut: OPEN_FOLDER_SHORTCUT
          }
        }
      ]
    })
    assert.equal(
      normal.actions.some((action) => action.id === 'clear'),
      false
    )

    for (const overrides of [
      { outputDirectory: '' },
      { hasAvailableEngine: false },
      { removing: ['b', 'c'] }
    ]) {
      const blocked = present('partial', overrides)
      assert.equal(blocked.actions[0].disabled, true)
      assert.equal(blocked.actions[1].disabled, false)
    }
  })

  test('failed shows Clear and primary Retry failed actions', () => {
    assert.deepEqual(present('failed'), {
      layout: 'split',
      actions: [
        {
          id: 'clear',
          label: 'Clear',
          emphasis: 'secondary',
          disabledTone: 'none',
          disabled: false
        },
        {
          id: 'retry',
          label: 'Retry failed',
          emphasis: 'primary',
          disabledTone: 'opacity',
          disabled: false,
          icon: 'refresh',
          tooltip: {
            label: 'Retry failed items',
            shortcut: START_SHORTCUT
          }
        }
      ]
    })

    const retryBlocked = present('failed', { hasAvailableEngine: false })
    assert.equal(retryBlocked.actions[0].disabled, false)
    assert.equal(retryBlocked.actions[1].disabled, true)

    const clearBlocked = present('failed', { canClear: false })
    assert.equal(clearBlocked.actions[0].disabled, true)
    assert.equal(clearBlocked.actions[0].disabledTone, 'none')
  })
})
