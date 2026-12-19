import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'

import { LibreOfficeEngine } from '../libre-office'
import type { Logger } from '../../../../shared/logger'

function makeLogger(): Logger {
  return {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  }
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
    const engine = new LibreOfficeEngine(makeLogger(), {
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
    const engine = new LibreOfficeEngine(makeLogger(), {
      findExecutable: async () => results[findCalls++] ?? null
    })

    assert.equal(await engine.isAvailable(), false)
    assert.equal(await engine.isAvailable(), true)
    assert.equal(findCalls, 2)
  })

  test('shares a single in-flight discovery call for concurrent isAvailable calls', async () => {
    let findCalls = 0
    let resolveDiscovery!: (value: string | null) => void
    const engine = new LibreOfficeEngine(makeLogger(), {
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
    const engine = new LibreOfficeEngine(makeLogger(), {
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
    const engine = new LibreOfficeEngine(makeLogger(), {
      findExecutable: async () => {
        findCalls++
        return findCalls === 1 ? '/old/soffice' : '/new/soffice'
      },
      executeProcess: async () => {
        throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' })
      }
    })

    assert.equal(await engine.isAvailable(), true)
    await assert.rejects(
      engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      { code: 'ENOENT' }
    )
    assert.equal(await engine.isAvailable(), true)
    assert.equal(findCalls, 2)
  })
})
