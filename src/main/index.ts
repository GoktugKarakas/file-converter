import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { registerFileHandlers } from './ipc/files'
import { registerSettingsHandlers } from './ipc/settings'
import { registerWindowHandlers } from './ipc/window'
import { logger } from './services/logger'
import { SettingsStore } from './services/settingsStore'
import icon from '../../resources/icon.png?asset'

import { registerConversionHandlers } from './ipc/conversions'

function createWindow(backgroundColor: string): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 920,
    height: 700,
    minWidth: 540,
    minHeight: 560,
    backgroundColor,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true
    }
  })

  mainWindow.on('maximize', () => {
    if (!mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send('window:maximize-changed', true)
    }
  })

  mainWindow.on('unmaximize', () => {
    if (!mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send('window:maximize-changed', false)
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // TODO: When implementing Url to mp4/mp3 conversions, refactor this function
  // implement an allowlist of urls
  mainWindow.webContents.setWindowOpenHandler(() => {
    return { action: 'deny' }
  })

  const devRendererOrigin =
    is.dev && process.env['ELECTRON_RENDERER_URL']
      ? new URL(process.env['ELECTRON_RENDERER_URL']).origin
      : null

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (devRendererOrigin) {
      try {
        if (new URL(url).origin === devRendererOrigin) {
          return
        }
      } catch {
        // Block malformed URLs below.
      }
    }
    event.preventDefault()
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.file-converter.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const settingsStore = new SettingsStore(join(app.getPath('userData'), 'settings.json'), logger)
  const initialTheme = settingsStore.loadSync().theme
  const backgroundColor = initialTheme === 'light' ? '#f5f5f5' : '#141414'

  registerFileHandlers()
  registerConversionHandlers()
  registerSettingsHandlers(settingsStore)
  registerWindowHandlers()

  createWindow(backgroundColor)

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) {
      const currentTheme = settingsStore.loadSync().theme
      createWindow(currentTheme === 'light' ? '#f5f5f5' : '#141414')
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
