import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.ts'

for (const [seconds, limit] of [
  [30, 25],
  [60, 55],
  [180, 120],
])
  test('compute setup deadline for ' + seconds + ' seconds', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100000 })
    let worker,
      stopped = false,
      state
    const paths = []
    const mocks = {
      window: globalThis,
      document: { hidden: false },
      Worker: class {
        constructor() {
          worker = this
        }
        terminate() {
          stopped = true
        }
      },
      fetch: async (path) => {
        paths.push(path)
        return Response.json({ id: 'test' })
      },
    }
    for (const [key, value] of Object.entries(mocks)) {
      const prior = globalThis[key]
      globalThis[key] = value
      t.after(() => {
        if (prior === undefined) delete globalThis[key]
        else globalThis[key] = prior
      })
    }
    new Session('compute', seconds, (s) => (state = s))
    await new Promise((resolve) => setImmediate(resolve))
    t.mock.timers.tick(16000)
    worker.onmessage({ data: { stage: 'Loading roof model…' } })
    assert.equal(state.message, 'Loading roof model…')
    t.mock.timers.tick(limit * 1000 - 16001)
    assert.equal(stopped, false)
    t.mock.timers.tick(1)
    assert.equal(stopped, true)
    assert.match(state.message, /Setup timed out.*Loading roof model/)
    worker.onmessage({ data: { ready: true, stats: { probeMs: 1 } } })
    assert.deepEqual(paths, ['/api/session', '/api/stop'])
  })
