import { useRef, useState } from 'react'

import type { DropZoneFeedback } from '../types/ui'
import { classifyDraggedItems } from '../utils/batchLifecycle'
import { AnimatedCheckCircleIcon, FilesStackIcon, FileXIcon, UploadArrowIcon } from './Icons'
import { Tooltip } from './Tooltip'

interface DropZoneProps {
  disabled: boolean
  compact?: boolean
  feedback: DropZoneFeedback
  addFilesShortcut: string
  onSelectFiles: () => void
  onDropFiles: (files: FileList) => void
}

type DragVisualState = 'idle' | 'valid' | 'invalid'

export function DropZone({
  disabled,
  compact = false,
  feedback,
  addFilesShortcut,
  onSelectFiles,
  onDropFiles
}: DropZoneProps): React.JSX.Element {
  const [dragState, setDragState] = useState<DragVisualState>('idle')
  const dragDepthRef = useRef(0)

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    dragDepthRef.current += 1
    const verdict = classifyDraggedItems(event.dataTransfer.items)
    setDragState(verdict === 'invalid' ? 'invalid' : 'valid')
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    event.dataTransfer.dropEffect = dragState === 'invalid' ? 'none' : 'copy'
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setDragState('idle')
    }
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = 0
    setDragState('idle')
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

  const effectiveState: 'idle' | 'valid' | 'invalid' | 'added' =
    dragState !== 'idle'
      ? dragState
      : feedback?.kind === 'invalid'
        ? 'invalid'
        : feedback?.kind === 'added'
          ? 'added'
          : 'idle'

  const surfaceClasses = disabled
    ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-55'
    : effectiveState === 'valid'
      ? 'cursor-copy border-[var(--accent)] bg-[var(--accent-soft)]'
      : effectiveState === 'invalid'
        ? 'cursor-not-allowed border-[var(--status-error)] bg-[var(--status-error-soft)]'
        : effectiveState === 'added'
          ? 'cursor-pointer border-[var(--status-success)] bg-[var(--status-success-soft)]'
          : 'cursor-pointer border-[var(--border-dashed)] bg-[var(--bg-surface)] hover:border-[var(--accent)] hover:bg-[var(--bg-interactive)]'

  return (
    <Tooltip
      label="Add files"
      shortcut={addFilesShortcut}
      position="bottom"
      className="block w-full"
    >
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
        className={`flex w-full flex-col items-center justify-center rounded-lg border border-dashed text-center transition-[background-color,border-color] duration-150 ${
          compact ? 'px-5 py-5' : 'px-6 py-8'
        } ${surfaceClasses}`}
      >
        {effectiveState === 'valid' && (
          <>
            <UploadArrowIcon className="mb-2.5 h-6 w-6 text-[var(--accent)]" />
            <p className="text-[14px] font-semibold text-[var(--accent)]">Drop to add files</p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              Release to add to conversion queue
            </p>
          </>
        )}

        {effectiveState === 'invalid' && (
          <>
            <FileXIcon className="mb-2.5 h-6 w-6 text-[var(--status-error)]" />
            <p className="text-[14px] font-semibold text-[var(--status-error)]">
              {feedback?.kind === 'invalid' ? feedback.message : 'Unsupported format'}
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              Only DOCX, PPTX, and XLSX files are supported
            </p>
          </>
        )}

        {effectiveState === 'added' && feedback?.kind === 'added' && (
          <>
            <AnimatedCheckCircleIcon className="mb-2.5 h-6 w-6 text-[var(--status-success)]" />
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              {feedback.count} file{feedback.count === 1 ? '' : 's'} added
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">Ready for conversion</p>
          </>
        )}

        {effectiveState === 'idle' && (
          <>
            <FilesStackIcon className="mb-2.5 h-6 w-6 text-[var(--text-secondary)]" />
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              Drag and drop files here
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              or click to browse · DOCX, PPTX, XLSX
            </p>
          </>
        )}
      </div>
    </Tooltip>
  )
}
