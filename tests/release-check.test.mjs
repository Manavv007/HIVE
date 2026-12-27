import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { smoke } from '../scripts/smoke.mjs'
test('edge verification rejects an old checkout, stale deployment and same-commit rebuild', async (t) => {
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const previous = process.env.EVIDENCE_ORIGIN
  process.env.EVIDENCE_ORIGIN = 'https://example.invalid'
  t.after(() => {
    if (previous === undefined) delete process.env.EVIDENCE_ORIGIN
    else process.env.EVIDENCE_ORIGIN = previous
  })
  const state = { role: 'evidence', commit: 'old', built: 'before' }
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(state, { headers: { 'cache-control': 'no-store' } }),
  )
  await assert.rejects(smoke({ commit: 'old' }), /Rebuild/)
  assert.equal(fetchMock.mock.callCount(), 0)
  const expected = { commit, built: 'now' }
  await assert.rejects(smoke(expected), /another commit/)
  state.commit = commit
  await assert.rejects(smoke(expected), /different build/)
})
