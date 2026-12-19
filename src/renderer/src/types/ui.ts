export type { AppSettings, ThemePreference } from '../../../shared/settings'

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

export interface BatchSummary {
  total: number
  totalSizeBytes: number
  succeeded: number
  failed: number
  cancelled: number
  pending: number
  converting: number
  enginesUsed: string[]
}

export type DropZoneFeedback =
  { kind: 'added'; count: number } | { kind: 'invalid'; message: string } | null

export type FooterStatusTone = 'neutral' | 'success' | 'warning' | 'error' | 'accent'

export interface FooterStatus {
  label: string
  tone: FooterStatusTone
}
