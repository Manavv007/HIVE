import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { reserve } from '../server/listeners.mjs'
const children = new Set()
process.on('exit', () => {
  for (const child of children) child.kill()
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0))
function tunnel(port) {
  return new Promise((accept, reject) => {
    const child = spawn(
      'cloudflared',
      ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + port],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    )
    children.add(child)
    const timeout = setTimeout(
      () => reject(Error('Tunnel timed out. Check your network and cloudflared configuration.')),
      60000,
    )
    let log = ''
    function parse(chunk) {
      log = (log + chunk).slice(-8192)
      const url = log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i)?.[0]
      if (url) {
        clearTimeout(timeout)
        accept(url)
      }
    }
    child.stdout.on('data', parse)
    child.stderr.on('data', parse)
    child.on('error', reject)
    child.on('exit', () => {
      console.error('Tunnel closed. Stopping demo.')
      process.exit(1)
    })
  })
}
for (const key of Object.keys(process.env))
  if (key.startsWith('HIVE_') || ['CURATOR_KEY', 'PORT'].includes(key)) delete process.env[key]
mkdirSync('.local', { recursive: true })
const dir = mkdtempSync(resolve('.local/demo-'))
Object.assign(process.env, {
  HIVE_PUBLIC: '1',
  HIVE_DB: join(dir, 'mission.sqlite'),
  HIVE_FIELD_DB: join(dir, 'field.sqlite'),
  HIVE_CONTROL_DIR: dir,
})
const names = ['MISSION', 'HOST', 'EVIDENCE', 'FIELD']
console.log('Preparing four temporary public sites. Demo data directory', dir)
for (const [i, name] of names.entries()) process.env[name + '_ORIGIN'] = await tunnel(await reserve(i))
await new Promise((ok, fail) => {
  const build = spawn(process.execPath, [process.env.npm_execpath, 'run', 'build'], { stdio: 'inherit' })
  children.add(build)
  build.on('error', fail)
  build.on('exit', (code) => {
    children.delete(build)
    code === 0 ? ok() : fail(Error('Demo build failed'))
  })
})
await import('../server/start.mjs')
console.log(
  'Open',
  process.env.HOST_ORIGIN + '/starter.html',
  'after tunnel DNS propagates. Ctrl+C stops sharing.',
)
for (const name of names) console.log(name, process.env[name + '_ORIGIN'])
