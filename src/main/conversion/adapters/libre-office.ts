import { mkdtemp, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

import type { ConversionEngine, ConvertOptions } from '../types'
import { findLibreOfficeExecutable } from '../utils/libre-officeDiscovery'
import { validateConversionRequest } from '../utils/fileValidation'
import {
  ProcessAbortedError,
  formatProcessOutput,
  runProcess,
  type ProcessResult
} from '../utils/processRunner'
import { publishOutput } from '../utils/outputPublishing'
import type { Logger } from '../../../shared/logger'

import type {
  ConversionRequest,
  ConversionResult,
  SupportedFormat
} from '../../../shared/conversion'

// TODO: Add support for other format capabilities in the future
// TODO: Change the loggers ownership.
const conversionTargets = {
  docx: ['pdf'],
  pptx: ['pdf'],
  xlsx: ['pdf']
} as const satisfies Partial<Record<SupportedFormat, readonly SupportedFormat[]>>

export interface LibreOfficeEngineDependencies {
  findExecutable?: () => Promise<string | null>
  executeProcess?: typeof runProcess
  removeWorkspace?: (workspace: string) => Promise<void>
}

export class LibreOfficeEngine implements ConversionEngine {
  readonly id = 'libre-office'

  private executablePath: string | null = null
  private discoveryPromise: Promise<string | null> | null = null
  private readonly findExecutable: () => Promise<string | null>
  private readonly executeProcess: typeof runProcess
  private readonly removeWorkspace: (workspace: string) => Promise<void>

  constructor(
    private readonly logger: Logger,
    dependencies: LibreOfficeEngineDependencies = {}
  ) {
    this.findExecutable = dependencies.findExecutable ?? findLibreOfficeExecutable
    this.executeProcess = dependencies.executeProcess ?? runProcess
    this.removeWorkspace =
      dependencies.removeWorkspace ??
      ((workspace) =>
        rm(workspace, {
          recursive: true,
          force: true,
          maxRetries: 3,
          retryDelay: 100
        }))
  }

  private discoverExecutable(): Promise<string | null> {
    if (this.executablePath !== null) {
      return Promise.resolve(this.executablePath)
    }

    if (!this.discoveryPromise) {
      this.discoveryPromise = this.findExecutable()
        .then((executable) => {
          this.executablePath = executable
          return executable
        })
        .finally(() => {
          this.discoveryPromise = null
        })
    }

    return this.discoveryPromise
  }

  private async getExecutablePath(): Promise<string> {
    const executable = await this.discoverExecutable()
    if (!executable) {
      throw new Error(
        'LibreOffice executable not found. Please ensure LibreOffice is installed and accessible in your system PATH.'
      )
    }
    return executable
  }

  private buildArguments(request: ConversionRequest, workspace: string): string[] {
    const profilePath = path.join(workspace, 'profile')
    return [
      `-env:UserInstallation=${pathToFileURL(profilePath).href}`,
      '--headless',
      '--convert-to',
      request.targetFormat,
      '--outdir',
      workspace,
      path.resolve(request.inputPath)
    ]
  }

  async isAvailable(): Promise<boolean> {
    return (await this.discoverExecutable()) !== null
  }

  supports(source: string, target: SupportedFormat): boolean {
    if (!Object.hasOwn(conversionTargets, source)) {
      return false
    }
    const targets = conversionTargets[source as keyof typeof conversionTargets]
    return (targets as readonly SupportedFormat[]).includes(target)
  }

  async convert(request: ConversionRequest, options?: ConvertOptions): Promise<ConversionResult> {
    if (options?.signal?.aborted) {
      throw new ProcessAbortedError()
    }

    const outputPath = await validateConversionRequest(request, (source, target) =>
      this.supports(source, target)
    )
    this.logger.info('conversion.started', { engine: this.id, targetFormat: request.targetFormat })

    const executable = await this.getExecutablePath()
    if (options?.signal?.aborted) {
      throw new ProcessAbortedError()
    }
    const workspace = await mkdtemp(path.join(path.resolve(request.outputDirectory), '.converter-'))

    try {
      const tempOutputPath = path.join(workspace, path.basename(outputPath))
      const args = this.buildArguments(request, workspace)

      let processResult: ProcessResult
      try {
        processResult = await this.executeProcess(executable, args, {
          timeoutMs: 120_000,
          signal: options?.signal
        })
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          this.executablePath = null
        }
        throw err
      }
      this.logger.debug('conversion.process.completed', { engine: this.id })

      if (options?.signal?.aborted) {
        throw new ProcessAbortedError()
      }

      try {
        await publishOutput(tempOutputPath, outputPath)
      } catch (err) {
        const diagnostic = formatProcessOutput(processResult)
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          const message = diagnostic
            ? `LibreOffice exited without producing an output file: ${diagnostic}`
            : 'LibreOffice exited without producing an output file.'
          throw new Error(message, { cause: err })
        }
        if (
          diagnostic &&
          err instanceof Error &&
          err.message === 'Conversion produced an invalid output file.'
        ) {
          throw new Error(`Conversion produced an invalid output file: ${diagnostic}`, {
            cause: err
          })
        }
        throw err
      }
      this.logger.info('conversion.completed', { engine: this.id, outputPath })

      return {
        inputPath: request.inputPath,
        outputPath,
        engine: this.id
      }
    } finally {
      try {
        await this.removeWorkspace(workspace)
      } catch (cleanupError) {
        this.logger.warn('conversion.cleanup_failed', {
          engine: this.id,
          workspace,
          error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
        })
      }
    }
  }
}
