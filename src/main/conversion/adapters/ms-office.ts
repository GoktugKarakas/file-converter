import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { ConversionEngine, ConvertOptions } from '../types'
import {
  findMsOfficeAvailability,
  type MsOfficeApp,
  type MsOfficeAvailability
} from '../utils/ms-officeDiscovery'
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

const conversionTargets = {
  docx: ['pdf'],
  pptx: ['pdf'],
  xlsx: ['pdf']
} as const satisfies Partial<Record<SupportedFormat, readonly SupportedFormat[]>>

const sourceFormatToApp: Record<keyof typeof conversionTargets, MsOfficeApp> = {
  docx: 'word',
  xlsx: 'excel',
  pptx: 'powerpoint'
}

const appDisplayNames: Record<MsOfficeApp, string> = {
  word: 'Microsoft Word',
  excel: 'Microsoft Excel',
  powerpoint: 'Microsoft PowerPoint'
}

export interface MsOfficeEngineDependencies {
  findAvailability?: () => Promise<MsOfficeAvailability | null>
  executeProcess?: typeof runProcess
  removeWorkspace?: (workspace: string) => Promise<void>
}

function buildConversionScript(app: MsOfficeApp): string {
  const header = [
    'param(',
    '  [Parameter(Mandatory = $true)][string]$InputPath,',
    '  [Parameter(Mandatory = $true)][string]$OutputPath',
    ')',
    "$ErrorActionPreference = 'Stop'",
    '$failed = $false',
    '$app = $null',
    '$document = $null'
  ]

  let body: string[]
  let cleanup: string[]

  switch (app) {
    case 'word':
      body = [
        '$app = New-Object -ComObject Word.Application',
        '$app.Visible = $false',
        '$app.DisplayAlerts = 0',
        '$app.ScreenUpdating = $false',
        "$document = $app.Documents.Open($InputPath, $false, $true, $false, '', '', $false, '', '', 0, [Type]::Missing, $false, $false, [Type]::Missing, $true)",
        '$document.ExportAsFixedFormat($OutputPath, 17)'
      ]
      cleanup = [
        'if ($null -ne $document) {',
        '  try { $document.Close(0) } catch {}',
        '  try { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($document) } catch {}',
        '}',
        'if ($null -ne $app) {',
        '  try { $app.Quit(0) } catch {}',
        '  try { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($app) } catch {}',
        '}'
      ]
      break

    case 'excel':
      body = [
        '$app = New-Object -ComObject Excel.Application',
        '$app.Visible = $false',
        '$app.DisplayAlerts = $false',
        '$app.ScreenUpdating = $false',
        '$app.EnableEvents = $false',
        '$app.AskToUpdateLinks = $false',
        "$document = $app.Workbooks.Open($InputPath, 0, $true, [Type]::Missing, '', '', $true)",
        '$document.ExportAsFixedFormat(0, $OutputPath)'
      ]
      cleanup = [
        'if ($null -ne $document) {',
        '  try { $document.Close($false) } catch {}',
        '  try { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($document) } catch {}',
        '}',
        'if ($null -ne $app) {',
        '  try { $app.Quit() } catch {}',
        '  try { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($app) } catch {}',
        '}'
      ]
      break

    case 'powerpoint':
      body = [
        '$app = New-Object -ComObject PowerPoint.Application',
        '$app.DisplayAlerts = 1',
        '$document = $app.Presentations.Open($InputPath, -1, 0, 0)',
        '$document.SaveAs($OutputPath, 32)'
      ]
      cleanup = [
        'if ($null -ne $document) {',
        '  try { $document.Close() } catch {}',
        '  try { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($document) } catch {}',
        '}',
        'if ($null -ne $app) {',
        '  try { if ($app.Presentations.Count -eq 0) { $app.Quit() } } catch {}',
        '  try { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($app) } catch {}',
        '}'
      ]
      break
  }

  return [
    ...header,
    'try {',
    ...body.map((line) => `  ${line}`),
    '} catch {',
    '  $failed = $true',
    '  [Console]::Error.WriteLine($_.Exception.Message)',
    '} finally {',
    ...cleanup.map((line) => `  ${line}`),
    '  [GC]::Collect()',
    '  [GC]::WaitForPendingFinalizers()',
    '}',
    'if ($failed) {',
    '  exit 1',
    '}'
  ].join('\n')
}

export class MsOfficeEngine implements ConversionEngine {
  readonly id = 'ms-office'

  private availability: MsOfficeAvailability | null = null
  private discoveryPromise: Promise<MsOfficeAvailability | null> | null = null
  private readonly findAvailability: () => Promise<MsOfficeAvailability | null>
  private readonly executeProcess: typeof runProcess
  private readonly removeWorkspace: (workspace: string) => Promise<void>

  constructor(
    private readonly logger: Logger,
    dependencies: MsOfficeEngineDependencies = {}
  ) {
    this.findAvailability = dependencies.findAvailability ?? findMsOfficeAvailability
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

  private discoverAvailability(): Promise<MsOfficeAvailability | null> {
    if (this.availability !== null) {
      return Promise.resolve(this.availability)
    }

    if (!this.discoveryPromise) {
      this.discoveryPromise = this.findAvailability()
        .then((availability) => {
          this.availability = availability
          return availability
        })
        .finally(() => {
          this.discoveryPromise = null
        })
    }

    return this.discoveryPromise
  }

  private async getAvailability(): Promise<MsOfficeAvailability> {
    const availability = await this.discoverAvailability()
    if (!availability) {
      throw new Error(
        'Microsoft Office is not available. Ensure Microsoft Office is installed on Windows.'
      )
    }
    return availability
  }

  async isAvailable(): Promise<boolean> {
    return (await this.discoverAvailability()) !== null
  }

  supports(source: string, target: SupportedFormat): boolean {
    if (!Object.hasOwn(conversionTargets, source)) {
      return false
    }

    const key = source as keyof typeof conversionTargets
    const targets = conversionTargets[key]
    if (!(targets as readonly SupportedFormat[]).includes(target)) {
      return false
    }

    if (this.availability !== null) {
      return this.availability.apps[sourceFormatToApp[key]]
    }

    return true
  }

  async convert(request: ConversionRequest, options?: ConvertOptions): Promise<ConversionResult> {
    if (options?.signal?.aborted) {
      throw new ProcessAbortedError()
    }

    const outputPath = await validateConversionRequest(request, (source, target) =>
      this.supports(source, target)
    )
    this.logger.info('conversion.started', { engine: this.id, targetFormat: request.targetFormat })

    const availability = await this.getAvailability()
    if (options?.signal?.aborted) {
      throw new ProcessAbortedError()
    }
    const sourceFormat = path
      .extname(request.inputPath)
      .slice(1)
      .toLowerCase() as keyof typeof sourceFormatToApp
    const requiredApp = sourceFormatToApp[sourceFormat]
    if (!availability.apps[requiredApp]) {
      throw new Error(`${appDisplayNames[requiredApp]} is not available on this system.`)
    }

    const workspace = await mkdtemp(path.join(path.resolve(request.outputDirectory), '.converter-'))

    try {
      const scriptPath = path.join(workspace, 'convert.ps1')
      const tempOutputPath = path.join(workspace, path.basename(outputPath))
      await writeFile(scriptPath, buildConversionScript(requiredApp), 'utf8')

      const args = [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-InputPath',
        path.resolve(request.inputPath),
        '-OutputPath',
        tempOutputPath
      ]

      let processResult: ProcessResult
      try {
        processResult = await this.executeProcess(availability.powershellPath, args, {
          timeoutMs: 120_000,
          signal: options?.signal
        })
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          this.availability = null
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
            ? `Microsoft Office exited without producing an output file: ${diagnostic}`
            : 'Microsoft Office exited without producing an output file.'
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
