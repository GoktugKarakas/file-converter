import { useCallback, useEffect, useRef, useState } from 'react'

import type { EngineStatus } from '../../../shared/conversion'
import {
  DEFAULT_KEYBINDS,
  sanitizeSettings,
  stepZoomPercent,
  type AppSettings,
  type KeybindAction,
  type KeybindMap
} from '../../../shared/settings'
import { type DirectorySelectionResult, selectDirectorySafely } from '../utils/operationalErrors'
import { loadSettingsCache, saveSettingsCache } from '../utils/settingsStorage'

export interface UseAppSettingsResult {
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  updateKeybind: (action: KeybindAction, shortcut: string, swapWithAction?: KeybindAction) => void
  resetKeybinds: () => void
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  engineStatuses: EngineStatus[]
  appVersion: string
  chooseDefaultOutputDirectory: () => Promise<DirectorySelectionResult>
}

export function useAppSettings(): UseAppSettingsResult {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettingsCache())
  const [engineStatuses, setEngineStatuses] = useState<EngineStatus[]>([])
  const [appVersion, setAppVersion] = useState<string>('')
  const settingsRef = useRef<AppSettings>(settings)
  const hasMountedThemeRef = useRef(false)
  const themeTransitionTimerRef = useRef<number | null>(null)

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  const persistPatch = useCallback((patch: Partial<AppSettings>): void => {
    const next = sanitizeSettings(patch, settingsRef.current)
    settingsRef.current = next
    setSettings(next)
    saveSettingsCache(next)

    void window.api
      .updateSettings(patch)
      .then((persisted) => {
        saveSettingsCache(persisted)
      })
      .catch(() => {
        // Keep optimistic UI state and local cache if disk persistence fails.
      })
  }, [])

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>): void => {
      persistPatch(patch)
    },
    [persistPatch]
  )

  const updateKeybind = useCallback(
    (action: KeybindAction, shortcut: string, swapWithAction?: KeybindAction): void => {
      const currentKeybinds = settingsRef.current.keybinds
      const previousShortcut = currentKeybinds[action]
      const nextKeybinds: KeybindMap = {
        ...currentKeybinds,
        [action]: shortcut
      }
      if (swapWithAction && swapWithAction !== action) {
        nextKeybinds[swapWithAction] = previousShortcut
      }
      persistPatch({ keybinds: nextKeybinds })
    },
    [persistPatch]
  )

  const resetKeybinds = useCallback((): void => {
    persistPatch({ keybinds: { ...DEFAULT_KEYBINDS } })
  }, [persistPatch])

  const zoomIn = useCallback((): void => {
    const nextZoom = stepZoomPercent(settingsRef.current.zoomPercent, 'in')
    if (nextZoom === settingsRef.current.zoomPercent) return
    persistPatch({ zoomPercent: nextZoom })
  }, [persistPatch])

  const zoomOut = useCallback((): void => {
    const nextZoom = stepZoomPercent(settingsRef.current.zoomPercent, 'out')
    if (nextZoom === settingsRef.current.zoomPercent) return
    persistPatch({ zoomPercent: nextZoom })
  }, [persistPatch])

  const resetZoom = useCallback((): void => {
    persistPatch({ zoomPercent: 100 })
  }, [persistPatch])

  useEffect(() => {
    let active = true

    const hydrateSettings = async (): Promise<void> => {
      try {
        const stored = await window.api.getSettings()
        if (!active) return

        let resolved = stored
        if (!resolved.defaultOutputDirectory) {
          try {
            const defaultDir = await window.api.getDefaultOutputDirectory()
            if (!active) return
            if (defaultDir) {
              resolved = await window.api.updateSettings({ defaultOutputDirectory: defaultDir })
            }
          } catch {
            // Leave empty if default documents directory is unavailable.
          }
        }

        if (!active) return
        settingsRef.current = resolved
        setSettings(resolved)
        saveSettingsCache(resolved)
      } catch {
        // Fallback to cached settings if IPC is unavailable.
      }
    }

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

    void hydrateSettings()
    void loadInitialMetadata()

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

  const chooseDefaultOutputDirectory = useCallback(async (): Promise<DirectorySelectionResult> => {
    const result = await selectDirectorySafely(() => window.api.selectOutputDirectory())
    if (result.status === 'selected') {
      persistPatch({ defaultOutputDirectory: result.directory })
    }
    return result
  }, [persistPatch])

  return {
    settings,
    updateSettings,
    updateKeybind,
    resetKeybinds,
    zoomIn,
    zoomOut,
    resetZoom,
    engineStatuses,
    appVersion,
    chooseDefaultOutputDirectory
  }
}
