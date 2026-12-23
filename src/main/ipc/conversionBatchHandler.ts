import path from 'node:path'

import { isSupportedFormat } from '../conversion/utils/fileValidation'
import {
  ENGINE_PREFERENCES,
  MAX_BATCH_SIZE,
  type BatchItemResult,
  type ConversionRequest,
  type EnginePreference
} from '../../shared/conversion'

export { MAX_BATCH_SIZE }

function isValidAbsolutePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\0') &&
    path.isAbsolute(value)
  )
}

export function isEnginePreference(value: unknown): value is EnginePreference {
  return typeof value === 'string' && ENGINE_PREFERENCES.some((id) => id === value)
}

export function isConversionRequest(value: unknown): value is ConversionRequest {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const request = value as Record<string, unknown>

  return (
    isValidAbsolutePath(request.inputPath) &&
    isValidAbsolutePath(request.outputDirectory) &&
    isSupportedFormat(request.targetFormat)
  )
}

export interface BatchConversionController {
  handleBatch: (requests: unknown, preferredEngineId?: unknown) => Promise<BatchItemResult[]>
  cancel: () => boolean
}

export function createBatchConversionController(
  runBatch: (
    requests: ConversionRequest[],
    options: { preferredEngineId: EnginePreference; signal: AbortSignal }
  ) => Promise<BatchItemResult[]>
): BatchConversionController {
  let activeController: AbortController | null = null

  return {
    async handleBatch(
      requests: unknown,
      preferredEngineId: unknown = 'auto'
    ): Promise<BatchItemResult[]> {
      if (
        !Array.isArray(requests) ||
        requests.length > MAX_BATCH_SIZE ||
        !requests.every(isConversionRequest)
      ) {
        throw new Error('Invalid conversion batch requests')
      }

      if (!isEnginePreference(preferredEngineId)) {
        throw new Error('Invalid conversion engine preference')
      }

      if (activeController !== null) {
        throw new Error('A conversion batch is already in progress')
      }

      const controller = new AbortController()
      activeController = controller
      try {
        return await runBatch(requests, { preferredEngineId, signal: controller.signal })
      } finally {
        activeController = null
      }
    },

    cancel(): boolean {
      if (activeController === null) {
        return false
      }
      activeController.abort()
      return true
    }
  }
}

export function createBatchConversionHandler(
  convertBatch: (requests: ConversionRequest[]) => Promise<BatchItemResult[]>
): (requests: unknown, preferredEngineId?: unknown) => Promise<BatchItemResult[]> {
  const controller = createBatchConversionController((requests) => convertBatch(requests))
  return controller.handleBatch
}
