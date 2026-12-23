import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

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
  applyBatchFailureToQueue,
  applyBatchProgress,
  finishRemoval,
  formatIntakeNotice,
  prepareBatch,
  createSubmission,
  startRemoval,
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
  setOperationalError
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

interface ActiveRun {
  ids: readonly string[]
  completedIds: Set<string>
  cancelPending: boolean
}

interface ResetQueueOptions {
  notice?: string | null
  clearOperationalErrors?: boolean
  clearDropFeedback?: boolean
  invalidatePendingIntake?: boolean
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

  const activeRunRef = useRef<ActiveRun | null>(null)
  const intakeVersion = useRef(0)
  const feedbackTimerRef = useRef<number | null>(null)
  const removalTimersRef = useRef<number[]>([])

  const {
    enginePreference,
    outputDirectory,
    engineStatuses,
    onEnginePreferenceChange,
    onOutputDirectoryChange
  } = options

  const conversionState = useMemo(
    () => deriveConversionState(items, { isConverting, batchError, hasRunBatch }),
    [batchError, hasRunBatch, isConverting, items]
  )

  const hasAvailableEngine = useMemo(
    () => resolveEffectiveEngine(enginePreference, engineStatuses).available,
    [enginePreference, engineStatuses]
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

  const showDropFeedback = useCallback((next: DropZoneFeedback, durationMs = 0): void => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
      feedbackTimerRef.current = null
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

  const setNotice = useCallback((next: string | null): void => {
    setFeedback((prev) => setInfoNotice(prev, next))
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
      const run = activeRunRef.current
      const id = run?.ids[event.index]
      if (!run || id === undefined) return

      if (
        event.status === 'completed' ||
        event.status === 'failed' ||
        event.status === 'cancelled'
      ) {
        run.completedIds.add(id)
        setActiveRunCompleted(run.completedIds.size)
      }

      const current = queueRef.current
      publishQueue({ ...current, items: applyBatchProgress(current.items, id, event) })
    })
  }, [publishQueue])

  const resetQueue = useCallback(
    (nextItems: QueueItem[], options: ResetQueueOptions = {}): void => {
      if (options.invalidatePendingIntake) {
        invalidateIntake()
      }
      cancelRemovals()
      publishQueue({ items: nextItems, removingIds: new Set(), hasRunBatch: false })
      setSelectedIds(new Set())
      setBatchError(null)
      setFeedback((prev) =>
        options.clearOperationalErrors
          ? resetFeedback()
          : setInfoNotice(prev, options.notice ?? null)
      )
      setResultDirectory('')
      setActiveRunTotal(0)
      setActiveRunCompleted(0)
      if (options.clearDropFeedback) {
        showDropFeedback(null)
      }
    },
    [cancelRemovals, invalidateIntake, publishQueue, showDropFeedback]
  )

  const appendFiles = useCallback(
    (incoming: FileMetadata[], skippedFolders = 0): void => {
      if (incoming.length === 0) return

      const current = queueRef.current
      const classification = classifyQueueAddition(current, incoming)
      const nextNotice = formatIntakeNotice(classification, skippedFolders)
      if (classification.accepted.length === 0) {
        setNotice(nextNotice)
        if (classification.unsupported.length > 0) {
          showDropFeedback({ kind: 'invalid', message: 'Invalid file type' }, 2000)
        }
        return
      }

      const newItems = classification.accepted.map(createQueueItem)
      if (current.hasRunBatch) {
        resetQueue(newItems, { notice: nextNotice })
      } else {
        publishQueue({ ...current, items: [...current.items, ...newItems] })
        setNotice(nextNotice)
      }
      showDropFeedback({ kind: 'added', count: newItems.length }, 1800)
    },
    [publishQueue, resetQueue, setNotice, showDropFeedback]
  )

  const addFilesFromPicker = useCallback(async (): Promise<void> => {
    if (!actions.canPickFiles || activeRunRef.current !== null) return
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
      if (!actions.canAdd || activeRunRef.current !== null) return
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
        const skippedFolders = Math.max(0, paths.length - metadata.length)
        appendFiles(metadata, skippedFolders)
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
    if (!actions.canChangeDirectory || activeRunRef.current !== null) return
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
      if (activeRunRef.current !== null) return
      const current = queueRef.current
      const { queue: nextQueue, exiting } = startRemoval(current, ids, actions.editableIds)
      if (exiting.size === 0) return
      publishQueue(nextQueue)
      setSelectedIds((previous) => {
        const next = new Set([...previous].filter((id) => !exiting.has(id)))
        return next.size === previous.size ? previous : next
      })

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
      const current = queueRef.current
      if (
        activeRunRef.current !== null ||
        !actions.editableIds.has(id) ||
        current.removingIds.has(id) ||
        !current.items.some((item) => item.id === id)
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
    if (activeRunRef.current !== null || !actions.editableIds.size) return
    const selectable = remainingItems(queueRef.current)
      .filter((item) => actions.editableIds.has(item.id))
      .map((item) => item.id)
    if (selectable.length === 0) return
    setSelectedIds(new Set(selectable))
  }, [actions.editableIds])

  const clearSelection = useCallback((): void => {
    setSelectedIds((previous) => (previous.size === 0 ? previous : new Set()))
  }, [])

  const clearQueue = useCallback((): void => {
    if (!actions.canClear || activeRunRef.current !== null) return
    resetQueue([], {
      clearOperationalErrors: true,
      clearDropFeedback: true,
      invalidatePendingIntake: true
    })
  }, [actions.canClear, resetQueue])

  const runBatch = useCallback(
    async (retrying: boolean): Promise<void> => {
      if (activeRunRef.current !== null) return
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
      activeRunRef.current = { ids, completedIds: new Set(), cancelPending: false }
      invalidateIntake()
      cancelRemovals()
      publishQueue({ items, removingIds: new Set(), hasRunBatch: true })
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
        publishQueue({ ...current, items: applyBatchFailureToQueue(current.items, ids, message) })
      } finally {
        const settledItems = queueRef.current.items
        setResultDirectory((previous) => successfulDirectory(settledItems, submission, previous))
        activeRunRef.current = null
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
    const run = activeRunRef.current
    if (!actions.canCancel || !run || run.cancelPending) return
    run.cancelPending = true
    setIsCancelling(true)
    try {
      await window.api.cancelConversion()
    } catch {
      if (activeRunRef.current !== run) return
      run.cancelPending = false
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
      if (!actions.canChangeEngine || activeRunRef.current !== null) return
      onEnginePreferenceChange(engine)
    },
    [actions.canChangeEngine, onEnginePreferenceChange]
  )

  const setOutputDirectory = useCallback(
    (directory: string): void => {
      if (!actions.canChangeDirectory || activeRunRef.current !== null) return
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
