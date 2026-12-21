import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadPack, Publisher, validate } from '../server/publisher.mjs'

const { pack, release, bytes } = loadPack()
const start = { action: 'start', seconds: 60, mb: 5, release }
test('starter release is pinned, data-only, bounded and time limited', () => {
  for (const edit of [
    (p) => (p.script = 'job.js'),
    (p) => (p.asset.file = '../atlas.webp'),
    (p) => p.asset.bytes++,
    (p) => (p.boxes[0][0] = -222),
    (p) => (p.source = 'https://example.org/x'),
    (p) => (p.operation = 'compute'),
    (p) => (p.model = 'job.onnx'),
    (p) => (p.budgetMB = 50),
    (p) => (p.expires = '2020-01-01T00:00:00Z'),
    (p) => (p.title = '<img src=x>'),
    (p) => p.boxes.pop(),
  ]) {
    const copy = structuredClone(pack)
    edit(copy)
    assert.throws(() => validate(copy, bytes))
  }
  const damaged = Buffer.from(bytes)
  damaged[200] ^= 1
  assert.throws(() => validate(pack, damaged))
  assert.notEqual(validate({ ...pack, version: 2 }, bytes), release)
})
test('claims are isolated, expire, reject replays with changed answers and exhaust', () => {
  let now = Date.now()
  const q = new Publisher({ pack, release }, ':memory:', () => now)
  assert.throws(() => q.submit({ ...start, release: 'old' }))
  assert.throws(() => q.submit({ ...start, seconds: 90 }))
  const first = q.submit(start),
    second = q.submit(start)
  assert.notEqual(first.tile, second.tile)
  q.submit({ action: 'stop', release, token: first.token })
  assert.equal(q.state().open.review, 11)
  now += 60001
  assert.equal(q.state().open.review, 12)
  assert.throws(() => q.submit({ action: 'vote', release, token: second.token, vote: 'visible' }))
  for (let i = 0; i < 12; i++) {
    const { token } = q.submit(start)
    const answer = { release, token, action: 'vote', vote: 'visible' }
    assert.deepEqual(q.submit(answer), q.submit(answer))
    assert.throws(() => q.submit({ ...answer, vote: 'none' }))
    assert.ok(!JSON.stringify(q.export()).includes(token))
  }
  assert.throws(() => q.submit(start))
  assert.equal(q.export().features.length, 12)
  assert.equal(q.state().open.review, 0)
  now = Date.parse(pack.expires)
  assert.throws(() => q.state(), /expired/)
})
