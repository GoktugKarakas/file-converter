import type { ConversionState, TargetFormat } from '../../../shared/conversion'
import type { BatchSummary } from '../types/ui'
import { formatEngineLabel } from '../utils/batchLifecycle'
import { AlertTriangleIcon, AnimatedCheckCircleIcon, SlashCircleIcon, XCircleIcon } from './Icons'

interface BatchSummaryBannerProps {
  state: ConversionState
  summary: BatchSummary
  targetFormat: TargetFormat
  batchError: string | null
}

export function BatchSummaryBanner({
  state,
  summary,
  targetFormat,
  batchError
}: BatchSummaryBannerProps): React.JSX.Element | null {
  if (state !== 'completed' && state !== 'partial' && state !== 'failed') {
    return null
  }

  const allCancelled =
    state === 'failed' && summary.failed === 0 && summary.cancelled > 0 && !batchError
  const partialCancelledOnly = state === 'partial' && summary.failed === 0 && summary.cancelled > 0

  const icon =
    state === 'completed' ? (
      <AnimatedCheckCircleIcon className="h-6 w-6 text-[var(--status-success)]" />
    ) : state === 'partial' ? (
      <AlertTriangleIcon className="h-6 w-6 text-[var(--status-warning)]" />
    ) : allCancelled ? (
      <SlashCircleIcon className="h-6 w-6 text-[var(--text-secondary)]" />
    ) : (
      <XCircleIcon className="h-6 w-6 text-[var(--status-error)]" />
    )

  const title =
    state === 'completed'
      ? 'Conversion complete'
      : partialCancelledOnly
        ? 'Conversion cancelled'
        : state === 'partial'
          ? 'Conversion completed with errors'
          : allCancelled
            ? 'Conversion cancelled'
            : 'Conversion failed'

  const detailParts: string[] = []
  if (state === 'completed') {
    detailParts.push(
      `${summary.succeeded} file${summary.succeeded === 1 ? '' : 's'} converted to ${targetFormat.toUpperCase()} successfully`
    )
  } else {
    if (summary.succeeded > 0) {
      detailParts.push(`${summary.succeeded} converted successfully`)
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

  return (
    <section
      role="status"
      aria-live="polite"
      className="flex shrink-0 flex-col items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-5 text-center"
    >
      <div className="mb-2.5">{icon}</div>
      <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">{title}</h2>
      {detailParts.length > 0 && (
        <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{detailParts.join(' · ')}</p>
      )}
      {batchError && (
        <p className="mt-2 break-words text-[12px] text-[var(--status-error)]">{batchError}</p>
      )}
    </section>
  )
}
