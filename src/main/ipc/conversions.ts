import { ipcMain, type WebContents } from 'electron'

import { ConversionManager } from '../conversion/manager'
import { LibreOfficeEngine } from '../conversion/adapters/libre-office'
import { MsOfficeEngine } from '../conversion/adapters/ms-office'
import { logger } from '../services/logger'
import { createBatchConversionController } from './conversionBatchHandler'
import type { BatchProgressEvent } from '../../shared/conversion'

export function registerConversionHandlers(): void {
  const manager = new ConversionManager(
    [new LibreOfficeEngine(logger), new MsOfficeEngine(logger)],
    logger
  )
  let activeSender: WebContents | null = null

  const controller = createBatchConversionController((requests, { preferredEngineId, signal }) =>
    manager.convertBatch(requests, preferredEngineId, {
      signal,
      onProgress: (progressEvent: BatchProgressEvent) => {
        if (activeSender && !activeSender.isDestroyed()) {
          activeSender.send('conversions:progress', progressEvent)
        }
      }
    })
  )

  ipcMain.handle(
    'conversions:batch',
    async (event, requests: unknown, preferredEngineId: unknown) => {
      activeSender = event.sender
      try {
        return await controller.handleBatch(requests, preferredEngineId)
      } finally {
        if (activeSender === event.sender) {
          activeSender = null
        }
      }
    }
  )

  ipcMain.handle('conversions:cancel', () => controller.cancel())
  ipcMain.handle('conversions:engines', () => manager.getEngineStatuses())
}
