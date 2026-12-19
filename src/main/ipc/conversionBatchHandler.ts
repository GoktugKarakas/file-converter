import path from 'node:path'

import { isSupportedFormat } from '../conversion/utils/fileValidation'
import type { BatchItemResult, ConversionRequest } from '../../shared/conversion'

export const MAX_BATCH_SIZE = 100

function isValidAbsolutePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\0') &&
    path.isAbsolute(value)
  )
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

export function createBatchConversionHandler(
  convertBatch: (requests: ConversionRequest[]) => Promise<BatchItemResult[]>
): (requests: unknown) => Promise<BatchItemResult[]> {
  let batchInProgress = false

  return async (requests: unknown): Promise<BatchItemResult[]> => {
    if (
      !Array.isArray(requests) ||
      requests.length > MAX_BATCH_SIZE ||
      !requests.every(isConversionRequest)
    ) {
      throw new Error('Invalid conversion batch requests')
    }

    if (batchInProgress) {
      throw new Error('A conversion batch is already in progress')
    }

    batchInProgress = true
    try {
      return await convertBatch(requests)
    } finally {
      batchInProgress = false
    }
  }
}
