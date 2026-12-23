import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { BatchItemResult, FileMetadata } from '../../../shared/conversion'
import type { QueueItem } from '../types/ui'
import {
  applyBatchResultsToQueue,
  classifyIncomingFiles,
  deriveConversionState,
  findDuplicateOutputNames,
  formatCompactPath,
  formatFileSize,
  formatFooterStatus,
  getFormatBreakdown,
  getRetryableIndices,
  summarizeBatch
} from './batchLifecycle'
import { stepZoomPercent } from './settingsStorage'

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

    assert.deepEqual(getRetryableIndices(queue), [1, 4])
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

    const merged = applyBatchResultsToQueue(queue, getRetryableIndices(queue), results)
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

  test('extracts retryable indices and merges retry results without disturbing completed items', () => {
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

    const retryIndices = getRetryableIndices(queue)
    assert.deepEqual(retryIndices, [1, 2])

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

    const merged = applyBatchResultsToQueue(queue, retryIndices, retryResults)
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
