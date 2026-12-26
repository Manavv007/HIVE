import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Queue } from '../server/queue.mjs'
import { Publisher, loadPack } from '../server/publisher.mjs'
import { snapshot } from '../scripts/backup.mjs'
test('restore both publisher databases and preserve their exported observations', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hive-drill-'))
  const db = join(dir, 'mission.sqlite'),
    field = join(dir, 'field.sqlite')
  const pack = loadPack()
  try {
    const q = new Queue(db),
      p = new Publisher(pack, field)
    const { id } = q.session({ mode: 'review', seconds: 60, mb: 5 })
    const ack = q.submit(id, { ...q.lease(id), value: 'change' })
    q.decide({ id: ack.id, verdict: 'confirmed' })
    q.stop(id)
    const { token } = p.submit({ action: 'start', release: pack.release, seconds: 60, mb: 5 })
    p.submit({ action: 'vote', release: pack.release, token, vote: 'visible' })
    const original = [q.export(), p.export()]
    for (const path of [db, field]) await snapshot(path, path + '.backup')
    q.db.close()
    p.db.close()
    for (const path of [db, field]) await snapshot(path + '.backup', path + '.restored')
    const restored = new Queue(db + '.restored'),
      other = new Publisher(pack, field + '.restored')
    assert.deepEqual([restored.export(), other.export()], original)
    restored.db.close()
    other.db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
