import { type SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { MAX_BATCH_SIZE } from '../../../shared/conversion'
import type {
  BatchProgressEvent,
  ConversionState,
  EnginePreference,
  EngineStatus,
  FileMetadata,
  TargetFormat
} from '../../../shared/conversion'
import type { BatchSummary, DropZoneFeedback, QueueItem } from '../types/ui'
import { getBatchActions, type BatchActions } from '../utils/batchActions'
import {
  type BatchQueue,
  applyBatchProgress,
  finishRemoval,
  prepareBatch,
  createSubmission,
  successfulDirectory,
  remainingItems,
  applyBatchResultsToQueue,
  classifyQueueAddition,
  deriveConversionState,
  findDuplicateOutputNames,
  getFormatBreakdown,
  resolveEffectiveEngine,
  summarizeBatch
} from '../utils/batchLifecycle'
import {
  clearOperationalError,
  dismissInfoNotice,
  EMPTY_FEEDBACK,
  formatErrorMessage,
  type OperationalError,
  type OperationalErrorOperation,
  resetFeedback,
  selectDirectorySafely,
  setInfoNotice,
  setOperationalError,
  updateInfoNotice
} from '../utils/operationalErrors'

export interface UseConversionBatchOptions {
  enginePreference: EnginePreference
  outputDirectory: string
  engineStatuses: readonly EngineStatus[]
  onEnginePreferenceChange: (engine: EnginePreference) => void
  onOutputDirectoryChange: (directory: string) => void
}

export interface UseConversionBatchResult {
  items: QueueItem[]
  conversionState: ConversionState
  summary: BatchSummary
  formatBreakdown: string[]
  duplicateIds: Set<string>
  selectedIds: Set<string>
  removingIds: Set<string>
  actions: BatchActions
  retryableCount: number
  hasAvailableEngine: boolean
  enginePreference: EnginePreference
  targetFormat: TargetFormat
  outputDirectory: string
  isConverting: boolean
  isCancelling: boolean
  isRetrying: boolean
  hasRunBatch: boolean
  batchError: string | null
  operationalError: OperationalError | null
  notice: string | null
  dropFeedback: DropZoneFeedback
  resultDirectory: string
  activeRunTotal: number
  activeRunCompleted: number
  setEnginePreference: (engine: EnginePreference) => void
  setTargetFormat: (format: TargetFormat) => void
  setOutputDirectory: (directory: string) => void
  dismissNotice: () => void
  dismissOperationalError: () => void
  clearOperationalError: (operation?: OperationalErrorOperation) => void
  toggleSelectItem: (id: string) => void
  selectAllItems: () => void
  clearSelection: () => void
  addFilesFromPicker: () => Promise<void>
  addFilesFromDrop: (fileList: FileList) => Promise<void>
  chooseOutputDirectory: () => Promise<void>
  openOutputFolder: (directory: string) => Promise<void>
  removeItem: (id: string) => void
  removeSelectedItems: () => void
  clearQueue: () => void
  startConversion: () => Promise<void>
  retryFailed: () => Promise<void>
  cancelConversion: () => Promise<void>
}

let nextItemCounter = 1

function createQueueItem(file: FileMetadata): QueueItem {
  return {
    id: `item-${nextItemCounter++}`,
    path: file.path,
    name: file.name,
    extension: file.extension.toLowerCase(),
    sizeBytes: file.sizeBytes,
    status: 'pending'
  }
}

export function useConversionBatch(options: UseConversionBatchOptions): UseConversionBatchResult {
  const [queue, setQueue] = useState<BatchQueue>(() => ({
    items: [],
    removingIds: new Set(),
    hasRunBatch: false
  }))
  const { items, removingIds, hasRunBatch } = queue
  // IPC callbacks can finish in the same render cycle. Publish each snapshot synchronously.
  const queueRef = useRef(queue)
  const publishQueue = useCallback((next: BatchQueue): void => {
    queueRef.current = next
    setQueue(next)
  }, [])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [targetFormat, setTargetFormat] = useState<TargetFormat>('pdf')

  const [isConverting, setIsConverting] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const [batchError, setBatchError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState(EMPTY_FEEDBACK)
  const { notice, error: operationalError } = feedback
  const [dropFeedback, setDropFeedback] = useState<DropZoneFeedback>(null)
  const [resultDirectory, setResultDirectory] = useState('')
  const [activeRunTotal, setActiveRunTotal] = useState(0)
  const [activeRunCompleted, setActiveRunCompleted] = useState(0)

  const submittedIdsRef = useRef<string[]>([])
  const cancelPendingRef = useRef(false)
  const intakeVersion = useRef(0)
  const completedInRunRef = useRef<Set<string>>(new Set())
  const feedbackTimerRef = useRef<number | null>(null)
  const removalTimersRef = useRef<number[]>([])

  const { enginePreference, outputDirectory, onEnginePreferenceChange, onOutputDirectoryChange } =
    options

  const conversionState = useMemo(
    () => deriveConversionState(items, { isConverting, batchError, hasRunBatch }),
    [batchError, hasRunBatch, isConverting, items]
  )

  const hasAvailableEngine = useMemo(
    () => resolveEffectiveEngine(enginePreference, options.engineStatuses).available,
    [enginePreference, options.engineStatuses]
  )

  const actions = useMemo(
    () =>
      getBatchActions({
        state: conversionState,
        queue,
        outputDirectory,
        resultDirectory,
        hasAvailableEngine,
        isCancelling
      }),
    [conversionState, queue, outputDirectory, resultDirectory, hasAvailableEngine, isCancelling]
  )

  const showDropFeedback = useCallback((next: DropZoneFeedback, durationMs: number): void => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    setDropFeedback(next)
    if (next !== null) {
      feedbackTimerRef.current = window.setTimeout(() => {
        setDropFeedback(null)
        feedbackTimerRef.current = null
      }, durationMs)
    }
  }, [])

  const invalidateIntake = useCallback((): void => {
    intakeVersion.current++
  }, [])

  const setNotice = useCallback((next: SetStateAction<string | null>): void => {
    setFeedback((prev) =>
      typeof next === 'function' ? updateInfoNotice(prev, next) : setInfoNotice(prev, next)
    )
  }, [])

  const reportOperationalError = useCallback(
    (operation: OperationalErrorOperation, message: string): void => {
      setFeedback((prev) => setOperationalError(prev, operation, message))
    },
    []
  )

  const clearOperationalErrorByOp = useCallback((operation?: OperationalErrorOperation): void => {
    setFeedback((prev) => clearOperationalError(prev, operation))
  }, [])

  const cancelRemovals = useCallback((): void => {
    for (const timer of removalTimersRef.current) window.clearTimeout(timer)
    removalTimersRef.current = []
  }, [])

  useEffect(() => {
    return () => {
      invalidateIntake()
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current)
      cancelRemovals()
    }
  }, [cancelRemovals, invalidateIntake])

  useEffect(() => {
    return window.api.onConversionProgress((event: BatchProgressEvent) => {
      const id = submittedIdsRef.current[event.index]
      if (id === undefined) return

      if (
        event.status === 'completed' ||
        event.status === 'failed' ||
        event.status === 'cancelled'
      ) {
        completedInRunRef.current.add(id)
        setActiveRunCompleted(completedInRunRef.current.size)
      }

      const current = queueRef.current
      publishQueue({ ...current, items: applyBatchProgress(current.items, id, event) })
    })
  }, [publishQueue])

  const resetQueue = useCallback(
    (nextItems: QueueItem[]): void => {
      cancelRemovals()
      publishQueue({ items: nextItems, removingIds: new Set(), hasRunBatch: false })
      setSelectedIds(new Set())
      setBatchError(null)
      setNotice(null)
      setResultDirectory('')
      setActiveRunTotal(0)
      setActiveRunCompleted(0)
    },
    [cancelRemovals, publishQueue, setNotice]
  )

  const appendFiles = useCallback(
    (incoming: FileMetadata[]): void => {
      if (incoming.length === 0) return

      const current = queueRef.current
      const classification = classifyQueueAddition(current, incoming)

      const noticeParts: string[] = []
      if (classification.unsupported.length > 0) {
        const preview = classification.unsupported.slice(0, 2).join(', ')
        const more =
          classification.unsupported.length > 2
            ? ` +${classification.unsupported.length - 2} more`
            : ''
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
      const notice = noticeParts.length > 0 ? noticeParts.join(' · ') : null
      if (classification.accepted.length === 0) {
        setNotice(notice)
        if (classification.unsupported.length > 0) {
          showDropFeedback({ kind: 'invalid', message: 'Invalid file type' }, 2000)
        }
        return
      }

      const newItems = classification.accepted.map(createQueueItem)
      if (current.hasRunBatch) {
        resetQueue(newItems)
      } else {
        publishQueue({ ...current, items: [...current.items, ...newItems] })
      }
      setNotice(notice)
      showDropFeedback({ kind: 'added', count: newItems.length }, 1800)
    },
    [publishQueue, resetQueue, setNotice, showDropFeedback]
  )

  const addFilesFromPicker = useCallback(async (): Promise<void> => {
    if (!actions.canPickFiles || submittedIdsRef.current.length) return
    const version = intakeVersion.current
    try {
      const selected = await window.api.selectFiles()
      if (version !== intakeVersion.current) return
      if (selected.length > 0) {
        clearOperationalErrorByOp('select-files')
        appendFiles(selected)
      }
    } catch (err) {
      if (version !== intakeVersion.current) return
      reportOperationalError('select-files', formatErrorMessage(err))
    }
  }, [actions.canPickFiles, appendFiles, clearOperationalErrorByOp, reportOperationalError])

  const addFilesFromDrop = useCallback(
    async (fileList: FileList): Promise<void> => {
      if (!actions.canAdd || submittedIdsRef.current.length) return
      const version = intakeVersion.current
      const files = Array.from(fileList)
      if (files.length === 0) return

      const paths: string[] = []
      for (const file of files) {
        try {
          const filePath = window.api.getPathForFile(file)
          if (filePath) {
            paths.push(filePath)
          }
        } catch {
          // Skip files without resolvable local paths.
        }
      }

      if (paths.length > MAX_BATCH_SIZE) {
        const message = `Drop rejected. Drop up to ${MAX_BATCH_SIZE} files at a time.`
        setNotice(message)
        showDropFeedback({ kind: 'invalid', message }, 2000)
        return
      }

      if (paths.length === 0) {
        setNotice('Could not read dropped file paths. Please use the file picker.')
        showDropFeedback({ kind: 'invalid', message: 'Could not read file path' }, 2000)
        return
      }

      try {
        const metadata = await window.api.inspectFiles(paths)
        if (version !== intakeVersion.current) return
        clearOperationalErrorByOp('inspect-files')
        if (metadata.length === 0) {
          setNotice('No valid files found. Folders are not supported.')
          showDropFeedback({ kind: 'invalid', message: 'Folders are not supported' }, 2000)
          return
        }
        const skippedFolders = paths.length - metadata.length
        appendFiles(metadata)
        if (skippedFolders > 0) {
          setNotice((prev) =>
            prev
              ? `${prev} · Ignored ${skippedFolders} folder${skippedFolders === 1 ? '' : 's'}`
              : `Ignored ${skippedFolders} folder${skippedFolders === 1 ? '' : 's'} or unreadable item${skippedFolders === 1 ? '' : 's'}`
          )
        }
      } catch (err) {
        if (version !== intakeVersion.current) return
        reportOperationalError('inspect-files', formatErrorMessage(err))
      }
    },
    [
      actions.canAdd,
      appendFiles,
      clearOperationalErrorByOp,
      reportOperationalError,
      setNotice,
      showDropFeedback
    ]
  )

  const chooseOutputDirectory = useCallback(async (): Promise<void> => {
    if (!actions.canChangeDirectory || submittedIdsRef.current.length) return
    const result = await selectDirectorySafely(() => window.api.selectOutputDirectory())
    if (result.status === 'selected') {
      onOutputDirectoryChange(result.directory)
      clearOperationalErrorByOp('select-output-directory')
    } else if (result.status === 'error') {
      reportOperationalError('select-output-directory', result.message)
    }
  }, [
    clearOperationalErrorByOp,
    actions.canChangeDirectory,
    onOutputDirectoryChange,
    reportOperationalError
  ])

  const openOutputFolder = useCallback(
    async (directory: string): Promise<void> => {
      if (!directory) return
      try {
        await window.api.openOutputDirectory(directory)
        clearOperationalErrorByOp('open-output-directory')
      } catch (err) {
        reportOperationalError('open-output-directory', formatErrorMessage(err))
      }
    },
    [clearOperationalErrorByOp, reportOperationalError]
  )

  const animateRemoveIds = useCallback(
    (ids: string[]): void => {
      if (submittedIdsRef.current.length) return
      const current = queueRef.current
      const requested = new Set(ids)
      const exiting = new Set(
        remainingItems(current)
          .filter((item) => actions.editableIds.has(item.id) && requested.has(item.id))
          .map((item) => item.id)
      )
      if (!exiting.size) return
      publishQueue({ ...current, removingIds: new Set([...current.removingIds, ...exiting]) })
      setSelectedIds((previous) => new Set([...previous].filter((id) => !exiting.has(id))))

      const timer = window.setTimeout(() => {
        removalTimersRef.current = removalTimersRef.current.filter((entry) => entry !== timer)
        const latest = queueRef.current
        const next = finishRemoval(latest, exiting)
        if (next === latest) return
        if (!next.items.length) resetQueue([])
        else publishQueue(next)
      }, 150)
      removalTimersRef.current.push(timer)
    },
    [actions.editableIds, publishQueue, resetQueue]
  )

  const removeItem = useCallback(
    (id: string): void => {
      animateRemoveIds([id])
    },
    [animateRemoveIds]
  )

  const removeSelectedItems = useCallback((): void => {
    if (selectedIds.size === 0) return
    animateRemoveIds(Array.from(selectedIds))
  }, [animateRemoveIds, selectedIds])

  const toggleSelectItem = useCallback(
    (id: string): void => {
      if (
        submittedIdsRef.current.length ||
        !actions.editableIds.has(id) ||
        queueRef.current.removingIds.has(id)
      ) {
        return
      }
      setSelectedIds((previous) => {
        const next = new Set(previous)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })
    },
    [actions.editableIds]
  )

  const selectAllItems = useCallback((): void => {
    if (submittedIdsRef.current.length || !actions.editableIds.size) return
    const current = queueRef.current
    setSelectedIds(new Set([...actions.editableIds].filter((id) => !current.removingIds.has(id))))
  }, [actions.editableIds])

  const clearSelection = useCallback((): void => {
    setSelectedIds((previous) => (previous.size === 0 ? previous : new Set()))
  }, [])

  const clearQueue = useCallback((): void => {
    if (!actions.canClear || submittedIdsRef.current.length) return
    invalidateIntake()
    resetQueue([])
    setFeedback(resetFeedback())
    showDropFeedback(null, 0)
  }, [actions.canClear, invalidateIntake, resetQueue, showDropFeedback])

  const runBatch = useCallback(
    async (retrying: boolean): Promise<void> => {
      if (submittedIdsRef.current.length) return
      if (retrying ? !actions.canRetry : !actions.canConvert) return
      const { items, submitted } = prepareBatch(queueRef.current, retrying)
      if (!submitted.length) return
      const submission = createSubmission(
        submitted,
        enginePreference,
        outputDirectory,
        targetFormat
      )
      const { ids, requests } = submission
      submittedIdsRef.current = ids
      invalidateIntake()
      cancelRemovals()
      publishQueue({ items, removingIds: new Set(), hasRunBatch: true })
      completedInRunRef.current = new Set()
      setSelectedIds(new Set())
      setActiveRunTotal(ids.length)
      setActiveRunCompleted(0)
      setIsConverting(true)
      setIsCancelling(false)
      setIsRetrying(retrying)
      setBatchError(null)
      setNotice(null)

      try {
        const results = await window.api.convertBatch(requests, submission.enginePreference)
        const current = queueRef.current
        publishQueue({ ...current, items: applyBatchResultsToQueue(current.items, ids, results) })
      } catch (err) {
        const message = formatErrorMessage(err)
        setBatchError(message)
        const current = queueRef.current
        const submittedSet = new Set(ids)
        publishQueue({
          ...current,
          items: current.items.map((item) =>
            submittedSet.has(item.id) && (item.status === 'pending' || item.status === 'converting')
              ? { ...item, status: 'failed', error: message }
              : item
          )
        })
      } finally {
        const settledItems = queueRef.current.items
        setResultDirectory((previous) => successfulDirectory(settledItems, submission, previous))
        submittedIdsRef.current = []
        cancelPendingRef.current = false
        setIsConverting(false)
        setIsCancelling(false)
        setIsRetrying(false)
      }
    },
    [
      actions.canRetry,
      actions.canConvert,
      cancelRemovals,
      enginePreference,
      invalidateIntake,
      outputDirectory,
      publishQueue,
      setNotice,
      targetFormat
    ]
  )

  const startConversion = useCallback(() => runBatch(false), [runBatch])
  const retryFailed = useCallback(() => runBatch(true), [runBatch])

  const cancelConversion = useCallback(async (): Promise<void> => {
    // A late cancellation rejection must not unlock a newer run.
    const run = submittedIdsRef.current
    if (!actions.canCancel || !run.length || cancelPendingRef.current) return
    cancelPendingRef.current = true
    setIsCancelling(true)
    try {
      await window.api.cancelConversion()
    } catch {
      if (submittedIdsRef.current !== run) return
      cancelPendingRef.current = false
      setIsCancelling(false)
    }
  }, [actions.canCancel])

  const summary = useMemo(() => summarizeBatch(items), [items])
  const formatBreakdown = useMemo(() => getFormatBreakdown(items), [items])
  const duplicateIds = useMemo(() => findDuplicateOutputNames(items), [items])

  const dismissNotice = useCallback((): void => {
    setFeedback(dismissInfoNotice)
  }, [])

  const dismissOperationalError = useCallback((): void => {
    setFeedback((prev) => clearOperationalError(prev))
  }, [])

  const setEnginePreference = useCallback(
    (engine: EnginePreference): void => {
      if (!actions.canChangeEngine || submittedIdsRef.current.length) return
      onEnginePreferenceChange(engine)
    },
    [actions.canChangeEngine, onEnginePreferenceChange]
  )

  const setOutputDirectory = useCallback(
    (directory: string): void => {
      if (!actions.canChangeDirectory || submittedIdsRef.current.length) return
      onOutputDirectoryChange(directory)
    },
    [actions.canChangeDirectory, onOutputDirectoryChange]
  )

  return {
    items,
    conversionState,
    summary,
    formatBreakdown,
    duplicateIds,
    selectedIds,
    removingIds,
    actions,
    retryableCount: actions.retryableCount,
    hasAvailableEngine,
    enginePreference,
    targetFormat,
    outputDirectory,
    isConverting,
    isCancelling,
    isRetrying,
    hasRunBatch,
    batchError,
    operationalError,
    notice,
    dropFeedback,
    resultDirectory,
    activeRunTotal,
    activeRunCompleted,
    setEnginePreference,
    setTargetFormat,
    setOutputDirectory,
    dismissNotice,
    dismissOperationalError,
    clearOperationalError: clearOperationalErrorByOp,
    toggleSelectItem,
    selectAllItems,
    clearSelection,
    addFilesFromPicker,
    addFilesFromDrop,
    chooseOutputDirectory,
    openOutputFolder,
    removeItem,
    removeSelectedItems,
    clearQueue,
    startConversion,
    retryFailed,
    cancelConversion
  }
}
