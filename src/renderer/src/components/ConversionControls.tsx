import type { EnginePreference, EngineStatus, TargetFormat } from '../../../shared/conversion'
import { EngineSelect } from './EngineSelect'

interface ConversionControlsProps {
  enginePreference: EnginePreference
  engineStatuses: readonly EngineStatus[]
  targetFormat: TargetFormat
  dismissShortcut: string
  disabled?: boolean
  onEngineChange: (value: EnginePreference) => void
}

export function ConversionControls({
  enginePreference,
  engineStatuses,
  targetFormat,
  dismissShortcut,
  disabled = false,
  onEngineChange
}: ConversionControlsProps): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1">
        <EngineSelect
          dismissShortcut={dismissShortcut}
          label="Conversion engine"
          value={enginePreference}
          engineStatuses={engineStatuses}
          disabled={disabled}
          onChange={onEngineChange}
        />
      </div>

      <div className="flex shrink-0 flex-col gap-1.5 sm:w-40">
        <span className="text-[12px] font-medium text-(--text-secondary)">Output format</span>
        <div
          aria-label={`Auto-detected input to ${targetFormat.toUpperCase()}`}
          className="flex h-9.5 items-center justify-between rounded-md border border-(--border-subtle) bg-(--bg-surface) px-3 text-[13px]"
        >
          <span className="text-(--text-secondary)">Auto</span>
          <span className="text-(--text-muted)" aria-hidden="true">
            →
          </span>
          <span className="font-semibold text-(--text-primary)">{targetFormat.toUpperCase()}</span>
        </div>
      </div>
    </div>
  )
}
