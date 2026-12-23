export const MAX_BATCH_SIZE = 100

export const SUPPORTED_FORMATS = ['docx', 'pdf', 'xlsx', 'pptx'] as const

export type SupportedFormat = (typeof SUPPORTED_FORMATS)[number]

export const SOURCE_FORMATS = ['docx', 'pptx', 'xlsx'] as const

export type SourceFormat = (typeof SOURCE_FORMATS)[number]

export const TARGET_FORMATS = ['pdf'] as const

export type TargetFormat = (typeof TARGET_FORMATS)[number]

export const ENGINE_IDS = ['libre-office', 'ms-office'] as const

export type EngineId = (typeof ENGINE_IDS)[number]

export const ENGINE_PREFERENCES = ['auto', 'libre-office', 'ms-office'] as const

export type EnginePreference = (typeof ENGINE_PREFERENCES)[number]

export interface EngineStatus {
  id: EngineId
  available: boolean
}

export type ConversionState = 'idle' | 'ready' | 'converting' | 'completed' | 'failed' | 'partial'

export type BatchItemProgressStatus = 'converting' | 'completed' | 'failed' | 'cancelled'

export interface BatchProgressEvent {
  index: number
  inputPath: string
  status: BatchItemProgressStatus
  outputPath?: string
  engine?: string
  error?: string
}

export interface FileMetadata {
  path: string
  name: string
  extension: string
  sizeBytes: number | null
}

export type BatchItemResult =
  | {
      success: true
      result: ConversionResult
    }
  | {
      success: false
      request: ConversionRequest
      error: string
      cancelled?: boolean
    }
export interface ConversionRequest {
  inputPath: string
  outputDirectory: string
  targetFormat: SupportedFormat
}

export interface ConversionResult {
  inputPath: string
  outputPath: string
  engine: string
}
