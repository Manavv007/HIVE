import { lifetime, roomRoute, handleRoom } from '../server/rooms.mjs'
import { Guard } from '../server/guard.mjs'
import { DurableObject } from 'cloudflare:workers'
import build from '../.edge/build.json'
import { Queue, demand } from '../server/queue.mjs'
import { Publisher } from '../server/publisher.mjs'
import { command } from '../server/commands.mjs'
import { DatabaseSync } from './database.mjs'

const json = (body, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      ...(status === 429 ? { 'retry-after': '60' } : {}),
      ...headers,
    },
  })
function error(e) {
  if (!e.status) console.error(e.message)
  return json({ error: e.status ? e.message : 'Internal failure' }, e.status || 500)
}
export class Coordinator extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const db = new DatabaseSync(ctx.storage)
    this.store = env.ROLE === 'field' ? new Publisher(build.field, db) : new Queue(db)
    this.guard = new Guard()
  }
  async fetch(request) {
    try {
      const path = new URL(request.url).pathname,
        second = this.env.ROLE === 'field',
        store = this.store
      if (
        this.env.FREEZE === '1' &&
        ['/api/export', '/api/points', '/api/candidates', '/api/observations', '/api/audit'].includes(
          path,
        )
      )
        return json({ error: 'Exports frozen' }, 503)
      if (request.method === 'GET') {
        if (path === '/api/availability') {
          demand(request.headers.get('origin') === build.links.host, 'Host origin denied', 403)
          return json(
            {
              open: store.state().open,
              release: second ? store.release : 'christchurch-roof-v2',
              issued: Date.now(),
            },
            200,
            { 'access-control-allow-origin': build.links.host, vary: 'Origin' },
          )
        }
        if (path === '/api/state')
          return json({ ...store.state(), release: store.release, issued: Date.now() })
        if (second && path === '/api/observations') return json(store.export())
        if (!second) {
          if (path === '/api/outlines') return json(store.roofs().paths)
          if (path === '/api/candidates') return json(store.roofs().geojson)
          if (path === '/api/points') return json(store.export(true))
          if (path === '/api/export') return json(store.export())
          if (/^\/api\/receipts\/[a-f0-9-]{36}$/.test(path))
            return json(store.receipt(path.split('/').pop()))
        }
        return json({ error: 'Unknown API' }, 404)
      }
      demand(request.method === 'POST', 'Method not allowed', 405)
      demand(
        request.headers.get('origin') === build.links[this.env.ROLE] &&
          request.headers.get('content-type') === 'application/json',
        'Origin or type refused',
        403,
      )
      const b = await this.guard.read(request.headers.get('cf-connecting-ip'), path, request.body)
      if (!second && path === '/api/rooms') {
        this.guard.take(request.headers.get('cf-connecting-ip'), 'rooms', 6)
        demand(this.env.PAUSE !== '1', 'New sessions paused', 503)
        const id = crypto.randomUUID()
        const expires = await this.env.ROOMS.getByName(id).initialize()
        return json({ id, expires })
      }
      return json(
        command({
          path,
          b,
          second,
          key: request.headers.get('authorization'),
          queue: store,
          field: store,
          curator: this.env.CURATOR_KEY,
          paused: () => this.env.PAUSE === '1',
        }),
      )
    } catch (e) {
      return error(e)
    }
  }
}

// Only the mission coordinator issues rooms. Expiration never touches the live store.
export class Rehearsal extends DurableObject {
  guard = new Guard()
  async initialize() {
    const expires = Date.now() + lifetime
    await this.ctx.storage.setAlarm(expires)
    return expires
  }
  async alarm() {
    await this.ctx.storage.deleteAll()
    this.queue = undefined
  }
  async fetch(request) {
    try {
      const route = roomRoute(new URL(request.url).pathname)
      demand(route, 'Invalid room', 404)
      if (request.method === 'POST')
        demand(
          request.headers.get('origin') === build.links.mission &&
            request.headers.get('content-type') === 'application/json',
          'Origin or type refused',
          403,
        )
      const expires = await this.ctx.storage.getAlarm()
      demand(expires > Date.now(), 'Room expired or unavailable', 410)
      this.queue ??= new Queue(new DatabaseSync(this.ctx.storage))
      return json(
        await handleRoom({
          room: { queue: this.queue, expires },
          route,
          method: request.method,
          guard: this.guard,
          ip: request.headers.get('cf-connecting-ip'),
          stream: request.body,
          key: request.headers.get('authorization'),
          paused: () => this.env.PAUSE === '1',
        }),
      )
    } catch (e) {
      return error(e)
    }
  }
}

export default {
  async fetch(request, env) {
    const role = env.ROLE,
      url = new URL(request.url),
      path = url.pathname
    if (url.origin !== build.links[role] && !['localhost', '127.0.0.1'].includes(url.hostname))
      return json({ error: 'Unknown origin' }, 403)
    if (path === '/api/health' && request.method === 'GET')
      return json({
        role,
        rehearsals: role === 'mission' && !!env.ROOMS,
        commit: build.commit,
        built: build.built,
        asOf: new Date().toISOString(),
        paused: env.PAUSE === '1',
        frozen: env.FREEZE === '1',
      })
    if (path.startsWith('/api/')) {
      if (!['mission', 'field'].includes(role)) return json({ error: 'Mission API only' }, 404)
      const route = roomRoute(path)
      if (role === 'mission' && route) return env.ROOMS.getByName(route.id).fetch(request)
      return env.STORE.getByName(role).fetch(request)
    }
    if (env.CHAT_OFF === '1' && path.startsWith('/runtime/'))
      return json({ error: 'Chat disabled' }, 503)
    if (!/^\/[a-zA-Z0-9_./-]*$/.test(path) || path.includes('//') || path.includes('..'))
      return json({ error: 'Unknown asset' }, 404)
    if (path === '/') url.pathname = '/index.html'
    const asset = await env.ASSETS.fetch(new Request(url, request))
    const res = new Response(asset.body, asset),
      h = res.headers
    h.set('x-content-type-options', 'nosniff')
    h.set('referrer-policy', 'no-referrer')
    h.set('permissions-policy', 'camera=(), microphone=(), geolocation=()')
    h.set(
      'cache-control',
      /^\/assets\/ort-wasm-[\w-]+-[\w-]{8}\.wasm$/.test(path)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    )
    if (/\.(json|hocon)$/.test(path)) h.set('access-control-allow-origin', '*')
    if (url.pathname.endsWith('.html')) {
      const peer = role === 'evidence' ? build.links.mission : build.links.host
      const ancestors = path === '/bridge/action-bridge.html' && role !== 'host' ? peer : "'none'"
      if (ancestors === "'none'") h.set('x-frame-options', 'DENY')
      h.set(
        'content-security-policy',
        `base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors ${ancestors}; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:`,
      )
    }
    return res
  },
}
