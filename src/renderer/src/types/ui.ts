import type { EnginePreference, SourceFormat } from '../../../shared/conversion'

export type QueueItemStatus = 'pending' | 'converting' | 'completed' | 'failed' | 'cancelled'

export interface QueueItem {
  id: string
  path: string
  name: string
  extension: string
  sizeBytes: number | null
  status: QueueItemStatus
  outputPath?: string
  engine?: string
  error?: string
}

export type SourceFilter = 'auto' | SourceFormat

export type ThemePreference = 'light' | 'dark' | 'system'

export interface AppSettings {
  preferredEngine: EnginePreference
  defaultOutputDirectory: string
  language: 'en'
  zoomPercent: number
  theme: ThemePreference
}

export interface BatchSummary {
  total: number
  eligible: number
  succeeded: number
  failed: number
  cancelled: number
  pending: number
  converting: number
  enginesUsed: string[]
}
