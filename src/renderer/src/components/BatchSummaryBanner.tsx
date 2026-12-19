import type { ConversionState, TargetFormat } from '../../../shared/conversion'
import type { BatchSummary } from '../types/ui'
import { formatEngineLabel } from '../utils/batchLifecycle'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  FolderOpenIcon,
  RefreshIcon,
  SlashCircleIcon,
  XCircleIcon
} from './Icons'

interface BatchSummaryBannerProps {
  state: ConversionState
  summary: BatchSummary
  targetFormat: TargetFormat
  batchError: string | null
  retryableCount: number
  hasOutputDirectory: boolean
  onOpenOutputFolder: () => void
  onRetryFailed: () => void
  onStartNewBatch: () => void
}

export function BatchSummaryBanner({
  state,
  summary,
  targetFormat,
  batchError,
  retryableCount,
  hasOutputDirectory,
  onOpenOutputFolder,
  onRetryFailed,
  onStartNewBatch
}: BatchSummaryBannerProps): React.JSX.Element | null {
  if (state !== 'completed' && state !== 'partial' && state !== 'failed') {
    return null
  }

  const allCancelled =
    state === 'failed' && summary.failed === 0 && summary.cancelled > 0 && !batchError
  const partialCancelledOnly = state === 'partial' && summary.failed === 0 && summary.cancelled > 0

  const icon =
    state === 'completed' ? (
      <CheckCircleIcon className="h-5 w-5 shrink-0 text-[var(--status-success)]" />
    ) : state === 'partial' ? (
      <AlertTriangleIcon className="h-5 w-5 shrink-0 text-[var(--status-warning)]" />
    ) : allCancelled ? (
      <SlashCircleIcon className="h-5 w-5 shrink-0 text-[var(--text-secondary)]" />
    ) : (
      <XCircleIcon className="h-5 w-5 shrink-0 text-[var(--status-error)]" />
    )

  const title =
    state === 'completed'
      ? 'Conversion complete'
      : partialCancelledOnly
        ? 'Conversion cancelled'
        : state === 'partial'
          ? 'Completed with issues'
          : allCancelled
            ? 'Conversion cancelled'
            : 'Conversion failed'

  const detailParts: string[] = []
  if (state === 'completed') {
    detailParts.push(
      `${summary.succeeded} of ${summary.total} file${summary.total === 1 ? '' : 's'} converted to ${targetFormat.toUpperCase()}`
    )
  } else {
    if (summary.succeeded > 0) {
      detailParts.push(`${summary.succeeded} converted`)
    }
    if (summary.failed > 0) {
      detailParts.push(`${summary.failed} failed`)
    }
    if (summary.cancelled > 0) {
      detailParts.push(`${summary.cancelled} cancelled`)
    }
  }

  if (summary.enginesUsed.length > 0) {
    const labels = summary.enginesUsed.map(formatEngineLabel).join(', ')
    detailParts.push(`via ${labels}`)
  }

  const retryLabel =
    allCancelled || partialCancelledOnly
      ? `Retry ${retryableCount} remaining`
      : `Retry ${retryableCount} failed`

  return (
    <section
      role="status"
      aria-live="polite"
      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5">{icon}</div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</h2>
          {detailParts.length > 0 && (
            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              {detailParts.join(' · ')}
            </p>
          )}
          {batchError && (
            <p className="mt-1.5 break-words text-[12px] text-[var(--status-error)]">
              {batchError}
            </p>
          )}

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {state === 'completed' && hasOutputDirectory && (
              <button
                type="button"
                onClick={onOpenOutputFolder}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)]"
              >
                <FolderOpenIcon className="h-3.5 w-3.5" />
                Open output folder
              </button>
            )}

            {(state === 'partial' || state === 'failed') && retryableCount > 0 && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)]"
              >
                <RefreshIcon className="h-3.5 w-3.5" />
                {retryLabel}
              </button>
            )}

            {state === 'partial' && hasOutputDirectory && (
              <button
                type="button"
                onClick={onOpenOutputFolder}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
              >
                <FolderOpenIcon className="h-3.5 w-3.5" />
                Open output folder
              </button>
            )}

            <button
              type="button"
              onClick={onStartNewBatch}
              className="inline-flex items-center rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              {state === 'completed' ? 'Convert more' : 'Clear'}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
