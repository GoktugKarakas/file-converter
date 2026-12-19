import {
  SOURCE_FORMATS,
  type BatchItemResult,
  type ConversionState,
  type FileMetadata
} from '../../../shared/conversion'
import type { BatchSummary, QueueItem, SourceFilter } from '../types/ui'

export interface DeriveConversionStateOptions {
  isConverting: boolean
  batchError: string | null
  hasRunBatch: boolean
}

export interface IncomingFilesClassification {
  accepted: FileMetadata[]
  unsupported: string[]
  duplicates: number
}

const SOURCE_FORMAT_SET = new Set<string>(SOURCE_FORMATS)

export function isSupportedSourceExtension(extension: string): boolean {
  return SOURCE_FORMAT_SET.has(extension.toLowerCase())
}

export function normalizePathKey(filePath: string, caseInsensitive = true): string {
  return caseInsensitive ? filePath.toLowerCase() : filePath
}

export function getFileStem(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.')
  return lastDot > 0 ? fileName.slice(0, lastDot) : fileName
}

export function matchesSourceFilter(
  item: Pick<QueueItem, 'extension'>,
  filter: SourceFilter
): boolean {
  if (filter === 'auto') {
    return isSupportedSourceExtension(item.extension)
  }
  return item.extension.toLowerCase() === filter
}

export function deriveConversionState(
  items: readonly QueueItem[],
  options: DeriveConversionStateOptions
): ConversionState {
  if (options.isConverting) {
    return 'converting'
  }

  const hasCompleted = items.some((item) => item.status === 'completed')
  if (options.batchError && !hasCompleted) {
    return 'failed'
  }

  if (items.length === 0) {
    return 'idle'
  }

  if (!options.hasRunBatch) {
    return 'ready'
  }

  let succeeded = 0
  let failed = 0
  let cancelled = 0

  for (const item of items) {
    if (item.status === 'completed') succeeded++
    else if (item.status === 'failed') failed++
    else if (item.status === 'cancelled') cancelled++
  }

  const unfinished = failed + cancelled

  if (succeeded > 0 && unfinished === 0 && !options.batchError) {
    return 'completed'
  }
  if (succeeded > 0 && (unfinished > 0 || Boolean(options.batchError))) {
    return 'partial'
  }
  if (succeeded === 0 && (unfinished > 0 || Boolean(options.batchError))) {
    return 'failed'
  }

  return 'ready'
}

export function summarizeBatch(
  items: readonly QueueItem[],
  sourceFilter: SourceFilter
): BatchSummary {
  let eligible = 0
  let succeeded = 0
  let failed = 0
  let cancelled = 0
  let pending = 0
  let converting = 0
  const engines = new Set<string>()

  for (const item of items) {
    if (matchesSourceFilter(item, sourceFilter)) {
      eligible++
    }
    if (item.engine) {
      engines.add(item.engine)
    }
    switch (item.status) {
      case 'completed':
        succeeded++
        break
      case 'failed':
        failed++
        break
      case 'cancelled':
        cancelled++
        break
      case 'converting':
        converting++
        break
      case 'pending':
        pending++
        break
    }
  }

  return {
    total: items.length,
    eligible,
    succeeded,
    failed,
    cancelled,
    pending,
    converting,
    enginesUsed: Array.from(engines)
  }
}

export function classifyIncomingFiles(
  files: readonly FileMetadata[],
  existingPaths: ReadonlySet<string>,
  caseInsensitive = true
): IncomingFilesClassification {
  const seen = new Set<string>()
  for (const existing of existingPaths) {
    seen.add(normalizePathKey(existing, caseInsensitive))
  }

  const accepted: FileMetadata[] = []
  const unsupported: string[] = []
  let duplicates = 0

  for (const file of files) {
    const ext = file.extension.toLowerCase()
    if (!isSupportedSourceExtension(ext)) {
      unsupported.push(file.name)
      continue
    }

    const key = normalizePathKey(file.path, caseInsensitive)
    if (seen.has(key)) {
      duplicates++
      continue
    }

    seen.add(key)
    accepted.push({
      ...file,
      extension: ext
    })
  }

  return { accepted, unsupported, duplicates }
}

export function findDuplicateOutputNames(
  items: readonly QueueItem[],
  caseInsensitive = true
): Set<string> {
  const stemCounts = new Map<string, number>()

  for (const item of items) {
    const stem = getFileStem(item.name)
    const key = caseInsensitive ? stem.toLowerCase() : stem
    stemCounts.set(key, (stemCounts.get(key) ?? 0) + 1)
  }

  const collidingIds = new Set<string>()
  for (const item of items) {
    const stem = getFileStem(item.name)
    const key = caseInsensitive ? stem.toLowerCase() : stem
    if ((stemCounts.get(key) ?? 0) > 1) {
      collidingIds.add(item.id)
    }
  }

  return collidingIds
}

export function getFormatBreakdown(items: readonly QueueItem[]): string[] {
  const formats = new Set<string>()
  for (const item of items) {
    if (item.extension) {
      formats.add(item.extension.toUpperCase())
    }
  }
  return Array.from(formats).sort()
}

export function getRetryableIndices(items: readonly QueueItem[]): number[] {
  const indices: number[] = []
  for (let i = 0; i < items.length; i++) {
    if (items[i].status === 'failed' || items[i].status === 'cancelled') {
      indices.push(i)
    }
  }
  return indices
}

export function applyBatchResultsToQueue(
  items: readonly QueueItem[],
  submittedIndices: readonly number[],
  results: readonly BatchItemResult[]
): QueueItem[] {
  const next = items.map((item) => ({ ...item }))

  for (let i = 0; i < submittedIndices.length; i++) {
    const queueIndex = submittedIndices[i]
    const itemResult = results[i]
    if (!itemResult || queueIndex < 0 || queueIndex >= next.length) {
      continue
    }

    if (itemResult.success) {
      next[queueIndex] = {
        ...next[queueIndex],
        status: 'completed',
        outputPath: itemResult.result.outputPath,
        engine: itemResult.result.engine,
        error: undefined
      }
    } else if (itemResult.cancelled) {
      next[queueIndex] = {
        ...next[queueIndex],
        status: 'cancelled',
        error: itemResult.error
      }
    } else {
      next[queueIndex] = {
        ...next[queueIndex],
        status: 'failed',
        error: itemResult.error
      }
    }
  }

  return next
}

export function formatFileSize(sizeBytes: number | null): string {
  if (sizeBytes === null || !Number.isFinite(sizeBytes) || sizeBytes < 0) {
    return '—'
  }
  if (sizeBytes < 1024) {
    return `${sizeBytes} B`
  }
  const kb = sizeBytes / 1024
  if (kb < 1024) {
    return `${Math.round(kb)} KB`
  }
  const mb = kb / 1024
  if (mb < 1024) {
    return `${mb.toFixed(1)} MB`
  }
  return `${(mb / 1024).toFixed(1)} GB`
}

export function formatCompactPath(fullPath: string): string {
  if (!fullPath) return ''
  const parts = fullPath.split(/[\\/]+/).filter(Boolean)
  if (parts.length <= 2) {
    return parts.join('/')
  }
  return parts.slice(-2).join('/')
}

export function formatEngineLabel(engineId: string): string {
  switch (engineId) {
    case 'libre-office':
      return 'LibreOffice'
    case 'ms-office':
      return 'Microsoft Office'
    case 'auto':
      return 'Automatic'
    default:
      return engineId
  }
}
