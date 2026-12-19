import type { ConversionState } from '../../../shared/conversion'
import { SettingsIcon } from './Icons'

interface FooterBarProps {
  state: ConversionState
  activeCompleted: number
  activeTotal: number
  version: string
  settingsOpen: boolean
  onToggleSettings: () => void
}

function getStatusMeta(
  state: ConversionState,
  activeCompleted: number,
  activeTotal: number
): { label: string; dotColor: string } {
  switch (state) {
    case 'idle':
      return { label: 'Idle', dotColor: 'var(--text-muted)' }
    case 'ready':
      return { label: 'Ready', dotColor: 'var(--status-success)' }
    case 'converting':
      return {
        label: activeTotal > 0 ? `Converting (${activeCompleted}/${activeTotal})` : 'Converting...',
        dotColor: 'var(--status-active)'
      }
    case 'completed':
      return { label: 'Completed', dotColor: 'var(--status-success)' }
    case 'partial':
      return { label: 'Partial', dotColor: 'var(--status-warning)' }
    case 'failed':
      return { label: 'Failed', dotColor: 'var(--status-error)' }
  }
}

export function FooterBar({
  state,
  activeCompleted,
  activeTotal,
  version,
  settingsOpen,
  onToggleSettings
}: FooterBarProps): React.JSX.Element {
  const { label, dotColor } = getStatusMeta(state, activeCompleted, activeTotal)

  return (
    <footer className="flex h-9 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-titlebar)] px-3.5 text-[12px]">
      <div className="flex items-center gap-2 text-[var(--text-secondary)]">
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: dotColor }}
          aria-hidden="true"
        />
        <span>{label}</span>
      </div>

      <div className="flex items-center gap-2.5 text-[var(--text-muted)]">
        <span className="tabular-nums">v{version}</span>
        <button
          type="button"
          onClick={onToggleSettings}
          aria-label={settingsOpen ? 'Close settings' : 'Open settings'}
          aria-expanded={settingsOpen}
          className={`flex h-6 w-6 items-center justify-center rounded-sm transition-colors ${
            settingsOpen
              ? 'bg-[var(--bg-surface-active)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <SettingsIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </footer>
  )
}
