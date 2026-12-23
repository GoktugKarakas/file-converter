import { useCallback, useEffect, useRef, useState } from 'react'

import type { EnginePreference } from '../../shared/conversion'
import { BatchSummaryBanner } from './components/BatchSummaryBanner'
import { ConversionControls } from './components/ConversionControls'
import { ConversionProgressCard } from './components/ConversionProgressCard'
import { DropZone } from './components/DropZone'
import { FileQueue } from './components/FileQueue'
import { FooterBar } from './components/FooterBar'
import { FolderOpenIcon, RefreshIcon } from './components/Icons'
import { KeybindsModal } from './components/KeybindsModal'
import { NoticeBanner } from './components/NoticeBanner'
import { OutputDirectoryRow } from './components/OutputDirectoryRow'
import { SettingsDrawer } from './components/SettingsDrawer'
import { TitleBar } from './components/TitleBar'
import { Tooltip } from './components/Tooltip'
import { useAppMetadata } from './hooks/useAppMetadata'
import { useAppSettings } from './hooks/useAppSettings'
import { useConversionBatch } from './hooks/useConversionBatch'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { resolveFolderActions } from './utils/batchLifecycle'
import { formatShortcutDisplay } from './utils/keybinds'

export default function App(): React.JSX.Element {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [keybindsOpen, setKeybindsOpen] = useState(false)
  const [drawerDirectoryError, setDrawerDirectoryError] = useState<string | null>(null)
  const queueContainerRef = useRef<HTMLDivElement | null>(null)

  const {
    settings,
    updateSettings,
    updateKeybind,
    resetKeybinds,
    zoomIn,
    zoomOut,
    resetZoom,
    chooseDefaultOutputDirectory
  } = useAppSettings()
  const { engineStatuses, appVersion } = useAppMetadata(window.api)

  const handleEnginePreferenceChange = useCallback(
    (preferredEngine: EnginePreference): void => {
      updateSettings({ preferredEngine })
    },
    [updateSettings]
  )

  const handleOutputDirectoryChange = useCallback(
    (defaultOutputDirectory: string): void => {
      setDrawerDirectoryError(null)
      updateSettings({ defaultOutputDirectory })
    },
    [updateSettings]
  )

  const batch = useConversionBatch({
    enginePreference: settings.preferredEngine,
    outputDirectory: settings.defaultOutputDirectory,
    engineStatuses,
    onEnginePreferenceChange: handleEnginePreferenceChange,
    onOutputDirectoryChange: handleOutputDirectoryChange
  })

  useEffect(() => {
    const preventNavigation = (event: DragEvent): void => {
      event.preventDefault()
    }
    window.addEventListener('dragover', preventNavigation)
    window.addEventListener('drop', preventNavigation)
    return () => {
      window.removeEventListener('dragover', preventNavigation)
      window.removeEventListener('drop', preventNavigation)
    }
  }, [])

  const { conversionState, summary } = batch
  const isIdleOrReady = conversionState === 'idle' || conversionState === 'ready'
  const isConverting = conversionState === 'converting'
  const isCompleted = conversionState === 'completed'
  const isPartial = conversionState === 'partial'
  const isFailed = conversionState === 'failed'
  const isFinishedWithIssues = isPartial || isFailed

  const folders = resolveFolderActions(
    conversionState,
    batch.outputDirectory,
    batch.resultDirectory
  )

  const canConvert =
    conversionState === 'ready' &&
    summary.total > 0 &&
    Boolean(batch.outputDirectory) &&
    batch.hasAvailableEngine

  const convertButtonLabel =
    summary.total === 0
      ? 'Select files to convert'
      : !batch.outputDirectory
        ? 'Select an output folder'
        : !batch.hasAvailableEngine
          ? 'No conversion engine available'
          : `Convert ${summary.total} file${summary.total === 1 ? '' : 's'}`

  const handlePrimaryAction = useCallback((): void => {
    if (canConvert) {
      void batch.startConversion()
    } else if (isFinishedWithIssues && batch.retryableCount > 0 && batch.hasAvailableEngine) {
      void batch.retryFailed()
    }
  }, [batch, canConvert, isFinishedWithIssues])

  const handleDismissDrawerDirectoryError = useCallback((): void => {
    setDrawerDirectoryError(null)
  }, [])

  const handleChooseDefaultOutputDirectory = useCallback(async (): Promise<void> => {
    const result = await chooseDefaultOutputDirectory()
    if (result.status === 'selected') {
      setDrawerDirectoryError(null)
      batch.clearOperationalError('select-output-directory')
    } else if (result.status === 'error') {
      setDrawerDirectoryError(result.message)
      batch.clearOperationalError('select-output-directory')
    }
  }, [batch, chooseDefaultOutputDirectory])

  const handleClearQueue = useCallback((): void => {
    if (batch.isConverting) return
    batch.clearQueue()
    setDrawerDirectoryError(null)
  }, [batch])

  const handleEscape = useCallback((): void => {
    if (keybindsOpen) {
      setKeybindsOpen(false)
    } else if (settingsOpen) {
      setSettingsOpen(false)
    } else if (batch.operationalError) {
      batch.dismissOperationalError()
    } else if (batch.notice) {
      batch.dismissNotice()
    } else if (batch.selectedIds.size > 0) {
      batch.clearSelection()
    }
  }, [batch, keybindsOpen, settingsOpen])

  useKeyboardShortcuts({
    keybinds: settings.keybinds,
    keybindsOpen,
    queueContainerRef,
    hasQueueSelection: batch.selectedIds.size > 0,
    onAddFiles: () => void batch.addFilesFromPicker(),
    onOpenOutputFolder: () => {
      void batch.openOutputFolder(folders.shortcut)
    },
    onPrimaryAction: handlePrimaryAction,
    onToggleSettings: () => setSettingsOpen((prev) => !prev),
    onOpenKeybinds: () => setKeybindsOpen((prev) => !prev),
    onSelectAllQueue: batch.selectAllItems,
    onDeleteSelected: batch.removeSelectedItems,
    onEscape: handleEscape,
    onZoomIn: zoomIn,
    onZoomOut: zoomOut,
    onResetZoom: resetZoom
  })

  const { keybinds } = settings

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-(--bg-canvas) text-(--text-primary)">
      <TitleBar />

      <div inert={keybindsOpen} className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden px-5 py-5 sm:px-8">
          <div className="mx-auto flex h-full min-h-0 w-full max-w-160 flex-col gap-4">
            {isIdleOrReady && (
              <div className="flex shrink-0 flex-col gap-4">
                <DropZone
                  disabled={isConverting}
                  compact={batch.items.length > 0}
                  feedback={batch.dropFeedback}
                  addFilesShortcut={keybinds.addFiles}
                  onSelectFiles={() => void batch.addFilesFromPicker()}
                  onDropFiles={(files) => void batch.addFilesFromDrop(files)}
                />

                <ConversionControls
                  dismissShortcut={keybinds.dismiss}
                  enginePreference={batch.enginePreference}
                  engineStatuses={engineStatuses}
                  targetFormat={batch.targetFormat}
                  disabled={isConverting}
                  onEngineChange={batch.setEnginePreference}
                />
              </div>
            )}

            {isConverting && (
              <ConversionProgressCard
                completed={batch.activeRunCompleted}
                total={batch.activeRunTotal}
                isRetrying={batch.isRetrying}
                isCancelling={batch.isCancelling}
              />
            )}

            {(isCompleted || isFinishedWithIssues) && (
              <BatchSummaryBanner
                state={conversionState}
                summary={summary}
                targetFormat={batch.targetFormat}
                batchError={batch.batchError}
              />
            )}

            {isFinishedWithIssues && (
              <div className="shrink-0">
                <ConversionControls
                  dismissShortcut={keybinds.dismiss}
                  enginePreference={batch.enginePreference}
                  engineStatuses={engineStatuses}
                  targetFormat={batch.targetFormat}
                  disabled={false}
                  onEngineChange={batch.setEnginePreference}
                />
              </div>
            )}

            {(batch.operationalError || batch.notice) && (
              <div className="flex shrink-0 flex-col gap-2">
                {batch.operationalError && (
                  <NoticeBanner
                    tone="error"
                    message={batch.operationalError.message}
                    dismissLabel="Dismiss error"
                    onDismiss={batch.dismissOperationalError}
                  />
                )}
                {batch.notice && (
                  <NoticeBanner
                    tone="info"
                    message={batch.notice}
                    dismissLabel="Dismiss notice"
                    onDismiss={batch.dismissNotice}
                  />
                )}
              </div>
            )}

            <FileQueue
              items={batch.items}
              state={conversionState}
              targetFormat={batch.targetFormat}
              totalSizeBytes={summary.totalSizeBytes}
              duplicateIds={batch.duplicateIds}
              selectedIds={batch.selectedIds}
              removingIds={batch.removingIds}
              addFilesShortcut={keybinds.addFiles}
              deleteShortcut={formatShortcutDisplay(keybinds.deleteSelected)}
              containerRef={queueContainerRef}
              onToggleSelect={batch.toggleSelectItem}
              onRemoveItem={batch.removeItem}
              onClearQueue={handleClearQueue}
              onAddMoreFiles={() => void batch.addFilesFromPicker()}
            />

            {!isConverting && (
              <OutputDirectoryRow
                outputDirectory={batch.outputDirectory}
                disabled={isConverting}
                openShortcut={folders.result ? undefined : keybinds.openOutputDirectory}
                onChangeDirectory={() => void batch.chooseOutputDirectory()}
                onOpenDirectory={() => void batch.openOutputFolder(batch.outputDirectory)}
              />
            )}

            {isIdleOrReady && (
              <div className="shrink-0">
                <Tooltip
                  label="Start conversion"
                  shortcut={keybinds.startConversion}
                  position="top"
                  className="block w-full"
                >
                  <button
                    type="button"
                    disabled={!canConvert}
                    onClick={() => void batch.startConversion()}
                    className="btn-interactive w-full rounded-md bg-(--accent) px-4 py-2.5 text-[13px] font-semibold text-(--accent-text) hover:bg-(--accent-hover) disabled:cursor-not-allowed disabled:bg-(--bg-interactive) disabled:text-(--text-secondary)"
                  >
                    {convertButtonLabel}
                  </button>
                </Tooltip>
              </div>
            )}

            {isConverting && (
              <div className="shrink-0">
                <button
                  type="button"
                  disabled={batch.isCancelling}
                  onClick={() => void batch.cancelConversion()}
                  className="btn-interactive w-full rounded-md border border-(--border) bg-(--bg-surface) px-4 py-2.5 text-[13px] font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive) disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {batch.isCancelling ? 'Cancelling...' : 'Cancel conversion'}
                </button>
              </div>
            )}

            {isCompleted && (
              <div className="grid shrink-0 grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleClearQueue}
                  className="btn-interactive rounded-md border border-(--border) bg-(--bg-surface) px-4 py-2.5 text-[13px] font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive)"
                >
                  Convert more
                </button>
                <Tooltip
                  label={`Open latest successful output folder: ${folders.result}`}
                  shortcut={keybinds.openOutputDirectory}
                  position="top"
                  className="block w-full"
                >
                  <button
                    type="button"
                    disabled={!folders.result}
                    onClick={() => void batch.openOutputFolder(folders.result)}
                    className="btn-interactive inline-flex w-full items-center justify-center gap-2 rounded-md bg-(--accent) px-4 py-2.5 text-[13px] font-semibold text-(--accent-text) hover:bg-(--accent-hover) disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <FolderOpenIcon className="h-4 w-4" />
                    Open output folder
                  </button>
                </Tooltip>
              </div>
            )}

            {isPartial && (
              <div className="grid shrink-0 grid-cols-2 gap-3">
                <Tooltip
                  label="Retry failed items"
                  shortcut={keybinds.startConversion}
                  position="top"
                  className="block w-full"
                >
                  <button
                    type="button"
                    disabled={batch.retryableCount === 0 || !batch.hasAvailableEngine}
                    onClick={() => void batch.retryFailed()}
                    className="btn-interactive inline-flex w-full items-center justify-center gap-2 rounded-md border border-(--border) bg-(--bg-surface) px-4 py-2.5 text-[13px] font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive) disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <RefreshIcon className="h-4 w-4" />
                    Retry failed
                  </button>
                </Tooltip>
                <Tooltip
                  label={`Open latest successful output folder: ${folders.result}`}
                  shortcut={keybinds.openOutputDirectory}
                  position="top"
                  className="block w-full"
                >
                  <button
                    type="button"
                    disabled={!folders.result}
                    onClick={() => void batch.openOutputFolder(folders.result)}
                    className="btn-interactive inline-flex w-full items-center justify-center gap-2 rounded-md bg-(--accent) px-4 py-2.5 text-[13px] font-semibold text-(--accent-text) hover:bg-(--accent-hover) disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <FolderOpenIcon className="h-4 w-4" />
                    Open output folder
                  </button>
                </Tooltip>
              </div>
            )}

            {isFailed && (
              <div className="grid shrink-0 grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleClearQueue}
                  className="btn-interactive rounded-md border border-(--border) bg-(--bg-surface) px-4 py-2.5 text-[13px] font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive)"
                >
                  Clear
                </button>
                <Tooltip
                  label="Retry failed items"
                  shortcut={keybinds.startConversion}
                  position="top"
                  className="block w-full"
                >
                  <button
                    type="button"
                    disabled={batch.retryableCount === 0 || !batch.hasAvailableEngine}
                    onClick={() => void batch.retryFailed()}
                    className="btn-interactive inline-flex w-full items-center justify-center gap-2 rounded-md bg-(--accent) px-4 py-2.5 text-[13px] font-semibold text-(--accent-text) hover:bg-(--accent-hover) disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <RefreshIcon className="h-4 w-4" />
                    Retry failed
                  </button>
                </Tooltip>
              </div>
            )}
          </div>
        </main>

        <SettingsDrawer
          open={settingsOpen}
          settings={settings}
          engineStatuses={engineStatuses}
          onClose={() => setSettingsOpen(false)}
          onOpenKeybinds={() => setKeybindsOpen(true)}
          onUpdateSettings={updateSettings}
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
          onResetZoom={resetZoom}
          outputDirectoryError={drawerDirectoryError}
          onDismissOutputDirectoryError={handleDismissDrawerDirectoryError}
          onChooseDefaultOutputDirectory={() => void handleChooseDefaultOutputDirectory()}
        />
      </div>

      <div inert={keybindsOpen} className="contents">
        <FooterBar
          state={conversionState}
          total={summary.total}
          activeCompleted={batch.activeRunCompleted}
          activeTotal={batch.activeRunTotal}
          succeeded={summary.succeeded}
          failed={summary.failed}
          cancelled={summary.cancelled}
          enginePreference={batch.enginePreference}
          engineStatuses={engineStatuses}
          keybinds={keybinds}
          version={appVersion}
          settingsOpen={settingsOpen}
          keybindsOpen={keybindsOpen}
          onToggleSettings={() => setSettingsOpen((prev) => !prev)}
          onOpenKeybinds={() => setKeybindsOpen(true)}
        />
      </div>
      {keybindsOpen && (
        <KeybindsModal
          keybinds={keybinds}
          onClose={() => setKeybindsOpen(false)}
          onUpdateKeybind={updateKeybind}
          onResetKeybinds={resetKeybinds}
        />
      )}
    </div>
  )
}
