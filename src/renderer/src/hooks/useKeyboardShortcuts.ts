import { useEffect, type RefObject } from 'react'

export interface KeyboardShortcutHandlers {
  queueContainerRef: RefObject<HTMLDivElement | null>
  hasQueueSelection: boolean
  onAddFiles: () => void
  onOpenOutputFolder: () => void
  onPrimaryAction: () => void
  onToggleSettings: () => void
  onSelectAllQueue: () => void
  onDeleteSelected: () => void
  onEscape: () => void
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      const active = document.activeElement
      const queueContainsFocus =
        active !== null &&
        handlers.queueContainerRef.current !== null &&
        handlers.queueContainerRef.current.contains(active)

      if (event.key === 'Escape') {
        handlers.onEscape()
        return
      }

      if (mod && event.shiftKey && key === 'o') {
        event.preventDefault()
        handlers.onOpenOutputFolder()
        return
      }

      if (mod && !event.shiftKey && key === 'o') {
        event.preventDefault()
        handlers.onAddFiles()
        return
      }

      if (mod && event.key === 'Enter') {
        event.preventDefault()
        handlers.onPrimaryAction()
        return
      }

      if (mod && event.key === ',') {
        event.preventDefault()
        handlers.onToggleSettings()
        return
      }

      if (mod && (event.key === '+' || event.key === '=')) {
        event.preventDefault()
        handlers.onZoomIn()
        return
      }

      if (mod && event.key === '-') {
        event.preventDefault()
        handlers.onZoomOut()
        return
      }

      if (mod && event.key === '0') {
        event.preventDefault()
        handlers.onResetZoom()
        return
      }

      if (mod && !event.shiftKey && key === 'a' && queueContainsFocus) {
        event.preventDefault()
        handlers.onSelectAllQueue()
        return
      }

      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        queueContainsFocus &&
        handlers.hasQueueSelection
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
