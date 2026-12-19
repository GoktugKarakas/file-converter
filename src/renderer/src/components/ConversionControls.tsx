import {
  SOURCE_FORMATS,
  TARGET_FORMATS,
  type EnginePreference,
  type EngineStatus,
  type TargetFormat
} from '../../../shared/conversion'
import type { SourceFilter } from '../types/ui'
import { ChevronDownIcon } from './Icons'

interface ConversionControlsProps {
  enginePreference: EnginePreference
  engineStatuses: readonly EngineStatus[]
  sourceFilter: SourceFilter
  targetFormat: TargetFormat
  disabled: boolean
  onEngineChange: (value: EnginePreference) => void
  onSourceFilterChange: (value: SourceFilter) => void
  onTargetFormatChange: (value: TargetFormat) => void
}

function getEngineOptionLabel(
  id: EnginePreference,
  engineStatuses: readonly EngineStatus[]
): string {
  if (id === 'auto') return 'Automatic'
  const base = id === 'libre-office' ? 'LibreOffice' : 'Microsoft Office'
  const match = engineStatuses.find((status) => status.id === id)
  if (match && !match.available) {
    return `${base} (Unavailable)`
  }
  return base
}

export function ConversionControls({
  enginePreference,
  engineStatuses,
  sourceFilter,
  targetFormat,
  disabled,
  onEngineChange,
  onSourceFilterChange,
  onTargetFormatChange
}: ConversionControlsProps): React.JSX.Element {
  const selectClassName =
    'w-full appearance-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-2 pl-3 pr-8 text-[13px] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--border-strong)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55'

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">Engine</span>
        <div className="relative">
          <select
            value={enginePreference}
            disabled={disabled}
            onChange={(event) => onEngineChange(event.target.value as EnginePreference)}
            className={selectClassName}
          >
            <option value="auto">{getEngineOptionLabel('auto', engineStatuses)}</option>
            <option value="libre-office">
              {getEngineOptionLabel('libre-office', engineStatuses)}
            </option>
            <option value="ms-office">{getEngineOptionLabel('ms-office', engineStatuses)}</option>
          </select>
          <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
        </div>
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">From</span>
        <div className="relative">
          <select
            value={sourceFilter}
            disabled={disabled}
            onChange={(event) => onSourceFilterChange(event.target.value as SourceFilter)}
            className={selectClassName}
          >
            <option value="auto">Auto-detect</option>
            {SOURCE_FORMATS.map((format) => (
              <option key={format} value={format}>
                {format.toUpperCase()}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
        </div>
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">To</span>
        <div className="relative">
          <select
            value={targetFormat}
            disabled={disabled || TARGET_FORMATS.length === 1}
            onChange={(event) => onTargetFormatChange(event.target.value as TargetFormat)}
            className={selectClassName}
          >
            {TARGET_FORMATS.map((format) => (
              <option key={format} value={format}>
                {format.toUpperCase()}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
        </div>
      </label>
    </div>
  )
}
