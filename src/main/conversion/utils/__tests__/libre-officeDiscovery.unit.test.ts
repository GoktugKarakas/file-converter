import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { findLibreOfficeExecutable } from '../libre-officeDiscovery'
import type { ProcessOptions } from '../processRunner'

describe('findLibreOfficeExecutable', () => {
  test('returns the first succeeding candidate without probing remaining ones', async () => {
    const probed: string[] = []
    const result = await findLibreOfficeExecutable({
      candidates: ['/first/soffice', '/second/soffice', '/third/soffice'],
      executeProcess: async (executable) => {
        probed.push(executable)
        return { exitCode: 0, stdout: 'LibreOffice', stderr: '' }
      }
    })

    assert.equal(result, '/first/soffice')
    assert.deepEqual(probed, ['/first/soffice'])
  })

  test('skips candidates that fail and returns the next working candidate', async () => {
    const probed: string[] = []
    const errors = [
      Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }),
      new Error('Process failed (code=1, signal=null): '),
      new Error('Process timed out after 5000ms')
    ]
    const result = await findLibreOfficeExecutable({
      candidates: ['/missing', '/nonzero', '/hung', '/working'],
      executeProcess: async (executable) => {
        probed.push(executable)
        const error = errors.shift()
        if (error) {
          throw error
        }
        return { exitCode: 0, stdout: 'LibreOffice', stderr: '' }
      }
    })

    assert.equal(result, '/working')
    assert.deepEqual(probed, ['/missing', '/nonzero', '/hung', '/working'])
  })

  test('returns null when all candidates fail or no candidates are provided', async () => {
    const failedResult = await findLibreOfficeExecutable({
      candidates: ['/missing', '/broken'],
      executeProcess: async () => {
        throw new Error('Failed')
      }
    })
    assert.equal(failedResult, null)

    const emptyResult = await findLibreOfficeExecutable({
      candidates: [],
      executeProcess: async () => {
        throw new Error('Should not be called')
      }
    })
    assert.equal(emptyResult, null)
  })

  test('passes --version and bounded process options to executeProcess', async () => {
    let capturedArgs: string[] = []
    let capturedOptions: ProcessOptions | undefined

    await findLibreOfficeExecutable({
      candidates: ['/usr/bin/soffice'],
      executeProcess: async (_executable, args, options) => {
        capturedArgs = args
        capturedOptions = options
        return { exitCode: 0, stdout: '', stderr: '' }
      }
    })

    assert.deepEqual(capturedArgs, ['--version'])
    assert.ok(capturedOptions !== undefined)
    assert.equal(capturedOptions.timeoutMs, 5000)
    assert.equal(capturedOptions.killGraceMs, 1000)
    assert.equal(capturedOptions.maxOutputBytes, 64 * 1024)
  })

  test('delegates to real runProcess to skip missing executables and find a working one', async () => {
    const result = await findLibreOfficeExecutable({
      candidates: ['nonexistent-executable-123456789', process.execPath]
    })

    assert.equal(result, process.execPath)
  })
})
