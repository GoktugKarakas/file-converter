import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { QueueItem } from '../types/ui'
import { deriveConversionState, getRetryableIds, prepareBatch } from './batchLifecycle'
import {
  clearOperationalError,
  dismissInfoNotice,
  EMPTY_FEEDBACK,
  formatErrorMessage,
  resetFeedback,
  selectDirectorySafely,
  setInfoNotice,
  setOperationalError,
  updateInfoNotice
} from './operationalErrors'

function makeItem(overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    id: overrides.id ?? 'item-1',
    path: overrides.path ?? 'C:\\Docs\\report.docx',
    name: overrides.name ?? 'report.docx',
    extension: overrides.extension ?? 'docx',
    sizeBytes: overrides.sizeBytes ?? 1024,
    status: overrides.status ?? 'pending',
    ...overrides
  }
}

describe('formatErrorMessage', () => {
  test('extracts non-empty messages from errors and strings', () => {
    assert.equal(formatErrorMessage(new Error('Disk full')), 'Disk full')
    assert.equal(formatErrorMessage('  Permission denied  '), 'Permission denied')
    assert.equal(formatErrorMessage(404), '404')
  })

  test('falls back when message is empty or whitespace', () => {
    assert.equal(formatErrorMessage(new Error('   ')), 'An unexpected error occurred')
    assert.equal(formatErrorMessage('', 'Custom fallback'), 'Custom fallback')
  })
})

describe('operational error and informational notice separation', () => {
  test('tracks operational errors independently from informational notices', () => {
    const withPickerError = setOperationalError(EMPTY_FEEDBACK, 'select-files', 'Dialog failed')
    assert.deepEqual(withPickerError, {
      notice: null,
      error: { operation: 'select-files', message: 'Dialog failed' }
    })

    const withInfo = setInfoNotice(withPickerError, 'Skipped 1 duplicate file')
    assert.deepEqual(withInfo, {
      notice: 'Skipped 1 duplicate file',
      error: { operation: 'select-files', message: 'Dialog failed' }
    })

    const withUpdatedInfo = updateInfoNotice(withInfo, (prev) =>
      prev ? `${prev} · Ignored 1 folder` : 'Ignored 1 folder'
    )
    assert.equal(withUpdatedInfo.notice, 'Skipped 1 duplicate file · Ignored 1 folder')
    assert.deepEqual(withUpdatedInfo.error, withPickerError.error)

    const afterValidIntake = setInfoNotice(withUpdatedInfo, null)
    assert.equal(afterValidIntake.notice, null)
    assert.deepEqual(afterValidIntake.error, withPickerError.error)

    const afterDismissInfo = dismissInfoNotice(withInfo)
    assert.equal(afterDismissInfo.notice, null)
    assert.deepEqual(afterDismissInfo.error, withPickerError.error)
  })

  test('clears an operational error only on matching operation success, dismissal, or explicit reset', () => {
    const base = setInfoNotice(
      setOperationalError(EMPTY_FEEDBACK, 'open-output-directory', 'Folder missing'),
      'Skipped unsupported file: notes.txt'
    )

    assert.equal(clearOperationalError(base, 'select-files'), base)
    assert.equal(clearOperationalError(base, 'inspect-files'), base)
    assert.equal(clearOperationalError(base, 'select-output-directory'), base)

    const afterMatchingSuccess = clearOperationalError(base, 'open-output-directory')
    assert.deepEqual(afterMatchingSuccess, {
      notice: 'Skipped unsupported file: notes.txt',
      error: null
    })
    assert.equal(clearOperationalError(afterMatchingSuccess), afterMatchingSuccess)

    const afterDismissError = clearOperationalError(base)
    assert.deepEqual(afterDismissError, {
      notice: 'Skipped unsupported file: notes.txt',
      error: null
    })

    assert.deepEqual(resetFeedback(), EMPTY_FEEDBACK)
  })

  test('returns the same reference when setting an unchanged informational notice', () => {
    const state = setInfoNotice(EMPTY_FEEDBACK, 'Same notice')
    assert.equal(setInfoNotice(state, 'Same notice'), state)
  })
})

describe('selectDirectorySafely', () => {
  test('returns selected directory when picker resolves with a path', async () => {
    const result = await selectDirectorySafely(async () => 'C:\\Out')
    assert.deepEqual(result, { status: 'selected', directory: 'C:\\Out' })
  })

  test('returns cancelled when picker resolves with null', async () => {
    const result = await selectDirectorySafely(async () => null)
    assert.deepEqual(result, { status: 'cancelled' })
  })

  test('returns formatted error without throwing when picker rejects', async () => {
    const withMessage = await selectDirectorySafely(async () => {
      throw new Error('Dialog crashed')
    })
    assert.deepEqual(withMessage, { status: 'error', message: 'Dialog crashed' })

    const withBlankMessage = await selectDirectorySafely(async () => {
      throw new Error('   ')
    })
    assert.deepEqual(withBlankMessage, {
      status: 'error',
      message: 'An unexpected error occurred'
    })
  })
})

describe('lifecycle and retry isolation from operational errors', () => {
  test('operational errors do not alter idle, ready, or completed states when batchError is null', () => {
    const pickerError = setOperationalError(EMPTY_FEEDBACK, 'select-files', 'Picker failed')
    const openError = setOperationalError(EMPTY_FEEDBACK, 'open-output-directory', 'Open failed')

    assert.ok(pickerError.error !== null)
    assert.ok(openError.error !== null)

    assert.equal(
      deriveConversionState([], { isConverting: false, batchError: null, hasRunBatch: false }),
      'idle'
    )
    assert.equal(
      deriveConversionState([makeItem()], {
        isConverting: false,
        batchError: null,
        hasRunBatch: false
      }),
      'ready'
    )
    assert.equal(
      deriveConversionState([makeItem({ status: 'completed', outputPath: 'C:\\out\\r.pdf' })], {
        isConverting: false,
        batchError: null,
        hasRunBatch: true
      }),
      'completed'
    )
  })

  test('conversion submission failures still surface as failed or partial with accurate retry IDs', () => {
    const initialFailure = [
      makeItem({ id: '1', status: 'failed', error: 'IPC timeout' }),
      makeItem({ id: '2', status: 'failed', error: 'IPC timeout' })
    ]
    assert.equal(
      deriveConversionState(initialFailure, {
        isConverting: false,
        batchError: 'IPC timeout',
        hasRunBatch: true
      }),
      'failed'
    )
    assert.deepEqual(getRetryableIds(initialFailure), ['1', '2'])

    const retryQueue = {
      items: [
        makeItem({ id: '1', status: 'completed', outputPath: 'C:\\out\\a.pdf' }),
        makeItem({ id: '2', status: 'failed', error: 'Previous error' })
      ],
      removingIds: new Set<string>(),
      hasRunBatch: true
    }
    const prepared = prepareBatch(retryQueue, true)
    assert.deepEqual(
      prepared.submitted.map((item) => item.id),
      ['2']
    )

    const afterRetryFailure = prepared.items.map((item) =>
      item.id === '2' ? { ...item, status: 'failed' as const, error: 'Retry IPC error' } : item
    )
    assert.equal(
      deriveConversionState(afterRetryFailure, {
        isConverting: false,
        batchError: 'Retry IPC error',
        hasRunBatch: true
      }),
      'partial'
    )
    assert.deepEqual(getRetryableIds(afterRetryFailure), ['2'])
  })
})
