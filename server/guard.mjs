import { demand } from './queue.mjs'

const fields = new Map([
  ['/api/rooms', []],
  ['/api/session', ['mode', 'seconds', 'mb']],
  ['/api/lease', []],
  ['/api/stop', []],
  ['/api/result', ['id', 'tile', 'value']],
  ['/api/audit', []],
  ['/api/decide', ['id', 'verdict', 'revision', 'finding', 'follow', 'reason']],
])

// Per coordinator. Discard stale counters on the next counted request.
export class Guard {
  constructor(now = Date.now, capacity = 4096) {
    this.now = now
    this.capacity = capacity
    this.clients = new Map()
  }
  take(ip, bucket, max) {
    const minute = Math.floor(this.now() / 60000)
    if (this.minute !== minute) {
      this.minute = minute
      this.clients.clear()
    }
    let entry = this.clients.get(ip)
    if (!entry) {
      demand(this.clients.size < this.capacity, 'Busy. Retry later.', 429)
      entry = { writes: 0, starts: 0, curator: 0, rooms: 0 }
      this.clients.set(ip, entry)
    }
    demand(++entry[bucket] <= max, 'Too many requests', 429)
  }
  async read(ip, path, stream) {
    // Field stop shares its route with start and vote. Classify after bounded parsing.
    const review = path === '/api/review'
    if (!review && path !== '/api/stop') this.take(ip, 'writes', 500)
    if (path === '/api/decide' || path === '/api/audit') this.take(ip, 'curator', 20)
    const limit = path === '/api/result' ? 7168 : 2048
    demand(stream, 'Missing body')
    const bytes = new Uint8Array(limit)
    let size = 0
    for await (const chunk of stream) {
      demand(size + chunk.byteLength <= limit, 'Body too large', 413)
      bytes.set(chunk, size)
      size += chunk.byteLength
    }
    let b
    try {
      b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
    } catch {
      demand(false, 'Invalid JSON')
    }
    demand(b && typeof b === 'object' && !Array.isArray(b), 'Expected object')
    if (review && b.action !== 'stop') this.take(ip, 'writes', 500)
    if (path === '/api/session' || (review && b.action === 'start')) this.take(ip, 'starts', 30)
    const allowed = fields.get(path)
    if (allowed)
      demand(
        Object.keys(b).every((key) => allowed.includes(key)),
        'Unexpected field',
      )
    return b
  }
}
