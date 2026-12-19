import { useCallback, useEffect, useRef, useState } from 'react'

import type { EngineStatus } from '../../../shared/conversion'
import type { AppSettings } from '../types/ui'
import { loadSettings, saveSettings, stepZoomPercent } from '../utils/settingsStorage'

export interface UseAppSettingsResult {
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  engineStatuses: EngineStatus[]
  appVersion: string
  chooseDefaultOutputDirectory: () => Promise<string | null>
}

export function useAppSettings(): UseAppSettingsResult {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [engineStatuses, setEngineStatuses] = useState<EngineStatus[]>([])
  const [appVersion, setAppVersion] = useState<string>('1.0.0')
  const hasMountedThemeRef = useRef(false)
  const themeTransitionTimerRef = useRef<number | null>(null)

  const updateSettings = useCallback((patch: Partial<AppSettings>): void => {
    setSettings((previous) => {
      const next: AppSettings = { ...previous, ...patch }
      saveSettings(next)
      return next
    })
  }, [])

  const zoomIn = useCallback((): void => {
    setSettings((previous) => {
      const nextZoom = stepZoomPercent(previous.zoomPercent, 'in')
      if (nextZoom === previous.zoomPercent) return previous
      const next: AppSettings = { ...previous, zoomPercent: nextZoom }
      saveSettings(next)
      return next
    })
  }, [])

  const zoomOut = useCallback((): void => {
    setSettings((previous) => {
      const nextZoom = stepZoomPercent(previous.zoomPercent, 'out')
      if (nextZoom === previous.zoomPercent) return previous
      const next: AppSettings = { ...previous, zoomPercent: nextZoom }
      saveSettings(next)
      return next
    })
  }, [])

  const resetZoom = useCallback((): void => {
    updateSettings({ zoomPercent: 100 })
  }, [updateSettings])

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
    const applyTheme = (animate: boolean): void => {
      const root = document.documentElement
      if (animate) {
        root.classList.add('theme-transitioning')
        if (themeTransitionTimerRef.current !== null) {
          window.clearTimeout(themeTransitionTimerRef.current)
        }
        themeTransitionTimerRef.current = window.setTimeout(() => {
          root.classList.remove('theme-transitioning')
          themeTransitionTimerRef.current = null
        }, 160)
      }

      const resolved =
        settings.theme === 'system'
          ? window.matchMedia('(prefers-color-scheme: light)').matches
            ? 'light'
            : 'dark'
          : settings.theme
      root.dataset.theme = resolved
    }

    applyTheme(hasMountedThemeRef.current)
    hasMountedThemeRef.current = true

    if (settings.theme !== 'system') {
      return undefined
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)')
    const handleChange = (): void => {
      applyTheme(true)
    }
    mediaQuery.addEventListener('change', handleChange)
    return () => {
      mediaQuery.removeEventListener('change', handleChange)
    }
  }, [settings.theme])

  useEffect(() => {
    return () => {
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current)
      }
    }
  }, [])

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
    zoomIn,
    zoomOut,
    resetZoom,
    engineStatuses,
    appVersion,
    chooseDefaultOutputDirectory
  }
}
