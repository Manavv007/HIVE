import { createServer } from 'node:http'
import { once } from 'node:events'
const reserved = []
// Only expose our own sockets, even when another app occupies the standard ports.
export async function reserve(i) {
  const server = (reserved[i] = createServer((_, res) => res.writeHead(503).end()))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}
export function listen(i, port, bind, role, handler) {
  if (reserved[i]) reserved[i].removeAllListeners('request').on('request', handler)
  else createServer(handler).listen(port, bind, () => console.log(role, 'http://localhost:' + port))
}
