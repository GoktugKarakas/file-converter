import { afterEach, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { publishOutput } from '../outputPublishing'

describe('publishOutput', () => {
  let workspace: string
  let temporaryPath: string
  let finalPath: string

  beforeEach(async () => {
    workspace = await mkdtemp(path.join(tmpdir(), 'output-publishing-test-'))

    temporaryPath = path.join(workspace, 'temporary.pdf')
    finalPath = path.join(workspace, 'final.pdf')
  })

  afterEach(async () => {
    await rm(workspace, {
      recursive: true,
      force: true
    })
  })

  it('publishes a valid file successfully', async () => {
    await writeFile(temporaryPath, 'converted content')

    await publishOutput(temporaryPath, finalPath)

    assert.equal(await readFile(finalPath, 'utf8'), 'converted content')

    // Publishing must not remove the original temporary file.
    assert.equal(await readFile(temporaryPath, 'utf8'), 'converted content')
  })

  it('rejects an existing destination without overwriting it', async () => {
    await writeFile(temporaryPath, 'new content')
    await writeFile(finalPath, 'original content')

    await assert.rejects(publishOutput(temporaryPath, finalPath), /Output already exists/)

    assert.equal(await readFile(finalPath, 'utf8'), 'original content')
  })

  it('rejects a missing temporary file', async () => {
    await assert.rejects(publishOutput(temporaryPath, finalPath), { code: 'ENOENT' })
  })

  it('rejects an empty temporary file', async () => {
    await writeFile(temporaryPath, '')

    await assert.rejects(
      publishOutput(temporaryPath, finalPath),
      /Conversion produced an invalid output file\./
    )
  })

  it('allows only one concurrent publication to the same destination', async () => {
    const sourceA = path.join(workspace, 'source-a.pdf')
    const sourceB = path.join(workspace, 'source-b.pdf')

    await writeFile(sourceA, 'content A')
    await writeFile(sourceB, 'content B')

    const results = await Promise.allSettled([
      publishOutput(sourceA, finalPath),
      publishOutput(sourceB, finalPath)
    ])

    const successes = results.filter((result) => result.status === 'fulfilled')

    const failures = results.filter((result) => result.status === 'rejected')

    assert.equal(successes.length, 1)
    assert.equal(failures.length, 1)

    const finalContent = await readFile(finalPath, 'utf8')

    assert.ok(['content A', 'content B'].includes(finalContent))

    // The losing source must not modify the winning output.
    assert.equal(await readFile(sourceA, 'utf8'), 'content A')
    assert.equal(await readFile(sourceB, 'utf8'), 'content B')
  })

  it('falls back to exclusive copy when hard links are unsupported', async () => {
    for (const code of ['EXDEV', 'ENOTSUP']) {
      const target = path.join(workspace, `fallback-${code}.pdf`)
      await writeFile(temporaryPath, `content-${code}`)

      await publishOutput(temporaryPath, target, {
        linkFile: async () => {
          throw Object.assign(new Error(`link ${code}`), { code })
        }
      })

      assert.equal(await readFile(target, 'utf8'), `content-${code}`)
      assert.equal(await readFile(temporaryPath, 'utf8'), `content-${code}`)
    }
  })

  it('rejects an existing destination without overwriting during fallback copy', async () => {
    await writeFile(temporaryPath, 'new content')
    await writeFile(finalPath, 'original content')

    await assert.rejects(
      publishOutput(temporaryPath, finalPath, {
        linkFile: async () => {
          throw Object.assign(new Error('link ENOTSUP'), { code: 'ENOTSUP' })
        }
      }),
      /Output already exists/
    )

    assert.equal(await readFile(finalPath, 'utf8'), 'original content')
  })

  it('rethrows non-fallback link errors without invoking copyFileExclusive', async () => {
    await writeFile(temporaryPath, 'content')
    let copyCalled = false

    await assert.rejects(
      publishOutput(temporaryPath, finalPath, {
        linkFile: async () => {
          throw Object.assign(new Error('link EACCES'), { code: 'EACCES' })
        },
        copyFileExclusive: async () => {
          copyCalled = true
        }
      }),
      { code: 'EACCES' }
    )

    assert.equal(copyCalled, false)
  })
})
