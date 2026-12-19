import type { ConversionState, EnginePreference, EngineStatus } from '../../../shared/conversion'
import type { KeybindMap } from '../../../shared/settings'
import type { FooterStatusTone } from '../types/ui'
import { formatFooterStatus } from '../utils/batchLifecycle'
import { KeyboardIcon, SettingsIcon } from './Icons'
import { Tooltip } from './Tooltip'

interface FooterBarProps {
  state: ConversionState
  total: number
  activeCompleted: number
  activeTotal: number
  succeeded: number
  failed: number
  cancelled: number
  enginePreference: EnginePreference
  engineStatuses: readonly EngineStatus[]
  keybinds: KeybindMap
  version: string
  settingsOpen: boolean
  keybindsOpen: boolean
  onToggleSettings: () => void
  onOpenKeybinds: () => void
}

function getToneColor(tone: FooterStatusTone): string {
  switch (tone) {
    case 'success':
      return 'var(--status-success)'
    case 'warning':
      return 'var(--status-warning)'
    case 'error':
      return 'var(--status-error)'
    case 'accent':
      return 'var(--accent)'
    default:
      return 'var(--text-muted)'
  }
}

export function FooterBar({
  state,
  total,
  activeCompleted,
  activeTotal,
  succeeded,
  failed,
  cancelled,
  enginePreference,
  engineStatuses,
  keybinds,
  version,
  settingsOpen,
  keybindsOpen,
  onToggleSettings,
  onOpenKeybinds
}: FooterBarProps): React.JSX.Element {
  const status = formatFooterStatus(state, {
    total,
    activeCompleted,
    activeTotal,
    succeeded,
    failed,
    cancelled,
    enginePreference,
    engineStatuses
  })

  return (
    <footer className="flex h-9 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-titlebar)] px-3.5 text-[12px]">
      <div className="flex min-w-0 items-center gap-2 text-[var(--text-secondary)]">
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: getToneColor(status.tone) }}
          aria-hidden="true"
        />
        <span className="truncate">{status.label}</span>
      </div>

      <div className="flex shrink-0 items-center gap-2 text-[var(--text-secondary)]">
        {version && <span className="tabular-nums">v{version}</span>}
        <Tooltip
          label="Keyboard shortcuts"
          shortcut={keybinds.openKeybinds}
          position="top"
          align="end"
        >
          <button
            type="button"
            onClick={onOpenKeybinds}
            aria-label="Open keyboard shortcuts"
            aria-expanded={keybindsOpen}
            className={`btn-interactive flex h-6 w-6 items-center justify-center rounded-sm ${
              keybindsOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)]'
            }`}
          >
            <KeyboardIcon className="h-3.5 w-3.5" />
          </button>
        </Tooltip>
        <Tooltip label="Settings" shortcut={keybinds.toggleSettings} position="top" align="end">
          <button
            type="button"
            onClick={onToggleSettings}
            aria-label={settingsOpen ? 'Close settings' : 'Open settings'}
            aria-expanded={settingsOpen}
            className={`btn-interactive flex h-6 w-6 items-center justify-center rounded-sm ${
              settingsOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SettingsIcon className="h-3.5 w-3.5" />
          </button>
        </Tooltip>
      </div>
    </footer>
  )
}
