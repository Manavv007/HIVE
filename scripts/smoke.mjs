import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
export async function smoke(build) {
  if (build)
    assert.equal(
      build.commit,
      execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      'Rebuild .edge for the current checkout',
    )
  const roles = ['evidence', 'field', 'mission', 'host']
  let commit
  for (const role of roles) {
    const origin = process.env[role.toUpperCase() + '_ORIGIN']
    assert.equal(new URL(origin).protocol, 'https:')
    const get = async (path) => {
      const r = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(12000) })
      assert.equal(r.status, 200, role + ' ' + path)
      if (build && !path.startsWith('/api/')) {
        const file = path === '/' ? '/index.html' : path
        const bytes = Buffer.from(await r.clone().arrayBuffer())
        assert.ok(
          bytes.equals(readFileSync('.edge/' + role + file)),
          role + ' differs from the local build at ' + file,
        )
      }
      return r
    }
    const health = await get('/api/health')
    assert.match(health.headers.get('cache-control'), /no-store/)
    const state = await health.json()
    assert.equal(state.role, role)
    if (build) {
      assert.equal(state.commit, build.commit, role + ' is on another commit')
      assert.equal(state.built, build.built, role + ' is from a different build')
    }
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
    const links = await get('/links.json')
    assert.equal(links.headers.get('access-control-allow-origin'), '*')
    const published = (await links.json()).networks
    assert.equal(data.llm_router.publisher_funded, false)
    assert.equal(data.llm_router.mock, false)
    assert.equal(data.deployment.self_contained_runtime, true)
    assert.ok(data.networks.length)
    for (const network of data.networks) {
      assert.ok(Object.hasOwn(published, network.name))
      assert.match(network.hocon, /^\.\/[a-z0-9_-]+\.network\.json$/i)
      const file = await get(network.hocon.slice(1))
      assert.equal(file.headers.get('access-control-allow-origin'), '*')
      const definition = await file.json()
      assert.ok(definition.tools.filter((t) => t.instructions).length >= 2)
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
      if (role === 'mission') assert.equal(state.rehearsals, true)
      for (const mode of role === 'mission' ? ['compute', 'review'] : ['review']) {
        const count = queue.open[mode]
        assert.ok(Number.isInteger(count) && count >= 0)
        if (!count) console.warn(role, mode, 'queue exhausted')
      }
    }
    await get('/notices.txt')
    console.log(role, origin, state.commit, state.asOf)
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await smoke()
