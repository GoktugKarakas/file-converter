interface TooltipProps {
  label: string
  shortcut?: string
  position?: 'top' | 'bottom'
  align?: 'center' | 'start' | 'end'
  className?: string
  maxWidthClass?: string
  children: React.ReactNode
}

function formatShortcutForPlatform(shortcut: string): string {
  const isMac = typeof window !== 'undefined' && window.api?.platform === 'darwin'
  if (!isMac) return shortcut
  return shortcut.replace(/Ctrl\+/g, '⌘').replace(/Shift\+/g, '⇧')
}

export function Tooltip({
  label,
  shortcut,
  position = 'top',
  align = 'center',
  className = 'inline-flex',
  maxWidthClass = 'max-w-[320px]',
  children
}: TooltipProps): React.JSX.Element {
  const positionClass = position === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
  const alignClass =
    align === 'start' ? 'left-0' : align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2'

  return (
    <span className={`tooltip-trigger relative ${className}`}>
      {children}
      <span
        role="tooltip"
        className={`tooltip-bubble ${positionClass} ${alignClass} ${maxWidthClass} absolute z-50 flex w-max items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-interactive)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] shadow-md`}
      >
        <span className="break-all">{label}</span>
        {shortcut && (
          <kbd className="shrink-0 rounded-sm border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
            {formatShortcutForPlatform(shortcut)}
          </kbd>
        )}
      </span>
    </span>
  )
}
