import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { EngineStatus } from '../../../../shared/conversion'
import { requestAppMetadata } from '../useAppMetadata'

describe('requestAppMetadata', () => {
  test('keeps engine statuses when version retrieval fails', async () => {
    const engineStatuses: EngineStatus[] = [{ id: 'libre-office', available: true }]
    const updates: Array<Partial<{ engineStatuses: EngineStatus[]; appVersion: string }>> = []
    const cancel = requestAppMetadata(
      {
        getEngineStatuses: async () => engineStatuses,
        getAppVersion: async () => {
          throw new Error('version unavailable')
        }
      },
      (update) => updates.push(update)
    )

    await Promise.resolve()
    cancel()

    assert.deepEqual(updates, [{ engineStatuses }])
  })

  test('keeps the version when engine discovery fails', async () => {
    const updates: Array<Partial<{ engineStatuses: EngineStatus[]; appVersion: string }>> = []
    const cancel = requestAppMetadata(
      {
        getEngineStatuses: async () => {
          throw new Error('engine discovery unavailable')
        },
        getAppVersion: async () => '1.2.3'
      },
      (update) => updates.push(update)
    )

    await Promise.resolve()
    cancel()

    assert.deepEqual(updates, [{ appVersion: '1.2.3' }])
  })

  test('ignores metadata responses after cleanup', async () => {
    let resolveStatuses!: (statuses: EngineStatus[]) => void
    let resolveVersion!: (version: string) => void
    const updates: Array<Partial<{ engineStatuses: EngineStatus[]; appVersion: string }>> = []
    const cancel = requestAppMetadata(
      {
        getEngineStatuses: () =>
          new Promise((resolve) => {
            resolveStatuses = resolve
          }),
        getAppVersion: () =>
          new Promise((resolve) => {
            resolveVersion = resolve
          })
      },
      (update) => updates.push(update)
    )

    cancel()
    resolveStatuses([])
    resolveVersion('1.2.3')
    await Promise.resolve()

    assert.deepEqual(updates, [])
  })
})
