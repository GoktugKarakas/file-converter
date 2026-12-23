import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { ConversionState } from '../../../../shared/conversion'
import type { QueueItem } from '../../types/ui'
import { getBatchActions, hasEditableSelection } from '../batchActions'
import { resolveEffectiveEngine } from '../batchLifecycle'

function row(status: QueueItem['status']): QueueItem {
  return { id: status, status, path: status, name: status, extension: 'docx', sizeBytes: 1 }
}

const rows = {
  idle: [],
  ready: [row('pending')],
  converting: [row('converting'), row('failed')],
  completed: [row('completed')],
  partial: [row('completed'), row('failed'), row('cancelled')],
  failed: [row('failed')]
}

function actions(
  state: ConversionState,
  removing: string[] = [],
  overrides: { outputDirectory?: string; hasAvailableEngine?: boolean; isCancelling?: boolean } = {}
): ReturnType<typeof getBatchActions> {
  return getBatchActions({
    state,
    queue: {
      items: rows[state],
      removingIds: new Set(removing),
      hasRunBatch: state !== 'ready' && state !== 'idle'
    },
    hasAvailableEngine: true,
    outputDirectory: 'B',
    resultDirectory: 'A',
    isCancelling: false,
    ...overrides
  })
}

describe('batch actions', () => {
  test('deletion requires a selected editable row outside the removal animation', () => {
    const { editableIds } = actions('partial', ['failed'])
    assert.equal(hasEditableSelection(new Set(), editableIds), false)
    assert.equal(hasEditableSelection(new Set(['completed', 'failed']), editableIds), false)
    assert.equal(hasEditableSelection(new Set(['completed', 'cancelled']), editableIds), true)
  })

  for (const state of Object.keys(rows) as ConversionState[]) {
    test(state, () => {
      const result = actions(state)
      assert.equal(result.canConvert, state === 'ready')
      assert.equal(result.canRetry, state === 'partial' || state === 'failed')
      assert.equal(result.canCancel, state === 'converting')
      assert.equal(result.canClear, !['idle', 'converting'].includes(state))
      assert.equal(result.canAdd, ['idle', 'ready'].includes(state))
      assert.equal(result.canPickFiles, state !== 'converting')
      assert.equal(result.canChangeEngine, !['completed', 'converting'].includes(state))
      assert.equal(result.canChangeDirectory, state !== 'converting')
      assert.equal(result.folders.shortcut, ['partial', 'completed'].includes(state) ? 'A' : 'B')
      assert.deepEqual(
        [...result.editableIds],
        {
          idle: [],
          ready: ['pending'],
          converting: [],
          completed: [],
          partial: ['failed', 'cancelled'],
          failed: ['failed']
        }[state]
      )
    })
  }

  test('missing configuration blocks conversion and retry but keeps existing results accessible', () => {
    for (const override of [{ outputDirectory: '' }, { hasAvailableEngine: false }]) {
      assert.equal(actions('ready', [], override).canConvert, false)
      assert.equal(actions('failed', [], override).canRetry, false)
      assert.equal(actions('partial', [], override).canRetry, false)
      assert.equal(actions('partial', [], override).folders.shortcut, 'A')
    }
    assert.equal(actions('ready', [], { outputDirectory: '' }).folders.shortcut, '')
  })

  test('engine changes respect discovery and optimistic startup', () => {
    const statuses = [
      { id: 'ms-office', available: false },
      { id: 'libre-office', available: true }
    ] as const
    for (const preference of ['auto', 'ms-office'] as const) {
      const hasAvailableEngine = resolveEffectiveEngine(preference, statuses).available
      assert.equal(actions('partial', [], { hasAvailableEngine }).canRetry, preference === 'auto')
    }
    assert.equal(resolveEffectiveEngine('auto', []).available, true)
  })

  test('exiting rows cannot be selected, removed or submitted again', () => {
    const ready = actions('ready', ['pending'])
    assert.equal(ready.canConvert, false)
    assert.equal(ready.editableIds.size, 0)
    assert.equal(ready.canClear, true)
    const partial = actions('partial', ['failed'])
    assert.deepEqual([...partial.editableIds], ['cancelled'])
    assert.equal(partial.canRetry, true)
    assert.equal(actions('partial', ['failed', 'cancelled']).canRetry, false)
    assert.equal(actions('failed', ['failed']).canRetry, false)
  })

  test('cancellation remains disabled while pending', () => {
    assert.equal(actions('converting', [], { isCancelling: true }).canCancel, false)
  })
})
