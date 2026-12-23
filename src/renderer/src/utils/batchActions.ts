import type { ConversionState } from '../../../shared/conversion'
import {
  type BatchQueue,
  getRetryableIds,
  remainingItems,
  resolveFolderActions
} from './batchLifecycle'

interface ActionContext {
  state: ConversionState
  queue: BatchQueue
  outputDirectory: string
  resultDirectory: string
  hasAvailableEngine: boolean
  isCancelling: boolean
}

export interface BatchActions {
  canConvert: boolean
  canRetry: boolean
  canCancel: boolean
  canAdd: boolean
  canPickFiles: boolean
  canClear: boolean
  canChangeEngine: boolean
  canChangeDirectory: boolean
  editableIds: ReadonlySet<string>
  retryableCount: number
  folders: ReturnType<typeof resolveFolderActions>
}

export function getBatchActions({
  state,
  queue,
  outputDirectory,
  resultDirectory,
  hasAvailableEngine,
  isCancelling
}: ActionContext): BatchActions {
  const running = state === 'converting'
  const canAdd = state === 'idle' || state === 'ready'
  const canRun = Boolean(outputDirectory) && hasAvailableEngine
  const remaining = remainingItems(queue)
  const retryableIds = getRetryableIds(remaining)
  const canHaveRetries = state === 'partial' || state === 'failed'
  // Selection and individual removal always target the same rows.
  const editableIds = new Set(
    state === 'ready' ? remaining.map((item) => item.id) : canHaveRetries ? retryableIds : []
  )

  return {
    canConvert: state === 'ready' && remaining.length > 0 && canRun,
    canRetry: canHaveRetries && retryableIds.length > 0 && canRun,
    canCancel: running && !isCancelling,
    canAdd,
    // The Add shortcut can also replace results after valid picker intake.
    canPickFiles: !running,
    canClear: !running && queue.items.length > 0,
    canChangeEngine: canAdd || canHaveRetries,
    canChangeDirectory: !running,
    editableIds,
    retryableCount: retryableIds.length,
    folders: resolveFolderActions(state, outputDirectory, resultDirectory)
  }
}
