import {
  type ConversionActionDisabledTone,
  type ConversionActionEmphasis,
  type ConversionActionIcon,
  type ConversionActionId,
  type ConversionActionPresentationInput,
  getConversionActionPresentation
} from '../utils/conversionActions'
import { FolderOpenIcon, RefreshIcon } from './Icons'
import { Tooltip } from './Tooltip'

export interface ConversionActionsProps extends ConversionActionPresentationInput {
  onStartConversion: () => void
  onCancelConversion: () => void
  onRetryFailed: () => void
  onClearQueue: () => void
  onOpenOutputFolder: () => void
}

const EMPHASIS_CLASSES: Record<ConversionActionEmphasis, string> = {
  primary:
    'rounded-md bg-(--accent) px-4 py-2.5 text-[13px] font-semibold text-(--accent-text) hover:bg-(--accent-hover)',
  secondary:
    'rounded-md border border-(--border) bg-(--bg-surface) px-4 py-2.5 text-[13px] font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive)'
}

const DISABLED_CLASSES: Record<ConversionActionDisabledTone, string> = {
  muted:
    'disabled:cursor-not-allowed disabled:bg-(--bg-interactive) disabled:text-(--text-secondary)',
  opacity: 'disabled:cursor-not-allowed disabled:opacity-55',
  none: ''
}

function renderActionIcon(icon: ConversionActionIcon): React.JSX.Element {
  switch (icon) {
    case 'folder':
      return <FolderOpenIcon className="h-4 w-4" />
    case 'refresh':
      return <RefreshIcon className="h-4 w-4" />
  }
}

export function ConversionActions({
  state,
  fileCount,
  hasOutputDirectory,
  hasAvailableEngine,
  resultDirectory,
  canConvert,
  canRetry,
  canCancel,
  canClear,
  isCancelling,
  startConversionShortcut,
  openOutputDirectoryShortcut,
  onStartConversion,
  onCancelConversion,
  onRetryFailed,
  onClearQueue,
  onOpenOutputFolder
}: ConversionActionsProps): React.JSX.Element {
  const presentation = getConversionActionPresentation({
    state,
    fileCount,
    hasOutputDirectory,
    hasAvailableEngine,
    resultDirectory,
    canConvert,
    canRetry,
    canCancel,
    canClear,
    isCancelling,
    startConversionShortcut,
    openOutputDirectoryShortcut
  })

  const handlers: Record<ConversionActionId, () => void> = {
    convert: onStartConversion,
    cancel: onCancelConversion,
    clear: onClearQueue,
    retry: onRetryFailed,
    openOutputFolder: onOpenOutputFolder
  }

  const containerClassName =
    presentation.layout === 'split' ? 'grid shrink-0 grid-cols-2 gap-3' : 'shrink-0'

  return (
    <div className={containerClassName}>
      {presentation.actions.map((action) => {
        const layoutClass = action.icon
          ? 'inline-flex w-full items-center justify-center gap-2'
          : presentation.layout === 'single' || action.tooltip
            ? 'w-full'
            : ''
        const className = [
          'btn-interactive',
          layoutClass,
          EMPHASIS_CLASSES[action.emphasis],
          DISABLED_CLASSES[action.disabledTone]
        ]
          .filter(Boolean)
          .join(' ')

        const button = (
          <button
            key={action.tooltip ? undefined : action.id}
            type="button"
            disabled={action.disabled}
            onClick={handlers[action.id]}
            className={className}
          >
            {action.icon && renderActionIcon(action.icon)}
            {action.label}
          </button>
        )

        if (action.tooltip) {
          return (
            <Tooltip
              key={action.id}
              label={action.tooltip.label}
              shortcut={action.tooltip.shortcut}
              position="top"
              className="block w-full"
            >
              {button}
            </Tooltip>
          )
        }

        return button
      })}
    </div>
  )
}
