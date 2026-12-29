import { execFileSync } from 'node:child_process'
import { mkdirSync, cpSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { loadPack } from '../server/publisher.mjs'
import expected from '../server/masks.mjs'
const account = process.env.HIVE_SUBDOMAIN
if (!/^[a-z0-9][a-z0-9-]{0,60}[a-z0-9]$/.test(account || ''))
  throw Error('Set HIVE_SUBDOMAIN to your workers.dev account label')
const roles = ['evidence', 'field', 'mission', 'host']
const links = Object.fromEntries(
  roles.map((role) => [role, 'https://hive-' + role + '.' + account + '.workers.dev']),
)
for (const role of roles) process.env[role.toUpperCase() + '_ORIGIN'] = links[role]
for (const key of Object.keys(process.env)) if (key.startsWith('HIVE_')) delete process.env[key]
process.env.VITE_HIVE_POLL = '1'
execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], { stdio: 'inherit' })
const release = JSON.parse(readFileSync('dist/release.json'))
const { pack, release: version } = loadPack('dist/sites/field/release')
rmSync('.edge', { recursive: true, force: true })
mkdirSync('.edge')
const save = (name, obj) => writeFileSync('.edge/' + name + '.json', JSON.stringify(obj, null, 2))
save('masks', expected)
save('build', { links, commit: release.commit, built: release.built, field: { pack, release: version } })
for (const role of roles) {
  const folder = '.edge/' + role
  cpSync('dist', folder, {
    recursive: true,
    filter: (p) => !['dist/sites', 'dist/release.json'].includes(p.replaceAll('\\', '/')),
  })
  cpSync('dist/sites/' + role, folder, { recursive: true })
  save(role, {
    name: 'hive-' + role,
    main: '../edge/worker.mjs',
    compatibility_date: '2026-11-01',
    compatibility_flags: ['nodejs_compat'],
    workers_dev: true,
    preview_urls: false,
    vars: { ROLE: role },
    assets: { directory: './' + role, binding: 'ASSETS', run_worker_first: true, html_handling: 'none' },
    durable_objects: {
      bindings: [
        { name: 'STORE', class_name: 'Coordinator' },
        ...(role === 'mission' ? [{ name: 'ROOMS', class_name: 'Rehearsal' }] : []),
      ],
    },
    migrations: [
      { tag: 'v1', new_sqlite_classes: ['Coordinator'] },
      ...(role === 'mission' ? [{ tag: 'v2', new_sqlite_classes: ['Rehearsal'] }] : []),
    ],
  })
  console.log(role, links[role])
}
