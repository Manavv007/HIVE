import { Rooms, roomRoute, handleRoom } from './rooms.mjs'
const rooms = new Rooms()
setInterval(() => rooms.clean(), 60000).unref()
import { Guard } from './guard.mjs'
import { command } from './commands.mjs'
import { production, origins, release, paused } from './release.mjs'
import { createGzip } from 'node:zlib'
import { listen } from './listeners.mjs'
import { existsSync, statSync, createReadStream, mkdirSync } from 'node:fs'
import { extname } from 'node:path'
import { loadPack, Publisher } from './publisher.mjs'
import { Queue, demand } from './queue.mjs'
const port = Number(process.env.PORT || 4173)
const bind = '127.0.0.1'
if (!production) mkdirSync('.local', { recursive: true })
const queue = new Queue(process.env.HIVE_DB || '.local/pilot-v3.sqlite')
const fieldPack = loadPack('dist/sites/field/release')
const field = new Publisher(
  fieldPack,
  process.env.HIVE_FIELD_DB || (process.env.HIVE_DB === ':memory:' ? ':memory:' : '.local/field.sqlite'),
)
const hostOrigin = process.env.HOST_ORIGIN || 'http://localhost:' + (port + 1)
const clients = new Set()
let timer
function publish() {
  clearTimeout(timer)
  const s = queue.state()
  for (const c of clients) c.write('data: ' + JSON.stringify(s) + '\n\n')
  if (isFinite(s.nextExpiry)) timer = setTimeout(publish, Math.max(5, s.nextExpiry - Date.now() + 1))
}
publish()
const types = {
  html: 'text/html',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml',
  wasm: 'application/wasm',
  webp: 'image/webp',
  woff2: 'font/woff2',
}
const pages = ['mission', 'host', 'evidence', 'field']
function serve(role, req, res) {
  const path = new URL(req.url, 'http://localhost').pathname
  demand(
    /^\/[a-zA-Z0-9_./-]*$/.test(path) && !path.includes('..') && !path.startsWith('/sites/'),
    'Unknown asset',
    404,
  )
  demand(!path.includes('//'), 'Non-canonical URL', 404)
  const name = path === '/' ? '/index.html' : path
  if (name.startsWith('/runtime/') && paused('chat-off')) demand(false, 'Chat disabled', 503)
  const site = 'dist/sites/' + role + name
  const file = existsSync(site) ? site : 'dist' + name
  demand(existsSync(file) && statSync(file).isFile(), 'Not found', 404)
  const type = types[extname(file).slice(1)] || 'application/octet-stream'
  res.setHeader('Content-Type', type)
  // Vite content-hashes the WASM filename. Revalidate all unversioned URLs.
  const immutable = /^\/assets\/ort-wasm-[\w-]+-[\w-]{8}\.wasm$/.test(name)
  res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache')
  if (type === 'application/json' || name.endsWith('.hocon'))
    res.setHeader('Access-Control-Allow-Origin', '*')
  if (type === 'text/html' && !name.startsWith('/bridge/')) res.setHeader('X-Frame-Options', 'DENY')
  if (type === 'text/html') {
    const peer =
      role === 'evidence' ? process.env.MISSION_ORIGIN || 'http://localhost:' + port : hostOrigin
    const ancestors = name === '/bridge/action-bridge.html' && role !== 'host' ? peer : "'none'"
    res.setHeader(
      'Content-Security-Policy',
      `base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors ${ancestors}; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:`,
    )
  }
  const input = createReadStream(file)
  if (['js', 'css', 'html', 'json'].includes(extname(file).slice(1))) {
    res.setHeader('Vary', 'Accept-Encoding')
    if (req.headers['accept-encoding']?.split(',').some((v) => v.trim() === 'gzip')) {
      res.setHeader('Content-Encoding', 'gzip')
      input.pipe(createGzip({ level: 3 })).pipe(res)
      return
    }
  }
  input.pipe(res)
}
const guards = pages.map(() => new Guard())
const stats = pages.map(() => ({ requests: 0, rejected: 0, errors: 0, latencies: [] }))

setInterval(() => {
  queue.clean()
}, 60000).unref()
for (const [i, role] of pages.entries()) {
  listen(i, port + i, bind, role, async (req, res) => {
    const metrics = stats[i],
      start = performance.now()
    res.once('finish', () => {
      metrics.requests++
      if (res.statusCode >= 500) metrics.errors++
      else if (res.statusCode >= 400) metrics.rejected++
      if (req.url !== '/api/events') {
        metrics.latencies.push(Math.ceil(performance.now() - start))
        if (metrics.latencies.length > 1000) metrics.latencies.shift()
      }
    })
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    function json(data, status = 200) {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    try {
      demand(
        production
          ? req.headers.host === new URL(origins[i]).host && req.headers['x-forwarded-proto'] === 'https'
          : ['localhost', '127.0.0.1'].some((host) => req.headers.host === host + ':' + (port + i)),
        'Unrecognized local host',
        403,
      )
      const path = req.url
      if (path === '/api/health' && req.method === 'GET') {
        const { latencies, ...counts } = metrics
        return json({
          role,
          rehearsals: role === 'mission',
          commit: release.commit,
          built: release.built,
          asOf: new Date().toISOString(),
          paused: paused('pause'),
          frozen: paused('freeze'),
          ...counts,
          p95ms: latencies.toSorted((a, b) => a - b)[Math.ceil(latencies.length * 0.95) - 1] ?? null,
          open: role === 'mission' ? queue.state().open : role === 'field' ? field.state().open : null,
        })
      }
      if (
        ['/api/export', '/api/points', '/api/candidates', '/api/observations', '/api/audit'].includes(
          path,
        )
      )
        demand(!paused('freeze'), 'Exports frozen', 503)

      demand(['GET', 'POST'].includes(req.method), 'Method not allowed', 405)
      if (req.method === 'GET' && !path.startsWith('/api/')) return serve(role, req, res)
      const second = role === 'field'
      demand(role === 'mission' || second, 'Mission API only', 404)
      if (!second && (path === '/api/rooms' || path.startsWith('/api/rooms/'))) {
        const ip = production
          ? (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()
          : req.socket.remoteAddress
        if (req.method === 'POST')
          demand(
            req.headers.origin === (production ? origins[i] : 'http://' + req.headers.host) &&
              req.headers['content-type'] === 'application/json',
            'Origin or type refused',
            403,
          )
        if (path === '/api/rooms') {
          demand(req.method === 'POST', 'POST required', 405)
          await guards[i].read(ip, path, req.iterator({ destroyOnReturn: false }))
          guards[i].take(ip, 'rooms', 6)
          demand(!paused('pause'), 'New sessions paused', 503)
          return json(rooms.create())
        }
        const route = roomRoute(path)
        demand(route, 'Invalid rehearsal route', 404)
        return json(
          await handleRoom({
            room: rooms.get(route.id),
            route,
            method: req.method,
            guard: guards[i],
            ip,
            stream: req.iterator({ destroyOnReturn: false }),
            key: req.headers.authorization,
            paused,
          }),
        )
      }
      if (req.method === 'GET' && path === '/api/availability') {
        demand(req.headers.origin === hostOrigin, 'Host origin denied', 403)
        res.setHeader('Access-Control-Allow-Origin', hostOrigin)
        res.setHeader('Vary', 'Origin')
        const { open } = second ? field.state() : queue.state()
        return json({
          release: second ? field.release : 'christchurch-roof-v2',
          open,
          issued: Date.now(),
        })
      }
      if (second && req.method === 'GET') {
        if (path === '/api/state')
          return json({ ...field.state(), release: field.release, issued: Date.now() })
        if (path === '/api/observations') return json(field.export())
        demand(false, 'Unknown API', 404)
      }
      if (req.method === 'GET') {
        if (path === '/api/state') return json({ ...queue.state(), issued: Date.now() })
        if (path === '/api/outlines') return json(queue.roofs().paths)
        if (path === '/api/candidates') return json(queue.roofs().geojson)
        if (path === '/api/points') return json(queue.export(true))
        if (/^\/api\/receipts\/[a-f0-9-]{36}$/.test(path))
          return json(queue.receipt(path.split('/').pop()))
        if (path === '/api/export') return json(queue.export())
        demand(path === '/api/events', 'Unknown API', 404)
        demand(clients.size < 100, 'Too many connections', 429)
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
        clients.add(res)
        res.on('close', () => clients.delete(res))
        res.write('data: ' + JSON.stringify(queue.state()) + '\n\n')
        return
      }
      demand(
        req.headers.origin === (production ? origins[i] : 'http://' + req.headers.host) &&
          req.headers['content-type'] === 'application/json',
        'Origin or type refused',
        403,
      )
      const ip = production
        ? (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()
        : req.socket.remoteAddress
      const b = await guards[i].read(ip, path, req.iterator({ destroyOnReturn: false }))
      const result = command({
        path,
        b,
        second,
        key: req.headers.authorization,
        queue,
        field,
        curator: process.env.CURATOR_KEY,
        paused,
      })
      json(result)
      publish()
    } catch (e) {
      if (!e.status) console.error(e.message)
      if (!req.complete) req.resume()
      if (e.status === 429) res.setHeader('Retry-After', '60')
      if (!res.headersSent) json({ error: e.status ? e.message : 'Internal failure' }, e.status || 500)
    }
  })
}
