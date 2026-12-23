import { useEffect, useRef, useState } from 'react'

import { ConversionWorkspace } from './components/ConversionWorkspace'
import { FooterBar } from './components/FooterBar'
import { KeybindsModal } from './components/KeybindsModal'
import { SettingsDrawer } from './components/SettingsDrawer'
import { TitleBar } from './components/TitleBar'
import { useAppMetadata } from './hooks/useAppMetadata'
import { useAppSettings } from './hooks/useAppSettings'
import { useConversionBatch } from './hooks/useConversionBatch'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'

export default function App(): React.JSX.Element {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [keybindsOpen, setKeybindsOpen] = useState(false)
  const queueContainerRef = useRef<HTMLDivElement | null>(null)

  const {
    settings,
    updateSettings,
    updateKeybind,
    resetKeybinds,
    zoomIn,
    zoomOut,
    resetZoom,
    drawerDirectoryError,
    dismissDrawerDirectoryError,
    chooseDefaultOutputDirectory
  } = useAppSettings()
  const { engineStatuses, appVersion } = useAppMetadata(window.api)
  const { keybinds, preferredEngine, defaultOutputDirectory } = settings

  const batch = useConversionBatch({
    enginePreference: preferredEngine,
    outputDirectory: defaultOutputDirectory,
    engineStatuses,
    onEnginePreferenceChange: (preferredEngine) => updateSettings({ preferredEngine }),
    onOutputDirectoryChange: (defaultOutputDirectory) => updateSettings({ defaultOutputDirectory })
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

  async function handleChooseDefaultOutputDirectory(): Promise<void> {
    const result = await chooseDefaultOutputDirectory()
    if (result.status !== 'cancelled') batch.clearOperationalError('select-output-directory')
  }

  function handleClearQueue(): void {
    if (!batch.actions.canClear) return
    batch.clearQueue()
    dismissDrawerDirectoryError()
  }

  function handleEscape(): void {
    if (keybindsOpen) setKeybindsOpen(false)
    else if (settingsOpen) setSettingsOpen(false)
    else if (batch.operationalError) batch.dismissOperationalError()
    else if (batch.notice) batch.dismissNotice()
    else if (batch.selectedIds.size > 0) batch.clearSelection()
  }

  useKeyboardShortcuts({
    keybinds,
    keybindsOpen,
    queueContainerRef,
    hasQueueSelection: batch.hasEditableSelection,
    onAddFiles: () => void batch.addFilesFromPicker(),
    onOpenOutputFolder: () => {
      void batch.openOutputFolder(batch.actions.folders.shortcut)
    },
    onPrimaryAction: () => void batch.runPrimaryAction(),
    onToggleSettings: () => setSettingsOpen((prev) => !prev),
    onOpenKeybinds: () => setKeybindsOpen((prev) => !prev),
    onSelectAllQueue: batch.selectAllItems,
    onDeleteSelected: batch.removeSelectedItems,
    onEscape: handleEscape,
    onZoomIn: zoomIn,
    onZoomOut: zoomOut,
    onResetZoom: resetZoom
  })

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-(--bg-canvas) text-(--text-primary)">
      <TitleBar />

      <div inert={keybindsOpen} className="relative flex min-h-0 flex-1 overflow-hidden">
        <ConversionWorkspace
          batch={batch}
          settings={settings}
          engineStatuses={engineStatuses}
          queueContainerRef={queueContainerRef}
          onClearQueue={handleClearQueue}
        />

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
          onDismissOutputDirectoryError={dismissDrawerDirectoryError}
          onChooseDefaultOutputDirectory={() => void handleChooseDefaultOutputDirectory()}
        />
      </div>

      <div inert={keybindsOpen} className="contents">
        <FooterBar
          state={batch.conversionState}
          total={batch.summary.total}
          activeCompleted={batch.activeRunCompleted}
          activeTotal={batch.activeRunTotal}
          succeeded={batch.summary.succeeded}
          failed={batch.summary.failed}
          cancelled={batch.summary.cancelled}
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
