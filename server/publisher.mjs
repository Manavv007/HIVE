import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from '#sqlite'

const digest = (data) => createHash('sha256').update(data).digest('hex')
function requireThat(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
const exact = (obj, fields) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).sort().join(' ') === fields.split(' ').sort().join(' ')
const date = (s) => typeof s === 'string' && Number.isFinite(Date.parse(s))
export function validate(pack, bytes, now = Date.now()) {
  requireThat(
    exact(
      pack,
      'schema id version title survey expires credit license source operation model budgetMB boxes asset',
    ) &&
      pack.schema === 1 &&
      typeof pack.id === 'string' &&
      /^[a-z][a-z0-9-]{1,47}$/.test(pack.id) &&
      Number.isSafeInteger(pack.version) &&
      pack.version > 0,
    'Invalid pack header',
  )
  requireThat(
    [pack.title, pack.credit].every(
      (s) => typeof s === 'string' && /^[\p{L}\p{M}\d ·/(),.'-]{2,180}$/u.test(s),
    ) &&
      pack.license === 'CC BY 4.0' &&
      typeof pack.source === 'string' &&
      /^https:\/\/data\.source\.coop\/open-cities\/ai-challenge\/train_tier_1\/[a-z]{3}\/[a-f0-9]{6}\/[a-f0-9]{6}\.json$/.test(
        pack.source,
      ),
    'Unapproved source or credits',
  )
  requireThat(
    date(pack.survey) &&
      new Date(pack.survey).toISOString().slice(0, 10) === pack.survey &&
      Date.parse(pack.survey) <= now &&
      date(pack.expires) &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(pack.expires) &&
      Date.parse(pack.expires) > now,
    'Invalid or expired survey',
  )
  requireThat(
    pack.operation === 'roof-visibility' && pack.model === null && pack.budgetMB === 5,
    'Unsupported task',
  )
  const a = pack.asset
  requireThat(
    exact(a, 'file bytes sha256') &&
      a.file === 'atlas.webp' &&
      a.bytes === bytes.length &&
      a.bytes < 1000000 &&
      a.sha256 === digest(bytes),
    'Unexpected file, size or checksum',
  )
  requireThat(
    bytes.subarray(0, 4).toString() === 'RIFF' &&
      bytes.subarray(8, 16).toString() === 'WEBPVP8 ' &&
      bytes.readUInt32LE(4) + 8 === bytes.length &&
      bytes.readUInt16LE(26) === 1280 &&
      bytes.readUInt16LE(28) === 960,
    'Expected 1280 by 960 WebP',
  )
  requireThat(
    Array.isArray(pack.boxes) &&
      pack.boxes.length === 12 &&
      new Set(pack.boxes.map((b) => JSON.stringify(b))).size === 12 &&
      pack.boxes.every(
        (b) =>
          Array.isArray(b) &&
          b.length === 4 &&
          b.every(Number.isFinite) &&
          b[0] >= -180 &&
          b[0] < b[2] &&
          b[2] <= 180 &&
          b[1] >= -90 &&
          b[1] < b[3] &&
          b[3] <= 90,
      ),
    'Invalid bounds',
  )
  return pack.id + '-v' + pack.version + '-' + digest(JSON.stringify(pack)).slice(0, 16)
}
export function loadPack(root = 'examples/publisher') {
  const pack = JSON.parse(readFileSync(root + '/pack.json'))
  const bytes = readFileSync(root + '/atlas.webp')
  return { pack, bytes, release: validate(pack, bytes) }
}
export class Publisher {
  constructor({ pack, release }, file = ':memory:', clock = Date.now) {
    this.pack = pack
    this.release = release
    this.now = clock
    this.db = typeof file === 'string' ? new DatabaseSync(file) : file
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS reviews (release TEXT,tile INTEGER,token TEXT UNIQUE,expires INTEGER,vote TEXT,PRIMARY KEY(release,tile))',
    )
  }
  current() {
    requireThat(this.now() < Date.parse(this.pack.expires), 'Mission expired', 410)
    return this.db
      .prepare('SELECT * FROM reviews WHERE release=? AND (vote IS NOT NULL OR expires>?) ORDER BY tile')
      .all(this.release, this.now())
  }
  state() {
    const rows = this.current()
    return {
      open: { review: this.pack.boxes.length - rows.length, compute: 0 },
      completed: rows.filter((r) => r.vote).length,
    }
  }
  submit(body) {
    requireThat(body.release === this.release, 'Mission changed. Reload before participating.', 409)
    const rows = this.current()
    if (body.action === 'start') {
      requireThat(
        exact(body, 'release action seconds mb') && body.seconds === 60 && body.mb === 5,
        'Select a 60 second review with 5 MB available',
      )
      const tile = this.pack.boxes.findIndex((_, i) => !rows.some((r) => r.tile === i))
      requireThat(tile >= 0, 'No open cells. Try again later.', 409)
      const token = randomUUID(),
        expires = this.now() + 60000
      const result = this.db
        .prepare(
          'INSERT INTO reviews VALUES(?,?,?,?,NULL) ON CONFLICT(release,tile) DO UPDATE SET token=excluded.token, expires=excluded.expires WHERE vote IS NULL AND expires<=?',
        )
        .run(this.release, tile, token, expires, this.now())
      requireThat(result.changes > 0, 'Already claimed', 409)
      return { tile, token, expires }
    }
    const row = rows.find((r) => r.token === body.token)
    requireThat(row, 'Review expired', 410)
    if (body.action === 'stop' && !row.vote) {
      this.db.prepare('DELETE FROM reviews WHERE token=? AND vote IS NULL').run(row.token)
      return { stopped: true }
    }
    requireThat(
      body.action === 'vote' &&
        exact(body, 'release action token vote') &&
        ['visible', 'none', 'unclear'].includes(body.vote),
      'Invalid observation',
    )
    if (!row.vote)
      this.db
        .prepare('UPDATE reviews SET vote=? WHERE token=? AND vote IS NULL')
        .run(body.vote, row.token)
    const saved = this.db.prepare('SELECT vote FROM reviews WHERE token=?').get(row.token)
    requireThat(saved?.vote === body.vote, 'Already recorded', 409)
    return { tile: row.tile, vote: saved.vote }
  }
  export() {
    return {
      type: 'FeatureCollection',
      attribution: this.pack.credit + ' · ' + this.pack.license,
      source: this.pack.source,
      features: this.current()
        .filter((r) => r.vote)
        .map(({ tile, vote }) => {
          const [w, s, e, n] = this.pack.boxes[tile]
          return {
            type: 'Feature',
            id: tile,
            properties: {
              release: this.release,
              observation: vote,
              survey: this.pack.survey,
              status: 'unverified',
            },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [w, s],
                  [e, s],
                  [e, n],
                  [w, n],
                  [w, s],
                ],
              ],
            },
          }
        }),
    }
  }
}
