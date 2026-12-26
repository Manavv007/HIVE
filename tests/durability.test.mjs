import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Queue } from '../server/queue.mjs'

test('1000 submissions across restarts, expiry, malformed votes and acknowledgement loss', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hive-'))
  let clock = 1000,
    q
  function restart() {
    q?.db.close()
    q = new Queue(join(dir, 'test.sqlite'), () => clock)
  }
  const claim = () => {
    const id = q.session({ mode: 'review', seconds: 60, mb: 5 }).id
    return [id, q.lease(id)]
  }
  restart()
  const receipts = []
  try {
    for (let i = 0; i < 40; i++) {
      const [expired, old] = claim()
      clock += 61000
      assert.throws(() => q.submit(expired, { ...old, value: 'change' }), /expired/)
      const [id, task] = claim()
      assert.throws(() => q.submit(id, { ...task, value: 'invalid' }), /Invalid/)
      const body = { ...task, value: 'unsure' }
      const ack = q.submit(id, body)
      receipts.push(ack)
      restart()
      for (let j = 0; j < 22; j++) assert.deepEqual(q.submit(id, body), ack)
      q.stop(id)
    }
    restart()
    assert.equal(q.audit().receipts.length, 40)
    assert.equal(new Set(receipts.map((r) => r.tile)).size, 40)
    for (const r of receipts) assert.equal(q.receipt(r.id).tile, r.tile)
  } finally {
    q.db.close()
    rmSync(dir, { recursive: true })
  }
})
