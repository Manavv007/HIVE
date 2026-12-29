import ref from '../server/reference.json' with { type: 'json' }
import assert from 'node:assert/strict'
import build from '../.edge/build.json' with { type: 'json' }
import masks from '../server/masks.mjs'
const { links, field } = build
const roles = ['mission', 'host', 'evidence', 'field']
function api(role, path, body, token, origin = links[role]) {
  return fetch('http://127.0.0.1:' + (8913 + roles.indexOf(role)) + path, {
    redirect: 'error',
    method: body ? 'POST' : 'GET',
    headers: {
      origin,
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
}
async function ok(...args) {
  const r = await api(...args)
  const data = await r.json()
  assert.equal(r.status, 200, JSON.stringify(data).slice(0, 150))
  return data
}
for (const role of roles) {
  assert.equal((await ok(role, '/api/health')).role, role)
  const html = await api(role, '/')
  assert.match(html.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const manifest = await ok(role, '/agent-manifest.json')
  assert.equal(manifest.llm_router.publisher_funded, false)
  assert.equal(manifest.llm_router.mock, false)
  await ok(role, '/' + manifest.networks[0].hocon.slice(2))
  for (const path of [
    '/starter.html',
    '/notices.txt',
    '/.well-known/nsdeploy-agent.json',
    '/bridge/action-bridge.html',
  ]) {
    assert.equal((await api(role, path)).status, 200, role + path)
  }
}
assert.equal((await api('mission', '/api/session', {}, null, links.field)).status, 403)
assert.equal((await api('mission', '/api/decide', {})).status, 403)
const invalid = await api('mission', '/api/session', { mode: 'é'.repeat(1024) })
assert.equal(invalid.status, 413)
assert.equal(invalid.headers.get('x-content-type-options'), 'nosniff')
assert.equal((await api('mission', '/api/session', [])).status, 400)
await ok('mission', '/api/availability', null, null, links.host)
for (const mode of ['review', 'compute']) {
  const { id } = await ok('mission', '/api/session', {
    mode,
    seconds: 60,
    mb: mode === 'review' ? 5 : 50,
  })
  const lease = await ok('mission', '/api/lease', {}, id)
  const submission = {
    id: lease.id,
    tile: lease.tile,
    value:
      mode === 'review'
        ? 'unsure'
        : { version: 'roof-v2', scores: ref[lease.tile].scores, ...masks[lease.tile] },
  }
  const ack = await ok('mission', '/api/result', submission, id)
  assert.equal(ack.status, 'recorded')
  assert.equal((await ok('mission', '/api/result', submission, id)).status, 'recorded')
  await ok('mission', '/api/stop', {}, id)
}
const release = field.release
const { token } = await ok('field', '/api/review', { action: 'start', release, seconds: 60, mb: 5 })
await ok('field', '/api/review', { action: 'vote', token, release, vote: 'visible' })
const { id: room } = await ok('mission', '/api/rooms', {})
const base = '/api/rooms/' + room
assert.equal((await ok('mission', base + '/state')).open.compute, 48)
const { id: key } = await ok('mission', base + '/session', { mode: 'review', seconds: 60, mb: 5 })
const job = await ok('mission', base + '/lease', {}, key)
assert.equal(
  (await ok('mission', base + '/result', { id: job.id, tile: job.tile, value: 'unsure' }, key)).status,
  'recorded',
)
assert.equal((await ok('mission', '/api/state')).open.compute, 47)
assert.equal((await api('mission', base + '/session', {}, null, links.field)).status, 403)
assert.equal((await api('mission', '/api/rooms/' + crypto.randomUUID() + '/state')).status, 410)
console.log('Four local Workers and rehearsal isolation passed. Synthetic fixtures only.')
