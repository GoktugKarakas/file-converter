import { useEffect, type RefObject } from 'react'

import type { KeybindMap } from '../../../shared/settings'
import { matchesShortcut } from '../utils/keybinds'

export interface KeyboardShortcutHandlers {
  keybinds: KeybindMap
  disabled?: boolean
  queueContainerRef: RefObject<HTMLDivElement | null>
  hasQueueSelection: boolean
  onAddFiles: () => void
  onOpenOutputFolder: () => void
  onPrimaryAction: () => void
  onToggleSettings: () => void
  onOpenKeybinds: () => void
  onSelectAllQueue: () => void
  onDeleteSelected: () => void
  onEscape: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers): void {
  useEffect(() => {
    if (handlers.disabled) {
      return undefined
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      const { keybinds } = handlers
      const active = document.activeElement
      const queueContainsFocus =
        active !== null &&
        handlers.queueContainerRef.current !== null &&
        handlers.queueContainerRef.current.contains(active)

      if (matchesShortcut(event, keybinds.dismiss)) {
        handlers.onEscape()
        return
      }

      if (matchesShortcut(event, keybinds.openOutputDirectory)) {
        event.preventDefault()
        handlers.onOpenOutputFolder()
        return
      }

      if (matchesShortcut(event, keybinds.addFiles)) {
        event.preventDefault()
        handlers.onAddFiles()
        return
      }

      if (matchesShortcut(event, keybinds.startConversion)) {
        event.preventDefault()
        handlers.onPrimaryAction()
        return
      }

      if (matchesShortcut(event, keybinds.toggleSettings)) {
        event.preventDefault()
        handlers.onToggleSettings()
        return
      }

      if (matchesShortcut(event, keybinds.openKeybinds)) {
        event.preventDefault()
        handlers.onOpenKeybinds()
        return
      }

      if (matchesShortcut(event, keybinds.zoomIn)) {
        event.preventDefault()
        handlers.onZoomIn()
        return
      }

      if (matchesShortcut(event, keybinds.zoomOut)) {
        event.preventDefault()
        handlers.onZoomOut()
        return
      }

      if (matchesShortcut(event, keybinds.resetZoom)) {
        event.preventDefault()
        handlers.onResetZoom()
        return
      }

      if (queueContainsFocus && matchesShortcut(event, keybinds.selectAllQueue)) {
        event.preventDefault()
        handlers.onSelectAllQueue()
        return
      }

      if (
        queueContainsFocus &&
        handlers.hasQueueSelection &&
        matchesShortcut(event, keybinds.deleteSelected)
      ) {
        event.preventDefault()
        handlers.onDeleteSelected()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [handlers])
}
