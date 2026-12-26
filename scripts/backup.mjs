import { backup, DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
export async function snapshot(source, target) {
  const db = new DatabaseSync(source, { readOnly: true })
  try {
    await backup(db, target)
  } finally {
    db.close()
  }
  const copy = new DatabaseSync(target, { readOnly: true })
  try {
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  } finally {
    copy.close()
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2]
  assert(
    out && process.env.HIVE_DB && process.env.HIVE_FIELD_DB,
    'Supply an unused backup directory and both database paths',
  )
  process.umask(0o077)
  mkdirSync(out, { mode: 0o700 })
  await snapshot(process.env.HIVE_DB, join(out, 'mission.sqlite'))
  await snapshot(process.env.HIVE_FIELD_DB, join(out, 'field.sqlite'))
  console.log('Both SQLite copies passed integrity checks. Keep the directory private.')
}
