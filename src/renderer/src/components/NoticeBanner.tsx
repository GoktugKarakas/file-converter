import { AlertTriangleIcon, CloseIcon } from './Icons'

interface NoticeBannerProps {
  tone: 'info' | 'error'
  message: string
  dismissLabel: string
  onDismiss: () => void
}

export function NoticeBanner({
  tone,
  message,
  dismissLabel,
  onDismiss
}: NoticeBannerProps): React.JSX.Element {
  if (tone === 'error') {
    return (
      <div
        role="alert"
        className="flex shrink-0 items-start justify-between gap-2 rounded-md border border-(--status-error) bg-(--status-error-soft) px-3 py-2 text-[12px] text-(--status-error)"
      >
        <span className="flex min-w-0 items-start gap-2">
          <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 wrap-break-word">{message}</span>
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="btn-interactive shrink-0 text-(--status-error) hover:text-(--text-primary)"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    )
  }

  return (
    <div
      role="status"
      className="flex shrink-0 items-start justify-between gap-2 rounded-md border border-(--border) bg-(--bg-surface) px-3 py-2 text-[12px] text-(--text-secondary)"
    >
      <span className="min-w-0 wrap-break-word">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={dismissLabel}
        className="btn-interactive shrink-0 text-(--text-secondary) hover:text-(--text-primary)"
      >
        <CloseIcon className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
