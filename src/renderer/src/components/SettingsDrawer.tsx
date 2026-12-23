import type { EngineStatus } from '../../../shared/conversion'
import type { AppSettings, ThemePreference } from '../types/ui'
import { formatCompactPath } from '../utils/batchLifecycle'
import { formatShortcutDisplay } from '../utils/keybinds'
import { ZOOM_STEPS } from '../utils/settingsStorage'
import { EngineSelect } from './EngineSelect'
import { NoticeBanner } from './NoticeBanner'
import {
  ChevronDownIcon,
  CloseIcon,
  FolderIcon,
  KeyboardIcon,
  MonitorIcon,
  MoonIcon,
  SunIcon
} from './Icons'
import { Tooltip } from './Tooltip'

interface SettingsDrawerProps {
  open: boolean
  settings: AppSettings
  engineStatuses: readonly EngineStatus[]
  onClose: () => void
  onOpenKeybinds: () => void
  onUpdateSettings: (patch: Partial<AppSettings>) => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
  outputDirectoryError: string | null
  onDismissOutputDirectoryError: () => void
  onChooseDefaultOutputDirectory: () => void
}

export function SettingsDrawer({
  open,
  settings,
  engineStatuses,
  onClose,
  onOpenKeybinds,
  onUpdateSettings,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  outputDirectoryError,
  onDismissOutputDirectoryError,
  onChooseDefaultOutputDirectory
}: SettingsDrawerProps): React.JSX.Element {
  const minZoom = ZOOM_STEPS[0]
  const maxZoom = ZOOM_STEPS[ZOOM_STEPS.length - 1]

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
        className={`fixed inset-0 top-9 bottom-9 z-20 bg-(--bg-scrim) transition-opacity duration-200 ease-out min-[860px]:hidden ${
          open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Settings"
        aria-hidden={!open}
        inert={!open}
        className={`fixed top-9 right-0 bottom-9 z-30 flex w-72 flex-col overflow-hidden bg-(--bg-surface) transition-[transform,width,visibility,border-color] duration-200 ease-out min-[860px]:static min-[860px]:z-auto min-[860px]:shrink-0 min-[860px]:translate-x-0 ${
          open
            ? 'visible translate-x-0 border-l border-(--border-subtle) min-[860px]:w-80'
            : 'invisible pointer-events-none translate-x-full border-l border-transparent min-[860px]:w-0'
        }`}
      >
        <div className="flex h-full w-72 flex-col overflow-y-auto min-[860px]:w-80">
          <div className="flex items-center justify-between border-b border-(--border-subtle) px-5 py-3.5">
            <h2 className="text-[14px] font-semibold text-(--text-primary)">Settings</h2>
            <Tooltip
              label="Close settings"
              shortcut={settings.keybinds.dismiss}
              position="bottom"
              align="end"
            >
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="btn-interactive flex h-6 w-6 items-center justify-center rounded-sm text-(--text-secondary) hover:bg-(--bg-interactive) hover:text-(--text-primary)"
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            </Tooltip>
          </div>

          <div className="flex flex-col gap-6 p-5">
            <section className="flex flex-col gap-4">
              <h3 className="text-[11px] font-semibold tracking-wider text-(--text-secondary) uppercase">
                Conversion
              </h3>

              <EngineSelect
                key={String(open)}
                dismissShortcut={settings.keybinds.dismiss}
                label="Preferred engine"
                value={settings.preferredEngine}
                engineStatuses={engineStatuses}
                onChange={(preferredEngine) => onUpdateSettings({ preferredEngine })}
              />

              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-medium text-(--text-primary)">
                  Default output directory
                </span>
                <Tooltip
                  label={settings.defaultOutputDirectory || 'Choose default output directory'}
                  position="top"
                  align="start"
                  className="block w-full"
                  maxWidthClass="max-w-70"
                >
                  <button
                    type="button"
                    onClick={onChooseDefaultOutputDirectory}
                    className="btn-interactive flex h-9.5 w-full items-center justify-between gap-2 rounded-md border border-(--border) bg-(--bg-input) px-3 text-left text-[13px] text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive)"
                  >
                    <span className="min-w-0 truncate">
                      {settings.defaultOutputDirectory
                        ? formatCompactPath(settings.defaultOutputDirectory)
                        : 'Choose folder...'}
                    </span>
                    <FolderIcon className="h-4 w-4 shrink-0 text-(--text-secondary)" />
                  </button>
                </Tooltip>
                {open && outputDirectoryError && (
                  <NoticeBanner
                    tone="error"
                    message={outputDirectoryError}
                    dismissLabel="Dismiss directory error"
                    onDismiss={onDismissOutputDirectoryError}
                  />
                )}
              </div>
            </section>

            <div className="border-t border-(--border-subtle)" />

            <section className="flex flex-col gap-4">
              <h3 className="text-[11px] font-semibold tracking-wider text-(--text-secondary) uppercase">
                Appearance
              </h3>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-medium text-(--text-primary)">Language</span>
                <div className="relative">
                  <select
                    value={settings.language}
                    disabled
                    className="h-9.5 w-full appearance-none rounded-md border border-(--border-subtle) bg-(--bg-input) pl-3 pr-8 text-[13px] text-(--text-primary) opacity-80"
                  >
                    <option value="en">English</option>
                  </select>
                  <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-(--text-secondary)" />
                </div>
              </label>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-(--text-primary)">Zoom level</span>
                  <span className="tabular-nums text-(--text-secondary)">
                    {settings.zoomPercent}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Tooltip
                    label="Zoom out"
                    shortcut={settings.keybinds.zoomOut}
                    className="block w-full"
                  >
                    <button
                      type="button"
                      disabled={settings.zoomPercent <= minZoom}
                      onClick={onZoomOut}
                      className="btn-interactive w-full rounded-md border border-(--border) bg-(--bg-input) py-1.5 text-[12px] font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive) disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      −
                    </button>
                  </Tooltip>
                  <Tooltip
                    label="Reset zoom"
                    shortcut={settings.keybinds.resetZoom}
                    className="block w-full"
                  >
                    <button
                      type="button"
                      onClick={onResetZoom}
                      className="btn-interactive w-full rounded-md border border-(--border) bg-(--bg-input) py-1.5 text-[12px] font-medium text-(--text-secondary) hover:border-(--border-strong) hover:bg-(--bg-interactive) hover:text-(--text-primary)"
                    >
                      Reset
                    </button>
                  </Tooltip>
                  <Tooltip
                    label="Zoom in"
                    shortcut={settings.keybinds.zoomIn}
                    className="block w-full"
                  >
                    <button
                      type="button"
                      disabled={settings.zoomPercent >= maxZoom}
                      onClick={onZoomIn}
                      className="btn-interactive w-full rounded-md border border-(--border) bg-(--bg-input) py-1.5 text-[12px] font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive) disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      +
                    </button>
                  </Tooltip>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-medium text-(--text-primary)">Theme</span>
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
                        className={`btn-interactive flex flex-col items-center justify-center gap-1.5 rounded-md border py-2.5 text-[12px] font-medium ${
                          selected
                            ? 'border-(--accent) bg-(--accent-soft) text-(--text-primary)'
                            : 'border-(--border) bg-(--bg-input) text-(--text-secondary) hover:border-(--border-strong) hover:bg-(--bg-interactive) hover:text-(--text-primary)'
                        }`}
                      >
                        <span className={selected ? 'text-(--accent)' : ''}>{option.icon}</span>
                        <span>{option.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>

            <div className="border-t border-(--border-subtle)" />

            <section className="flex flex-col gap-3">
              <h3 className="text-[11px] font-semibold tracking-wider text-(--text-secondary) uppercase">
                Shortcuts
              </h3>
              <button
                type="button"
                onClick={onOpenKeybinds}
                className="btn-interactive flex h-9.5 w-full items-center justify-between gap-2 rounded-md border border-(--border) bg-(--bg-input) px-3 text-[13px] font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-interactive)"
              >
                <span className="flex items-center gap-2">
                  <KeyboardIcon className="h-4 w-4 text-(--text-secondary)" />
                  <span>Customize keybinds</span>
                </span>
                <kbd className="rounded-sm border border-(--border) bg-(--bg-canvas) px-1.5 py-0.5 font-mono text-[10px] text-(--text-secondary)">
                  {formatShortcutDisplay(settings.keybinds.openKeybinds)}
                </kbd>
              </button>
            </section>
          </div>
        </div>
      </aside>
    </>
  )
}
