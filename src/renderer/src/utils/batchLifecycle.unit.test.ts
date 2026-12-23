import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { BatchItemResult, FileMetadata } from '../../../shared/conversion'
import type { QueueItem } from '../types/ui'
import {
  applyBatchFailureToQueue,
  applyBatchProgress,
  finishRemoval,
  formatIntakeNotice,
  prepareBatch,
  createSubmission,
  startRemoval,
  successfulDirectory,
  resolveFolderActions,
  applyBatchResultsToQueue,
  classifyIncomingFiles,
  deriveConversionState,
  findDuplicateOutputNames,
  formatCompactPath,
  formatFileSize,
  formatFooterStatus,
  getFormatBreakdown,
  getRetryableIds,
  summarizeBatch
} from './batchLifecycle'
import { stepZoomPercent } from '../../../shared/settings'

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

describe('deriveConversionState', () => {
  test('returns idle when queue is empty and not converting', () => {
    assert.equal(
      deriveConversionState([], { isConverting: false, batchError: null, hasRunBatch: false }),
      'idle'
    )
  })

  test('returns ready when files are queued before batch starts', () => {
    assert.equal(
      deriveConversionState([makeItem()], {
        isConverting: false,
        batchError: null,
        hasRunBatch: false
      }),
      'ready'
    )
  })

  test('returns converting while batch is active', () => {
    assert.equal(
      deriveConversionState([makeItem({ status: 'converting' })], {
        isConverting: true,
        batchError: null,
        hasRunBatch: true
      }),
      'converting'
    )
  })

  test('returns completed when all items succeeded', () => {
    assert.equal(
      deriveConversionState(
        [makeItem({ id: '1', status: 'completed' }), makeItem({ id: '2', status: 'completed' })],
        { isConverting: false, batchError: null, hasRunBatch: true }
      ),
      'completed'
    )
  })

  test('returns partial when some items succeeded and others failed or were cancelled', () => {
    assert.equal(
      deriveConversionState(
        [makeItem({ id: '1', status: 'completed' }), makeItem({ id: '2', status: 'failed' })],
        { isConverting: false, batchError: null, hasRunBatch: true }
      ),
      'partial'
    )
    assert.equal(
      deriveConversionState(
        [makeItem({ id: '1', status: 'completed' }), makeItem({ id: '2', status: 'cancelled' })],
        { isConverting: false, batchError: null, hasRunBatch: true }
      ),
      'partial'
    )
  })

  test('returns failed when no items succeeded and batch errored, failed, or cancelled', () => {
    assert.equal(
      deriveConversionState([makeItem({ status: 'failed' })], {
        isConverting: false,
        batchError: null,
        hasRunBatch: true
      }),
      'failed'
    )
    assert.equal(
      deriveConversionState([makeItem({ status: 'cancelled' })], {
        isConverting: false,
        batchError: null,
        hasRunBatch: true
      }),
      'failed'
    )
    assert.equal(
      deriveConversionState([makeItem({ status: 'pending' })], {
        isConverting: false,
        batchError: 'IPC failure',
        hasRunBatch: true
      }),
      'failed'
    )
  })
})

describe('mixed-format classification, duplicate detection, and retry merging', () => {
  test('accepts supported mixed formats, rejects unsupported, and deduplicates paths', () => {
    const incoming: FileMetadata[] = [
      { path: 'C:\\a\\notes.docx', name: 'notes.docx', extension: 'docx', sizeBytes: 100 },
      { path: 'C:\\a\\deck.pptx', name: 'deck.pptx', extension: 'PPTX', sizeBytes: 200 },
      { path: 'C:\\a\\sheet.xlsx', name: 'sheet.xlsx', extension: 'xlsx', sizeBytes: 300 },
      { path: 'C:\\a\\readme.txt', name: 'readme.txt', extension: 'txt', sizeBytes: 50 },
      { path: 'c:\\a\\NOTES.DOCX', name: 'NOTES.DOCX', extension: 'docx', sizeBytes: 100 },
      { path: 'C:\\a\\existing.docx', name: 'existing.docx', extension: 'docx', sizeBytes: 100 }
    ]

    const result = classifyIncomingFiles(incoming, new Set(['C:\\a\\existing.docx']))

    assert.equal(result.accepted.length, 3)
    assert.deepEqual(
      result.accepted.map((file) => file.extension),
      ['docx', 'pptx', 'xlsx']
    )
    assert.deepEqual(result.unsupported, ['readme.txt'])
    assert.equal(result.duplicates, 2)
  })

  test('detects duplicate output stems across mixed formats', () => {
    const items = [
      makeItem({ id: '1', name: 'Report.docx', extension: 'docx' }),
      makeItem({ id: '2', name: 'unique.xlsx', extension: 'xlsx' }),
      makeItem({ id: '3', name: 'report.pptx', extension: 'pptx' })
    ]

    const collisions = findDuplicateOutputNames(items)
    assert.deepEqual(Array.from(collisions).sort(), ['1', '3'])
    assert.deepEqual(getFormatBreakdown(items), ['DOCX', 'PPTX', 'XLSX'])
  })

  test('selects only failed and cancelled rows for retry', () => {
    const queue = [
      makeItem({ id: '1', status: 'pending' }),
      makeItem({ id: '2', status: 'failed' }),
      makeItem({ id: '3', status: 'converting' }),
      makeItem({ id: '4', status: 'completed' }),
      makeItem({ id: '5', status: 'cancelled' })
    ]

    assert.deepEqual(getRetryableIds(queue), ['2', '5'])
  })

  test('keeps a prior success between failed and cancelled retry results', () => {
    const queue = [
      makeItem({ id: '1', path: 'C:\\Docs\\first.docx', status: 'cancelled' }),
      makeItem({
        id: '2',
        status: 'completed',
        outputPath: 'C:\\out\\report.pdf',
        engine: 'libre-office'
      }),
      makeItem({ id: '3', path: 'C:\\Docs\\last.docx', status: 'failed' })
    ]
    const priorSuccess = { ...queue[1] }
    const results: BatchItemResult[] = [
      {
        success: false,
        request: { inputPath: queue[0].path, outputDirectory: 'C:\\out', targetFormat: 'pdf' },
        error: 'Export failed'
      },
      {
        success: false,
        request: { inputPath: queue[2].path, outputDirectory: 'C:\\out', targetFormat: 'pdf' },
        cancelled: true,
        error: 'Conversion cancelled'
      }
    ]

    const merged = applyBatchResultsToQueue(queue, getRetryableIds(queue), results)
    assert.deepEqual(merged, [
      { ...queue[0], status: 'failed', error: 'Export failed' },
      priorSuccess,
      { ...queue[2], status: 'cancelled', error: 'Conversion cancelled' }
    ])
    assert.equal(
      deriveConversionState(merged, { isConverting: false, batchError: null, hasRunBatch: true }),
      'partial'
    )
  })

  test('extracts retryable IDs and merges retry results without disturbing completed items', () => {
    const queue: QueueItem[] = [
      makeItem({
        id: '1',
        name: 'ok.docx',
        status: 'completed',
        outputPath: 'C:\\out\\ok.pdf',
        engine: 'libre-office'
      }),
      makeItem({ id: '2', name: 'bad.pptx', status: 'failed', error: 'Temp failure' }),
      makeItem({
        id: '3',
        name: 'stopped.xlsx',
        status: 'cancelled',
        error: 'Conversion cancelled'
      })
    ]

    const retryIds = getRetryableIds(queue)
    assert.deepEqual(retryIds, ['2', '3'])

    const retryResults: BatchItemResult[] = [
      {
        success: true,
        result: {
          inputPath: queue[1].path,
          outputPath: 'C:\\out\\bad.pdf',
          engine: 'ms-office'
        }
      },
      {
        success: true,
        result: {
          inputPath: queue[2].path,
          outputPath: 'C:\\out\\stopped.pdf',
          engine: 'ms-office'
        }
      }
    ]

    const merged = applyBatchResultsToQueue(queue, retryIds, retryResults)
    assert.equal(
      deriveConversionState(merged, { isConverting: false, batchError: null, hasRunBatch: true }),
      'completed'
    )
    const summary = summarizeBatch(merged)
    assert.equal(summary.succeeded, 3)
    assert.equal(summary.failed, 0)
    assert.equal(summary.cancelled, 0)
    assert.equal(summary.totalSizeBytes, 3072)
    assert.deepEqual(summary.enginesUsed.sort(), ['libre-office', 'ms-office'])
  })
})

describe('queue mutations during removal and submission', () => {
  const items = [
    makeItem({ id: 'a', status: 'failed' }),
    makeItem({ id: 'b', status: 'completed', outputPath: 'b.pdf' }),
    makeItem({ id: 'c', status: 'cancelled' }),
    makeItem({ id: 'd', status: 'failed' })
  ]
  const queue = { items, removingIds: new Set(['a', 'c']), hasRunBatch: true }

  test('start and retry use the same remaining rows before and after the exit timer', () => {
    const after = finishRemoval(queue, queue.removingIds)
    for (const retry of [false, true]) {
      const prepared = prepareBatch(queue, retry)
      assert.deepEqual(prepared, prepareBatch(after, retry))
      assert.deepEqual(
        prepared.items.map((item) => item.id),
        ['b', 'd']
      )
      assert.deepEqual(
        prepared.submitted.map((item) => item.id),
        retry ? ['d'] : ['b', 'd']
      )
    }
    assert.deepEqual(prepareBatch(queue, true).items[0], items[1])
    assert.equal(
      prepareBatch({ ...queue, removingIds: new Set(['a', 'c', 'd']) }, true).submitted.length,
      0
    )
    assert.equal(queue.items.length, 4)
  })

  test('last exit resets once and stale callbacks leave cleared and replacement queues alone', () => {
    const exiting = { ...queue, items: [items[0]], removingIds: new Set(['a']) }
    const cleared = finishRemoval(exiting, exiting.removingIds)
    assert.deepEqual(cleared, { items: [], removingIds: new Set(), hasRunBatch: false })
    assert.deepEqual(finishRemoval(exiting, exiting.removingIds), cleared)
    assert.equal(finishRemoval(cleared, exiting.removingIds), cleared)
    const replacement = { ...cleared, items: [makeItem({ id: 'new' })] }
    assert.equal(finishRemoval(replacement, exiting.removingIds), replacement)
  })

  test('progress and final results follow moved IDs and skip missing rows', () => {
    const ids = ['a', 'c', 'd']
    const moved = [items[3], items[1], items[0]]
    const event = {
      index: 2,
      status: 'failed' as const,
      inputPath: items[3].path,
      error: 'failed export'
    }
    const progress = applyBatchProgress(moved, ids[event.index], event)
    assert.deepEqual(progress, [{ ...items[3], error: event.error }, items[1], items[0]])
    assert.deepEqual(applyBatchProgress(progress, ids[1], event), progress)
    const results: BatchItemResult[] = ids.map((id) => ({
      success: true,
      result: { inputPath: id, outputPath: id + '.pdf', engine: 'ms-office' }
    }))
    const merged = applyBatchResultsToQueue(progress, ids, results)
    assert.deepEqual(
      merged.map((item) => item.outputPath),
      ['d.pdf', 'b.pdf', 'a.pdf']
    )
    assert.equal(merged[0].error, undefined)
    assert.equal(merged[1], items[1])
  })

  test('startRemoval filters editable remaining rows and composes with prepareBatch and finishRemoval', () => {
    const initial = {
      items: [items[0], items[1], items[2]],
      removingIds: new Set(['c']),
      hasRunBatch: true
    }
    const editable = new Set(['a', 'c'])
    const noop = startRemoval(initial, ['b', 'c', 'missing'], editable)
    assert.equal(noop.queue, initial)
    assert.equal(noop.exiting.size, 0)

    const started = startRemoval(initial, ['a', 'b', 'c', 'missing'], editable)
    assert.deepEqual([...started.exiting], ['a'])
    assert.deepEqual([...started.queue.removingIds].sort(), ['a', 'c'])
    assert.deepEqual(
      prepareBatch(started.queue, true).submitted.map((item) => item.id),
      []
    )

    const single = {
      items: [makeItem({ id: 'only', status: 'pending' })],
      removingIds: new Set<string>(),
      hasRunBatch: false
    }
    const exitingOnly = startRemoval(single, ['only'], new Set(['only']))
    assert.deepEqual(finishRemoval(exitingOnly.queue, exitingOnly.exiting), {
      items: [],
      removingIds: new Set(),
      hasRunBatch: false
    })
  })

  test('applyBatchFailureToQueue only fails submitted pending or converting rows', () => {
    const before: QueueItem[] = [
      makeItem({ id: 'prior', status: 'completed', outputPath: 'prior.pdf' }),
      makeItem({ id: 'done', status: 'completed', outputPath: 'done.pdf' }),
      makeItem({ id: 'pending', status: 'pending' }),
      makeItem({ id: 'active', status: 'converting' }),
      makeItem({ id: 'failed', status: 'failed', error: 'Earlier error' }),
      makeItem({ id: 'cancelled', status: 'cancelled', error: 'Cancelled' })
    ]
    const submittedIds = ['done', 'pending', 'active', 'failed', 'cancelled']
    const settled = applyBatchFailureToQueue(before, submittedIds, 'IPC failed')

    assert.equal(settled[0], before[0])
    assert.equal(settled[1], before[1])
    assert.deepEqual(settled[2], { ...before[2], status: 'failed', error: 'IPC failed' })
    assert.deepEqual(settled[3], { ...before[3], status: 'failed', error: 'IPC failed' })
    assert.equal(settled[4], before[4])
    assert.equal(settled[5], before[5])
    assert.equal(
      deriveConversionState(settled, {
        isConverting: false,
        batchError: 'IPC failed',
        hasRunBatch: true
      }),
      'partial'
    )

    const noSuccesses = applyBatchFailureToQueue(
      [makeItem({ id: 'only', status: 'converting' })],
      ['only'],
      'IPC failed'
    )
    assert.equal(
      deriveConversionState(noSuccesses, {
        isConverting: false,
        batchError: 'IPC failed',
        hasRunBatch: true
      }),
      'failed'
    )
  })
})

describe('formatIntakeNotice', () => {
  test('returns null when nothing was skipped', () => {
    assert.equal(formatIntakeNotice({ unsupported: [], duplicates: 0, overCapacity: 0 }), null)
    assert.equal(formatIntakeNotice({ unsupported: [], duplicates: 0, overCapacity: 0 }, 0), null)
  })

  test('formats unsupported, duplicate, over-capacity and folder skips with exact wording', () => {
    assert.equal(
      formatIntakeNotice({ unsupported: ['a.txt'], duplicates: 0, overCapacity: 0 }),
      'Skipped unsupported file: a.txt'
    )
    assert.equal(
      formatIntakeNotice({ unsupported: ['a.txt', 'b.md'], duplicates: 0, overCapacity: 0 }),
      'Skipped unsupported files: a.txt, b.md'
    )
    assert.equal(
      formatIntakeNotice({
        unsupported: ['a.txt', 'b.md', 'c.csv', 'd.rtf'],
        duplicates: 1,
        overCapacity: 1
      }),
      'Skipped unsupported files: a.txt, b.md +2 more · Skipped 1 duplicate file · Skipped 1 file because the queue limit is 100 files'
    )
    assert.equal(
      formatIntakeNotice({ unsupported: [], duplicates: 2, overCapacity: 3 }, 1),
      'Skipped 2 duplicate files · Skipped 3 files because the queue limit is 100 files · Ignored 1 folder'
    )
    assert.equal(
      formatIntakeNotice({ unsupported: [], duplicates: 0, overCapacity: 0 }, 1),
      'Ignored 1 folder or unreadable item'
    )
    assert.equal(
      formatIntakeNotice({ unsupported: [], duplicates: 0, overCapacity: 0 }, 3),
      'Ignored 3 folders or unreadable items'
    )
  })
})

describe('footer status and zoom helpers', () => {
  test('formats meaningful engine and batch status messages', () => {
    const engines = [
      { id: 'libre-office' as const, available: false },
      { id: 'ms-office' as const, available: true }
    ]

    assert.deepEqual(
      formatFooterStatus('idle', {
        total: 0,
        activeCompleted: 0,
        activeTotal: 0,
        succeeded: 0,
        failed: 0,
        cancelled: 0,
        enginePreference: 'auto',
        engineStatuses: engines
      }),
      { label: 'Ready · Microsoft Office', tone: 'success' }
    )

    assert.deepEqual(
      formatFooterStatus('idle', {
        total: 0,
        activeCompleted: 0,
        activeTotal: 0,
        succeeded: 0,
        failed: 0,
        cancelled: 0,
        enginePreference: 'libre-office',
        engineStatuses: engines
      }),
      { label: 'LibreOffice unavailable', tone: 'warning' }
    )

    assert.deepEqual(
      formatFooterStatus('idle', {
        total: 0,
        activeCompleted: 0,
        activeTotal: 0,
        succeeded: 0,
        failed: 0,
        cancelled: 0,
        enginePreference: 'auto',
        engineStatuses: [
          { id: 'libre-office', available: false },
          { id: 'ms-office', available: false }
        ]
      }),
      { label: 'No conversion engine detected', tone: 'warning' }
    )

    assert.deepEqual(
      formatFooterStatus('ready', {
        total: 3,
        activeCompleted: 0,
        activeTotal: 0,
        succeeded: 0,
        failed: 0,
        cancelled: 0,
        enginePreference: 'auto',
        engineStatuses: engines
      }),
      { label: '3 files queued · Microsoft Office', tone: 'success' }
    )

    assert.deepEqual(
      formatFooterStatus('converting', {
        total: 4,
        activeCompleted: 2,
        activeTotal: 4,
        succeeded: 2,
        failed: 0,
        cancelled: 0,
        enginePreference: 'auto',
        engineStatuses: engines
      }),
      { label: 'Converting 2 of 4', tone: 'accent' }
    )
  })

  test('steps zoom levels within configured bounds', () => {
    assert.equal(stepZoomPercent(100, 'in'), 110)
    assert.equal(stepZoomPercent(100, 'out'), 90)
    assert.equal(stepZoomPercent(125, 'in'), 125)
    assert.equal(stepZoomPercent(85, 'out'), 85)
  })
})

describe('formatting helpers', () => {
  test('formats file sizes and compact paths', () => {
    assert.equal(formatFileSize(null), '—')
    assert.equal(formatFileSize(512), '512 B')
    assert.equal(formatFileSize(240 * 1024), '240 KB')
    assert.equal(formatFileSize(Math.round(1.8 * 1024 * 1024)), '1.8 MB')
    assert.equal(formatCompactPath('C:\\Users\\Alice\\Documents\\Converted'), 'Documents/Converted')
    assert.equal(formatCompactPath('/home/alice/out'), 'alice/out')
  })
})

describe('submitted configuration', () => {
  const initial = [makeItem({ id: 'first' }), makeItem({ id: 'second', path: 'second.docx' })]
  const run = createSubmission(initial, 'auto', 'A', 'pdf')
  const success = (outputPath: string): BatchItemResult => ({
    success: true,
    result: { inputPath: 'report.docx', outputPath, engine: 'ms-office' }
  })
  const failure: BatchItemResult = {
    success: false,
    request: run.requests[1],
    error: 'Conversion failed'
  }
  const partial = applyBatchResultsToQueue(initial, run.ids, [success('A/report.pdf'), failure])
  const previous = successfulDirectory(partial, run, '')
  const { items, submitted } = prepareBatch(
    { items: partial, removingIds: new Set(), hasRunBatch: true },
    true
  )
  const retry = createSubmission(submitted, 'ms-office', 'B', 'pdf')

  test('each submission keeps its preference and destination', () => {
    assert.equal(run.enginePreference, 'auto')
    assert.deepEqual(
      run.requests.map((request) => request.outputDirectory),
      ['A', 'A']
    )
    assert.equal(retry.enginePreference, 'ms-office')
    assert.deepEqual(retry.requests, [
      { inputPath: 'second.docx', outputDirectory: 'B', targetFormat: 'pdf' }
    ])
    assert.equal(previous, 'A')
  })

  test('only new successes change the result folder and earlier paths survive', () => {
    const failed = applyBatchResultsToQueue(items, retry.ids, [
      { ...failure, request: retry.requests[0] }
    ])
    assert.equal(successfulDirectory(failed, retry, previous), 'A')
    assert.equal(failed[0].outputPath, 'A/report.pdf')
    const completed = applyBatchResultsToQueue(items, retry.ids, [success('B/second.pdf')])
    assert.equal(successfulDirectory(completed, retry, previous), 'B')
    assert.deepEqual(
      completed.map((item) => item.outputPath),
      ['A/report.pdf', 'B/second.pdf']
    )
  })

  test('the shortcut follows the result button when present and the configured folder otherwise', () => {
    for (const state of ['partial', 'completed'] as const) {
      assert.deepEqual(resolveFolderActions(state, 'B', previous), { result: 'A', shortcut: 'A' })
    }
    for (const state of ['idle', 'ready', 'converting', 'failed'] as const) {
      assert.deepEqual(resolveFolderActions(state, 'B', previous), { result: '', shortcut: 'B' })
    }
  })
})
