import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type {
  BatchProgressEvent,
  ConversionRequest,
  ConversionState,
  EnginePreference,
  FileMetadata,
  TargetFormat
} from '../../../shared/conversion'
import type { BatchSummary, QueueItem, SourceFilter } from '../types/ui'
import {
  applyBatchResultsToQueue,
  classifyIncomingFiles,
  deriveConversionState,
  findDuplicateOutputNames,
  getFormatBreakdown,
  getRetryableIndices,
  matchesSourceFilter,
  summarizeBatch
} from '../utils/batchLifecycle'

export interface UseConversionBatchOptions {
  preferredEngine: EnginePreference
  defaultOutputDirectory: string
}

export interface UseConversionBatchResult {
  items: QueueItem[]
  conversionState: ConversionState
  summary: BatchSummary
  formatBreakdown: string[]
  duplicateIds: Set<string>
  retryableCount: number
  enginePreference: EnginePreference
  sourceFilter: SourceFilter
  targetFormat: TargetFormat
  outputDirectory: string
  isConverting: boolean
  isCancelling: boolean
  isRetrying: boolean
  hasRunBatch: boolean
  batchError: string | null
  notice: string | null
  activeRunTotal: number
  activeRunCompleted: number
  setEnginePreference: (engine: EnginePreference) => void
  setSourceFilter: (filter: SourceFilter) => void
  setTargetFormat: (format: TargetFormat) => void
  setOutputDirectory: (directory: string) => void
  dismissNotice: () => void
  addFilesFromPicker: () => Promise<void>
  addFilesFromDrop: (fileList: FileList) => Promise<void>
  chooseOutputDirectory: () => Promise<void>
  openOutputFolder: () => Promise<void>
  removeItem: (id: string) => void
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
  const [engineOverride, setEngineOverride] = useState<EnginePreference | null>(null)
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('auto')
  const [targetFormat, setTargetFormat] = useState<TargetFormat>('pdf')
  const [outputOverride, setOutputOverride] = useState<string | null>(null)

  const [isConverting, setIsConverting] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const [hasRunBatch, setHasRunBatch] = useState(false)
  const [batchError, setBatchError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [activeRunTotal, setActiveRunTotal] = useState(0)
  const [activeRunCompleted, setActiveRunCompleted] = useState(0)

  const submittedIndicesRef = useRef<number[]>([])
  const completedInRunRef = useRef<Set<number>>(new Set())

  const enginePreference = engineOverride ?? options.preferredEngine
  const outputDirectory = outputOverride ?? options.defaultOutputDirectory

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

      if (classification.accepted.length === 0) return

      const newItems = classification.accepted.map(createQueueItem)
      if (shouldResetPreviousRun) {
        setItems(newItems)
        setHasRunBatch(false)
        setBatchError(null)
      } else {
        setItems((previous) => [...previous, ...newItems])
        setBatchError(null)
      }
    },
    [hasRunBatch, isConverting, items]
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
        return
      }

      try {
        const metadata = await window.api.inspectFiles(paths)
        if (metadata.length === 0) {
          setNotice('No valid files found. Folders are not supported.')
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
    [appendFiles, isConverting]
  )

  const chooseOutputDirectory = useCallback(async (): Promise<void> => {
    if (isConverting) return
    try {
      const selected = await window.api.selectOutputDirectory()
      if (selected !== null) {
        setOutputOverride(selected)
        setBatchError(null)
      }
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : String(err))
    }
  }, [isConverting])

  const openOutputFolder = useCallback(async (): Promise<void> => {
    if (!outputDirectory) return
    try {
      await window.api.openOutputDirectory(outputDirectory)
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : String(err))
    }
  }, [outputDirectory])

  const removeItem = useCallback(
    (id: string): void => {
      if (isConverting) return
      setItems((previous) => {
        const next = previous.filter((item) => item.id !== id)
        if (next.length === 0) {
          setHasRunBatch(false)
          setBatchError(null)
          setNotice(null)
        }
        return next
      })
    },
    [isConverting]
  )

  const clearQueue = useCallback((): void => {
    if (isConverting) return
    setItems([])
    setHasRunBatch(false)
    setBatchError(null)
    setNotice(null)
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
    const eligibleIndices: number[] = []
    for (let i = 0; i < items.length; i++) {
      if (matchesSourceFilter(items[i], sourceFilter)) {
        eligibleIndices.push(i)
      }
    }
    if (eligibleIndices.length === 0) {
      setNotice('No files in the queue match the selected source format filter.')
      return
    }
    await runBatchForIndices(eligibleIndices, false)
  }, [items, runBatchForIndices, sourceFilter])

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

  const summary = useMemo(() => summarizeBatch(items, sourceFilter), [items, sourceFilter])
  const formatBreakdown = useMemo(() => getFormatBreakdown(items), [items])
  const duplicateIds = useMemo(() => findDuplicateOutputNames(items), [items])
  const retryableCount = useMemo(() => getRetryableIndices(items).length, [items])

  const dismissNotice = useCallback((): void => {
    setNotice(null)
  }, [])

  const setEnginePreference = useCallback((engine: EnginePreference): void => {
    setEngineOverride(engine)
  }, [])

  const setOutputDirectory = useCallback((directory: string): void => {
    setOutputOverride(directory)
  }, [])

  return {
    items,
    conversionState,
    summary,
    formatBreakdown,
    duplicateIds,
    retryableCount,
    enginePreference,
    sourceFilter,
    targetFormat,
    outputDirectory,
    isConverting,
    isCancelling,
    isRetrying,
    hasRunBatch,
    batchError,
    notice,
    activeRunTotal,
    activeRunCompleted,
    setEnginePreference,
    setSourceFilter,
    setTargetFormat,
    setOutputDirectory,
    dismissNotice,
    addFilesFromPicker,
    addFilesFromDrop,
    chooseOutputDirectory,
    openOutputFolder,
    removeItem,
    clearQueue,
    startConversion,
    retryFailed,
    cancelConversion
  }
}
