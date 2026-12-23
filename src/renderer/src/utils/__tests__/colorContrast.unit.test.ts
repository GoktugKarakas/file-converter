import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { THEME_PALETTES, getContrastRatio } from '../colorContrast'

describe('THEME_PALETTES WCAG AA contrast verification', () => {
  for (const [themeName, palette] of Object.entries(THEME_PALETTES)) {
    test(`${themeName} theme meets WCAG AA (>= 4.5:1) for text, accent, and status pairs`, () => {
      const checks: Array<{ label: string; fg: string; bg: string; min: number }> = [
        {
          label: 'primary text on canvas',
          fg: palette.textPrimary,
          bg: palette.bgCanvas,
          min: 4.5
        },
        {
          label: 'primary text on surface',
          fg: palette.textPrimary,
          bg: palette.bgSurface,
          min: 4.5
        },
        {
          label: 'primary text on interactive',
          fg: palette.textPrimary,
          bg: palette.bgInteractive,
          min: 4.5
        },
        {
          label: 'secondary text on canvas',
          fg: palette.textSecondary,
          bg: palette.bgCanvas,
          min: 4.5
        },
        {
          label: 'secondary text on surface',
          fg: palette.textSecondary,
          bg: palette.bgSurface,
          min: 4.5
        },
        {
          label: 'secondary text on interactive',
          fg: palette.textSecondary,
          bg: palette.bgInteractive,
          min: 4.5
        },
        {
          label: 'muted text on surface',
          fg: palette.textMuted,
          bg: palette.bgSurface,
          min: 4.5
        },
        {
          label: 'muted text on interactive',
          fg: palette.textMuted,
          bg: palette.bgInteractive,
          min: 4.5
        },
        { label: 'accent text on accent', fg: palette.accentText, bg: palette.accent, min: 4.5 },
        {
          label: 'accent text on accent hover',
          fg: palette.accentText,
          bg: palette.accentHover,
          min: 4.5
        },
        { label: 'accent on surface', fg: palette.accent, bg: palette.bgSurface, min: 4.5 },
        { label: 'accent on accent soft', fg: palette.accent, bg: palette.accentSoft, min: 4.5 },
        {
          label: 'success on surface',
          fg: palette.statusSuccess,
          bg: palette.bgSurface,
          min: 4.5
        },
        {
          label: 'warning on surface',
          fg: palette.statusWarning,
          bg: palette.bgSurface,
          min: 4.5
        },
        { label: 'error on surface', fg: palette.statusError, bg: palette.bgSurface, min: 4.5 },
        {
          label: 'error on error soft',
          fg: palette.statusError,
          bg: palette.statusErrorSoft,
          min: 4.5
        },
        {
          label: 'success on success soft',
          fg: palette.statusSuccess,
          bg: palette.statusSuccessSoft,
          min: 4.5
        }
      ]

      for (const check of checks) {
        const ratio = getContrastRatio(check.fg, check.bg)
        assert.ok(
          ratio >= check.min,
          `${themeName} ${check.label} (${check.fg} on ${check.bg}) contrast ${ratio.toFixed(2)}:1 < ${check.min}:1`
        )
      }
    })
  }
})
