import { useEffect, useState } from 'react'

import { BatchSummaryBanner } from './components/BatchSummaryBanner'
import { ConversionControls } from './components/ConversionControls'
import { ConversionProgressCard } from './components/ConversionProgressCard'
import { DropZone } from './components/DropZone'
import { FileQueue } from './components/FileQueue'
import { FooterBar } from './components/FooterBar'
import { CloseIcon } from './components/Icons'
import { OutputDirectoryRow } from './components/OutputDirectoryRow'
import { SettingsDrawer } from './components/SettingsDrawer'
import { TitleBar } from './components/TitleBar'
import { useAppSettings } from './hooks/useAppSettings'
import { useConversionBatch } from './hooks/useConversionBatch'

export default function App(): React.JSX.Element {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { settings, updateSettings, engineStatuses, appVersion, chooseDefaultOutputDirectory } =
    useAppSettings()

  const batch = useConversionBatch({
    preferredEngine: settings.preferredEngine,
    defaultOutputDirectory: settings.defaultOutputDirectory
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
  const isFinishedWithIssues = conversionState === 'partial' || conversionState === 'failed'
  const canConvert =
    conversionState === 'ready' && summary.eligible > 0 && Boolean(batch.outputDirectory)

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TitleBar />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-5 sm:px-8">
          <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-4">
            {isIdleOrReady && (
              <>
                <DropZone
                  disabled={isConverting}
                  compact={batch.items.length > 0}
                  onSelectFiles={() => void batch.addFilesFromPicker()}
                  onDropFiles={(files) => void batch.addFilesFromDrop(files)}
                />

                <ConversionControls
                  enginePreference={batch.enginePreference}
                  engineStatuses={engineStatuses}
                  sourceFilter={batch.sourceFilter}
                  targetFormat={batch.targetFormat}
                  disabled={isConverting}
                  onEngineChange={batch.setEnginePreference}
                  onSourceFilterChange={batch.setSourceFilter}
                  onTargetFormatChange={batch.setTargetFormat}
                />
              </>
            )}

            {isConverting && (
              <ConversionProgressCard
                completed={batch.activeRunCompleted}
                total={batch.activeRunTotal}
                isRetrying={batch.isRetrying}
                isCancelling={batch.isCancelling}
              />
            )}

            {(conversionState === 'completed' || isFinishedWithIssues) && (
              <BatchSummaryBanner
                state={conversionState}
                summary={summary}
                targetFormat={batch.targetFormat}
                batchError={batch.batchError}
                retryableCount={batch.retryableCount}
                hasOutputDirectory={Boolean(batch.outputDirectory)}
                onOpenOutputFolder={() => void batch.openOutputFolder()}
                onRetryFailed={() => void batch.retryFailed()}
                onStartNewBatch={batch.clearQueue}
              />
            )}

            {isFinishedWithIssues && (
              <ConversionControls
                enginePreference={batch.enginePreference}
                engineStatuses={engineStatuses}
                sourceFilter={batch.sourceFilter}
                targetFormat={batch.targetFormat}
                disabled={false}
                onEngineChange={batch.setEnginePreference}
                onSourceFilterChange={batch.setSourceFilter}
                onTargetFormatChange={batch.setTargetFormat}
              />
            )}

            {batch.notice && (
              <div
                role="status"
                className="flex items-start justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[12px] text-[var(--text-secondary)]"
              >
                <span className="min-w-0 break-words">{batch.notice}</span>
                <button
                  type="button"
                  onClick={batch.dismissNotice}
                  aria-label="Dismiss notice"
                  className="shrink-0 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <FileQueue
              items={batch.items}
              state={conversionState}
              sourceFilter={batch.sourceFilter}
              formatBreakdown={batch.formatBreakdown}
              duplicateIds={batch.duplicateIds}
              onRemoveItem={batch.removeItem}
              onClearQueue={batch.clearQueue}
            />

            {!isConverting && (
              <OutputDirectoryRow
                outputDirectory={batch.outputDirectory}
                disabled={isConverting}
                onChangeDirectory={() => void batch.chooseOutputDirectory()}
                onOpenDirectory={() => void batch.openOutputFolder()}
              />
            )}

            {isIdleOrReady && (
              <button
                type="button"
                disabled={!canConvert}
                onClick={() => void batch.startConversion()}
                className="w-full rounded-md bg-[var(--btn-primary-bg)] px-4 py-2.5 text-[13px] font-semibold text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-active)] disabled:text-[var(--text-muted)]"
              >
                {summary.eligible > 0
                  ? `Convert ${summary.eligible} file${summary.eligible === 1 ? '' : 's'}`
                  : 'Select files to convert'}
              </button>
            )}

            {isConverting && (
              <button
                type="button"
                disabled={batch.isCancelling}
                onClick={() => void batch.cancelConversion()}
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {batch.isCancelling ? 'Cancelling...' : 'Cancel conversion'}
              </button>
            )}
          </div>
        </main>

        <SettingsDrawer
          open={settingsOpen}
          settings={settings}
          engineStatuses={engineStatuses}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={updateSettings}
          onChooseDefaultOutputDirectory={chooseDefaultOutputDirectory}
        />
      </div>

      <FooterBar
        state={conversionState}
        activeCompleted={batch.activeRunCompleted}
        activeTotal={batch.activeRunTotal}
        version={appVersion}
        settingsOpen={settingsOpen}
        onToggleSettings={() => setSettingsOpen((prev) => !prev)}
      />
    </div>
  )
}
