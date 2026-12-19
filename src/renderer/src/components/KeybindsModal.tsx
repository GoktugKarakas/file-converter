import { useEffect, useState } from 'react'

import { DEFAULT_KEYBINDS, type KeybindAction, type KeybindMap } from '../../../shared/settings'
import {
  areKeybindsDefault,
  eventToShortcut,
  findKeybindConflict,
  formatShortcutDisplay,
  KEYBIND_DEFINITIONS,
  type KeybindCategory
} from '../utils/keybinds'
import { AlertTriangleIcon, CloseIcon, RefreshIcon } from './Icons'

interface KeybindsModalProps {
  open: boolean
  keybinds: KeybindMap
  onClose: () => void
  onUpdateKeybind: (action: KeybindAction, shortcut: string, swapWithAction?: KeybindAction) => void
  onResetKeybinds: () => void
  onRecordingChange: (recording: boolean) => void
}

interface PendingConflict {
  action: KeybindAction
  shortcut: string
  conflictAction: KeybindAction
}

const CATEGORIES: readonly KeybindCategory[] = ['Files & Conversion', 'Queue', 'Navigation & View']

function getActionLabel(action: KeybindAction): string {
  return KEYBIND_DEFINITIONS.find((def) => def.action === action)?.label ?? action
}

export function KeybindsModal({
  open,
  keybinds,
  onClose,
  onUpdateKeybind,
  onResetKeybinds,
  onRecordingChange
}: KeybindsModalProps): React.JSX.Element | null {
  const [recordingAction, setRecordingAction] = useState<KeybindAction | null>(null)
  const [pendingConflict, setPendingConflict] = useState<PendingConflict | null>(null)

  const handleClose = (): void => {
    setRecordingAction(null)
    setPendingConflict(null)
    onRecordingChange(false)
    onClose()
  }

  useEffect(() => {
    if (!open || recordingAction === null) return undefined

    const handleKeyDown = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopPropagation()

      if (event.key === 'Escape') {
        setRecordingAction(null)
        onRecordingChange(false)
        return
      }

      const combo = eventToShortcut(event)
      if (!combo) return

      const conflict = findKeybindConflict(keybinds, recordingAction, combo)
      if (conflict) {
        setPendingConflict({
          action: recordingAction,
          shortcut: combo,
          conflictAction: conflict
        })
        setRecordingAction(null)
        onRecordingChange(false)
        return
      }

      onUpdateKeybind(recordingAction, combo)
      setRecordingAction(null)
      onRecordingChange(false)
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [keybinds, onRecordingChange, onUpdateKeybind, open, recordingAction])

  if (!open) return null

  const startRecording = (action: KeybindAction): void => {
    setPendingConflict(null)
    setRecordingAction(action)
    onRecordingChange(true)
  }

  const cancelRecording = (): void => {
    setRecordingAction(null)
    onRecordingChange(false)
  }

  const confirmSwap = (): void => {
    if (!pendingConflict) return
    onUpdateKeybind(
      pendingConflict.action,
      pendingConflict.shortcut,
      pendingConflict.conflictAction
    )
    setPendingConflict(null)
  }

  const allDefault = areKeybindsDefault(keybinds)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-(--bg-scrim) p-4"
      onClick={handleClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="keybinds-modal-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[82vh] w-full max-w-135 flex-col overflow-hidden rounded-lg border border-(--border) bg-(--bg-surface) shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-(--border-subtle) px-5 py-4">
          <div>
            <h2
              id="keybinds-modal-title"
              className="text-[15px] font-semibold text-(--text-primary)"
            >
              Keyboard shortcuts
            </h2>
            <p className="mt-0.5 text-[12px] text-(--text-secondary)">
              Click any shortcut to record a new key combination. Press Esc to cancel recording.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close keyboard shortcuts"
            className="btn-interactive ml-4 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-(--text-secondary) hover:bg-(--bg-interactive) hover:text-(--text-primary)"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        {pendingConflict && (
          <div
            role="alert"
            className="flex items-start gap-2.5 border-b border-(--border-subtle) bg-(--bg-interactive) px-5 py-3 text-[12px]"
          >
            <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-(--status-warning)" />
            <div className="min-w-0 flex-1">
              <p className="text-(--text-primary)">
                <kbd className="rounded-sm border border-(--border) bg-(--bg-canvas) px-1.5 py-0.5 font-mono text-[11px]">
                  {formatShortcutDisplay(pendingConflict.shortcut)}
                </kbd>{' '}
                is already assigned to{' '}
                <span className="font-semibold">
                  {getActionLabel(pendingConflict.conflictAction)}
                </span>
                .
              </p>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={confirmSwap}
                  className="btn-interactive rounded-md bg-(--accent) px-2.5 py-1 text-[11px] font-semibold text-(--accent-text) hover:bg-(--accent-hover)"
                >
                  Swap shortcuts
                </button>
                <button
                  type="button"
                  onClick={() => setPendingConflict(null)}
                  className="btn-interactive rounded-md border border-(--border) bg-(--bg-surface) px-2.5 py-1 text-[11px] font-medium text-(--text-secondary) hover:text-(--text-primary)"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="flex flex-col gap-5">
            {CATEGORIES.map((category) => {
              const definitions = KEYBIND_DEFINITIONS.filter((def) => def.category === category)
              return (
                <section key={category} className="flex flex-col gap-2">
                  <h3 className="text-[11px] font-semibold tracking-wider text-(--text-secondary) uppercase">
                    {category}
                  </h3>
                  <div className="divide-y divide-(--border-subtle) rounded-md border border-(--border-subtle) bg-(--bg-canvas)">
                    {definitions.map((def) => {
                      const isRecording = recordingAction === def.action
                      const currentShortcut = keybinds[def.action]
                      const isModified = currentShortcut !== DEFAULT_KEYBINDS[def.action]

                      return (
                        <div
                          key={def.action}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium text-(--text-primary)">
                              {def.label}
                            </p>
                            <p className="mt-0.5 text-[11px] text-(--text-secondary)">
                              {def.description}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {isModified && !isRecording && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateKeybind(def.action, DEFAULT_KEYBINDS[def.action])
                                }
                                title={`Reset to ${formatShortcutDisplay(DEFAULT_KEYBINDS[def.action])}`}
                                aria-label={`Reset ${def.label} shortcut`}
                                className="btn-interactive flex h-7 w-7 items-center justify-center rounded-sm text-(--text-muted) hover:bg-(--bg-interactive) hover:text-(--text-primary)"
                              >
                                <RefreshIcon className="h-3.5 w-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                isRecording ? cancelRecording() : startRecording(def.action)
                              }
                              aria-label={`Change shortcut for ${def.label}`}
                              className={`btn-interactive min-w-24 rounded-md border px-2.5 py-1 text-center font-mono text-[11px] font-medium ${
                                isRecording
                                  ? 'border-(--accent) bg-(--accent-soft) text-(--accent)'
                                  : 'border-(--border) bg-(--bg-surface) text-(--text-primary) hover:border-(--accent) hover:bg-(--bg-interactive)'
                              }`}
                            >
                              {isRecording
                                ? 'Press keys...'
                                : formatShortcutDisplay(currentShortcut)}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-(--border-subtle) px-5 py-3">
          <button
            type="button"
            disabled={allDefault}
            onClick={() => {
              setPendingConflict(null)
              cancelRecording()
              onResetKeybinds()
            }}
            className="btn-interactive rounded-md border border-(--border) bg-(--bg-canvas) px-3 py-1.5 text-[12px] font-medium text-(--text-secondary) hover:border-(--border-strong) hover:text-(--text-primary) disabled:cursor-not-allowed disabled:opacity-45"
          >
            Reset all to defaults
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="btn-interactive rounded-md bg-(--accent) px-4 py-1.5 text-[12px] font-semibold text-(--accent-text) hover:bg-(--accent-hover)"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
