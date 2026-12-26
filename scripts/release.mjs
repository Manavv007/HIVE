import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const licenses = [readFileSync('NOTICE', 'utf8')]
for (const [path, item] of Object.entries(JSON.parse(readFileSync('package-lock.json')).packages)) {
  if (!path || item.dev || !existsSync(path)) continue
  const files = readdirSync(path).filter((f) => /^(licen[cs]e|notice|ofl|copyright)([.-]|$)/i.test(f))
  licenses.push(
    [path, item.version, item.license, ...files.map((f) => readFileSync(join(path, f), 'utf8'))].join(
      '\n',
    ),
  )
}
writeFileSync(
  'dist/notices.txt',
  licenses.join('\n\n----\n\n') + '\n' + readFileSync('.cache/cognizant/LICENSE', 'utf8'),
)
const files = {}
for (const f of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue
  const name = join(f.parentPath, f.name).slice(5).replaceAll('\\', '/')
  if (name === 'release.json') continue
  files[name] = hash(join('dist', name))
}
for (const [name, spec] of Object.entries(JSON.parse(readFileSync('public/data/pack.json')))) {
  if (files['data/' + name] !== spec.sha256) throw Error('Asset mismatch ' + name)
}
const release = {
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  built: new Date().toISOString(),
  files,
}
writeFileSync('dist/release.json', JSON.stringify(release, null, 2))
console.log('Release', release.commit, Object.keys(files).length, 'files')
