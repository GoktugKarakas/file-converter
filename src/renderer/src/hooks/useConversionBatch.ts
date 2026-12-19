import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type {
  BatchProgressEvent,
  ConversionRequest,
  ConversionState,
  EnginePreference,
  EngineStatus,
  FileMetadata,
  TargetFormat
} from '../../../shared/conversion'
import type { BatchSummary, DropZoneFeedback, QueueItem } from '../types/ui'
import {
  applyBatchResultsToQueue,
  classifyIncomingFiles,
  deriveConversionState,
  findDuplicateOutputNames,
  getFormatBreakdown,
  getRetryableIndices,
  resolveEffectiveEngine,
  summarizeBatch
} from '../utils/batchLifecycle'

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
  notice: string | null
  dropFeedback: DropZoneFeedback
  activeRunTotal: number
  activeRunCompleted: number
  setEnginePreference: (engine: EnginePreference) => void
  setTargetFormat: (format: TargetFormat) => void
  setOutputDirectory: (directory: string) => void
  dismissNotice: () => void
  toggleSelectItem: (id: string) => void
  selectAllItems: () => void
  clearSelection: () => void
  addFilesFromPicker: () => Promise<void>
  addFilesFromDrop: (fileList: FileList) => Promise<void>
  chooseOutputDirectory: () => Promise<void>
  openOutputFolder: () => Promise<void>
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
  const [items, setItems] = useState<QueueItem[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [removingIds, setRemovingIds] = useState<Set<string>>(() => new Set())
  const [targetFormat, setTargetFormat] = useState<TargetFormat>('pdf')

  const [isConverting, setIsConverting] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const [hasRunBatch, setHasRunBatch] = useState(false)
  const [batchError, setBatchError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dropFeedback, setDropFeedback] = useState<DropZoneFeedback>(null)
  const [activeRunTotal, setActiveRunTotal] = useState(0)
  const [activeRunCompleted, setActiveRunCompleted] = useState(0)

  const submittedIndicesRef = useRef<number[]>([])
  const completedInRunRef = useRef<Set<number>>(new Set())
  const feedbackTimerRef = useRef<number | null>(null)
  const removalTimersRef = useRef<number[]>([])

  const { enginePreference, outputDirectory, onEnginePreferenceChange, onOutputDirectoryChange } =
    options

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

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
      }
      for (const timer of removalTimersRef.current) {
        window.clearTimeout(timer)
      }
      removalTimersRef.current = []
    }
  }, [])

  useEffect(() => {
    const unsubscribe = window.api.onConversionProgress((event: BatchProgressEvent) => {
      const queueIndex = submittedIndicesRef.current[event.index]
      if (queueIndex === undefined) return

      if (
        event.status === 'completed' ||
        event.status === 'failed' ||
        event.status === 'cancelled'
      ) {
        completedInRunRef.current.add(event.index)
        setActiveRunCompleted(completedInRunRef.current.size)
      }

      setItems((previous) => {
        if (queueIndex < 0 || queueIndex >= previous.length) return previous
        const next = [...previous]
        const current = next[queueIndex]
        next[queueIndex] = {
          ...current,
          status: event.status,
          ...(event.outputPath !== undefined ? { outputPath: event.outputPath } : {}),
          ...(event.engine !== undefined ? { engine: event.engine } : {}),
          ...(event.error !== undefined
            ? { error: event.error }
            : event.status === 'completed' || event.status === 'converting'
              ? { error: undefined }
              : {})
        }
        return next
      })
    })

    return () => {
      unsubscribe()
    }
  }, [])

  const appendFiles = useCallback(
    (incoming: FileMetadata[]): void => {
      if (incoming.length === 0) return

      const shouldResetPreviousRun = hasRunBatch && !isConverting
      const existingPaths = new Set(shouldResetPreviousRun ? [] : items.map((item) => item.path))
      const classification = classifyIncomingFiles(incoming, existingPaths)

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
      setNotice(noticeParts.length > 0 ? noticeParts.join(' · ') : null)

      if (classification.accepted.length === 0) {
        if (classification.unsupported.length > 0) {
          showDropFeedback({ kind: 'invalid', message: 'Invalid file type' }, 2000)
        }
        return
      }

      const newItems = classification.accepted.map(createQueueItem)
      showDropFeedback({ kind: 'added', count: newItems.length }, 1800)

      if (shouldResetPreviousRun) {
        setItems(newItems)
        setSelectedIds(new Set())
        setHasRunBatch(false)
        setBatchError(null)
      } else {
        setItems((previous) => [...previous, ...newItems])
        setBatchError(null)
      }
    },
    [hasRunBatch, isConverting, items, showDropFeedback]
  )

  const addFilesFromPicker = useCallback(async (): Promise<void> => {
    if (isConverting) return
    try {
      const selected = await window.api.selectFiles()
      appendFiles(selected)
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : String(err))
    }
  }, [appendFiles, isConverting])

  const addFilesFromDrop = useCallback(
    async (fileList: FileList): Promise<void> => {
      if (isConverting) return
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

      if (paths.length === 0) {
        setNotice('Could not read dropped file paths. Please use the file picker.')
        showDropFeedback({ kind: 'invalid', message: 'Could not read file path' }, 2000)
        return
      }

      try {
        const metadata = await window.api.inspectFiles(paths)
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
        setBatchError(err instanceof Error ? err.message : String(err))
      }
    },
    [appendFiles, isConverting, showDropFeedback]
  )

  const chooseOutputDirectory = useCallback(async (): Promise<void> => {
    if (isConverting) return
    try {
      const selected = await window.api.selectOutputDirectory()
      if (selected !== null) {
        onOutputDirectoryChange(selected)
        setBatchError(null)
      }
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : String(err))
    }
  }, [isConverting, onOutputDirectoryChange])

  const openOutputFolder = useCallback(async (): Promise<void> => {
    if (!outputDirectory) return
    try {
      await window.api.openOutputDirectory(outputDirectory)
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : String(err))
    }
  }, [outputDirectory])

  const animateRemoveIds = useCallback(
    (ids: string[]): void => {
      if (isConverting || ids.length === 0) return

      const idSet = new Set(ids)
      setRemovingIds((previous) => {
        const next = new Set(previous)
        for (const id of ids) next.add(id)
        return next
      })
      setSelectedIds((previous) => {
        const next = new Set(previous)
        for (const id of ids) next.delete(id)
        return next
      })

      const timer = window.setTimeout(() => {
        removalTimersRef.current = removalTimersRef.current.filter((entry) => entry !== timer)
        setRemovingIds((previous) => {
          const next = new Set(previous)
          for (const id of ids) next.delete(id)
          return next
        })
        setItems((previous) => {
          const next = previous.filter((item) => !idSet.has(item.id))
          if (next.length === 0) {
            setHasRunBatch(false)
            setBatchError(null)
            setNotice(null)
          }
          return next
        })
      }, 150)

      removalTimersRef.current.push(timer)
    },
    [isConverting]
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

  const toggleSelectItem = useCallback((id: string): void => {
    setSelectedIds((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const selectAllItems = useCallback((): void => {
    setSelectedIds(new Set(items.map((item) => item.id)))
  }, [items])

  const clearSelection = useCallback((): void => {
    setSelectedIds((previous) => (previous.size === 0 ? previous : new Set()))
  }, [])

  const clearQueue = useCallback((): void => {
    if (isConverting) return
    setItems([])
    setSelectedIds(new Set())
    setRemovingIds(new Set())
    setHasRunBatch(false)
    setBatchError(null)
    setNotice(null)
    setDropFeedback(null)
    setActiveRunTotal(0)
    setActiveRunCompleted(0)
  }, [isConverting])

  const runBatchForIndices = useCallback(
    async (indices: number[], retrying: boolean): Promise<void> => {
      if (isConverting || indices.length === 0 || !outputDirectory) return

      const requests: ConversionRequest[] = indices.map((index) => ({
        inputPath: items[index].path,
        outputDirectory,
        targetFormat
      }))

      submittedIndicesRef.current = indices
      completedInRunRef.current = new Set()

      setSelectedIds(new Set())
      setActiveRunTotal(indices.length)
      setActiveRunCompleted(0)
      setIsConverting(true)
      setIsCancelling(false)
      setIsRetrying(retrying)
      setHasRunBatch(true)
      setBatchError(null)
      setNotice(null)

      setItems((previous) => {
        const submittedSet = new Set(indices)
        return previous.map((item, idx) =>
          submittedSet.has(idx) ? { ...item, status: 'pending', error: undefined } : item
        )
      })

      try {
        const results = await window.api.convertBatch(requests, enginePreference)
        setItems((previous) => applyBatchResultsToQueue(previous, indices, results))
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        setBatchError(message)
        setItems((previous) => {
          const submittedSet = new Set(indices)
          return previous.map((item, idx) =>
            submittedSet.has(idx) && (item.status === 'pending' || item.status === 'converting')
              ? { ...item, status: 'failed', error: message }
              : item
          )
        })
      } finally {
        submittedIndicesRef.current = []
        setIsConverting(false)
        setIsCancelling(false)
        setIsRetrying(false)
      }
    },
    [enginePreference, isConverting, items, outputDirectory, targetFormat]
  )

  const startConversion = useCallback(async (): Promise<void> => {
    if (items.length === 0) return
    const allIndices = items.map((_item, idx) => idx)
    await runBatchForIndices(allIndices, false)
  }, [items, runBatchForIndices])

  const retryFailed = useCallback(async (): Promise<void> => {
    const retryIndices = getRetryableIndices(items)
    if (retryIndices.length === 0) return
    await runBatchForIndices(retryIndices, true)
  }, [items, runBatchForIndices])

  const cancelConversion = useCallback(async (): Promise<void> => {
    if (!isConverting || isCancelling) return
    setIsCancelling(true)
    try {
      await window.api.cancelConversion()
    } catch {
      setIsCancelling(false)
    }
  }, [isCancelling, isConverting])

  const conversionState = useMemo(
    () => deriveConversionState(items, { isConverting, batchError, hasRunBatch }),
    [batchError, hasRunBatch, isConverting, items]
  )

  const hasAvailableEngine = useMemo(
    () => resolveEffectiveEngine(enginePreference, options.engineStatuses).available,
    [enginePreference, options.engineStatuses]
  )

  const summary = useMemo(() => summarizeBatch(items), [items])
  const formatBreakdown = useMemo(() => getFormatBreakdown(items), [items])
  const duplicateIds = useMemo(() => findDuplicateOutputNames(items), [items])
  const retryableCount = useMemo(() => getRetryableIndices(items).length, [items])

  const dismissNotice = useCallback((): void => {
    setNotice(null)
  }, [])

  const setEnginePreference = useCallback(
    (engine: EnginePreference): void => {
      onEnginePreferenceChange(engine)
    },
    [onEnginePreferenceChange]
  )

  const setOutputDirectory = useCallback(
    (directory: string): void => {
      onOutputDirectoryChange(directory)
    },
    [onOutputDirectoryChange]
  )

  return {
    items,
    conversionState,
    summary,
    formatBreakdown,
    duplicateIds,
    selectedIds,
    removingIds,
    retryableCount,
    hasAvailableEngine,
    enginePreference,
    targetFormat,
    outputDirectory,
    isConverting,
    isCancelling,
    isRetrying,
    hasRunBatch,
    batchError,
    notice,
    dropFeedback,
    activeRunTotal,
    activeRunCompleted,
    setEnginePreference,
    setTargetFormat,
    setOutputDirectory,
    dismissNotice,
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
