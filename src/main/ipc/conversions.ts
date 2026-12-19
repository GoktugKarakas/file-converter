import { ipcMain } from 'electron'

import { ConversionManager } from '../conversion/manager'
import { LibreOfficeEngine } from '../conversion/adapters/libre-office'
import { logger } from '../services/logger'
import { createBatchConversionHandler } from './conversionBatchHandler'

export function registerConversionHandlers(): void {
  const manager = new ConversionManager([new LibreOfficeEngine(logger)], logger)
  const handleBatch = createBatchConversionHandler((requests) => manager.convertBatch(requests))

  ipcMain.handle('conversions:batch', async (_event, requests: unknown) => handleBatch(requests))
}
