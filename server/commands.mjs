import { demand } from './queue.mjs'
export function command({ path, b, second, key, queue, field, curator, paused }) {
  if (path === '/api/session' || (second && b.action === 'start'))
    demand(!paused('pause'), 'New sessions paused', 503)
  if (second) {
    demand(path === '/api/review', 'Unknown API', 404)
    return field.submit(b)
  }

  let result
  if (path === '/api/decide' || path === '/api/audit') {
    demand(curator && key === 'Bearer ' + curator, 'Curator access required', 403)
    if (path === '/api/audit') return queue.audit()
    demand(Number.isSafeInteger(b.revision), 'Decision revision required')
    result = queue.decide(b)
  } else if (path === '/api/session') result = queue.session(b)
  else {
    demand(key?.startsWith('Bearer '), 'Session required', 401)
    const sid = key.slice(7)
    if (path === '/api/stop') result = queue.stop(sid)
    else if (path === '/api/lease') {
      result = queue.lease(sid)
      if (result.waiting) return result
      if (!result.empty) result.remainingMs = Math.max(0, result.expires - Date.now())
    } else if (path === '/api/result') result = queue.submit(sid, b)
    else demand(false, 'Unknown API', 404)
  }
  return result
}
