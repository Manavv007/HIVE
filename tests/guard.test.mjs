import test from 'node:test'
import assert from 'node:assert/strict'
import { Guard } from '../server/guard.mjs'
import { command } from '../server/commands.mjs'

const send = (guard, path, body, ip = 'local') =>
  guard.read(ip, '/api/' + path, [Buffer.from(JSON.stringify(body))])

test('byte limits, split UTF-8, invalid encodings and unexpected fields', async () => {
  const guard = new Guard()
  const bytes = Buffer.from('{"mode":"é"}')
  assert.deepEqual(
    await guard.read('local', '/api/session', [bytes.subarray(0, 10), bytes.subarray(10)]),
    { mode: 'é' },
  )
  for (const body of [null, [], 1, { email: 'private' }])
    await assert.rejects(send(guard, 'session', body), { status: 400 })
  await assert.rejects(guard.read('local', '/api/session', [Buffer.from([34, 255, 34])]), {
    message: 'Invalid JSON',
  })
  await assert.rejects(send(guard, 'session', { mode: 'é'.repeat(1024) }), { status: 413 })
  assert.equal((await send(guard, 'result', { value: 'a'.repeat(7000) })).value.length, 7000)
  await assert.rejects(send(guard, 'result', { value: 'a'.repeat(7168) }), { status: 413 })
})

test('bounded address table resets at minute boundary and always permits release', async () => {
  let now = 59999
  const guard = new Guard(() => now, 1)
  for (let i = 0; i < 500; i++) await send(guard, 'lease', {})
  await assert.rejects(send(guard, 'lease', {}), { status: 429 })
  await assert.rejects(send(guard, 'lease', {}, 'other'), { status: 429 })
  await send(guard, 'stop', {})
  await send(guard, 'review', { action: 'stop' }, 'other')
  await assert.rejects(send(guard, 'review', { action: 'vote' }), { status: 429 })
  now++
  await send(guard, 'lease', {}, 'other')
  assert.equal(guard.clients.has('local'), false)
})

test('curator and start quotas leave existing results available', async () => {
  for (const path of ['review', 'session']) {
    const guard = new Guard()
    for (let i = 0; i < 30; i++) await send(guard, path, path === 'review' ? { action: 'start' } : {})
    await assert.rejects(send(guard, path, path === 'review' ? { action: 'start' } : {}), {
      status: 429,
    })
    for (let i = 0; i < 20; i++) await send(guard, 'audit', {})
    await assert.rejects(send(guard, 'decide', {}), { status: 429 })
    await send(guard, 'result', {})
    await send(guard, 'session', {}, 'other')
  }
})

test('pause denies both grants and leaves stop available', () => {
  const paused = () => true
  for (const second of [true, false]) {
    assert.throws(
      () =>
        command({
          second,
          paused,
          path: second ? '/api/review' : '/api/session',
          b: { action: 'start' },
        }),
      { status: 503 },
    )
  }
  assert.equal(
    command({ paused, path: '/api/stop', key: 'Bearer token', queue: { stop: (id) => id } }),
    'token',
  )
})
