import { useEffect, useId, useRef, useState } from 'react'

import type { EnginePreference, EngineStatus } from '../../../shared/conversion'
import { formatEngineLabel } from '../utils/batchLifecycle'
import { CheckIcon, ChevronDownIcon, DocIcon, SparkleIcon } from './Icons'

interface EngineSelectProps {
  label: string
  value: EnginePreference
  engineStatuses: readonly EngineStatus[]
  disabled?: boolean
  onChange: (value: EnginePreference) => void
}

interface EngineOptionMeta {
  value: EnginePreference
  title: string
  description: string
  available: boolean | null
}

function buildEngineOptions(engineStatuses: readonly EngineStatus[]): EngineOptionMeta[] {
  const statusMap = new Map(engineStatuses.map((entry) => [entry.id, entry.available]))
  const msAvailable = statusMap.get('ms-office')
  const loAvailable = statusMap.get('libre-office')

  return [
    {
      value: 'auto',
      title: 'Automatic',
      description: 'Select an available compatible engine',
      available: null
    },
    {
      value: 'ms-office',
      title: 'Microsoft Office',
      description:
        msAvailable === false ? 'Installation not detected' : 'Uses installed Office applications',
      available: msAvailable ?? null
    },
    {
      value: 'libre-office',
      title: 'LibreOffice',
      description:
        loAvailable === false ? 'Installation not detected' : 'Uses installed LibreOffice suite',
      available: loAvailable ?? null
    }
  ]
}

export function EngineSelect({
  label,
  value,
  engineStatuses,
  disabled = false,
  onChange
}: EngineSelectProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const listboxId = useId()
  const labelId = useId()

  const options = buildEngineOptions(engineStatuses)

  useEffect(() => {
    if (!open) return undefined

    const handlePointerDown = (event: MouseEvent): void => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open])

  const handleSelect = (nextValue: EnginePreference): void => {
    onChange(nextValue)
    setOpen(false)
  }

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (disabled) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      const currentIdx = options.findIndex((option) => option.value === value)
      const delta = event.key === 'ArrowDown' ? 1 : -1
      const nextIdx = (currentIdx + delta + options.length) % options.length
      onChange(options[nextIdx].value)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setOpen((previous) => !previous)
    }
  }

  return (
    <div ref={containerRef} className="relative flex flex-col gap-1.5">
      <span id={labelId} className="text-[12px] font-medium text-[var(--text-secondary)]">
        {label}
      </span>

      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={labelId}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={handleTriggerKeyDown}
        className={`btn-interactive flex h-[38px] w-full items-center justify-between rounded-md border bg-[var(--bg-input)] px-3 text-[13px] font-medium text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-55 ${
          open
            ? 'border-[var(--accent)]'
            : 'border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-interactive)]'
        }`}
      >
        <span className="truncate">{formatEngineLabel(value)}</span>
        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-labelledby={labelId}
          className="absolute top-full right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-1 shadow-xl"
        >
          {options.map((option) => {
            const selected = option.value === value
            const unavailable = option.available === false
            return (
              <li
                key={option.value}
                role="option"
                aria-selected={selected}
                onClick={() => handleSelect(option.value)}
                className={`flex cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-2.5 transition-colors duration-100 ${
                  selected ? 'bg-[var(--bg-interactive)]' : 'hover:bg-[var(--bg-surface-hover)]'
                } ${unavailable ? 'opacity-75' : ''}`}
              >
                <span className="mt-0.5 shrink-0 text-[var(--text-secondary)]">
                  {option.value === 'auto' ? (
                    <SparkleIcon className="h-4 w-4" />
                  ) : (
                    <DocIcon className="h-4 w-4" />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {option.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {option.description}
                  </p>
                </div>

                <div className="mt-0.5 shrink-0">
                  {selected ? (
                    <CheckIcon className="h-4 w-4 text-[var(--accent)]" />
                  ) : option.available === true ? (
                    <span className="text-[11px] font-medium text-[var(--status-success)]">
                      Available
                    </span>
                  ) : option.available === false ? (
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">
                      Unavailable
                    </span>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
