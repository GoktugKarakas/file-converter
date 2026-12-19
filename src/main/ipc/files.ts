import path from 'node:path'
import { stat } from 'node:fs/promises'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type WebContents
} from 'electron'

import type { FileMetadata } from '../../shared/conversion'
import { MAX_BATCH_SIZE } from './conversionBatchHandler'

function isValidAbsolutePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\0') &&
    path.isAbsolute(value)
  )
}

function showOpenDialogForSender(
  sender: WebContents,
  options: OpenDialogOptions
): Promise<OpenDialogReturnValue> {
  const window = BrowserWindow.fromWebContents(sender)
  return window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options)
}

async function inspectFilePaths(filePaths: string[]): Promise<FileMetadata[]> {
  const capped = filePaths.slice(0, MAX_BATCH_SIZE)
  const entries = await Promise.all(
    capped.map(async (filePath): Promise<FileMetadata | null> => {
      try {
        const fileStat = await stat(filePath)
        if (!fileStat.isFile()) {
          return null
        }
        return {
          path: filePath,
          name: path.basename(filePath),
          extension: path.extname(filePath).slice(1).toLowerCase(),
          sizeBytes: fileStat.size
        }
      } catch {
        return null
      }
    })
  )
  return entries.filter((entry): entry is FileMetadata => entry !== null)
}

export function registerFileHandlers(): void {
  ipcMain.handle('files:select', async (event): Promise<FileMetadata[]> => {
    const result = await showOpenDialogForSender(event.sender, {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Documents', extensions: ['docx', 'pptx', 'xlsx'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    })
    return result.canceled ? [] : inspectFilePaths(result.filePaths)
  })

  ipcMain.handle('files:inspect', async (_event, paths: unknown): Promise<FileMetadata[]> => {
    if (
      !Array.isArray(paths) ||
      paths.length > MAX_BATCH_SIZE ||
      !paths.every(isValidAbsolutePath)
    ) {
      throw new Error('Invalid file paths')
    }
    return inspectFilePaths(paths)
  })

  ipcMain.handle('files:select-output', async (event): Promise<string | null> => {
    const result = await showOpenDialogForSender(event.sender, {
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle('files:default-output', (): string => app.getPath('documents'))

  ipcMain.handle('files:open-directory', async (_event, directoryPath: unknown): Promise<void> => {
    if (!isValidAbsolutePath(directoryPath)) {
      throw new Error('Invalid output directory path')
    }
    const dirStat = await stat(directoryPath)
    if (!dirStat.isDirectory()) {
      throw new Error(`Path is not a directory: ${directoryPath}`)
    }
    const errorMessage = await shell.openPath(directoryPath)
    if (errorMessage) {
      throw new Error(errorMessage)
    }
  })
}
