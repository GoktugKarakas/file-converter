import { readFileSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { Logger } from '../../shared/logger'
import {
  DEFAULT_KEYBINDS,
  DEFAULT_SETTINGS,
  sanitizeSettings,
  type AppSettings
} from '../../shared/settings'

function cloneDefaults(): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    keybinds: { ...DEFAULT_KEYBINDS }
  }
}

function validateOutputDirectory(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  if (value === '') return ''
  if (value.includes('\0') || !path.isAbsolute(value)) return fallback
  return value
}

function isErrnoCode(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === code
}

export class SettingsStore {
  private cache: AppSettings | null = null
  private writeChain: Promise<void> = Promise.resolve()

  constructor(
    private readonly filePath: string,
    private readonly logger?: Logger
  ) {}

  private normalize(raw: unknown, base: AppSettings): AppSettings {
    const sanitized = sanitizeSettings(raw, base)
    const rawOutput =
      typeof raw === 'object' && raw !== null && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).defaultOutputDirectory
        : undefined
    const validatedOutput =
      rawOutput !== undefined
        ? validateOutputDirectory(rawOutput, base.defaultOutputDirectory)
        : validateOutputDirectory(sanitized.defaultOutputDirectory, '')

    return {
      ...sanitized,
      defaultOutputDirectory: validatedOutput
    }
  }

  loadSync(): AppSettings {
    if (this.cache !== null) {
      return { ...this.cache, keybinds: { ...this.cache.keybinds } }
    }

    try {
      const content = readFileSync(this.filePath, 'utf8')
      const parsed: unknown = JSON.parse(content)
      const normalized = this.normalize(parsed, cloneDefaults())
      this.cache = normalized
      return { ...normalized, keybinds: { ...normalized.keybinds } }
    } catch (err) {
      if (!isErrnoCode(err, 'ENOENT')) {
        this.logger?.warn('settings.load_failed', {
          filePath: this.filePath,
          error: err instanceof Error ? err.message : String(err)
        })
      }
      const defaults = cloneDefaults()
      this.cache = defaults
      return { ...defaults, keybinds: { ...defaults.keybinds } }
    }
  }

  async load(): Promise<AppSettings> {
    if (this.cache !== null) {
      return { ...this.cache, keybinds: { ...this.cache.keybinds } }
    }

    try {
      const content = await readFile(this.filePath, 'utf8')
      const parsed: unknown = JSON.parse(content)
      const normalized = this.normalize(parsed, cloneDefaults())
      this.cache = normalized
      return { ...normalized, keybinds: { ...normalized.keybinds } }
    } catch (err) {
      if (!isErrnoCode(err, 'ENOENT')) {
        this.logger?.warn('settings.load_failed', {
          filePath: this.filePath,
          error: err instanceof Error ? err.message : String(err)
        })
      }
      const defaults = cloneDefaults()
      this.cache = defaults
      return { ...defaults, keybinds: { ...defaults.keybinds } }
    }
  }

  private async persist(settings: AppSettings): Promise<void> {
    const directory = path.dirname(this.filePath)
    await mkdir(directory, { recursive: true })
    const tempPath = path.join(
      directory,
      `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`
    )
    const payload = `${JSON.stringify(settings, null, 2)}\n`

    await writeFile(tempPath, payload, 'utf8')
    try {
      await rename(tempPath, this.filePath)
    } catch (err) {
      await rm(tempPath, { force: true }).catch(() => undefined)
      throw err
    }
  }

  update(patch: unknown): Promise<AppSettings> {
    const run = async (): Promise<AppSettings> => {
      const current = await this.load()
      const next = this.normalize(patch, current)
      await this.persist(next)
      this.cache = next
      return { ...next, keybinds: { ...next.keybinds } }
    }

    const resultPromise = this.writeChain.then(run, run)
    this.writeChain = resultPromise.then(
      () => undefined,
      () => undefined
    )
    return resultPromise
  }
}
