export interface ThemePalette {
  bgCanvas: string
  bgSurface: string
  bgInteractive: string
  bgHover: string
  border: string
  borderSubtle: string
  textPrimary: string
  textSecondary: string
  textMuted: string
  accent: string
  accentHover: string
  accentText: string
  accentSoft: string
  statusSuccess: string
  statusSuccessSoft: string
  statusWarning: string
  statusError: string
  statusErrorSoft: string
}

export const THEME_PALETTES: Record<'dark' | 'light', ThemePalette> = {
  dark: {
    bgCanvas: '#141414',
    bgSurface: '#1C1C1C',
    bgInteractive: '#262626',
    bgHover: '#303030',
    border: '#363636',
    borderSubtle: '#2A2A2A',
    textPrimary: '#EEEEEE',
    textSecondary: '#A3A3A3',
    textMuted: '#919191',
    accent: '#7499E8',
    accentHover: '#87A8ED',
    accentText: '#141414',
    accentSoft: '#1D2535',
    statusSuccess: '#4ADE80',
    statusSuccessSoft: '#18271E',
    statusWarning: '#F59E0B',
    statusError: '#F87171',
    statusErrorSoft: '#27191A'
  },
  light: {
    bgCanvas: '#F5F5F5',
    bgSurface: '#FFFFFF',
    bgInteractive: '#EBEBEB',
    bgHover: '#E0E0E0',
    border: '#D4D4D4',
    borderSubtle: '#E4E4E4',
    textPrimary: '#171717',
    textSecondary: '#525252',
    textMuted: '#636363',
    accent: '#2E5BC4',
    accentHover: '#244AA3',
    accentText: '#FFFFFF',
    accentSoft: '#EBF1FC',
    statusSuccess: '#15803D',
    statusSuccessSoft: '#ECFDF3',
    statusWarning: '#A16207',
    statusError: '#B91C1C',
    statusErrorSoft: '#FEF2F2'
  }
}

function parseHexColor(hex: string): [number, number, number] {
  const normalized = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Invalid 6-digit hex color: ${hex}`)
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16)
  const g = Number.parseInt(normalized.slice(2, 4), 16)
  const b = Number.parseInt(normalized.slice(4, 6), 16)
  return [r, g, b]
}

function toLinearChannel(channel: number): number {
  const srgb = channel / 255
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex)
  return 0.2126 * toLinearChannel(r) + 0.7152 * toLinearChannel(g) + 0.0722 * toLinearChannel(b)
}

export function getContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = getRelativeLuminance(fgHex)
  const l2 = getRelativeLuminance(bgHex)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}
