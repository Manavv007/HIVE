import { expected, boundaries } from '../server/roofs.mjs'
const result = (tile) => ({ version: 'roof-v2', scores: ref[tile].scores, ...expected[tile] })
function compute(q, n = 48) {
  const id = join(q, 'compute')
  for (let i = 0; i < n; i++) {
    const task = q.lease(id)
    assert.equal(q.submit(id, { ...task, value: result(task.tile) }).status, 'recorded')
  }
  q.stop(id)
}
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
  const value = result(task.tile)
  assert.throws(() => q.submit(a, { ...task, value }), /expired/)
  assert.equal(q.submit(b, { ...retry, value }).status, 'recorded')
  assert.equal(q.state().open.compute, 47)
})
test('invalid shapes rejected, plausible garbage quarantined, tile recoverable', () => {
  const q = new Queue(),
    id = join(q, 'compute'),
    task = q.lease(id)
  assert.throws(() => q.submit(id, { ...task, value: [1] }), /Malformed/)
  assert.equal(
    q.submit(id, { ...task, value: { ...result(task.tile), scores: Array(64).fill(255) } }).status,
    'quarantined',
  )
  assert.equal(q.state().open.compute, 48)
  assert.equal(q.state().quarantined, 1)
  assert.throws(() => q.lease(id), /expired/)
})
test('blind reports never export, decisions enable related cells and are reversible', () => {
  const q = new Queue(),
    id = join(q)
  compute(q)
  const t = q.lease(id)
  q.submit(id, { ...t, value: 'change' })
  assert.deepEqual(q.state().related, [])
  const order = q.state().reviewOrder
  assert.equal(q.export().features.length, 0)
  q.decide({ id: t.id, verdict: 'confirmed' })
  assert.deepEqual(order, q.state().reviewOrder)
  assert.equal(q.state().related.length, 47)
  assert.deepEqual(q.state().seeds, [t.tile])
  const points = q.export().features[0].geometry.coordinates[0]
  assert.deepEqual(points[0], points[4])
  assert.ok(points.every(([lng, lat]) => lng > 172 && lng < 173 && lat < -43 && lat > -44))
  q.decide({ id: t.id, verdict: 'pending', revision: q.state().tiles[t.tile].revision })
  assert.deepEqual(q.state().related, [])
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

test('version, mask length, embeddings and independent mask checks', () => {
  const q = new Queue(),
    id = join(q, 'compute'),
    task = q.lease(id)
  const v = result(task.tile)
  for (const bad of [
    v.scores,
    { ...v, version: 'v0' },
    { ...v, after: { ...v.after, mask: 'AA==' } },
    { ...v, before: { ...v.before, embedding: [0] } },
  ])
    assert.throws(() => q.submit(id, { ...task, value: bad }), /Malformed/)
  const altered = { ...v, after: { ...v.after, mask: Buffer.alloc(2048, 255).toString('base64') } }
  assert.equal(q.submit(id, { ...task, value: altered }).status, 'quarantined')
  assert.throws(() => q.roofs(), /Complete/)
})
test('stitch only after all cells verify, keep proposals separate and order by uncertainty', () => {
  const q = new Queue()
  compute(q, 47)
  assert.throws(() => q.roofs(), /Complete/)
  compute(q, 1)
  const s = q.state()
  const order = s.reviewOrder.map((i) => s.tiles[i].uncertainty)
  assert.deepEqual(
    order,
    order.toSorted((a, b) => b - a),
  )
  const { paths, geojson } = q.roofs()
  for (const k of ['before', 'after', 'unmatched']) assert.ok(paths[k].length > 0)
  assert.ok(geojson.features.length > 0)
  for (const f of geojson.features) {
    assert.equal(f.properties.status, 'unverified')
    assert.ok(f.properties.area_m2 >= 10)
    for (const ring of f.geometry.coordinates) {
      assert.deepEqual(ring[0], ring.at(-1))
      assert.ok(ring.every(([x, y]) => x > 172 && x < 173 && y < -43 && y > -44))
    }
  }
  assert.equal(q.export().features.length, 0)
  assert.ok(!JSON.stringify(s).includes('"mask"'))
})

test('a roof spanning a cell seam stays whole and small shifts are ignored', () => {
  const rows = [0, 1].map((tile) => {
    const pack = (shift) => {
      const mask = Buffer.alloc(2048)
      for (let y = 60; y < 76; y++)
        for (let x = 118 + shift; x < 138 + shift; x++) {
          if (Math.floor(x / 128) !== tile) continue
          const i = y * 128 + (x % 128)
          mask[i >> 3] |= 1 << (i % 8)
        }
      return { mask: mask.toString('base64') }
    }
    return { tile, value: { before: pack(0), after: pack(3) } }
  })
  const { paths } = boundaries(rows)
  assert.equal(paths.before.length, 1)
  assert.equal(paths.after.length, 1)
  assert.equal(paths.unmatched.length, 0)
})

test('standby recovers an abandoned last tile once without disclosing session keys', () => {
  let time = 1000
  const q = new Queue(':memory:', () => time)
  compute(q, 47)
  const first = join(q, 'compute'),
    second = join(q, 'compute'),
    third = join(q, 'compute')
  const lost = q.lease(first)
  assert.deepEqual(q.lease(second), { waiting: true })
  time += 12001
  const claim = q.lease(second)
  assert.equal(claim.tile, lost.tile)
  assert.deepEqual(q.lease(third), { waiting: true })
  const before = q.state()
  assert.equal(before.contributions.recovered, 0)
  assert.equal(before.contributions.transfers[0].to, 3)
  for (const key of [first, second, third, claim.id]) assert.ok(!JSON.stringify(before).includes(key))
  const value = result(claim.tile)
  assert.throws(() => q.submit(first, { ...lost, value }), /expired/)
  const ack = q.submit(second, { ...claim, value })
  assert.deepEqual(q.submit(second, { ...claim, value }), ack)
  const after = q.state()
  assert.deepEqual(
    after.contributions.workers.map((w) => w.completed),
    [47, 1],
  )
  assert.equal(after.contributions.recovered, 1)
  assert.deepEqual(q.lease(third), { empty: true })
})

test('releases and quarantines alone cannot earn recovered credit', () => {
  const q = new Queue()
  const ids = [join(q, 'compute'), join(q, 'compute'), join(q, 'compute')]
  const a = q.lease(ids[0])
  q.stop(ids[0])
  const b = q.lease(ids[1])
  assert.equal(b.tile, a.tile)
  q.submit(ids[1], { ...b, value: { ...result(b.tile), scores: Array(64).fill(0) } })
  assert.equal(q.state().contributions.recovered, 0)
  const c = q.lease(ids[2])
  q.submit(ids[2], { ...c, value: result(c.tile) })
  assert.equal(q.state().contributions.recovered, 1)
  assert.equal(q.state().contributions.transfers.length, 1)
})

test('pinned votes require bounded integer coordinates and stay linked through corrections', () => {
  const q = new Queue(),
    sid = join(q),
    task = q.lease(sid)
  const mark = { year: 'before', x: 12, y: 43 }
  for (const wrong of [{ x: -1 }, { x: 128 }, { y: 0.5 }, { year: 'later' }, { extra: 'secret' }]) {
    assert.throws(
      () => q.submit(sid, { ...task, value: { vote: 'change', mark: { ...mark, ...wrong } } }),
      /Invalid review/,
    )
  }
  const value = { vote: 'change', mark }
  const { id } = q.submit(sid, { ...task, value })
  assert.deepEqual(q.receipt(id).evidence, value)
  assert.equal(q.export(true).features.length, 0)
  const first = q.decide({ id, verdict: 'confirmed', reason: 'structure' })
  assert.equal(q.export(true).features[0].properties.receipt, id)
  assert.equal(q.export(true).features[0].properties.survey, '2015-16')
  assert.throws(() => q.decide({ id, verdict: 'pending', revision: 0 }), /changed/)
  q.decide({ id, verdict: 'confirmed', finding: 'same', revision: first.revision, reason: 'shadow' })
  const audit = q.audit()
  assert.equal(audit.points.features.length, 0)
  assert.equal(audit.areas.features.length, 0)
  assert.equal(audit.candidates, null)
  assert.equal(audit.decisions.length, 2)
  assert.deepEqual(q.state().seeds, [])
  assert.equal(audit.receipts[0].value.vote, 'change')
  assert.ok(!JSON.stringify(audit).includes(sid))
})

test('a curator can resolve an unsure report without inventing a coordinate', () => {
  const q = new Queue(),
    id = join(q)
  const ack = q.submit(id, { ...q.lease(id), value: 'unsure' })
  q.decide({ id: ack.id, verdict: 'confirmed', finding: 'change', reason: 'structure' })
  assert.equal(q.export().features[0].properties.report, 'unsure')
  assert.equal(q.export(true).features.length, 0)
  assert.deepEqual(q.state().seeds, [ack.tile])
})
