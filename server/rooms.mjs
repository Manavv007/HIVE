import { randomUUID } from 'node:crypto'
import { Queue, demand } from './queue.mjs'
import { command } from './commands.mjs'
export const lifetime = 3600000
export function roomRoute(path) {
  const m =
    /^\/api\/rooms\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\/(state|outlines|session|lease|result|stop)$/.exec(
      path,
    )
  return m && { id: m[1], path: '/api/' + m[2] }
}
export class Rooms {
  constructor(now = Date.now) {
    this.now = now
    this.rooms = new Map()
  }
  clean() {
    for (const [id, r] of this.rooms)
      if (r.expires <= this.now()) {
        r.queue.db.close()
        this.rooms.delete(id)
      }
  }
  create() {
    this.clean()
    demand(this.rooms.size < 48, 'Rehearsal rooms full', 429)
    const id = randomUUID(),
      expires = this.now() + lifetime
    this.rooms.set(id, { queue: new Queue(), expires })
    return { id, expires }
  }
  get(id) {
    this.clean()
    const room = this.rooms.get(id)
    demand(room, 'Room expired or unavailable', 410)
    return room
  }
}
export async function handleRoom({ room, route, method, guard, ip, stream, key, paused }) {
  const { queue, expires } = room
  demand(expires > Date.now(), 'Room expired', 410)
  const path = route.path
  if (method === 'GET' && path === '/api/state')
    return { ...queue.state(), issued: Date.now(), expires, rehearsal: true }
  if (method === 'GET' && path === '/api/outlines') return queue.roofs().paths
  demand(method === 'POST', 'Method not allowed', 405)
  const b = await guard.read(ip, path, stream)
  demand(expires > Date.now(), 'Room expired', 410)
  return command({ path, b, key, queue, paused })
}
