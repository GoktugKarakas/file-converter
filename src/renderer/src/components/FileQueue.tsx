import type { RefObject } from 'react'

import type { ConversionState, TargetFormat } from '../../../shared/conversion'
import type { QueueItem } from '../types/ui'
import type { BatchActions } from '../utils/batchActions'
import { formatFileSize } from '../utils/batchLifecycle'
import {
  AnimatedCheckCircleIcon,
  ClockIcon,
  CloseIcon,
  DocIcon,
  PlusIcon,
  SheetIcon,
  SlashCircleIcon,
  SlidesIcon,
  SpinnerIcon,
  XCircleIcon
} from './Icons'
import { Tooltip } from './Tooltip'

interface FileQueueProps {
  actions: BatchActions
  items: readonly QueueItem[]
  state: ConversionState
  targetFormat: TargetFormat
  totalSizeBytes: number
  duplicateIds: ReadonlySet<string>
  selectedIds: ReadonlySet<string>
  removingIds: ReadonlySet<string>
  addFilesShortcut: string
  deleteShortcut: string
  containerRef: RefObject<HTMLDivElement | null>
  onToggleSelect: (id: string) => void
  onRemoveItem: (id: string) => void
  onClearQueue: () => void
  onAddMoreFiles: () => void
}

function renderFormatBadge(extension: string): React.JSX.Element {
  switch (extension.toLowerCase()) {
    case 'pptx':
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-(--bg-interactive) text-(--format-pptx)">
          <SlidesIcon className="h-4 w-4" />
        </span>
      )
    case 'xlsx':
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-(--bg-interactive) text-(--format-xlsx)">
          <SheetIcon className="h-4 w-4" />
        </span>
      )
    default:
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-(--bg-interactive) text-(--format-docx)">
          <DocIcon className="h-4 w-4" />
        </span>
      )
  }
}

function renderStatusIcon(status: QueueItem['status']): React.JSX.Element {
  switch (status) {
    case 'completed':
      return <AnimatedCheckCircleIcon className="h-4 w-4 shrink-0 text-(--status-success)" />
    case 'converting':
      return <SpinnerIcon className="h-4 w-4 shrink-0 text-(--accent)" />
    case 'failed':
      return <XCircleIcon className="h-4 w-4 shrink-0 text-(--status-error)" />
    case 'cancelled':
      return <SlashCircleIcon className="h-4 w-4 shrink-0 text-(--text-muted)" />
    default:
      return <ClockIcon className="h-4 w-4 shrink-0 text-(--text-muted)" />
  }
}

function renderStatusLabel(status: QueueItem['status']): React.JSX.Element {
  switch (status) {
    case 'completed':
      return <span className="text-[12px] font-medium text-(--status-success)">Converted</span>
    case 'converting':
      return <span className="text-[12px] font-medium text-(--accent)">Converting</span>
    case 'failed':
      return <span className="text-[12px] font-medium text-(--status-error)">Failed</span>
    case 'cancelled':
      return <span className="text-[12px] font-medium text-(--text-muted)">Cancelled</span>
    default:
      return <span className="text-[12px] text-(--text-muted)">Pending</span>
  }
}

export function FileQueue({
  actions,
  items,
  state,
  targetFormat,
  totalSizeBytes,
  duplicateIds,
  selectedIds,
  removingIds,
  addFilesShortcut,
  deleteShortcut,
  containerRef,
  onToggleSelect,
  onRemoveItem,
  onClearQueue,
  onAddMoreFiles
}: FileQueueProps): React.JSX.Element {
  const showStatuses =
    state === 'converting' || state === 'completed' || state === 'partial' || state === 'failed'

  if (items.length === 0) {
    return (
      <section className="flex min-h-0 flex-1 flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-(--text-primary)">Conversion queue</h2>
          <span className="text-[12px] text-(--text-muted)">0 files</span>
        </div>
        <div className="flex min-h-30 flex-1 items-center justify-center rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-4 py-8 text-[13px] text-(--text-muted)">
          No files selected
        </div>
      </section>
    )
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2 className="text-[13px] font-semibold text-(--text-primary)">Conversion queue</h2>
          <span className="truncate text-[12px] tabular-nums text-(--text-secondary)">
            {items.length} file{items.length === 1 ? '' : 's'} · {formatFileSize(totalSizeBytes)}
          </span>
        </div>

        {actions.canClear && (
          <button
            type="button"
            onClick={onClearQueue}
            className="btn-interactive shrink-0 rounded-sm px-1.5 py-0.5 text-[12px] font-medium text-(--text-secondary) hover:text-(--text-primary)"
          >
            Clear all
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        tabIndex={actions.editableIds.size ? 0 : -1}
        role="list"
        aria-label="Conversion queue"
        className="min-h-30 flex-1 divide-y divide-(--border-subtle) overflow-y-auto rounded-lg border border-(--border-subtle) bg-(--bg-surface)"
      >
        {items.map((item) => {
          const canEdit = actions.editableIds.has(item.id)
          const isDuplicate = duplicateIds.has(item.id)
          const isSelected = selectedIds.has(item.id)
          const isExiting = removingIds.has(item.id)
          const hasFailureBar = showStatuses && item.status === 'failed' && Boolean(item.error)

          return (
            <div
              key={item.id}
              role="listitem"
              aria-selected={canEdit ? isSelected : undefined}
              onClick={canEdit ? () => onToggleSelect(item.id) : undefined}
              className={`queue-item-row ${isExiting ? 'queue-item-exiting' : 'queue-item-enter'} ${
                isSelected ? 'bg-(--accent-soft)' : 'hover:bg-(--bg-surface-hover)'
              } ${canEdit ? 'cursor-pointer' : ''}`}
            >
              <div className="flex items-center gap-3 px-3.5 py-2.5">
                {showStatuses ? renderStatusIcon(item.status) : renderFormatBadge(item.extension)}

                <div className="min-w-0 flex-1">
                  <p
                    title={item.path}
                    className="truncate text-[13px] font-medium text-(--text-primary)"
                  >
                    {item.name}
                  </p>

                  {!showStatuses && (
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-(--text-secondary)">
                      {item.extension && <span>{item.extension.toUpperCase()}</span>}
                      <span>· {formatFileSize(item.sizeBytes)}</span>
                      {isDuplicate && (
                        <span className="font-medium text-(--status-warning)">
                          · Duplicate output name
                        </span>
                      )}
                    </p>
                  )}
                </div>

                {!showStatuses && (
                  <div className="hidden shrink-0 items-center gap-1.5 text-[12px] text-(--text-secondary) sm:flex">
                    <span className="text-(--text-muted)" aria-hidden="true">
                      →
                    </span>
                    <span className="font-medium text-(--text-primary)">
                      {targetFormat.toUpperCase()}
                    </span>
                  </div>
                )}

                <div className="flex shrink-0 items-center gap-2">
                  {showStatuses && renderStatusLabel(item.status)}
                  {canEdit && (
                    <Tooltip label={`Remove ${item.name}`} position="top" align="end">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          onRemoveItem(item.id)
                        }}
                        aria-label={`Remove ${item.name}`}
                        className="btn-interactive flex h-6 w-6 items-center justify-center rounded-sm text-(--text-muted) hover:bg-(--bg-interactive) hover:text-(--text-primary)"
                      >
                        <CloseIcon className="h-3.5 w-3.5" />
                      </button>
                    </Tooltip>
                  )}
                </div>
              </div>

              {hasFailureBar && (
                <div className="border-t border-(--border-subtle) bg-(--status-error-soft) px-3.5 py-2 text-[12px] wrap-break-word text-(--status-error)">
                  {item.error}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {actions.canAdd && (
        <div className="flex shrink-0 items-center justify-between gap-2 text-[12px]">
          <Tooltip label="Add files" shortcut={addFilesShortcut} position="top" align="start">
            <button
              type="button"
              onClick={onAddMoreFiles}
              className="btn-interactive inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 font-medium text-(--text-secondary) hover:text-(--text-primary)"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Add more files
            </button>
          </Tooltip>

          <span className="tabular-nums text-(--text-secondary)">
            {selectedIds.size > 0
              ? `${selectedIds.size} selected · Press ${deleteShortcut} to remove`
              : `${actions.editableIds.size} file${actions.editableIds.size === 1 ? '' : 's'} ready`}
          </span>
        </div>
      )}
    </section>
  )
}
