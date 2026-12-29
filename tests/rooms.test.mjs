import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Rooms, lifetime, roomRoute } from '../server/rooms.mjs'
test('fresh rooms do not reset peers and expire independently', () => {
  let now = 0
  const rooms = new Rooms(() => now)
  const a = rooms.create()
  now += 1000
  const b = rooms.create()
  assert.notEqual(rooms.get(a.id).queue, rooms.get(b.id).queue)
  assert.equal(roomRoute('/api/rooms/' + a.id + '/decide'), null)
  now = lifetime
  assert.throws(() => rooms.get(a.id), /expired/)
  assert.equal(rooms.get(b.id).queue.state().open.compute, 48)
  now += 1000
  rooms.clean()
  assert.equal(rooms.rooms.size, 0)
})
