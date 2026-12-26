import { isAbsolute, resolve } from 'node:path'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
export const production = process.env.HIVE_PUBLIC === '1'
export const origins = ['MISSION', 'HOST', 'EVIDENCE', 'FIELD'].map(
  (name) => process.env[name + '_ORIGIN'],
)
export const release = JSON.parse(readFileSync('dist/release.json'))
export const paused = (name) => existsSync(join(process.env.HIVE_CONTROL_DIR || '.local', name))
if (production) {
  if (
    new Set(origins).size !== 4 ||
    !origins.every((o) => o?.startsWith('https://') && new URL(o).origin === o)
  )
    throw Error('Four distinct HTTPS origins required')
  if (process.env.PORT && process.env.PORT !== '4173') throw Error('Use standard proxy ports')
  if (
    process.env.HIVE_LOCAL_MODEL === '1' ||
    !isAbsolute(process.env.HIVE_CONTROL_DIR || '') ||
    !existsSync(process.env.HIVE_CONTROL_DIR) ||
    resolve(process.env.HIVE_DB || '') === resolve(process.env.HIVE_FIELD_DB || '') ||
    ![process.env.HIVE_DB, process.env.HIVE_FIELD_DB].every((p) => isAbsolute(p || ''))
  )
    throw Error('Configure persistent databases, controls and visitor-funded routing')
  for (const [file, hash] of Object.entries(release.files)) {
    if (
      createHash('sha256')
        .update(readFileSync(join('dist', file)))
        .digest('hex') !== hash
    )
      throw Error('Release changed: ' + file)
  }
  const keys = ['mission', 'host', 'evidence', 'field']
  for (const key of keys) {
    const config = JSON.parse(readFileSync('dist/sites/' + key + '/config.js', 'utf8').split(' = ')[1])
    if (
      config.localInference ||
      keys.some((k, i) => !(key === 'host' && k === 'mission') && config.links[k] !== origins[i])
    )
      throw Error('Rebuild with matching public origins and no local inference')
  }
}
