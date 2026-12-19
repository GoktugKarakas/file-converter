import { SpinnerIcon } from './Icons'

interface ConversionProgressCardProps {
  completed: number
  total: number
  isRetrying: boolean
  isCancelling: boolean
}

export function ConversionProgressCard({
  completed,
  total,
  isRetrying,
  isCancelling
}: ConversionProgressCardProps): React.JSX.Element {
  const safeTotal = Math.max(total, 1)
  const clampedCompleted = Math.min(completed, safeTotal)
  const percent = Math.round((clampedCompleted / safeTotal) * 100)

  const heading = isCancelling
    ? 'Cancelling conversion...'
    : isRetrying
      ? 'Retrying failed files...'
      : 'Converting files...'

  return (
    <section
      aria-live="polite"
      className="flex flex-col items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-6"
    >
      <SpinnerIcon className="mb-3 h-7 w-7 text-[var(--text-primary)]" />
      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">{heading}</h2>

      <div className="mt-4 flex w-full items-center justify-between text-[12px]">
        <span className="text-[var(--text-secondary)]">
          {clampedCompleted} of {total} file{total === 1 ? '' : 's'} completed
        </span>
        <span className="font-medium tabular-nums text-[var(--text-primary)]">{percent}%</span>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={clampedCompleted}
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-active)]"
      >
        <div
          className="h-full rounded-full bg-[var(--text-primary)] transition-[width] duration-200 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
    </section>
  )
}
