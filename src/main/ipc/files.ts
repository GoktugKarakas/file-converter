import {
  BrowserWindow,
  dialog,
  ipcMain,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type WebContents
} from 'electron'

function showOpenDialogForSender(
  sender: WebContents,
  options: OpenDialogOptions
): Promise<OpenDialogReturnValue> {
  const window = BrowserWindow.fromWebContents(sender)
  return window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options)
}

export function registerFileHandlers(): void {
  ipcMain.handle('files:select', async (event) => {
    const result = await showOpenDialogForSender(event.sender, {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Documents', extensions: ['docx', 'pptx', 'xlsx'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('files:select-output', async (event) => {
    const result = await showOpenDialogForSender(event.sender, {
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
}
