import { useEffect, useState } from 'react'

import { CloseIcon, ConverterLogoIcon, MaximizeIcon, MinimizeIcon, RestoreIcon } from './Icons'

export function TitleBar(): React.JSX.Element {
  const isMac = window.api.platform === 'darwin'
  const [isMaximized, setIsMaximized] = useState(false)

  useEffect(() => {
    if (isMac) return undefined
    let active = true

    window.api.windowControls
      .isMaximized()
      .then((value) => {
        if (active) setIsMaximized(value)
      })
      .catch(() => {
        // Ignore if unavailable.
      })

    const unsubscribe = window.api.windowControls.onMaximizeChange((value) => {
      setIsMaximized(value)
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [isMac])

  return (
    <header
      className={`app-drag-region flex h-9 shrink-0 items-center justify-between border-b border-(--border-subtle) bg-(--bg-titlebar) select-none ${
        isMac ? 'pl-20 pr-3' : 'pl-3.5 pr-1'
      }`}
    >
      <div className="flex items-center gap-2 text-(--text-primary)">
        <ConverterLogoIcon className="h-4 w-4 text-(--accent)" />
        <span className="text-[13px] font-semibold tracking-tight">File Converter</span>
      </div>

      {!isMac && (
        <div className="app-no-drag flex items-center">
          <button
            type="button"
            onClick={() => void window.api.windowControls.minimize()}
            aria-label="Minimize window"
            className="btn-interactive flex h-7 w-9 items-center justify-center rounded-sm text-(--text-secondary) hover:bg-(--bg-interactive) hover:text-(--text-primary)"
          >
            <MinimizeIcon />
          </button>
          <button
            type="button"
            onClick={() => void window.api.windowControls.toggleMaximize()}
            aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
            className="btn-interactive flex h-7 w-9 items-center justify-center rounded-sm text-(--text-secondary) hover:bg-(--bg-interactive) hover:text-(--text-primary)"
          >
            {isMaximized ? <RestoreIcon /> : <MaximizeIcon />}
          </button>
          <button
            type="button"
            onClick={() => void window.api.windowControls.close()}
            aria-label="Close window"
            className="btn-interactive flex h-7 w-9 items-center justify-center rounded-sm text-(--text-secondary) hover:bg-(--status-error) hover:text-white"
          >
            <CloseIcon />
          </button>
        </div>
      )}
    </header>
  )
}
