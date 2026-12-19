import type { ConversionState } from '../../../shared/conversion'
import type { QueueItem, SourceFilter } from '../types/ui'
import { formatFileSize, matchesSourceFilter } from '../utils/batchLifecycle'
import {
  CheckCircleIcon,
  ClockIcon,
  CloseIcon,
  DocIcon,
  SheetIcon,
  SlashCircleIcon,
  SlidesIcon,
  SpinnerIcon,
  XCircleIcon
} from './Icons'

interface FileQueueProps {
  items: readonly QueueItem[]
  state: ConversionState
  sourceFilter: SourceFilter
  formatBreakdown: readonly string[]
  duplicateIds: ReadonlySet<string>
  onRemoveItem: (id: string) => void
  onClearQueue: () => void
}

function renderFormatIcon(extension: string): React.JSX.Element {
  switch (extension.toLowerCase()) {
    case 'pptx':
      return <SlidesIcon className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
    case 'xlsx':
      return <SheetIcon className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
    default:
      return <DocIcon className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
  }
}

function renderStatusIcon(status: QueueItem['status']): React.JSX.Element {
  switch (status) {
    case 'completed':
      return <CheckCircleIcon className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
    case 'converting':
      return <SpinnerIcon className="h-4 w-4 shrink-0 text-[var(--text-primary)]" />
    case 'failed':
      return <XCircleIcon className="h-4 w-4 shrink-0 text-[var(--status-error)]" />
    case 'cancelled':
      return <SlashCircleIcon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
    default:
      return <ClockIcon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
  }
}

function renderStatusLabel(status: QueueItem['status']): React.JSX.Element {
  switch (status) {
    case 'completed':
      return <span className="text-[12px] font-medium text-[var(--status-success)]">Converted</span>
    case 'converting':
      return <span className="text-[12px] font-medium text-[var(--text-primary)]">Converting</span>
    case 'failed':
      return <span className="text-[12px] font-medium text-[var(--status-error)]">Failed</span>
    case 'cancelled':
      return <span className="text-[12px] font-medium text-[var(--text-muted)]">Cancelled</span>
    default:
      return <span className="text-[12px] text-[var(--text-muted)]">Pending</span>
  }
}

export function FileQueue({
  items,
  state,
  sourceFilter,
  formatBreakdown,
  duplicateIds,
  onRemoveItem,
  onClearQueue
}: FileQueueProps): React.JSX.Element {
  const showStatuses =
    state === 'converting' || state === 'completed' || state === 'partial' || state === 'failed'
  const canRemove = state !== 'converting' && state !== 'completed'

  if (items.length === 0) {
    return (
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">Conversion queue</h2>
          <span className="text-[12px] text-[var(--text-muted)]">0 files</span>
        </div>
        <div className="flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-8 text-[13px] text-[var(--text-muted)]">
          No files selected
        </div>
      </section>
    )
  }

  return (
    <section className="flex min-h-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">Conversion queue</h2>
        <div className="flex items-center gap-2.5 text-[12px] text-[var(--text-secondary)]">
          <span className="tabular-nums">
            {items.length} file{items.length === 1 ? '' : 's'}
            {formatBreakdown.length > 0 ? ` · ${formatBreakdown.join(', ')}` : ''}
          </span>
          {state !== 'converting' && (
            <button
              type="button"
              onClick={onClearQueue}
              className="text-[12px] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="max-h-[40vh] min-h-0 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {items.map((item) => {
          const isDuplicate = duplicateIds.has(item.id)
          const matchesFilter = matchesSourceFilter(item, sourceFilter)
          const showFilterExclusion = state === 'ready' && !matchesFilter

          return (
            <div
              key={item.id}
              className={`flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-[var(--bg-surface-hover)] ${
                showFilterExclusion ? 'opacity-50' : ''
              }`}
            >
              {showStatuses ? renderStatusIcon(item.status) : renderFormatIcon(item.extension)}

              <div className="min-w-0 flex-1">
                <p
                  title={item.path}
                  className="truncate text-[13px] font-medium text-[var(--text-primary)]"
                >
                  {item.name}
                </p>

                {showStatuses && item.status === 'failed' && item.error ? (
                  <p className="mt-0.5 break-words text-[11px] text-[var(--status-error)]">
                    {item.error}
                  </p>
                ) : (
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <span>{formatFileSize(item.sizeBytes)}</span>
                    {item.extension && <span>· {item.extension.toUpperCase()}</span>}
                    {state === 'ready' && isDuplicate && (
                      <span className="text-[var(--status-warning)]">· Duplicate output name</span>
                    )}
                    {showFilterExclusion && <span>· Filtered out</span>}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {showStatuses && renderStatusLabel(item.status)}
                {canRemove && (
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="flex h-6 w-6 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-active)] hover:text-[var(--text-primary)]"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
