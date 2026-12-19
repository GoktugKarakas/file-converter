import { formatCompactPath } from '../utils/batchLifecycle'
import { FolderIcon } from './Icons'

interface OutputDirectoryRowProps {
  outputDirectory: string
  disabled: boolean
  onChangeDirectory: () => void
  onOpenDirectory: () => void
}

export function OutputDirectoryRow({
  outputDirectory,
  disabled,
  onChangeDirectory,
  onOpenDirectory
}: OutputDirectoryRowProps): React.JSX.Element {
  const displayPath = outputDirectory ? formatCompactPath(outputDirectory) : 'Not selected'

  return (
    <div className="flex items-center justify-between gap-3 py-1 text-[12px]">
      <div className="flex min-w-0 items-center gap-2 text-[var(--text-secondary)]">
        <FolderIcon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        <span title={outputDirectory || undefined} className="truncate">
          Output: <span className="text-[var(--text-primary)]">{displayPath}</span>
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {outputDirectory && (
          <button
            type="button"
            onClick={onOpenDirectory}
            className="text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            Open
          </button>
        )}
        <button
          type="button"
          disabled={disabled}
          onClick={onChangeDirectory}
          className="text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Change
        </button>
      </div>
    </div>
  )
}
