import { createGzip } from 'node:zlib'
import { createServer } from 'node:http'
import { existsSync, statSync, createReadStream, mkdirSync } from 'node:fs'
import { extname } from 'node:path'
import { loadPack, Publisher } from './publisher.mjs'
import { Queue, demand } from './queue.mjs'
const port = Number(process.env.PORT || 4173)
const bind = '127.0.0.1'
mkdirSync('.local', { recursive: true })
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
const buckets = new Map()
setInterval(() => {
  buckets.clear()
  queue.clean()
}, 60000).unref()
for (const [i, role] of pages.entries()) {
  createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    function json(data, status = 200) {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    try {
      demand(
        ['localhost', '127.0.0.1'].some((host) => req.headers.host === host + ':' + (port + i)),
        'Unrecognized local host',
        403,
      )
      const path = req.url
      demand(['GET', 'POST'].includes(req.method), 'Method not allowed', 405)
      if (req.method === 'GET' && !path.startsWith('/api/')) return serve(role, req, res)
      const second = role === 'field'
      demand(role === 'mission' || second, 'Mission API only', 404)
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
        req.headers.origin === 'http://' + req.headers.host &&
          req.headers['content-type'] === 'application/json',
        'Origin or type refused',
        403,
      )
      const ip = req.socket.remoteAddress,
        n = (buckets.get(ip) || 0) + 1
      buckets.set(ip, n)
      demand(n < 500 || path === '/api/stop', 'Too many requests', 429)
      let raw = ''
      for await (const buf of req) {
        raw += buf
        demand(raw.length <= (path === '/api/result' ? 7168 : 2048), 'Body too large', 413)
      }
      let b
      try {
        b = JSON.parse(raw)
      } catch {
        demand(false, 'Invalid JSON')
      }
      demand(b && typeof b === 'object', 'Expected object')
      if (second) {
        demand(path === '/api/review', 'Unknown API', 404)
        return json(field.submit(b))
      }
      const key = req.headers.authorization
      let result
      if (path === '/api/decide' || path === '/api/audit') {
        demand(
          process.env.CURATOR_KEY && key === 'Bearer ' + process.env.CURATOR_KEY,
          'Curator access required',
          403,
        )
        if (path === '/api/audit') return json(queue.audit())
        demand(Number.isSafeInteger(b.revision), 'Decision revision required')
        result = queue.decide(b)
      } else if (path === '/api/session') result = queue.session(b)
      else {
        demand(key?.startsWith('Bearer '), 'Session required', 401)
        const sid = key.slice(7)
        if (path === '/api/stop') result = queue.stop(sid)
        else if (path === '/api/lease') {
          result = queue.lease(sid)
          if (result.waiting) return json(result)
          if (!result.empty) result.remainingMs = Math.max(0, result.expires - Date.now())
        } else if (path === '/api/result') result = queue.submit(sid, b)
        else demand(false, 'Unknown API', 404)
      }
      json(result)
      publish()
    } catch (e) {
      if (!e.status) console.error(e.message)
      if (!res.headersSent) json({ error: e.status ? e.message : 'Internal failure' }, e.status || 500)
    }
  }).listen(port + i, bind, () => console.log(role, 'http://localhost:' + (port + i)))
}
