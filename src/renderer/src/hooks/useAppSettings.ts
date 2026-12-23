import { useCallback, useEffect, useRef, useState } from 'react'

import {
  DEFAULT_KEYBINDS,
  DEFAULT_SETTINGS,
  sanitizeSettings,
  stepZoomPercent,
  type AppSettings,
  type KeybindAction,
  type KeybindMap
} from '../../../shared/settings'
import { type DirectorySelectionResult, selectDirectorySafely } from '../utils/operationalErrors'

const STORAGE_KEY = 'file-converter.settings.v1'

function loadSettingsCache(): AppSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } }
    }
    const parsed: unknown = JSON.parse(raw)
    return sanitizeSettings(parsed, DEFAULT_SETTINGS)
  } catch {
    return { ...DEFAULT_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } }
  }
}

function saveSettingsCache(settings: AppSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage errors (e.g. quota exceeded or disabled storage).
  }
}

export interface UseAppSettingsResult {
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  updateKeybind: (action: KeybindAction, shortcut: string, swapWithAction?: KeybindAction) => void
  resetKeybinds: () => void
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  drawerDirectoryError: string | null
  dismissDrawerDirectoryError: () => void
  chooseDefaultOutputDirectory: () => Promise<DirectorySelectionResult>
}

export function useAppSettings(): UseAppSettingsResult {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettingsCache())
  const [drawerDirectoryError, setDrawerDirectoryError] = useState<string | null>(null)
  const dismissDrawerDirectoryError = useCallback(() => setDrawerDirectoryError(null), [])
  const settingsRef = useRef<AppSettings>(settings)
  const hasMountedThemeRef = useRef(false)
  const themeTransitionTimerRef = useRef<number | null>(null)

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  const updateSettings = useCallback((patch: Partial<AppSettings>): void => {
    if (patch.defaultOutputDirectory !== undefined) setDrawerDirectoryError(null)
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
      updateSettings({ keybinds: nextKeybinds })
    },
    [updateSettings]
  )

  const resetKeybinds = useCallback((): void => {
    updateSettings({ keybinds: { ...DEFAULT_KEYBINDS } })
  }, [updateSettings])

  const zoomIn = useCallback((): void => {
    const nextZoom = stepZoomPercent(settingsRef.current.zoomPercent, 'in')
    if (nextZoom === settingsRef.current.zoomPercent) return
    updateSettings({ zoomPercent: nextZoom })
  }, [updateSettings])

  const zoomOut = useCallback((): void => {
    const nextZoom = stepZoomPercent(settingsRef.current.zoomPercent, 'out')
    if (nextZoom === settingsRef.current.zoomPercent) return
    updateSettings({ zoomPercent: nextZoom })
  }, [updateSettings])

  const resetZoom = useCallback((): void => {
    updateSettings({ zoomPercent: 100 })
  }, [updateSettings])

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

    void hydrateSettings()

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
      updateSettings({ defaultOutputDirectory: result.directory })
    } else if (result.status === 'error') {
      setDrawerDirectoryError(result.message)
    }
    return result
  }, [updateSettings])

  return {
    settings,
    updateSettings,
    updateKeybind,
    resetKeybinds,
    zoomIn,
    zoomOut,
    resetZoom,
    drawerDirectoryError,
    dismissDrawerDirectoryError,
    chooseDefaultOutputDirectory
  }
}
