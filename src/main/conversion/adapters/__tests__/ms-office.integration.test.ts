import path from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { afterEach, before, beforeEach, describe, it } from 'node:test'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'

import { MsOfficeEngine } from '../ms-office'
import type { Logger } from '../../../../shared/logger'

const fixtures = [
  { label: 'DOCX', ext: 'docx', filename: 'sample.docx' },
  { label: 'XLSX', ext: 'xlsx', filename: 'sample.xlsx' },
  { label: 'PPTX', ext: 'pptx', filename: 'sample.pptx' }
] as const

const fixturePath = (filename: string): string =>
  fileURLToPath(new URL(`./fixtures/${filename}`, import.meta.url))

const events: string[] = []

const testLogger: Logger = {
  debug: (event) => events.push(event),
  info: (event) => events.push(event),
  warn: (event) => events.push(event),
  error: (event) => events.push(event)
}

describe('MsOfficeEngine integration', () => {
  const engine = new MsOfficeEngine(testLogger)

  let root: string
  let inputPath: string
  let outputDirectory: string
  let available = false

  before(async () => {
    available = await engine.isAvailable()
    if (!available && process.env.REQUIRE_MS_OFFICE === '1') {
      throw new Error('Microsoft Office is required (REQUIRE_MS_OFFICE=1) but was not found')
    }
  })

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'mso-integration-'))
    outputDirectory = path.join(root, 'output')
    await mkdir(outputDirectory)
    inputPath = path.join(root, 'sample.docx')
    await copyFile(fixturePath('sample.docx'), inputPath)
    events.length = 0
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  for (const fixture of fixtures) {
    it(`converts a ${fixture.label} into a nonempty PDF with correct result metadata`, async (t) => {
      if (!available || !engine.supports(fixture.ext, 'pdf')) {
        if (process.env.REQUIRE_MS_OFFICE === '1') {
          assert.fail(
            `Microsoft Office support for ${fixture.label} is required (REQUIRE_MS_OFFICE=1)`
          )
        }
        return t.skip(`Microsoft Office ${fixture.label} support is not installed or available`)
      }

      const sourcePath = path.join(root, fixture.filename)
      if (fixture.filename !== 'sample.docx') {
        await copyFile(fixturePath(fixture.filename), sourcePath)
      }

      const result = await engine.convert({
        inputPath: sourcePath,
        outputDirectory,
        targetFormat: 'pdf'
      })
      assert.ok(events.includes('conversion.started'))
      assert.ok(events.includes('conversion.completed'))

      const expectedOutputPath = path.resolve(outputDirectory, 'sample.pdf')

      assert.deepEqual(result, {
        inputPath: sourcePath,
        outputPath: expectedOutputPath,
        engine: 'ms-office'
      })

      const bytes = await readFile(expectedOutputPath)
      assert.ok(bytes.length > 100)
      assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-')
      assert.deepEqual(await readdir(outputDirectory), ['sample.pdf'])
    })
  }

  it('refuses to overwrite an existing destination', async () => {
    const destination = path.join(outputDirectory, 'sample.pdf')
    const original = Buffer.from('preserve-existing-output')

    await writeFile(destination, original)
    await assert.rejects(
      engine.convert({ inputPath, outputDirectory, targetFormat: 'pdf' }),
      /already exists/
    )
    assert.deepEqual(await readFile(destination), original)
    assert.deepEqual(await readdir(outputDirectory), ['sample.pdf'])
  })

  it('rejects unsupported input without producing an output', async () => {
    const txtPath = path.join(root, 'notes.txt')

    await writeFile(txtPath, 'not supported')
    await assert.rejects(
      engine.convert({ inputPath: txtPath, outputDirectory, targetFormat: 'pdf' }),
      /not supported/
    )
    assert.deepEqual(await readdir(outputDirectory), [])
  })
})
