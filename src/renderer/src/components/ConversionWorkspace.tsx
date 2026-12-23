import type { RefObject } from 'react'
import type { EngineStatus } from '../../../shared/conversion'
import type { AppSettings } from '../../../shared/settings'
import type { ConversionWorkspaceBatch } from '../hooks/useConversionBatch'
import { formatShortcutDisplay } from '../utils/keybinds'
import { BatchSummaryBanner } from './BatchSummaryBanner'
import { ConversionActions } from './ConversionActions'
import { ConversionControls } from './ConversionControls'
import { ConversionProgressCard } from './ConversionProgressCard'
import { DropZone } from './DropZone'
import { FileQueue } from './FileQueue'
import { NoticeBanner } from './NoticeBanner'
import { OutputDirectoryRow } from './OutputDirectoryRow'

interface ConversionWorkspaceProps {
  batch: ConversionWorkspaceBatch
  settings: Pick<AppSettings, 'keybinds' | 'preferredEngine' | 'defaultOutputDirectory'>
  engineStatuses: EngineStatus[]
  queueContainerRef: RefObject<HTMLDivElement | null>
  onClearQueue: () => void
}

export function ConversionWorkspace({
  batch,
  settings,
  engineStatuses,
  queueContainerRef,
  onClearQueue
}: ConversionWorkspaceProps): React.JSX.Element {
  const { keybinds, preferredEngine, defaultOutputDirectory } = settings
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
    toggleSelectItem,
    addFilesFromPicker,
    addFilesFromDrop,
    chooseOutputDirectory,
    openOutputFolder,
    removeItem,
    runPrimaryAction,
    cancelConversion
  } = batch
  const { folders, canConvert, canRetry, canClear } = actions

  return (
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
          onClearQueue={onClearQueue}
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
          onStartConversion={() => void runPrimaryAction()}
          onCancelConversion={() => void cancelConversion()}
          onRetryFailed={() => void runPrimaryAction()}
          onClearQueue={onClearQueue}
          onOpenOutputFolder={() => void openOutputFolder(folders.result)}
        />
      </div>
    </main>
  )
}
