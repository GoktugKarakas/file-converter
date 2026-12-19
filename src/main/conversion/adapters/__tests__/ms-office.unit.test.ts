import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'

import { MsOfficeEngine } from '../ms-office'
import type { MsOfficeAvailability } from '../../utils/ms-officeDiscovery'
import type { LogContext, Logger } from '../../../../shared/logger'

type LoggedEvent = {
  level: 'debug' | 'info' | 'warn' | 'error'
  event: string
  context?: LogContext
}

const ALL_APPS_AVAILABLE: MsOfficeAvailability = {
  powershellPath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  apps: { word: true, excel: true, powerpoint: true }
}

function makeLogger(): { logger: Logger; events: LoggedEvent[] } {
  const events: LoggedEvent[] = []
  const logger: Logger = {
    debug: (event, context) => events.push({ level: 'debug', event, context }),
    info: (event, context) => events.push({ level: 'info', event, context }),
    warn: (event, context) => events.push({ level: 'warn', event, context }),
    error: (event, context) => events.push({ level: 'error', event, context })
  }
  return { logger, events }
}

function getArgValue(args: string[], flag: string): string {
  const index = args.indexOf(flag)
  assert.ok(index !== -1 && index + 1 < args.length, `Expected ${flag} argument`)
  return args[index + 1]
}

describe('MsOfficeEngine availability caching and supports', () => {
  let root: string
  let inputPath: string
  let outputDirectory: string

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'mso-unit-'))
    inputPath = path.join(root, 'sample.docx')
    outputDirectory = root
    await writeFile(inputPath, 'dummy docx content')
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  test('caches availability across repeated isAvailable calls', async () => {
    let findCalls = 0
    const engine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: async () => {
        findCalls++
        return ALL_APPS_AVAILABLE
      }
    })

    assert.equal(await engine.isAvailable(), true)
    assert.equal(await engine.isAvailable(), true)
    assert.equal(findCalls, 1)
  })

  test('retries discovery when a previous check returned null', async () => {
    let findCalls = 0
    const results: Array<MsOfficeAvailability | null> = [null, ALL_APPS_AVAILABLE]
    const engine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: async () => results[findCalls++] ?? null
    })

    assert.equal(await engine.isAvailable(), false)
    assert.equal(await engine.isAvailable(), true)
    assert.equal(findCalls, 2)
  })

  test('shares a single in-flight discovery call for concurrent isAvailable calls', async () => {
    let findCalls = 0
    let resolveDiscovery!: (value: MsOfficeAvailability | null) => void
    const engine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: () => {
        findCalls++
        return new Promise((resolve) => {
          resolveDiscovery = resolve
        })
      }
    })

    const pending = Promise.all([engine.isAvailable(), engine.isAvailable()])
    resolveDiscovery(ALL_APPS_AVAILABLE)

    assert.deepEqual(await pending, [true, true])
    assert.equal(findCalls, 1)
  })

  test('reuses cached availability when converting and invalidates on ENOENT', async () => {
    let findCalls = 0
    const engine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: async () => {
        findCalls++
        return ALL_APPS_AVAILABLE
      },
      executeProcess: async () => {
        throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' })
      }
    })

    assert.equal(await engine.isAvailable(), true)
    await assert.rejects(engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }), {
      code: 'ENOENT'
    })
    assert.equal(findCalls, 1)
    assert.equal(await engine.isAvailable(), true)
    assert.equal(findCalls, 2)
  })

  test('checks format compatibility and respects per-app availability after discovery', async () => {
    const wordOnly: MsOfficeAvailability = {
      powershellPath: 'powershell.exe',
      apps: { word: true, excel: false, powerpoint: false }
    }
    const engine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: async () => wordOnly
    })

    assert.equal(engine.supports('docx', 'pdf'), true)
    assert.equal(engine.supports('xlsx', 'pdf'), true)
    assert.equal(engine.supports('pptx', 'pdf'), true)
    assert.equal(engine.supports('txt', 'pdf'), false)
    assert.equal(engine.supports('docx', 'xlsx'), false)

    assert.equal(await engine.isAvailable(), true)
    assert.equal(engine.supports('docx', 'pdf'), true)
    assert.equal(engine.supports('xlsx', 'pdf'), false)
    assert.equal(engine.supports('pptx', 'pdf'), false)
  })
})

describe('MsOfficeEngine conversion, diagnostics, and cleanup', () => {
  let root: string
  let outputDirectory: string

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'mso-conv-'))
    outputDirectory = root
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  test('writes parameterized scripts for docx, xlsx, and pptx without interpolating paths', async () => {
    const cases: Array<{ filename: string; expectedCom: string }> = [
      { filename: "q1's $report.docx", expectedCom: 'Word.Application' },
      { filename: 'budget.xlsx', expectedCom: 'Excel.Application' },
      { filename: 'slides.pptx', expectedCom: 'PowerPoint.Application' }
    ]

    for (const testCase of cases) {
      const inputPath = path.join(root, testCase.filename)
      await writeFile(inputPath, 'dummy content')

      let capturedScript = ''
      let capturedInputArg = ''
      let capturedOutputArg = ''

      const engine = new MsOfficeEngine(makeLogger().logger, {
        findAvailability: async () => ALL_APPS_AVAILABLE,
        executeProcess: async (executable, args) => {
          assert.equal(executable, ALL_APPS_AVAILABLE.powershellPath)
          const scriptPath = getArgValue(args, '-File')
          capturedInputArg = getArgValue(args, '-InputPath')
          capturedOutputArg = getArgValue(args, '-OutputPath')
          capturedScript = await readFile(scriptPath, 'utf8')
          await writeFile(capturedOutputArg, '%PDF-stub')
          return { exitCode: 0, stdout: '', stderr: '' }
        }
      })

      const result = await engine.convert({
        inputPath,
        outputDirectory,
        targetFormat: 'pdf'
      })

      assert.ok(capturedScript.includes(testCase.expectedCom))
      assert.equal(capturedScript.includes(testCase.filename), false)
      assert.equal(capturedInputArg, path.resolve(inputPath))
      assert.equal(result.engine, 'ms-office')
      assert.equal(
        result.outputPath,
        path.resolve(outputDirectory, `${path.parse(inputPath).name}.pdf`)
      )
    }
  })

  test('fails clearly when MS Office or the required app is unavailable', async () => {
    const inputPath = path.join(root, 'sample.docx')
    await writeFile(inputPath, 'dummy content')

    const unavailableEngine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: async () => null
    })
    await assert.rejects(
      unavailableEngine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      /Microsoft Office is not available/
    )

    const excelPath = path.join(root, 'sheet.xlsx')
    await writeFile(excelPath, 'dummy content')
    const wordOnlyEngine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: async () => ({
        powershellPath: 'powershell.exe',
        apps: { word: true, excel: false, powerpoint: false }
      })
    })
    await assert.rejects(
      wordOnlyEngine.convert({ inputPath: excelPath, outputDirectory, targetFormat: 'pdf' }),
      /Microsoft Excel is not available/
    )
  })

  test('surfaces stderr on silent exit-0 missing or empty output files', async () => {
    const inputPath = path.join(root, 'sample.docx')
    await writeFile(inputPath, 'dummy content')

    const missingOutputEngine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: async () => ALL_APPS_AVAILABLE,
      executeProcess: async () => ({
        exitCode: 0,
        stdout: '',
        stderr: 'COM export failed silently\n'
      })
    })
    await assert.rejects(
      missingOutputEngine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      /Microsoft Office exited without producing an output file: COM export failed silently/
    )

    const emptyOutputEngine = new MsOfficeEngine(makeLogger().logger, {
      findAvailability: async () => ALL_APPS_AVAILABLE,
      executeProcess: async (_executable, args) => {
        await writeFile(getArgValue(args, '-OutputPath'), '')
        return { exitCode: 0, stdout: '', stderr: 'Blank export' }
      }
    })
    await assert.rejects(
      emptyOutputEngine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      /Conversion produced an invalid output file: Blank export/
    )
  })

  test('isolates cleanup errors after failed and succeeded conversions', async () => {
    const inputPath = path.join(root, 'sample.docx')
    await writeFile(inputPath, 'dummy content')

    const failedLog = makeLogger()
    const failingEngine = new MsOfficeEngine(failedLog.logger, {
      findAvailability: async () => ALL_APPS_AVAILABLE,
      executeProcess: async () => {
        throw new Error('Process timed out')
      },
      removeWorkspace: async () => {
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' })
      }
    })

    await assert.rejects(
      failingEngine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      /Process timed out/
    )
    assert.ok(
      failedLog.events.some(
        ({ level, event, context }) =>
          level === 'warn' && event === 'conversion.cleanup_failed' && context?.error === 'EBUSY'
      )
    )

    const succeededLog = makeLogger()
    const succeedingEngine = new MsOfficeEngine(succeededLog.logger, {
      findAvailability: async () => ALL_APPS_AVAILABLE,
      executeProcess: async (_executable, args) => {
        await writeFile(getArgValue(args, '-OutputPath'), '%PDF-stub')
        return { exitCode: 0, stdout: '', stderr: '' }
      },
      removeWorkspace: async () => {
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' })
      }
    })

    const result = await succeedingEngine.convert({
      inputPath,
      outputDirectory,
      targetFormat: 'pdf'
    })
    assert.equal(result.engine, 'ms-office')
    assert.ok(
      succeededLog.events.some(
        ({ level, event, context }) =>
          level === 'warn' && event === 'conversion.cleanup_failed' && context?.error === 'EBUSY'
      )
    )
  })
})
