import { useEffect, useState } from 'react'

import type { EngineStatus } from '../../../shared/conversion'

export interface AppMetadata {
  engineStatuses: EngineStatus[]
  appVersion: string
}

export interface AppMetadataAPI {
  getEngineStatuses: () => Promise<EngineStatus[]>
  getAppVersion: () => Promise<string>
}

export function requestAppMetadata(
  api: AppMetadataAPI,
  onUpdate: (metadata: Partial<AppMetadata>) => void
): () => void {
  let active = true

  void api.getEngineStatuses().then(
    (engineStatuses) => {
      if (active) onUpdate({ engineStatuses })
    },
    (error: unknown) => {
      console.error('Failed to retrieve engine statuses', error)
    }
  )

  void api.getAppVersion().then(
    (appVersion) => {
      if (active) onUpdate({ appVersion })
    },
    (error: unknown) => {
      console.error('Failed to retrieve app version', error)
    }
  )

  return () => {
    active = false
  }
}

export function useAppMetadata(api: AppMetadataAPI): AppMetadata {
  const [metadata, setMetadata] = useState<AppMetadata>({
    engineStatuses: [],
    appVersion: ''
  })

  useEffect(() => {
    return requestAppMetadata(api, (update) => {
      setMetadata((current) => ({ ...current, ...update }))
    })
  }, [api])

  return metadata
}
