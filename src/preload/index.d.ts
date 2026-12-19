import type {
  BatchItemResult,
  BatchProgressEvent,
  ConversionRequest,
  EnginePreference,
  EngineStatus,
  FileMetadata
} from '../shared/conversion'

export interface WindowControlsAPI {
  minimize(): Promise<void>
  toggleMaximize(): Promise<void>
  close(): Promise<void>
  isMaximized(): Promise<boolean>
  onMaximizeChange(callback: (isMaximized: boolean) => void): () => void
}

export interface ConverterAPI {
  platform: string
  selectFiles(): Promise<FileMetadata[]>
  inspectFiles(paths: string[]): Promise<FileMetadata[]>
  getPathForFile(file: File): string
  selectOutputDirectory(): Promise<string | null>
  getDefaultOutputDirectory(): Promise<string>
  openOutputDirectory(directoryPath: string): Promise<void>
  convertBatch(
    requests: ConversionRequest[],
    preferredEngineId?: EnginePreference
  ): Promise<BatchItemResult[]>
  cancelConversion(): Promise<boolean>
  onConversionProgress(listener: (event: BatchProgressEvent) => void): () => void
  getEngineStatuses(): Promise<EngineStatus[]>
  getAppVersion(): Promise<string>
  setZoomFactor(factor: number): void
  windowControls: WindowControlsAPI
}
declare global {
  interface Window {
    api: ConverterAPI
  }
}
