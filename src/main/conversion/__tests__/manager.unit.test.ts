import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, test } from 'node:test'

import { ConversionManager } from '../manager'
import type { ConversionEngine } from '../types'
import type {
  BatchProgressEvent,
  ConversionRequest,
  ConversionResult
} from '../../../shared/conversion'
import type { Logger, LogContext } from '../../../shared/logger'

type LoggedEvent = {
  level: 'debug' | 'info' | 'warn' | 'error'
  event: string
  context?: LogContext
}

function makeLogger(): { logger: Logger; events: LoggedEvent[] } {
  const events: LoggedEvent[] = []
  const logger: Logger = {
    debug: (event, context) => events.push({ level: 'debug', event, context }),
    info: (event, context) => events.push({ level: 'info', event, context }),
    warn: (event, context) => events.push({ level: 'warn', event, context }),
    error: (event, context) => events.push({ level: 'error', event, context })
  }
  return { logger, events }
}

function makeRequest(name: string, outputDirectory = path.resolve('output')): ConversionRequest {
  return {
    inputPath: path.resolve('input', name),
    outputDirectory,
    targetFormat: 'pdf'
  }
}

function makeEngine(
  options: {
    id?: string
    available?: boolean
    availabilityError?: Error
    supports?: (source: string, target: string) => boolean
    convert?: (request: ConversionRequest) => Promise<ConversionResult>
  } = {}
): {
  engine: ConversionEngine
  calls: {
    availability: number
    supports: Array<{ source: string; target: string }>
    conversions: ConversionRequest[]
  }
} {
  const calls = {
    availability: 0,
    supports: [] as Array<{ source: string; target: string }>,
    conversions: [] as ConversionRequest[]
  }

  const engine: ConversionEngine = {
    id: options.id ?? 'libre-office',
    async isAvailable() {
      calls.availability++
      if (options.availabilityError) throw options.availabilityError
      return options.available ?? true
    },
    supports(source, target) {
      calls.supports.push({ source, target })
      return options.supports?.(source, target) ?? (source === 'docx' && target === 'pdf')
    },
    async convert(request) {
      calls.conversions.push(request)
      if (options.convert) return options.convert(request)
      return {
        inputPath: request.inputPath,
        outputPath: path.join(
          request.outputDirectory,
          `${path.parse(request.inputPath).name}.${request.targetFormat}`
        ),
        engine: engine.id
      }
    }
  }

  return { engine, calls }
}

describe('ConversionManager.convertBatch', () => {
  test('returns an empty array without checking engine availability for an empty batch', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger)

    assert.deepEqual(await manager.convertBatch([]), [])
    assert.equal(calls.availability, 0)
    assert.equal(calls.conversions.length, 0)
  })

  test('returns successful conversion results in request order', async () => {
    const { logger, events } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger)
    const requests = [makeRequest('first.docx'), makeRequest('second.docx')]

    const results = await manager.convertBatch(requests)

    assert.equal(results.length, 2)
    assert.deepEqual(calls.conversions, requests)
    assert.deepEqual(
      results,
      requests.map((request) => ({
        success: true,
        result: {
          inputPath: request.inputPath,
          outputPath: path.join(
            request.outputDirectory,
            `${path.parse(request.inputPath).name}.pdf`
          ),
          engine: 'libre-office'
        }
      }))
    )
    assert.ok(
      events.some(
        ({ event, context }) =>
          event === 'batch.completed' && context?.succeeded === 2 && context?.failed === 0
      )
    )
  })

  test('continues after a conversion fails and preserves a result for each request', async () => {
    const { logger, events } = makeLogger()
    const requests = [makeRequest('first.docx'), makeRequest('bad.docx'), makeRequest('last.docx')]
    const { engine, calls } = makeEngine({
      async convert(request) {
        if (request.inputPath === requests[1].inputPath) {
          throw new Error('Document is corrupted')
        }
        return {
          inputPath: request.inputPath,
          outputPath: path.join(
            request.outputDirectory,
            `${path.parse(request.inputPath).name}.pdf`
          ),
          engine: 'libre-office'
        }
      }
    })
    const manager = new ConversionManager([engine], logger)

    const results = await manager.convertBatch(requests)

    assert.deepEqual(calls.conversions, requests)
    assert.deepEqual(
      results.map((item) => item.success),
      [true, false, true]
    )
    assert.deepEqual(results[1], {
      success: false,
      request: requests[1],
      error: 'Document is corrupted'
    })
    assert.ok(
      events.some(
        ({ event, context }) =>
          event === 'batch.completed' && context?.succeeded === 2 && context?.failed === 1
      )
    )
  })

  test('reports unsupported source formats without invoking convert for those requests', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger)
    const requests = [makeRequest('unsupported.txt'), makeRequest('supported.DOCX')]

    const results = await manager.convertBatch(requests)

    assert.deepEqual(
      results.map((item) => item.success),
      [false, true]
    )
    assert.match(results[0].success ? '' : results[0].error, /Unsupported conversion/)
    assert.deepEqual(calls.conversions, [requests[1]])
    assert.deepEqual(calls.supports, [
      { source: 'txt', target: 'pdf' },
      { source: 'docx', target: 'pdf' }
    ])
  })

  test('rejects duplicate destinations before selecting an engine or converting files', async () => {
    const { logger, events } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger)
    const requests = [makeRequest('report.docx'), makeRequest('report.pptx')]

    const results = await manager.convertBatch(requests)

    assert.deepEqual(
      results.map((item) => item.success),
      [false, false]
    )
    for (const [index, item] of results.entries()) {
      assert.equal(item.success, false)
      if (!item.success) {
        assert.equal(item.request, requests[index])
        assert.match(item.error, /Duplicate output destination/)
      }
    }
    assert.equal(calls.availability, 0)
    assert.equal(calls.conversions.length, 0)
    assert.ok(events.some(({ event }) => event === 'batch.duplicate_destination'))
  })

  test('rejects all conflicting requests while converting unrelated items', async () => {
    const { logger, events } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger)
    const requests = [
      makeRequest('report.docx'),
      makeRequest('unique.docx'),
      makeRequest('report.pptx')
    ]

    const results = await manager.convertBatch(requests)

    assert.deepEqual(
      results.map((item) => item.success),
      [false, true, false]
    )
    assert.match(results[0].success ? '' : results[0].error, /Duplicate output destination/)
    assert.match(results[2].success ? '' : results[2].error, /Duplicate output destination/)
    assert.deepEqual(calls.conversions, [requests[1]])
    assert.ok(
      events.some(
        ({ event, context }) =>
          event === 'batch.completed' && context?.succeeded === 1 && context?.failed === 2
      )
    )
  })

  test('detects case-insensitive filename collisions when enabled', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger, { caseInsensitivePaths: true })
    const requests = [
      makeRequest('Report.docx'),
      makeRequest('unique.docx'),
      makeRequest('report.pptx')
    ]

    const results = await manager.convertBatch(requests)

    assert.deepEqual(
      results.map((item) => item.success),
      [false, true, false]
    )
    assert.match(results[0].success ? '' : results[0].error, /Duplicate output destination/)
    assert.match(results[2].success ? '' : results[2].error, /Duplicate output destination/)
    assert.deepEqual(calls.conversions, [requests[1]])
  })

  test('detects case-insensitive output directory collisions when enabled', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger, { caseInsensitivePaths: true })
    const requests = [
      makeRequest('report.docx', path.resolve('Output')),
      makeRequest('report.pptx', path.resolve('output'))
    ]

    const results = await manager.convertBatch(requests)

    assert.deepEqual(
      results.map((item) => item.success),
      [false, false]
    )
    assert.equal(calls.availability, 0)
    assert.equal(calls.conversions.length, 0)
  })

  test('allows differently cased destinations when paths are case-sensitive', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger, { caseInsensitivePaths: false })
    const requests = [makeRequest('Report.docx'), makeRequest('report.docx')]

    const results = await manager.convertBatch(requests)

    assert.deepEqual(
      results.map((item) => item.success),
      [true, true]
    )
    assert.equal(calls.conversions.length, 2)
  })

  test('preserves duplicate errors alongside unavailable engine errors', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine({ available: false })
    const manager = new ConversionManager([engine], logger)
    const requests = [
      makeRequest('report.docx'),
      makeRequest('unique.docx'),
      makeRequest('report.pptx')
    ]

    const results = await manager.convertBatch(requests)

    assert.deepEqual(
      results.map((item) => item.success),
      [false, false, false]
    )
    assert.match(results[0].success ? '' : results[0].error, /Duplicate output destination/)
    assert.match(results[1].success ? '' : results[1].error, /unavailable or not registered/)
    assert.match(results[2].success ? '' : results[2].error, /Duplicate output destination/)
    assert.equal(calls.availability, 1)
    assert.equal(calls.conversions.length, 0)
  })

  test('returns failures for every request if the preferred engine is not registered', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger)
    const requests = [makeRequest('first.docx'), makeRequest('second.docx')]

    const results = await manager.convertBatch(requests, 'missing-engine')

    assert.equal(results.length, 2)
    assert.ok(results.every((item) => !item.success))
    assert.equal(calls.availability, 0)
    assert.equal(calls.conversions.length, 0)
  })

  test('returns failures without converting when the selected engine is unavailable', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine({ available: false })
    const manager = new ConversionManager([engine], logger)
    const requests = [makeRequest('first.docx'), makeRequest('second.docx')]

    const results = await manager.convertBatch(requests)

    assert.equal(results.length, 2)
    assert.ok(results.every((item) => !item.success))
    assert.equal(calls.availability, 1)
    assert.equal(calls.conversions.length, 0)
  })

  test('logs availability exceptions and returns failed results', async () => {
    const { logger, events } = makeLogger()
    const { engine, calls } = makeEngine({ availabilityError: new Error('Discovery failed') })
    const manager = new ConversionManager([engine], logger)

    const results = await manager.convertBatch([makeRequest('first.docx')])

    assert.equal(results.length, 1)
    assert.equal(results[0].success, false)
    assert.equal(calls.conversions.length, 0)
    assert.ok(
      events.some(
        ({ level, event, context }) =>
          level === 'error' &&
          event === 'engine.availability_check_failed' &&
          context?.error === 'Discovery failed'
      )
    )
  })

  test('checks availability once for a nonempty batch', async () => {
    const { logger } = makeLogger()
    const { engine, calls } = makeEngine()
    const manager = new ConversionManager([engine], logger)

    await manager.convertBatch([
      makeRequest('first.docx'),
      makeRequest('second.docx'),
      makeRequest('third.docx')
    ])

    assert.equal(calls.availability, 1)
    assert.equal(calls.conversions.length, 3)
  })

  test('uses the explicitly selected engine rather than the default engine', async () => {
    const { logger } = makeLogger()
    const defaultEngine = makeEngine()
    const alternativeEngine = makeEngine({ id: 'ms-office' })
    const manager = new ConversionManager([defaultEngine.engine, alternativeEngine.engine], logger)

    const results = await manager.convertBatch([makeRequest('report.docx')], 'ms-office')

    assert.equal(defaultEngine.calls.availability, 0)
    assert.equal(defaultEngine.calls.conversions.length, 0)
    assert.equal(alternativeEngine.calls.availability, 1)
    assert.equal(alternativeEngine.calls.conversions.length, 1)
    assert.equal(results[0].success, true)
    if (results[0].success) assert.equal(results[0].result.engine, 'ms-office')
  })

  test('auto selects first available engine and falls back when unavailable', async () => {
    const { logger } = makeLogger()
    const primary = makeEngine({ id: 'libre-office', available: false })
    const fallback = makeEngine({ id: 'ms-office', available: true })
    const manager = new ConversionManager([primary.engine, fallback.engine], logger)

    const results = await manager.convertBatch([makeRequest('report.docx')], 'auto')

    assert.equal(primary.calls.availability, 1)
    assert.equal(primary.calls.conversions.length, 0)
    assert.equal(fallback.calls.availability, 1)
    assert.equal(fallback.calls.conversions.length, 1)
    assert.equal(results[0].success, true)
    if (results[0].success) assert.equal(results[0].result.engine, 'ms-office')
  })

  test('emits progress events for converting and completed items', async () => {
    const { logger } = makeLogger()
    const { engine } = makeEngine()
    const manager = new ConversionManager([engine], logger)
    const events: BatchProgressEvent[] = []

    await manager.convertBatch([makeRequest('first.docx')], 'libre-office', {
      onProgress: (event) => events.push(event)
    })

    assert.equal(events.length, 2)
    assert.equal(events[0].status, 'converting')
    assert.equal(events[0].index, 0)
    assert.equal(events[1].status, 'completed')
    assert.equal(events[1].index, 0)
    assert.equal(events[1].engine, 'libre-office')
  })

  test('marks remaining items cancelled when aborted mid-batch', async () => {
    const { logger } = makeLogger()
    const controller = new AbortController()
    const requests = [
      makeRequest('first.docx'),
      makeRequest('second.docx'),
      makeRequest('third.docx')
    ]
    const progressEvents: BatchProgressEvent[] = []
    const { engine, calls } = makeEngine({
      async convert(request) {
        if (request.inputPath === requests[0].inputPath) {
          controller.abort()
        }
        return {
          inputPath: request.inputPath,
          outputPath: path.join(
            request.outputDirectory,
            `${path.parse(request.inputPath).name}.pdf`
          ),
          engine: 'libre-office'
        }
      }
    })
    const manager = new ConversionManager([engine], logger)

    const results = await manager.convertBatch(requests, 'libre-office', {
      signal: controller.signal,
      onProgress: (event) => progressEvents.push(event)
    })

    assert.deepEqual(calls.conversions, [requests[0]])
    assert.equal(results[0].success, true)
    assert.equal(results[1].success, false)
    assert.equal(results[2].success, false)
    if (!results[1].success) assert.equal(results[1].cancelled, true)
    if (!results[2].success) assert.equal(results[2].cancelled, true)
    assert.ok(progressEvents.some((event) => event.index === 1 && event.status === 'cancelled'))
    assert.ok(progressEvents.some((event) => event.index === 2 && event.status === 'cancelled'))
  })

  test('getEngineStatuses reports availability and catches errors', async () => {
    const { logger } = makeLogger()
    const ok = makeEngine({ id: 'libre-office', available: true })
    const broken = makeEngine({
      id: 'ms-office',
      availabilityError: new Error('Check failed')
    })
    const manager = new ConversionManager([ok.engine, broken.engine], logger)

    const statuses = await manager.getEngineStatuses()
    assert.deepEqual(statuses, [
      { id: 'libre-office', available: true },
      { id: 'ms-office', available: false }
    ])
  })
})
