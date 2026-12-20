import test from 'node:test'
import assert from 'node:assert/strict'
import { Queue } from '../server/queue.mjs'
import ref from '../server/reference.json' with { type: 'json' }
const join = (q, mode = 'review') => q.session({ mode, seconds: 60, mb: mode === 'review' ? 5 : 50 }).id
test('sessions enforce their mode, budget and expiry', () => {
  let t = 0
  const q = new Queue(':memory:', () => t)
  assert.throws(() => q.session({ mode: 'compute', seconds: 60, mb: 5 }), /budget/)
  const a = join(q),
    b = join(q)
  const task = q.lease(a)
  assert.notEqual(q.lease(b).tile, task.tile)
  assert.equal(q.lease(a).id, task.id)
  assert.throws(() => q.submit(b, { ...task, value: 'same' }), /expired/)
  q.stop(a)
  assert.throws(() => q.submit(a, { ...task, value: 'same' }), /revoked/)
  t = 61000
  assert.equal(q.state().active.length, 0)
  assert.throws(() => q.lease(b), /expired/)
})
test('1000 duplicate requests give a single recorded result and conflicts fail', () => {
  const q = new Queue(),
    session = join(q),
    task = { ...q.lease(session), value: 'change' }
  const first = q.submit(session, task)
  for (let i = 0; i < 1000; i++) assert.deepEqual(q.submit(session, task), first)
  assert.equal(q.state().open.review, 47)
  assert.throws(() => q.submit(session, { ...task, value: 'same' }), /Conflicting/)
  assert.throws(() => q.submit(session, { ...task, tile: 9 }), /Conflicting/)
})
test('lost compute client, reissue, stale return and valid CPU reference', () => {
  let t = 0
  const q = new Queue(':memory:', () => t)
  const a = join(q, 'compute'),
    b = join(q, 'compute'),
    task = q.lease(a)
  t += 12001
  const retry = q.lease(b)
  assert.equal(task.tile, retry.tile)
  assert.notEqual(task.id, retry.id)
  const value = ref[task.tile].scores
  assert.throws(() => q.submit(a, { ...task, value }), /expired/)
  assert.equal(q.submit(b, { ...retry, value }).status, 'recorded')
  assert.equal(q.state().open.compute, 47)
})
test('invalid shapes rejected, plausible garbage quarantined, tile recoverable', () => {
  const q = new Queue(),
    id = join(q, 'compute'),
    task = q.lease(id)
  assert.throws(() => q.submit(id, { ...task, value: [1] }), /Malformed/)
  assert.equal(q.submit(id, { ...task, value: Array(64).fill(255) }).status, 'quarantined')
  assert.equal(q.state().open.compute, 48)
  assert.equal(q.state().quarantined, 1)
  assert.throws(() => q.lease(id), /expired/)
})
test('blind reports never export, decisions change priority and are reversible', () => {
  const q = new Queue(),
    id = join(q)
  const t = q.lease(id)
  q.submit(id, { ...t, value: 'change' })
  const order = q.state().reviewOrder
  assert.equal(q.export().features.length, 0)
  q.decide({ id: t.id, verdict: 'confirmed' })
  assert.notDeepEqual(order, q.state().reviewOrder)
  assert.deepEqual(q.state().seeds, [t.tile])
  const points = q.export().features[0].geometry.coordinates[0]
  assert.deepEqual(points[0], points[4])
  assert.ok(points.every(([lng, lat]) => lng > 172 && lng < 173 && lat < -43 && lat > -44))
  q.decide({ id: t.id, verdict: 'pending' })
  assert.deepEqual(order, q.state().reviewOrder)
  assert.equal(q.export().features.length, 0)
})
test('skip releases work, unsure cannot seed a ranking', () => {
  const q = new Queue(),
    id = join(q)
  q.submit(id, { ...q.lease(id), value: 'skip' })
  assert.equal(q.state().open.review, 48)
  const t = q.lease(id)
  q.submit(id, { ...t, value: 'unsure' })
  assert.throws(() => q.decide({ id: t.id, verdict: 'confirmed' }), /conclusive/)
})
