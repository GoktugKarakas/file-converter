import { useCallback, useEffect, useState } from 'react'

import type { EngineStatus } from '../../../shared/conversion'
import type { AppSettings } from '../types/ui'
import { loadSettings, saveSettings } from '../utils/settingsStorage'

export interface UseAppSettingsResult {
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  engineStatuses: EngineStatus[]
  appVersion: string
  chooseDefaultOutputDirectory: () => Promise<string | null>
}

export function useAppSettings(): UseAppSettingsResult {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [engineStatuses, setEngineStatuses] = useState<EngineStatus[]>([])
  const [appVersion, setAppVersion] = useState<string>('1.0.0')

  const updateSettings = useCallback((patch: Partial<AppSettings>): void => {
    setSettings((previous) => {
      const next: AppSettings = { ...previous, ...patch }
      saveSettings(next)
      return next
    })
  }, [])

  useEffect(() => {
    let active = true

    const loadInitialMetadata = async (): Promise<void> => {
      try {
        const [statuses, version] = await Promise.all([
          window.api.getEngineStatuses(),
          window.api.getAppVersion()
        ])
        if (!active) return
        setEngineStatuses(statuses)
        setAppVersion(version)
      } catch {
        // Keep safe defaults if metadata IPC fails.
      }
    }

    const loadDefaultDirectory = async (): Promise<void> => {
      if (loadSettings().defaultOutputDirectory) return
      try {
        const defaultDir = await window.api.getDefaultOutputDirectory()
        if (!active || !defaultDir) return
        setSettings((previous) => {
          if (previous.defaultOutputDirectory) return previous
          const next: AppSettings = { ...previous, defaultOutputDirectory: defaultDir }
          saveSettings(next)
          return next
        })
      } catch {
        // Ignore if default directory cannot be determined.
      }
    }

    void loadInitialMetadata()
    void loadDefaultDirectory()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const applyTheme = (): void => {
      const resolved =
        settings.theme === 'system'
          ? window.matchMedia('(prefers-color-scheme: light)').matches
            ? 'light'
            : 'dark'
          : settings.theme
      document.documentElement.dataset.theme = resolved
    }

    applyTheme()

    if (settings.theme !== 'system') {
      return undefined
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)')
    const handleChange = (): void => {
      applyTheme()
    }
    mediaQuery.addEventListener('change', handleChange)
    return () => {
      mediaQuery.removeEventListener('change', handleChange)
    }
  }, [settings.theme])

  useEffect(() => {
    try {
      window.api.setZoomFactor(settings.zoomPercent / 100)
    } catch {
      // Ignore outside Electron preload context.
    }
  }, [settings.zoomPercent])

  const chooseDefaultOutputDirectory = useCallback(async (): Promise<string | null> => {
    const selected = await window.api.selectOutputDirectory()
    if (selected !== null) {
      updateSettings({ defaultOutputDirectory: selected })
    }
    return selected
  }, [updateSettings])

  return {
    settings,
    updateSettings,
    engineStatuses,
    appVersion,
    chooseDefaultOutputDirectory
  }
}
