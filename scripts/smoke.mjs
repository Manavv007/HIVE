import assert from 'node:assert/strict'
const roles = ['evidence', 'field', 'mission', 'host']
let commit
for (const role of roles) {
  const origin = process.env[role.toUpperCase() + '_ORIGIN']
  assert.equal(new URL(origin).protocol, 'https:')
  const get = async (path) => {
    const r = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(12000) })
    assert.equal(r.status, 200, role + ' ' + path)
    return r
  }
  const health = await get('/api/health')
  assert.match(health.headers.get('cache-control'), /no-store/)
  const state = await health.json()
  assert.equal(state.role, role)
  assert.match(state.commit, /^[0-9a-f]{40}$/)
  assert.equal(state.paused, false)
  assert.equal(state.frozen, false)
  commit ??= state.commit
  assert.equal(state.commit, commit)
  const home = await get('/')
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const manifest = await get('/agent-manifest.json')
  assert.equal(manifest.headers.get('access-control-allow-origin'), '*')
  const data = await manifest.json()
  assert.equal(data.llm_router.publisher_funded, false)
  assert.equal(data.llm_router.mock, false)
  assert.equal(data.deployment.self_contained_runtime, true)
  assert.ok(data.networks.length)
  for (const network of data.networks) {
    assert.match(network.hocon, /^\.\/[a-z0-9_-]+\.network\.json$/i)
    const definition = await (await get(network.hocon.slice(1))).json()
    assert.ok(definition.llm_config.model_name)
  }
  for (const path of ['/runtime/index.js', '/actions.js', '/embed.js']) {
    const script = await get(path)
    assert.match(script.headers.get('content-type'), /javascript/)
    assert.ok((await script.text()).length)
  }
  const bridge = await get('/bridge/action-bridge.html')
  const peer = role === 'evidence' ? process.env.MISSION_ORIGIN : process.env.HOST_ORIGIN
  assert.ok(
    bridge.headers
      .get('content-security-policy')
      .includes('frame-ancestors ' + (role === 'host' ? "'none'" : peer) + ';'),
  )
  if (role === 'mission' || role === 'field') {
    const queue = await (await get('/api/state')).json()
    assert.ok(
      Object.values(queue.open).some((n) => n > 0),
      role + ' has no remaining tasks',
    )
  }
  await get('/notices.txt')
  console.log(role, origin, state.commit, state.asOf)
}
