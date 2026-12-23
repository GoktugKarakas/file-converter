import { useCallback, useEffect, useRef, useState } from 'react'

import type { EnginePreference } from '../../shared/conversion'
import { BatchSummaryBanner } from './components/BatchSummaryBanner'
import { ConversionActions } from './components/ConversionActions'
import { ConversionControls } from './components/ConversionControls'
import { ConversionProgressCard } from './components/ConversionProgressCard'
import { DropZone } from './components/DropZone'
import { FileQueue } from './components/FileQueue'
import { FooterBar } from './components/FooterBar'
import { KeybindsModal } from './components/KeybindsModal'
import { NoticeBanner } from './components/NoticeBanner'
import { OutputDirectoryRow } from './components/OutputDirectoryRow'
import { SettingsDrawer } from './components/SettingsDrawer'
import { TitleBar } from './components/TitleBar'
import { useAppMetadata } from './hooks/useAppMetadata'
import { useAppSettings } from './hooks/useAppSettings'
import { useConversionBatch } from './hooks/useConversionBatch'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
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
  const { keybinds, preferredEngine, defaultOutputDirectory } = settings

  const handleEnginePreferenceChange = useCallback(
    (nextEngine: EnginePreference): void => {
      updateSettings({ preferredEngine: nextEngine })
    },
    [updateSettings]
  )

  const handleOutputDirectoryChange = useCallback(
    (nextDirectory: string): void => {
      setDrawerDirectoryError(null)
      updateSettings({ defaultOutputDirectory: nextDirectory })
    },
    [updateSettings]
  )

  const {
    items,
    conversionState,
    summary,
    duplicateIds,
    selectedIds,
    removingIds,
    actions,
    hasAvailableEngine,
    targetFormat,
    isCancelling,
    isRetrying,
    batchError,
    operationalError,
    notice,
    dropFeedback,
    activeRunTotal,
    activeRunCompleted,
    setEnginePreference,
    dismissNotice,
    dismissOperationalError,
    clearOperationalError,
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
  } = useConversionBatch({
    enginePreference: preferredEngine,
    outputDirectory: defaultOutputDirectory,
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

  const { folders, canConvert, canRetry, canClear } = actions

  const handlePrimaryAction = useCallback((): void => {
    if (canConvert) {
      void startConversion()
    } else if (canRetry) {
      void retryFailed()
    }
  }, [canConvert, canRetry, retryFailed, startConversion])

  const handleChooseDefaultOutputDirectory = useCallback(async (): Promise<void> => {
    const result = await chooseDefaultOutputDirectory()
    if (result.status === 'selected') {
      setDrawerDirectoryError(null)
      clearOperationalError('select-output-directory')
    } else if (result.status === 'error') {
      setDrawerDirectoryError(result.message)
      clearOperationalError('select-output-directory')
    }
  }, [chooseDefaultOutputDirectory, clearOperationalError])

  const handleClearQueue = useCallback((): void => {
    if (!canClear) return
    clearQueue()
    setDrawerDirectoryError(null)
  }, [canClear, clearQueue])

  const handleEscape = useCallback((): void => {
    if (keybindsOpen) {
      setKeybindsOpen(false)
    } else if (settingsOpen) {
      setSettingsOpen(false)
    } else if (operationalError) {
      dismissOperationalError()
    } else if (notice) {
      dismissNotice()
    } else if (selectedIds.size > 0) {
      clearSelection()
    }
  }, [
    clearSelection,
    dismissNotice,
    dismissOperationalError,
    keybindsOpen,
    notice,
    operationalError,
    selectedIds.size,
    settingsOpen
  ])

  useKeyboardShortcuts({
    keybinds,
    keybindsOpen,
    queueContainerRef,
    hasQueueSelection: [...selectedIds].some((id) => actions.editableIds.has(id)),
    onAddFiles: () => void addFilesFromPicker(),
    onOpenOutputFolder: () => {
      void openOutputFolder(folders.shortcut)
    },
    onPrimaryAction: handlePrimaryAction,
    onToggleSettings: () => setSettingsOpen((prev) => !prev),
    onOpenKeybinds: () => setKeybindsOpen((prev) => !prev),
    onSelectAllQueue: selectAllItems,
    onDeleteSelected: removeSelectedItems,
    onEscape: handleEscape,
    onZoomIn: zoomIn,
    onZoomOut: zoomOut,
    onResetZoom: resetZoom
  })

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-(--bg-canvas) text-(--text-primary)">
      <TitleBar />

      <div inert={keybindsOpen} className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden px-5 py-5 sm:px-8">
          <div className="mx-auto flex h-full min-h-0 w-full max-w-160 flex-col gap-4">
            {actions.canAdd && (
              <div className="shrink-0">
                <DropZone
                  compact={items.length > 0}
                  feedback={dropFeedback}
                  addFilesShortcut={keybinds.addFiles}
                  onSelectFiles={() => void addFilesFromPicker()}
                  onDropFiles={(files) => void addFilesFromDrop(files)}
                />
              </div>
            )}

            {conversionState === 'converting' && (
              <ConversionProgressCard
                completed={activeRunCompleted}
                total={activeRunTotal}
                isRetrying={isRetrying}
                isCancelling={isCancelling}
              />
            )}

            <BatchSummaryBanner
              state={conversionState}
              summary={summary}
              targetFormat={targetFormat}
              batchError={batchError}
            />

            {actions.canChangeEngine && (
              <div className="shrink-0">
                <ConversionControls
                  dismissShortcut={keybinds.dismiss}
                  enginePreference={preferredEngine}
                  engineStatuses={engineStatuses}
                  targetFormat={targetFormat}
                  onEngineChange={setEnginePreference}
                />
              </div>
            )}

            {(operationalError || notice) && (
              <div className="flex shrink-0 flex-col gap-2">
                {operationalError && (
                  <NoticeBanner
                    tone="error"
                    message={operationalError.message}
                    dismissLabel="Dismiss error"
                    onDismiss={dismissOperationalError}
                  />
                )}
                {notice && (
                  <NoticeBanner
                    tone="info"
                    message={notice}
                    dismissLabel="Dismiss notice"
                    onDismiss={dismissNotice}
                  />
                )}
              </div>
            )}

            <FileQueue
              actions={actions}
              items={items}
              state={conversionState}
              targetFormat={targetFormat}
              totalSizeBytes={summary.totalSizeBytes}
              duplicateIds={duplicateIds}
              selectedIds={selectedIds}
              removingIds={removingIds}
              addFilesShortcut={keybinds.addFiles}
              deleteShortcut={formatShortcutDisplay(keybinds.deleteSelected)}
              containerRef={queueContainerRef}
              onToggleSelect={toggleSelectItem}
              onRemoveItem={removeItem}
              onClearQueue={handleClearQueue}
              onAddMoreFiles={() => void addFilesFromPicker()}
            />

            {actions.canChangeDirectory && (
              <OutputDirectoryRow
                outputDirectory={defaultOutputDirectory}
                openShortcut={folders.result ? undefined : keybinds.openOutputDirectory}
                onChangeDirectory={() => void chooseOutputDirectory()}
                onOpenDirectory={() => void openOutputFolder(defaultOutputDirectory)}
              />
            )}

            <ConversionActions
              state={conversionState}
              fileCount={actions.editableIds.size}
              hasOutputDirectory={Boolean(defaultOutputDirectory)}
              hasAvailableEngine={hasAvailableEngine}
              resultDirectory={folders.result}
              canConvert={canConvert}
              canRetry={canRetry}
              canCancel={actions.canCancel}
              canClear={canClear}
              isCancelling={isCancelling}
              startConversionShortcut={keybinds.startConversion}
              openOutputDirectoryShortcut={keybinds.openOutputDirectory}
              onStartConversion={() => void startConversion()}
              onCancelConversion={() => void cancelConversion()}
              onRetryFailed={() => void retryFailed()}
              onClearQueue={handleClearQueue}
              onOpenOutputFolder={() => void openOutputFolder(folders.result)}
            />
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
          onDismissOutputDirectoryError={() => setDrawerDirectoryError(null)}
          onChooseDefaultOutputDirectory={() => void handleChooseDefaultOutputDirectory()}
        />
      </div>

      <div inert={keybindsOpen} className="contents">
        <FooterBar
          state={conversionState}
          total={summary.total}
          activeCompleted={activeRunCompleted}
          activeTotal={activeRunTotal}
          succeeded={summary.succeeded}
          failed={summary.failed}
          cancelled={summary.cancelled}
          enginePreference={preferredEngine}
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
