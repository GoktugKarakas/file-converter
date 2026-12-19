import { useEffect } from 'react'

import type { EnginePreference, EngineStatus } from '../../../shared/conversion'
import type { AppSettings, ThemePreference } from '../types/ui'
import { formatCompactPath } from '../utils/batchLifecycle'
import { ZOOM_STEPS } from '../utils/settingsStorage'
import { ChevronDownIcon, CloseIcon, FolderIcon, MonitorIcon, MoonIcon, SunIcon } from './Icons'

interface SettingsDrawerProps {
  open: boolean
  settings: AppSettings
  engineStatuses: readonly EngineStatus[]
  onClose: () => void
  onUpdateSettings: (patch: Partial<AppSettings>) => void
  onChooseDefaultOutputDirectory: () => Promise<string | null>
}

function getEngineLabel(id: EnginePreference, engineStatuses: readonly EngineStatus[]): string {
  if (id === 'auto') return 'Automatic'
  const base = id === 'libre-office' ? 'LibreOffice' : 'Microsoft Office'
  const status = engineStatuses.find((entry) => entry.id === id)
  return status && !status.available ? `${base} (Unavailable)` : base
}

export function SettingsDrawer({
  open,
  settings,
  engineStatuses,
  onClose,
  onUpdateSettings,
  onChooseDefaultOutputDirectory
}: SettingsDrawerProps): React.JSX.Element | null {
  useEffect(() => {
    if (!open) return undefined
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose, open])

  if (!open) return null

  const currentZoomIndex = ZOOM_STEPS.findIndex((step) => step === settings.zoomPercent)
  const effectiveZoomIndex = currentZoomIndex === -1 ? 2 : currentZoomIndex

  const handleZoomOut = (): void => {
    if (effectiveZoomIndex > 0) {
      onUpdateSettings({ zoomPercent: ZOOM_STEPS[effectiveZoomIndex - 1] })
    }
  }

  const handleZoomIn = (): void => {
    if (effectiveZoomIndex < ZOOM_STEPS.length - 1) {
      onUpdateSettings({ zoomPercent: ZOOM_STEPS[effectiveZoomIndex + 1] })
    }
  }

  const themeOptions: Array<{
    value: ThemePreference
    label: string
    icon: React.JSX.Element
  }> = [
    { value: 'light', label: 'Light', icon: <SunIcon className="h-4 w-4" /> },
    { value: 'dark', label: 'Dark', icon: <MoonIcon className="h-4 w-4" /> },
    { value: 'system', label: 'System', icon: <MonitorIcon className="h-4 w-4" /> }
  ]

  return (
    <>
      <div
        className="fixed inset-0 top-9 bottom-9 z-20 bg-[var(--bg-scrim)] min-[860px]:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Settings"
        className="fixed top-9 right-0 bottom-9 z-30 flex w-72 flex-col overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] min-[860px]:static min-[860px]:z-auto min-[860px]:w-80 min-[860px]:shrink-0"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-6 w-6 items-center justify-center rounded-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-col gap-6 p-5">
          <section className="flex flex-col gap-4">
            <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Conversion
            </h3>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                Preferred engine
              </span>
              <div className="relative">
                <select
                  value={settings.preferredEngine}
                  onChange={(event) =>
                    onUpdateSettings({
                      preferredEngine: event.target.value as EnginePreference
                    })
                  }
                  className="w-full appearance-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-2 pl-3 pr-8 text-[13px] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--border-strong)] focus:outline-none"
                >
                  <option value="auto">{getEngineLabel('auto', engineStatuses)}</option>
                  <option value="libre-office">
                    {getEngineLabel('libre-office', engineStatuses)}
                  </option>
                  <option value="ms-office">{getEngineLabel('ms-office', engineStatuses)}</option>
                </select>
                <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              </div>
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                Default output directory
              </span>
              <button
                type="button"
                onClick={() => void onChooseDefaultOutputDirectory()}
                title={settings.defaultOutputDirectory || undefined}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 text-left text-[13px] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
              >
                <span className="min-w-0 truncate">
                  {settings.defaultOutputDirectory
                    ? formatCompactPath(settings.defaultOutputDirectory)
                    : 'Choose folder...'}
                </span>
                <FolderIcon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              </button>
            </div>
          </section>

          <div className="border-t border-[var(--border-subtle)]" />

          <section className="flex flex-col gap-4">
            <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Appearance
            </h3>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">Language</span>
              <div className="relative">
                <select
                  value={settings.language}
                  disabled
                  className="w-full appearance-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-2 pl-3 pr-8 text-[13px] text-[var(--text-primary)] opacity-80"
                >
                  <option value="en">English</option>
                </select>
                <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              </div>
            </label>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[var(--text-primary)]">Zoom level</span>
                <span className="tabular-nums text-[var(--text-secondary)]">
                  {settings.zoomPercent}%
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={effectiveZoomIndex <= 0}
                  onClick={handleZoomOut}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ zoomPercent: 100 })}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  Reset
                </button>
                <button
                  type="button"
                  disabled={effectiveZoomIndex >= ZOOM_STEPS.length - 1}
                  onClick={handleZoomIn}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">Theme</span>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
                {themeOptions.map((option) => {
                  const selected = settings.theme === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onUpdateSettings({ theme: option.value })}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-md border py-2.5 text-[12px] font-medium transition-colors ${
                        selected
                          ? 'border-[var(--border-strong)] bg-[var(--bg-surface-active)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {option.icon}
                      <span>{option.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </section>
        </div>
      </aside>
    </>
  )
}
