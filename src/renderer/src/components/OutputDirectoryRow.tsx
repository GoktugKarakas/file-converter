import { formatCompactPath } from '../utils/batchLifecycle'
import { FolderIcon } from './Icons'
import { Tooltip } from './Tooltip'

interface OutputDirectoryRowProps {
  outputDirectory: string
  disabled?: boolean
  openShortcut?: string
  onChangeDirectory: () => void
  onOpenDirectory: () => void
}

export function OutputDirectoryRow({
  outputDirectory,
  disabled = false,
  openShortcut,
  onChangeDirectory,
  onOpenDirectory
}: OutputDirectoryRowProps): React.JSX.Element {
  const displayPath = outputDirectory ? formatCompactPath(outputDirectory) : 'Not selected'

  return (
    <div className="flex shrink-0 items-center justify-between gap-3 py-0.5 text-[12px]">
      <div className="flex min-w-0 items-center gap-2 text-(--text-secondary)">
        <FolderIcon className="h-4 w-4 shrink-0 text-(--text-secondary)" />
        {outputDirectory ? (
          <Tooltip
            label={outputDirectory}
            position="top"
            align="start"
            className="min-w-0"
            maxWidthClass="max-w-95"
          >
            <span className="block truncate">
              Output: <span className="text-(--text-primary)">{displayPath}</span>
            </span>
          </Tooltip>
        ) : (
          <span className="truncate">
            Output: <span className="text-(--text-primary)">{displayPath}</span>
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {outputDirectory && (
          <Tooltip
            label={`Open folder for next conversion: ${outputDirectory}`}
            shortcut={openShortcut}
            position="top"
            align="end"
          >
            <button
              type="button"
              onClick={onOpenDirectory}
              className="btn-interactive rounded-sm px-1.5 py-0.5 text-[12px] font-medium text-(--text-secondary) hover:text-(--text-primary)"
            >
              Open
            </button>
          </Tooltip>
        )}
        <button
          type="button"
          disabled={disabled}
          onClick={onChangeDirectory}
          className="btn-interactive rounded-sm px-1.5 py-0.5 text-[12px] font-medium text-(--text-secondary) hover:text-(--text-primary) disabled:cursor-not-allowed disabled:opacity-50"
        >
          Change
        </button>
      </div>
    </div>
  )
}
