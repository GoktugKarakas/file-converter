import { useRef, useState } from 'react'

import { FilesStackIcon } from './Icons'

interface DropZoneProps {
  disabled: boolean
  compact?: boolean
  onSelectFiles: () => void
  onDropFiles: (files: FileList) => void
}

export function DropZone({
  disabled,
  compact = false,
  onSelectFiles,
  onDropFiles
}: DropZoneProps): React.JSX.Element {
  const [isDragging, setIsDragging] = useState(false)
  const dragDepthRef = useRef(0)

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    dragDepthRef.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragging(false)
    }
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = 0
    setIsDragging(false)
    if (disabled) return
    if (event.dataTransfer.files.length > 0) {
      onDropFiles(event.dataTransfer.files)
    }
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (disabled) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelectFiles()
    }
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label="Drag and drop files here, or click to browse"
      onClick={disabled ? undefined : onSelectFiles}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`flex w-full flex-col items-center justify-center rounded-lg border border-dashed text-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--border-strong)] ${
        compact ? 'px-5 py-6' : 'px-6 py-10'
      } ${
        disabled
          ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-55'
          : isDragging
            ? 'cursor-copy border-[var(--text-secondary)] bg-[var(--bg-surface-active)]'
            : 'cursor-pointer border-[var(--border-dashed)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
      }`}
    >
      <FilesStackIcon className="mb-3 h-7 w-7 text-[var(--text-secondary)]" />
      <p className="text-[14px] font-semibold text-[var(--text-primary)]">
        {isDragging ? 'Release to add files' : 'Drag and drop files here'}
      </p>
      <p className="mt-1 text-[13px] text-[var(--text-secondary)]">or click to browse your files</p>
      <p className="mt-1.5 text-[11px] font-medium tracking-wide text-[var(--text-muted)]">
        DOCX, PPTX, XLSX
      </p>
    </div>
  )
}
