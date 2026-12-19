import path from 'node:path'

import type { Logger } from '../../shared/logger'
import type { ConversionEngine } from './types'
import { isAbortError } from './utils/processRunner'
import type {
  BatchItemResult,
  BatchProgressEvent,
  ConversionRequest,
  EngineId,
  EngineStatus
} from '../../shared/conversion'

export interface ConversionManagerOptions {
  caseInsensitivePaths?: boolean
}

export interface ConvertBatchOptions {
  signal?: AbortSignal
  onProgress?: (event: BatchProgressEvent) => void
}

export class ConversionManager {
  private readonly caseInsensitivePaths: boolean

  constructor(
    private readonly engines: ConversionEngine[],
    private readonly logger: Logger,
    options: ConversionManagerOptions = {}
  ) {
    this.caseInsensitivePaths =
      options.caseInsensitivePaths ??
      (process.platform === 'win32' || process.platform === 'darwin')
  }

  private resolveOutputPath(request: ConversionRequest): string {
    return path.resolve(
      request.outputDirectory,
      `${path.parse(request.inputPath).name}.${request.targetFormat}`
    )
  }

  private getDestinationKey(outputPath: string): string {
    return this.caseInsensitivePaths ? outputPath.toLowerCase() : outputPath
  }

  private getEngine(id: string): ConversionEngine | undefined {
    return this.engines.find((engine) => engine.id === id)
  }

  private async isEngineAvailable(engine: ConversionEngine): Promise<boolean> {
    try {
      const available = await engine.isAvailable()
      if (!available) {
        this.logger.warn('engine.unavailable', { engineId: engine.id })
      }
      return available
    } catch (err) {
      this.logger.error('engine.availability_check_failed', {
        engineId: engine.id,
        error: err instanceof Error ? err.message : String(err)
      })
      return false
    }
  }

  async getEngineStatuses(): Promise<EngineStatus[]> {
    const statuses: EngineStatus[] = []
    for (const engine of this.engines) {
      statuses.push({
        id: engine.id as EngineId,
        available: await this.isEngineAvailable(engine)
      })
    }
    return statuses
  }

  private async selectEngine(preferredEngineId: string): Promise<ConversionEngine | undefined> {
    if (preferredEngineId === 'auto') {
      for (const engine of this.engines) {
        if (await this.isEngineAvailable(engine)) {
          return engine
        }
      }
      this.logger.warn('engine.unavailable', { engineId: 'auto' })
      return undefined
    }

    const engine = this.getEngine(preferredEngineId)

    if (!engine) {
      this.logger.warn('engine.not_found', { engineId: preferredEngineId })
      return undefined
    }

    return (await this.isEngineAvailable(engine)) ? engine : undefined
  }

  async convertBatch(
    requests: ConversionRequest[],
    preferredEngineId: string = 'libre-office',
    options: ConvertBatchOptions = {}
  ): Promise<BatchItemResult[]> {
    if (requests.length === 0) {
      return []
    }

    const { signal, onProgress } = options
    const resolvedOutputs = requests.map((request) => this.resolveOutputPath(request))
    const destinationCounts = new Map<string, number>()

    for (const outputPath of resolvedOutputs) {
      const key = this.getDestinationKey(outputPath)
      destinationCounts.set(key, (destinationCounts.get(key) ?? 0) + 1)
    }

    const conflictingIndices = new Set<number>()
    for (let i = 0; i < requests.length; i++) {
      const key = this.getDestinationKey(resolvedOutputs[i])
      if ((destinationCounts.get(key) ?? 0) > 1) {
        conflictingIndices.add(i)
        this.logger.warn('batch.duplicate_destination', {
          inputPath: requests[i].inputPath,
          outputPath: resolvedOutputs[i]
        })
      }
    }

    const results: BatchItemResult[] = []

    if (conflictingIndices.size === requests.length) {
      for (let i = 0; i < requests.length; i++) {
        const error = `Duplicate output destination: ${resolvedOutputs[i]}`
        results.push({
          success: false,
          request: requests[i],
          error
        })
        onProgress?.({
          index: i,
          inputPath: requests[i].inputPath,
          status: 'failed',
          error
        })
      }
      return results
    }

    const engine = await this.selectEngine(preferredEngineId)
    if (!engine) {
      for (let i = 0; i < requests.length; i++) {
        const error = conflictingIndices.has(i)
          ? `Duplicate output destination: ${resolvedOutputs[i]}`
          : preferredEngineId === 'auto'
            ? 'No supported conversion engine is available on this system'
            : `Engine '${preferredEngineId}' is unavailable or not registered`
        results.push({
          request: requests[i],
          success: false,
          error
        })
        onProgress?.({
          index: i,
          inputPath: requests[i].inputPath,
          status: 'failed',
          error
        })
      }
      return results
    }

    this.logger.info('batch.conversion_started', {
      engineId: engine.id,
      total: requests.length
    })

    for (let i = 0; i < requests.length; i++) {
      const request = requests[i]
      if (signal?.aborted) {
        const error = 'Conversion cancelled'
        results.push({
          success: false,
          request,
          error,
          cancelled: true
        })
        onProgress?.({
          index: i,
          inputPath: request.inputPath,
          status: 'cancelled',
          error
        })
        continue
      }

      if (conflictingIndices.has(i)) {
        const error = `Duplicate output destination: ${resolvedOutputs[i]}`
        results.push({
          success: false,
          request,
          error
        })
        onProgress?.({
          index: i,
          inputPath: request.inputPath,
          status: 'failed',
          error
        })
        continue
      }

      onProgress?.({
        index: i,
        inputPath: request.inputPath,
        status: 'converting'
      })

      try {
        const sourceFormat = path.extname(request.inputPath).slice(1).toLowerCase()
        if (!engine.supports(sourceFormat, request.targetFormat)) {
          throw new Error(`Unsupported conversion: ${sourceFormat} to ${request.targetFormat}`)
        }

        const result = await engine.convert(request, { signal })
        results.push({
          success: true,
          result
        })
        onProgress?.({
          index: i,
          inputPath: request.inputPath,
          status: 'completed',
          outputPath: result.outputPath,
          engine: result.engine
        })
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) {
          const error = 'Conversion cancelled'
          results.push({
            success: false,
            request,
            error,
            cancelled: true
          })
          onProgress?.({
            index: i,
            inputPath: request.inputPath,
            status: 'cancelled',
            error
          })
          continue
        }

        const error = err instanceof Error ? err.message : String(err)

        this.logger.error('batch.item_failed', {
          engineId: engine.id,
          inputPath: request.inputPath,
          error
        })

        results.push({
          success: false,
          request,
          error
        })
        onProgress?.({
          index: i,
          inputPath: request.inputPath,
          status: 'failed',
          error
        })
      }
    }

    const succeeded = results.filter((item) => item.success).length

    this.logger.info('batch.completed', {
      engineId: engine.id,
      total: results.length,
      succeeded,
      failed: results.length - succeeded
    })
    return results
  }
}
