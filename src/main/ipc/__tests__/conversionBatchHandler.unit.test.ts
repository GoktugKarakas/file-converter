import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, test } from 'node:test'

import {
  createBatchConversionController,
  createBatchConversionHandler,
  isConversionRequest,
  isEnginePreference
} from '../conversionBatchHandler'
import {
  MAX_BATCH_SIZE,
  type BatchItemResult,
  type ConversionRequest
} from '../../../shared/conversion'

function makeRequest(overrides: Partial<ConversionRequest> = {}): ConversionRequest {
  return {
    inputPath: path.resolve('input', 'report.docx'),
    outputDirectory: path.resolve('output'),
    targetFormat: 'pdf',
    ...overrides
  }
}

describe('isConversionRequest', () => {
  test('accepts valid absolute paths and supported target format', () => {
    assert.equal(isConversionRequest(makeRequest()), true)
  })

  test('rejects relative, whitespace-only, and NUL-containing paths', () => {
    assert.equal(isConversionRequest(makeRequest({ inputPath: 'relative/report.docx' })), false)
    assert.equal(isConversionRequest(makeRequest({ outputDirectory: 'relative/output' })), false)
    assert.equal(isConversionRequest(makeRequest({ inputPath: '   ' })), false)
    assert.equal(isConversionRequest(makeRequest({ outputDirectory: '\t\n' })), false)
    assert.equal(
      isConversionRequest(makeRequest({ inputPath: `${path.resolve('report.docx')}\0.pdf` })),
      false
    )
    assert.equal(
      isConversionRequest(makeRequest({ outputDirectory: `${path.resolve('output')}\0` })),
      false
    )
  })

  test('rejects unsupported target formats and non-object inputs', () => {
    assert.equal(isConversionRequest({ ...makeRequest(), targetFormat: 'txt' }), false)
    assert.equal(isConversionRequest(null), false)
    assert.equal(isConversionRequest('not-an-object'), false)
  })
})

describe('createBatchConversionHandler', () => {
  test('delegates valid requests to convertBatch', async () => {
    const requests = [makeRequest()]
    const expected: BatchItemResult[] = [
      {
        success: true,
        result: {
          inputPath: requests[0].inputPath,
          outputPath: path.join(requests[0].outputDirectory, 'report.pdf'),
          engine: 'libre-office'
        }
      }
    ]

    const handler = createBatchConversionHandler(async (received) => {
      assert.deepEqual(received, requests)
      return expected
    })

    assert.deepEqual(await handler(requests), expected)
  })

  test('rejects non-arrays, invalid requests, and oversized batches', async () => {
    const handler = createBatchConversionHandler(async () => [])

    await assert.rejects(handler('bad'), /Invalid conversion batch requests/)
    await assert.rejects(handler([makeRequest({ inputPath: 'relative.docx' })]), /Invalid/)
    await assert.rejects(
      handler(Array.from({ length: MAX_BATCH_SIZE + 1 }, () => makeRequest())),
      /Invalid conversion batch requests/
    )
  })

  test('rejects overlapping batches and resets the guard after resolve or reject', async () => {
    let resolveFirst!: (results: BatchItemResult[]) => void
    let callCount = 0

    const handler = createBatchConversionHandler(() => {
      callCount++
      if (callCount === 1) {
        return new Promise((resolve) => {
          resolveFirst = resolve
        })
      }
      if (callCount === 2) {
        return Promise.reject(new Error('Batch exploded'))
      }
      return Promise.resolve([])
    })

    const firstPromise = handler([makeRequest()])
    await assert.rejects(handler([makeRequest()]), /already in progress/)

    resolveFirst([])
    assert.deepEqual(await firstPromise, [])

    await assert.rejects(handler([makeRequest()]), /Batch exploded/)
    assert.deepEqual(await handler([makeRequest()]), [])
    assert.equal(callCount, 3)
  })
})

describe('isEnginePreference and createBatchConversionController', () => {
  test('validates supported engine preferences', () => {
    assert.equal(isEnginePreference('auto'), true)
    assert.equal(isEnginePreference('libre-office'), true)
    assert.equal(isEnginePreference('ms-office'), true)
    assert.equal(isEnginePreference('unknown'), false)
    assert.equal(isEnginePreference(123), false)
  })

  test('validates preferredEngineId and supports cancelling an active batch', async () => {
    let observedSignal: AbortSignal | undefined
    let finishBatch!: (results: BatchItemResult[]) => void

    const controller = createBatchConversionController((_requests, options) => {
      observedSignal = options.signal
      assert.equal(options.preferredEngineId, 'ms-office')
      return new Promise((resolve) => {
        finishBatch = resolve
      })
    })

    assert.equal(controller.cancel(), false)
    await assert.rejects(
      controller.handleBatch([makeRequest()], 'invalid-engine'),
      /Invalid conversion engine preference/
    )

    const batchPromise = controller.handleBatch([makeRequest()], 'ms-office')
    assert.equal(observedSignal?.aborted, false)
    assert.equal(controller.cancel(), true)
    assert.equal(observedSignal?.aborted, true)

    finishBatch([])
    assert.deepEqual(await batchPromise, [])
    assert.equal(controller.cancel(), false)
  })
})
