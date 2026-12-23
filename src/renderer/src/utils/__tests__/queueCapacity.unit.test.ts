import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import type { FileMetadata } from '../../../../shared/conversion'
import { type BatchQueue, classifyQueueAddition, prepareBatch } from '../batchLifecycle'

function files(count: number, offset = 0): FileMetadata[] {
  return Array.from({ length: count }, (_, index) => {
    const name = `${offset + index}.docx`
    return { name, path: `C:/docs/${name}`, extension: 'docx', sizeBytes: 1 }
  })
}

function queueWith(count: number, completed = false): BatchQueue {
  return {
    items: files(count).map((file) => ({
      ...file,
      id: file.path,
      status: completed ? 'completed' : 'pending'
    })),
    removingIds: new Set(),
    hasRunBatch: completed
  }
}

describe('queue capacity', () => {
  for (const count of [99, 100, 101]) {
    test(`admits the first 100 or fewer of ${count} inspected files`, () => {
      const result = classifyQueueAddition(queueWith(0), files(count))
      assert.deepEqual(result.accepted, files(Math.min(count, 100)))
      assert.equal(result.overCapacity, Math.max(0, count - 100))
    })
  }

  test('overlapping inspections use the queue at completion, including prior additions', async () => {
    const queue = queueWith(0)
    async function append(inspection: Promise<FileMetadata[]>): Promise<number> {
      const incoming = await inspection
      const result = classifyQueueAddition(queue, incoming)
      for (const file of result.accepted) {
        queue.items.push({ ...file, id: file.path, status: 'pending' })
      }
      return result.overCapacity
    }

    const slow = append(Promise.resolve().then(() => files(60, 60)))
    const fast = append(Promise.resolve(files(60)))
    assert.deepEqual(await Promise.all([slow, fast]), [20, 0])
    assert.equal(await append(Promise.resolve(files(5, 120))), 5)
    assert.deepEqual(
      prepareBatch(queue, false).submitted.map((item) => item.path),
      files(100).map((file) => file.path)
    )
  })

  test('removal frees a slot immediately and only unique supported files use it', () => {
    const queue = queueWith(100)
    queue.removingIds.add(queue.items[0].id)
    const result = classifyQueueAddition(queue, [
      { ...files(1)[0], extension: 'txt', name: 'unsupported.txt' },
      ...files(1, 1),
      ...files(1),
      ...files(1),
      ...files(1, 100)
    ])
    assert.deepEqual(result, {
      accepted: files(1),
      duplicates: 2,
      unsupported: ['unsupported.txt'],
      overCapacity: 1
    })
  })

  test('a completed queue keeps results on invalid intake and allows full replacement', () => {
    const queue = queueWith(100, true)
    const invalid = classifyQueueAddition(queue, [{ ...files(1)[0], extension: 'txt' }])
    assert.deepEqual(invalid.accepted, [])
    assert.deepEqual(queue, queueWith(100, true))
    assert.deepEqual(classifyQueueAddition(queue, files(100)).accepted, files(100))
  })
})
