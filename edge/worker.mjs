import { DurableObject } from 'cloudflare:workers'
import build from '../.edge/build.json'
import { Queue, demand } from '../server/queue.mjs'
import { Publisher } from '../server/publisher.mjs'
import { command } from '../server/commands.mjs'
import { DatabaseSync } from './database.mjs'

const json = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } })
function error(e) {
  if (!e.status) console.error(e.message)
  return json({ error: e.status ? e.message : 'Internal failure' }, e.status || 500)
}
async function read(request, limit) {
  demand(request.body, 'Missing body')
  let raw = ''
  const decoder = new TextDecoder()
  let size = 0
  for await (const bytes of request.body) {
    size += bytes.length
    demand(size <= limit, 'Body too large', 413)
    raw += decoder.decode(bytes, { stream: true })
  }
  let b
  try {
    b = JSON.parse(raw + decoder.decode())
  } catch {
    demand(false, 'Invalid JSON')
  }
  demand(b && typeof b === 'object', 'Expected object')
  return b
}

export class Coordinator extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const db = new DatabaseSync(ctx.storage)
    this.store = env.ROLE === 'field' ? new Publisher(build.field, db) : new Queue(db)
    this.buckets = new Map()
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
      const window = Math.floor(Date.now() / 60000)
      if (this.minute !== window) {
        this.minute = window
        this.buckets.clear()
      }
      const ip = request.headers.get('cf-connecting-ip')
      const count = (this.buckets.get(ip) || 0) + 1
      this.buckets.set(ip, count)
      demand(count < 500 || path === '/api/stop', 'Too many requests', 429)
      const b = await read(request, path === '/api/result' ? 7168 : 2048)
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
        commit: build.commit,
        built: build.built,
        asOf: new Date().toISOString(),
        paused: env.PAUSE === '1',
        frozen: env.FREEZE === '1',
      })
    if (path.startsWith('/api/')) {
      if (!['mission', 'field'].includes(role)) return json({ error: 'Mission API only' }, 404)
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
