import {
  MAX_BATCH_SIZE,
  SOURCE_FORMATS,
  type BatchItemResult,
  type BatchProgressEvent,
  type ConversionRequest,
  type ConversionState,
  type EnginePreference,
  type EngineStatus,
  type FileMetadata
} from '../../../shared/conversion'
import type { BatchSummary, FooterStatus, QueueItem } from '../types/ui'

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

export interface QueueAdditionClassification extends IncomingFilesClassification {
  overCapacity: number
}

export interface FormatFooterStatusOptions {
  total: number
  activeCompleted: number
  activeTotal: number
  succeeded: number
  failed: number
  cancelled: number
  enginePreference: EnginePreference
  engineStatuses: readonly EngineStatus[]
}

const SOURCE_FORMAT_SET = new Set<string>(SOURCE_FORMATS)

const SUPPORTED_OFFICE_MIMES = new Set<string>([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-word.document.macroenabled.12',
  'application/vnd.ms-powerpoint.presentation.macroenabled.12',
  'application/vnd.ms-excel.sheet.macroenabled.12'
])

function isSupportedSourceExtension(extension: string): boolean {
  return SOURCE_FORMAT_SET.has(extension.toLowerCase())
}

function normalizePathKey(filePath: string, caseInsensitive = true): string {
  return caseInsensitive ? filePath.toLowerCase() : filePath
}

function getFileStem(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.')
  return lastDot > 0 ? fileName.slice(0, lastDot) : fileName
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

export function summarizeBatch(items: readonly QueueItem[]): BatchSummary {
  let totalSizeBytes = 0
  let succeeded = 0
  let failed = 0
  let cancelled = 0
  let pending = 0
  let converting = 0
  const engines = new Set<string>()

  for (const item of items) {
    if (item.sizeBytes !== null && Number.isFinite(item.sizeBytes) && item.sizeBytes >= 0) {
      totalSizeBytes += item.sizeBytes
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
    totalSizeBytes,
    succeeded,
    failed,
    cancelled,
    pending,
    converting,
    enginesUsed: Array.from(engines)
  }
}

export function classifyQueueAddition(
  queue: BatchQueue,
  incoming: readonly FileMetadata[]
): QueueAdditionClassification {
  const existing = queue.hasRunBatch ? [] : remainingItems(queue)
  const classified = classifyIncomingFiles(incoming, new Set(existing.map((item) => item.path)))
  const available = Math.max(0, MAX_BATCH_SIZE - existing.length)
  const accepted = classified.accepted.slice(0, available)
  return { ...classified, accepted, overCapacity: classified.accepted.length - accepted.length }
}

export function formatIntakeNotice(
  classification: Pick<QueueAdditionClassification, 'unsupported' | 'duplicates' | 'overCapacity'>,
  skippedFolders = 0
): string | null {
  const noticeParts: string[] = []
  if (classification.unsupported.length > 0) {
    const preview = classification.unsupported.slice(0, 2).join(', ')
    const more =
      classification.unsupported.length > 2 ? ` +${classification.unsupported.length - 2} more` : ''
    noticeParts.push(
      `Skipped unsupported file${classification.unsupported.length === 1 ? '' : 's'}: ${preview}${more}`
    )
  }
  if (classification.duplicates > 0) {
    noticeParts.push(
      `Skipped ${classification.duplicates} duplicate file${classification.duplicates === 1 ? '' : 's'}`
    )
  }
  if (classification.overCapacity > 0) {
    const count = classification.overCapacity
    noticeParts.push(
      `Skipped ${count} file${count === 1 ? '' : 's'} because the queue limit is ${MAX_BATCH_SIZE} files`
    )
  }
  if (skippedFolders > 0) {
    noticeParts.push(
      noticeParts.length > 0
        ? `Ignored ${skippedFolders} folder${skippedFolders === 1 ? '' : 's'}`
        : `Ignored ${skippedFolders} folder${skippedFolders === 1 ? '' : 's'} or unreadable item${skippedFolders === 1 ? '' : 's'}`
    )
  }
  return noticeParts.length > 0 ? noticeParts.join(' · ') : null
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

export interface BatchQueue {
  items: QueueItem[]
  removingIds: Set<string>
  hasRunBatch: boolean
}

export function remainingItems(queue: BatchQueue): QueueItem[] {
  return queue.items.filter((item) => !queue.removingIds.has(item.id))
}

export function startRemoval(
  queue: BatchQueue,
  requestedIds: Iterable<string>,
  editableIds: ReadonlySet<string>
): { queue: BatchQueue; exiting: Set<string> } {
  const requested = new Set(requestedIds)
  const exiting = new Set(
    remainingItems(queue)
      .filter((item) => editableIds.has(item.id) && requested.has(item.id))
      .map((item) => item.id)
  )
  if (exiting.size === 0) return { queue, exiting }
  return {
    queue: { ...queue, removingIds: new Set([...queue.removingIds, ...exiting]) },
    exiting
  }
}

export function finishRemoval(queue: BatchQueue, ids: ReadonlySet<string>): BatchQueue {
  const removingIds = new Set(queue.removingIds)
  for (const id of ids) removingIds.delete(id)
  if (removingIds.size === queue.removingIds.size) return queue

  const items = queue.items.filter((item) => !ids.has(item.id))
  return { items, removingIds, hasRunBatch: items.length > 0 && queue.hasRunBatch }
}

export function getRetryableIds(items: readonly QueueItem[]): string[] {
  return items
    .filter((item) => item.status === 'failed' || item.status === 'cancelled')
    .map((item) => item.id)
}

export function prepareBatch(
  queue: BatchQueue,
  retrying: boolean
): { items: QueueItem[]; submitted: QueueItem[] } {
  const items = remainingItems(queue)
  const retryIds = retrying ? new Set(getRetryableIds(items)) : null
  const submitted = retryIds ? items.filter((item) => retryIds.has(item.id)) : items
  const pending = items.map((item): QueueItem =>
    !retryIds || retryIds.has(item.id) ? { ...item, status: 'pending', error: undefined } : item
  )
  return { items: pending, submitted }
}

export interface BatchSubmission {
  ids: string[]
  requests: ConversionRequest[]
  enginePreference: EnginePreference
  outputDirectory: string
}

export function createSubmission(
  submitted: readonly QueueItem[],
  enginePreference: EnginePreference,
  outputDirectory: string,
  targetFormat: ConversionRequest['targetFormat']
): BatchSubmission {
  const requests = submitted.map(({ path }) => ({
    inputPath: path,
    outputDirectory,
    targetFormat
  }))
  return { ids: submitted.map(({ id }) => id), requests, enginePreference, outputDirectory }
}

export function successfulDirectory(
  items: readonly QueueItem[],
  submission: BatchSubmission,
  previous: string
): string {
  const ids = new Set(submission.ids)
  return items.some((item) => ids.has(item.id) && item.status === 'completed')
    ? submission.outputDirectory
    : previous
}

export interface FolderActions {
  result: string
  shortcut: string
}

export function resolveFolderActions(
  state: ConversionState,
  configured: string,
  successful: string
): FolderActions {
  const result = state === 'completed' || state === 'partial' ? successful : ''
  return { result, shortcut: result || configured }
}

export function applyBatchProgress(
  items: readonly QueueItem[],
  id: string,
  event: BatchProgressEvent
): QueueItem[] {
  return items.map((item) =>
    item.id !== id
      ? item
      : {
          ...item,
          status: event.status,
          ...(event.outputPath !== undefined ? { outputPath: event.outputPath } : {}),
          ...(event.engine !== undefined ? { engine: event.engine } : {}),
          error:
            event.error ??
            (event.status === 'completed' || event.status === 'converting' ? undefined : item.error)
        }
  )
}

export function applyBatchResultsToQueue(
  items: readonly QueueItem[],
  submittedIds: readonly string[],
  results: readonly BatchItemResult[]
): QueueItem[] {
  const byId = new Map(submittedIds.map((id, index) => [id, results[index]]))
  return items.map((item) => {
    const result = byId.get(item.id)
    if (!result) return item
    if (result.success) {
      return {
        ...item,
        status: 'completed',
        outputPath: result.result.outputPath,
        engine: result.result.engine,
        error: undefined
      }
    }
    return { ...item, status: result.cancelled ? 'cancelled' : 'failed', error: result.error }
  })
}

export function applyBatchFailureToQueue(
  items: readonly QueueItem[],
  submittedIds: readonly string[],
  message: string
): QueueItem[] {
  const submittedSet = new Set(submittedIds)
  return items.map((item) =>
    submittedSet.has(item.id) && (item.status === 'pending' || item.status === 'converting')
      ? { ...item, status: 'failed', error: message }
      : item
  )
}

export function resolveEffectiveEngine(
  preference: EnginePreference,
  statuses: readonly EngineStatus[]
): { id: EngineStatus['id'] | null; available: boolean } {
  if (statuses.length === 0) {
    return { id: preference === 'auto' ? null : preference, available: true }
  }

  if (preference === 'auto') {
    const firstAvailable = statuses.find((entry) => entry.available)
    return firstAvailable
      ? { id: firstAvailable.id, available: true }
      : { id: null, available: false }
  }

  const match = statuses.find((entry) => entry.id === preference)
  return { id: preference, available: match ? match.available : false }
}

export function formatFooterStatus(
  state: ConversionState,
  options: FormatFooterStatusOptions
): FooterStatus {
  const effective = resolveEffectiveEngine(options.enginePreference, options.engineStatuses)
  const engineLabel = effective.id ? formatEngineLabel(effective.id) : null

  switch (state) {
    case 'idle': {
      if (options.engineStatuses.length > 0 && !effective.available) {
        return {
          label: engineLabel ? `${engineLabel} unavailable` : 'No conversion engine detected',
          tone: 'warning'
        }
      }
      return {
        label: engineLabel ? `Ready · ${engineLabel}` : 'Ready',
        tone: 'success'
      }
    }
    case 'ready': {
      const fileWord = options.total === 1 ? 'file' : 'files'
      if (options.engineStatuses.length > 0 && !effective.available) {
        return {
          label: engineLabel ? `${engineLabel} unavailable` : 'No conversion engine detected',
          tone: 'warning'
        }
      }
      return {
        label: engineLabel
          ? `${options.total} ${fileWord} queued · ${engineLabel}`
          : `${options.total} ${fileWord} queued`,
        tone: 'success'
      }
    }
    case 'converting':
      return {
        label:
          options.activeTotal > 0
            ? `Converting ${options.activeCompleted} of ${options.activeTotal}`
            : 'Converting...',
        tone: 'accent'
      }
    case 'completed':
      return {
        label: `${options.succeeded} of ${options.total} converted`,
        tone: 'success'
      }
    case 'partial': {
      const incomplete = options.failed + options.cancelled
      return {
        label: `${options.succeeded} converted · ${incomplete} incomplete`,
        tone: 'warning'
      }
    }
    case 'failed':
      return {
        label:
          options.failed === 0 && options.cancelled > 0
            ? 'Conversion cancelled'
            : 'Conversion failed',
        tone: 'error'
      }
  }
}

export function classifyDraggedItems(items: DataTransferItemList): 'valid' | 'invalid' | 'unknown' {
  if (!items || items.length === 0) {
    return 'unknown'
  }

  let sawTypedFile = false
  let sawValidMime = false
  let sawUnknownMime = false

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (item.kind !== 'file') {
      continue
    }
    const mime = item.type.toLowerCase()
    if (!mime) {
      sawUnknownMime = true
      continue
    }
    sawTypedFile = true
    if (SUPPORTED_OFFICE_MIMES.has(mime)) {
      sawValidMime = true
    }
  }

  if (sawValidMime) {
    return 'valid'
  }
  if (sawTypedFile && !sawUnknownMime) {
    return 'invalid'
  }
  return 'unknown'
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
