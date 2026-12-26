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
  commit ??= state.commit
  assert.equal(state.commit, commit)
  const home = await get('/')
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const manifest = await get('/agent-manifest.json')
  assert.equal(manifest.headers.get('access-control-allow-origin'), '*')
  const data = await manifest.json()
  assert.equal(data.llm_router.publisher_funded, false)
  await get('/' + data.networks[0].hocon.replace(/^\.\//, ''))
  await get('/notices.txt')
  console.log(role, origin, state.commit, state.asOf)
}
