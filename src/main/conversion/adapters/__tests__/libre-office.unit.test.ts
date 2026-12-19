import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'

import { LibreOfficeEngine } from '../libre-office'
import type { LogContext, Logger } from '../../../../shared/logger'

type LoggedEvent = {
  level: 'debug' | 'info' | 'warn' | 'error'
  event: string
  context?: LogContext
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

function getOutDir(args: string[]): string {
  const index = args.indexOf('--outdir')
  assert.ok(index !== -1 && index + 1 < args.length, 'Expected --outdir argument')
  return args[index + 1]
}

describe('LibreOfficeEngine executable caching', () => {
  let root: string
  let inputPath: string
  let outputDirectory: string

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'lo-unit-'))
    inputPath = path.join(root, 'sample.docx')
    outputDirectory = root
    await writeFile(inputPath, 'dummy docx content')
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  test('caches the discovered executable path across repeated isAvailable calls', async () => {
    let findCalls = 0
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: async () => {
        findCalls++
        return '/usr/bin/soffice'
      }
    })

    assert.equal(await engine.isAvailable(), true)
    assert.equal(await engine.isAvailable(), true)
    assert.equal(findCalls, 1)
  })

  test('retries discovery when a previous check returned null', async () => {
    let findCalls = 0
    const results: Array<string | null> = [null, '/usr/bin/soffice']
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: async () => results[findCalls++] ?? null
    })

    assert.equal(await engine.isAvailable(), false)
    assert.equal(await engine.isAvailable(), true)
    assert.equal(findCalls, 2)
  })

  test('shares a single in-flight discovery call for concurrent isAvailable calls', async () => {
    let findCalls = 0
    let resolveDiscovery!: (value: string | null) => void
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: () => {
        findCalls++
        return new Promise((resolve) => {
          resolveDiscovery = resolve
        })
      }
    })

    const pending = Promise.all([engine.isAvailable(), engine.isAvailable()])
    resolveDiscovery('/usr/bin/soffice')

    assert.deepEqual(await pending, [true, true])
    assert.equal(findCalls, 1)
  })

  test('reuses the executable cached by isAvailable when converting', async () => {
    let findCalls = 0
    let execCalls = 0
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: async () => {
        findCalls++
        return '/usr/bin/soffice'
      },
      executeProcess: async (executable, args) => {
        execCalls++
        assert.equal(executable, '/usr/bin/soffice')
        const outDir = getOutDir(args)
        await writeFile(path.join(outDir, 'sample.pdf'), '%PDF-stub')
        return { exitCode: 0, stdout: '', stderr: '' }
      }
    })

    assert.equal(await engine.isAvailable(), true)

    const result = await engine.convert({
      inputPath,
      outputDirectory,
      targetFormat: 'pdf'
    })

    assert.equal(findCalls, 1)
    assert.equal(execCalls, 1)
    assert.deepEqual(result, {
      inputPath,
      outputPath: path.join(outputDirectory, 'sample.pdf'),
      engine: 'libre-office'
    })
  })

  test('invalidates the cached executable when executeProcess fails with ENOENT', async () => {
    let findCalls = 0
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: async () => {
        findCalls++
        return findCalls === 1 ? '/old/soffice' : '/new/soffice'
      },
      executeProcess: async () => {
        throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' })
      }
    })

    assert.equal(await engine.isAvailable(), true)
    await assert.rejects(engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }), {
      code: 'ENOENT'
    })
    assert.equal(await engine.isAvailable(), true)
    assert.equal(findCalls, 2)
  })
})

describe('LibreOfficeEngine conversion diagnostics and cleanup', () => {
  let root: string
  let inputPath: string
  let outputDirectory: string

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'lo-diag-'))
    inputPath = path.join(root, 'sample.docx')
    outputDirectory = root
    await writeFile(inputPath, 'dummy docx content')
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  test('includes stderr when LibreOffice exits 0 without producing an output file', async () => {
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: async () => '/usr/bin/soffice',
      executeProcess: async () => ({
        exitCode: 0,
        stdout: '',
        stderr: 'Error: source file could not be loaded\n'
      })
    })

    await assert.rejects(
      engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      (err: unknown) => {
        assert.ok(err instanceof Error)
        assert.match(
          err.message,
          /LibreOffice exited without producing an output file: Error: source file could not be loaded/
        )
        assert.equal((err.cause as NodeJS.ErrnoException)?.code, 'ENOENT')
        return true
      }
    )
  })

  test('reports missing output cleanly when exit-0 stdout and stderr are empty', async () => {
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: async () => '/usr/bin/soffice',
      executeProcess: async () => ({
        exitCode: 0,
        stdout: '',
        stderr: ''
      })
    })

    await assert.rejects(
      engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      (err: unknown) => {
        assert.ok(err instanceof Error)
        assert.match(err.message, /LibreOffice exited without producing an output file\.$/)
        assert.equal((err.cause as NodeJS.ErrnoException)?.code, 'ENOENT')
        return true
      }
    )
  })

  test('includes stderr when LibreOffice exits 0 with an empty output file', async () => {
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: async () => '/usr/bin/soffice',
      executeProcess: async (_executable, args) => {
        await writeFile(path.join(getOutDir(args), 'sample.pdf'), '')
        return {
          exitCode: 0,
          stdout: '',
          stderr: 'Filter failed'
        }
      }
    })

    await assert.rejects(
      engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      /Conversion produced an invalid output file: Filter failed/
    )
  })

  test('truncates long diagnostic output from silent failures', async () => {
    const engine = new LibreOfficeEngine(makeLogger().logger, {
      findExecutable: async () => '/usr/bin/soffice',
      executeProcess: async () => ({
        exitCode: 0,
        stdout: '',
        stderr: 'x'.repeat(1000)
      })
    })

    await assert.rejects(
      engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      (err: unknown) => {
        assert.ok(err instanceof Error)
        assert.ok(err.message.endsWith('...'))
        assert.ok(err.message.length < 600)
        return true
      }
    )
  })

  test('does not let cleanup failure mask a conversion error', async () => {
    const { logger, events } = makeLogger()
    const engine = new LibreOfficeEngine(logger, {
      findExecutable: async () => '/usr/bin/soffice',
      executeProcess: async () => {
        throw new Error('Process timed out')
      },
      removeWorkspace: async () => {
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' })
      }
    })

    await assert.rejects(
      engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      /Process timed out/
    )
    assert.ok(
      events.some(
        ({ level, event, context }) =>
          level === 'warn' && event === 'conversion.cleanup_failed' && context?.error === 'EBUSY'
      )
    )
  })

  test('does not fail a succeeded conversion when cleanup throws', async () => {
    const { logger, events } = makeLogger()
    const engine = new LibreOfficeEngine(logger, {
      findExecutable: async () => '/usr/bin/soffice',
      executeProcess: async (_executable, args) => {
        await writeFile(path.join(getOutDir(args), 'sample.pdf'), '%PDF-stub')
        return { exitCode: 0, stdout: '', stderr: '' }
      },
      removeWorkspace: async () => {
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' })
      }
    })

    const result = await engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' })

    assert.deepEqual(result, {
      inputPath,
      outputPath: path.join(outputDirectory, 'sample.pdf'),
      engine: 'libre-office'
    })
    assert.ok(
      events.some(
        ({ level, event, context }) =>
          level === 'warn' && event === 'conversion.cleanup_failed' && context?.error === 'EBUSY'
      )
    )
  })
})
