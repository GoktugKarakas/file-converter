import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'

import type {
  BatchItemResult,
  BatchProgressEvent,
  ConversionRequest,
  EnginePreference,
  EngineStatus,
  FileMetadata
} from '../shared/conversion'
import type { AppSettings } from '../shared/settings'

const api = {
  platform: process.platform,
  selectFiles: (): Promise<FileMetadata[]> => ipcRenderer.invoke('files:select'),
  inspectFiles: (paths: string[]): Promise<FileMetadata[]> =>
    ipcRenderer.invoke('files:inspect', paths),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),
  selectOutputDirectory: (): Promise<string | null> => ipcRenderer.invoke('files:select-output'),
  getDefaultOutputDirectory: (): Promise<string> => ipcRenderer.invoke('files:default-output'),
  openOutputDirectory: (directoryPath: string): Promise<void> =>
    ipcRenderer.invoke('files:open-directory', directoryPath),

  convertBatch: (
    requests: ConversionRequest[],
    preferredEngineId?: EnginePreference
  ): Promise<BatchItemResult[]> =>
    ipcRenderer.invoke('conversions:batch', requests, preferredEngineId),
  cancelConversion: (): Promise<boolean> => ipcRenderer.invoke('conversions:cancel'),
  onConversionProgress: (listener: (event: BatchProgressEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: BatchProgressEvent): void => {
      listener(payload)
    }
    ipcRenderer.on('conversions:progress', handler)
    return () => {
      ipcRenderer.removeListener('conversions:progress', handler)
    }
  },
  getEngineStatuses: (): Promise<EngineStatus[]> => ipcRenderer.invoke('conversions:engines'),
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:update', patch),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  setZoomFactor: (factor: number): void => {
    const clamped = Math.min(1.3, Math.max(0.8, factor))
    webFrame.setZoomFactor(clamped)
  },

  windowControls: {
    minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: (): Promise<void> => ipcRenderer.invoke('window:toggle-maximize'),
    close: (): Promise<void> => ipcRenderer.invoke('window:close'),
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:is-maximized'),
    onMaximizeChange: (callback: (isMaximized: boolean) => void): (() => void) => {
      const handler = (_event: Electron.IpcRendererEvent, isMaximized: boolean): void => {
        callback(isMaximized)
      }
      ipcRenderer.on('window:maximize-changed', handler)
      return () => {
        ipcRenderer.removeListener('window:maximize-changed', handler)
      }
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
