import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { findMsOfficeAvailability } from '../ms-officeDiscovery'
import type { ProcessOptions } from '../processRunner'

describe('findMsOfficeAvailability', () => {
  test('returns null immediately on non-Windows platforms without invoking executeProcess', async () => {
    let called = false
    for (const platform of ['linux', 'darwin'] as const) {
      const result = await findMsOfficeAvailability({
        platform,
        executeProcess: async () => {
          called = true
          return { exitCode: 0, stdout: '{"word":true,"excel":true,"powerpoint":true}', stderr: '' }
        }
      })

      assert.equal(result, null)
    }

    assert.equal(called, false)
  })

  test('parses valid availability JSON including partial Office installations', async () => {
    const result = await findMsOfficeAvailability({
      platform: 'win32',
      powershellCandidates: ['C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'],
      executeProcess: async () => ({
        exitCode: 0,
        stdout: '{"word":true,"excel":false,"powerpoint":false}\n',
        stderr: ''
      })
    })

    assert.deepEqual(result, {
      powershellPath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      apps: { word: true, excel: false, powerpoint: false }
    })
  })

  test('returns null without probing remaining candidates when all apps are unavailable', async () => {
    const probed: string[] = []
    const result = await findMsOfficeAvailability({
      platform: 'win32',
      powershellCandidates: ['first-ps.exe', 'second-ps.exe'],
      executeProcess: async (executable) => {
        probed.push(executable)
        return {
          exitCode: 0,
          stdout: '{"word":false,"excel":false,"powerpoint":false}',
          stderr: ''
        }
      }
    })

    assert.equal(result, null)
    assert.deepEqual(probed, ['first-ps.exe'])
  })

  test('falls back to the next PowerShell candidate on ENOENT or malformed JSON', async () => {
    const probed: string[] = []
    const result = await findMsOfficeAvailability({
      platform: 'win32',
      powershellCandidates: ['missing-ps.exe', 'bad-json-ps.exe', 'working-ps.exe'],
      executeProcess: async (executable) => {
        probed.push(executable)
        if (executable === 'missing-ps.exe') {
          throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' })
        }
        if (executable === 'bad-json-ps.exe') {
          return { exitCode: 0, stdout: 'not json', stderr: '' }
        }
        return {
          exitCode: 0,
          stdout: '{"word":true,"excel":true,"powerpoint":true}',
          stderr: ''
        }
      }
    })

    assert.deepEqual(probed, ['missing-ps.exe', 'bad-json-ps.exe', 'working-ps.exe'])
    assert.deepEqual(result, {
      powershellPath: 'working-ps.exe',
      apps: { word: true, excel: true, powerpoint: true }
    })
  })

  test('passes non-interactive flags and bounded process options to executeProcess', async () => {
    let capturedArgs: string[] = []
    let capturedOptions: ProcessOptions | undefined

    await findMsOfficeAvailability({
      platform: 'win32',
      powershellCandidates: ['powershell.exe'],
      executeProcess: async (_executable, args, options) => {
        capturedArgs = args
        capturedOptions = options
        return {
          exitCode: 0,
          stdout: '{"word":true,"excel":false,"powerpoint":true}',
          stderr: ''
        }
      }
    })

    assert.equal(capturedArgs[0], '-NoProfile')
    assert.equal(capturedArgs[1], '-NonInteractive')
    assert.equal(capturedArgs[2], '-Command')
    assert.ok(capturedArgs[3].length > 0)
    assert.ok(capturedOptions !== undefined)
    assert.equal(capturedOptions.timeoutMs, 5000)
    assert.equal(capturedOptions.killGraceMs, 1000)
    assert.equal(capturedOptions.maxOutputBytes, 64 * 1024)
  })
})
