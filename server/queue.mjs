import { features, plan, version, auditDue } from './ranking.mjs'
import assets from '../public/data/pack.json' with { type: 'json' }
import { position, boundaries, describe, matches, similarity, valid } from './roofs.mjs'
import { DatabaseSync } from '#sqlite'
import { randomUUID } from 'node:crypto'
import ref from './reference.json' with { type: 'json' }

export function demand(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
function validReview(v) {
  if (['change', 'same', 'unsure', 'skip'].includes(v)) return true
  const m = v?.mark
  return (
    v?.vote === 'change' &&
    Object.keys(v).length === 2 &&
    !!m &&
    Object.keys(m).length === 3 &&
    ['before', 'after'].includes(m.year) &&
    [m.x, m.y].every((n) => Number.isInteger(n) && n >= 0 && n < 128)
  )
}
const attribution =
  'Christchurch City Council / AAM NZ and Environment Canterbury / Aerial Surveys via LINZ · CC BY 4.0'
const collection = (name, features) => ({ type: 'FeatureCollection', name, attribution, features })
export const modes = ['review', 'compute']
const ids = ref.map((_, i) => i)
const average = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length
const risk = (xs) => average(xs.toSorted((a, b) => b - a).slice(0, 8)) / 255
export class Queue {
  constructor(file = ':memory:', clock = Date.now) {
    this.now = clock
    this.features = new Map()
    this.db = typeof file === 'string' ? new DatabaseSync(file) : file
    this.db.exec(`
   PRAGMA journal_mode=WAL;
   CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY,mode TEXT,expires INTEGER);
   CREATE TABLE IF NOT EXISTS leases (id TEXT PRIMARY KEY, session TEXT UNIQUE,mode TEXT,tile INTEGER,expires INTEGER,UNIQUE(mode,tile));
   CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, session TEXT,mode TEXT,tile INTEGER,payload TEXT,status TEXT,created INTEGER);
   CREATE UNIQUE INDEX IF NOT EXISTS final ON receipts(mode,tile) WHERE status='recorded';
   CREATE TABLE IF NOT EXISTS compute_claims (
     seq INTEGER PRIMARY KEY,id TEXT UNIQUE,session TEXT,tile INTEGER
   );
   INSERT OR IGNORE INTO compute_claims(id,session,tile)
     SELECT id,session,tile FROM receipts WHERE mode='compute' ORDER BY created,rowid;
   INSERT OR IGNORE INTO compute_claims(id,session,tile)
     SELECT id,session,tile FROM leases WHERE mode='compute';
   CREATE TABLE IF NOT EXISTS review_claims(seq INTEGER PRIMARY KEY,id TEXT UNIQUE,tile INTEGER,reason TEXT,created INTEGER);
   CREATE TABLE IF NOT EXISTS priority_events(seq INTEGER PRIMARY KEY,enabled INTEGER,details TEXT);
   CREATE TABLE IF NOT EXISTS findings (seq INTEGER PRIMARY KEY,finding TEXT,reason TEXT);
   CREATE TABLE IF NOT EXISTS decisions (seq INTEGER PRIMARY KEY,id TEXT,verdict TEXT,created INTEGER);
  `)
    const previous = this.one(
      "SELECT payload FROM receipts WHERE mode='compute' AND status='recorded' LIMIT 1",
    )
    if (previous && !valid(JSON.parse(previous.payload))) {
      this.db.close()
      throw Error(
        'Legacy compute receipts. Choose a fresh HIVE_DB and keep the original for the earlier pilot.',
      )
    }
  }
  all(sql, ...args) {
    return this.db.prepare(sql).all(...args)
  }
  one(sql, ...args) {
    return this.db.prepare(sql).get(...args)
  }
  run(sql, ...args) {
    return this.db.prepare(sql).run(...args)
  }
  atomic(f) {
    if (this.db.transactionSync) return this.db.transactionSync(f)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = f()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  clean() {
    const now = this.now()
    this.run('DELETE FROM leases WHERE expires<=?', now)
    this.run('DELETE FROM sessions WHERE expires<=?', now)
  }
  session({ mode, seconds, mb }) {
    demand(
      modes.includes(mode) && [30, 60, 180].includes(seconds) && mb === (mode === 'review' ? 5 : 50),
      'Invalid budget',
    )
    this.clean()
    demand(this.one('SELECT COUNT(*) n FROM sessions').n < 100, 'Session limit reached', 429)
    const id = randomUUID(),
      expires = this.now() + seconds * 1000
    this.run('INSERT INTO sessions VALUES (?,?,?)', id, mode, expires)
    return { id, expires }
  }
  stop(id) {
    this.run('DELETE FROM leases WHERE session=?', id)
    this.run('DELETE FROM sessions WHERE id=?', id)
    return { stopped: true }
  }
  // Derive stable mission-local numbers from claim order. Never expose bearer tokens.
  contributions(now) {
    const rows = this.all(`
      SELECT c.session,c.tile,r.status,l.expires FROM compute_claims c
      LEFT JOIN receipts r ON r.id=c.id
      LEFT JOIN leases l ON l.id=c.id ORDER BY c.seq`)
    const workers = new Map(),
      owners = new Map(),
      handoffs = new Map()
    for (const r of rows) {
      if (!workers.has(r.session)) workers.set(r.session, { number: workers.size + 1, completed: 0 })
      const w = workers.get(r.session),
        previous = owners.get(r.tile)
      if (previous && previous !== w.number)
        handoffs.set(r.tile, { tile: r.tile, from: previous, to: w.number, recovered: false })
      owners.set(r.tile, w.number)
      if (r.status === 'recorded') {
        w.completed++
        const transfer = handoffs.get(r.tile)
        if (transfer) transfer.recovered = true
      } else if (r.expires > now) w.tile = r.tile
    }
    const transfers = [...handoffs.values()]
    return {
      workers: [...workers.values()].filter((w) => w.completed || w.tile !== undefined),
      recovered: transfers.filter((t) => t.recovered).length,
      transfers: transfers.slice(-5).reverse(),
    }
  }
  state() {
    const now = this.now()
    const active = this.all('SELECT mode,tile,expires FROM leases WHERE expires>?', now)
    const done = this.all(
      "SELECT id,mode,tile,payload,created FROM receipts WHERE status='recorded' ORDER BY created",
    )
    const decisions = new Map(this.history().map((d) => [d.id, d]))
    const outputs = new Map()
    const tiles = ids.map((tile) => ({ tile }))
    for (const r of done) {
      const t = tiles[r.tile],
        p = JSON.parse(r.payload)
      if (r.mode === 'compute') {
        t.computeId = r.id
        outputs.set(r.tile, p)
        if (!this.features.has(r.tile)) this.features.set(r.tile, features(r.tile, p.after))
        Object.assign(t, describe(p), { score: Math.round(100 * risk(p.scores)) })
      } else {
        const d = decisions.get(r.id)
        t.vote = p.vote ?? p
        t.mark = p.mark
        t.verdict = d?.verdict ?? 'pending'
        t.revision = d?.seq ?? 0
        t.finding = t.verdict === 'confirmed' ? (d.finding ?? t.vote) : undefined
        t.reviewId = r.id
        t.follow = Boolean(d?.enabled)
      }
    }
    const seeds = tiles.filter((t) => t.finding === 'change')
    const ranked = tiles.filter(
      (t) => t.vote === undefined && !active.some((a) => a.mode === 'review' && a.tile === t.tile),
    )
    const anchors = seeds.filter((t) => outputs.has(t.tile))
    for (const t of ranked) {
      if (outputs.has(t.tile) && anchors.length)
        t.similarity =
          Math.round(
            1000 * Math.max(...anchors.map((a) => similarity(outputs.get(t.tile), outputs.get(a.tile)))),
          ) / 10
    }
    const related = ranked
      .filter((t) => t.similarity !== undefined)
      .sort((a, b) => b.similarity - a.similarity)
      .map((t) => t.tile)
    const follow = anchors.filter((a) => a.follow)
    const last = this.all('SELECT seq,tile FROM review_claims ORDER BY seq DESC LIMIT 4')
    const count = last[0]?.seq ?? 0
    const reviewOrder = plan(
      ranked,
      this.features,
      follow,
      last.reverse().map((r) => r.tile),
    )
    const ranking = {
      version,
      policy: follow.length ? 'assisted' : 'density',
      sources: follow.map((t) => t.tile),
      auditNext: auditDue(count),
      revision: this.one('SELECT MAX(seq) n FROM decisions').n ?? 0,
    }
    const unused = tiles.filter(
      (t) => t.score === undefined && !active.some((a) => a.tile === t.tile && a.mode === 'compute'),
    )
    return {
      tiles,
      contributions: this.contributions(now),
      active,
      open: { review: ranked.length, compute: unused.length },
      related,
      reviewOrder,
      ranking,
      computeOrder: unused.map((t) => t.tile),
      seeds: seeds.map((t) => t.tile),
      quarantined: this.one("SELECT COUNT(*) n FROM receipts WHERE status='quarantined'").n,
      nextExpiry: Math.min(...active.map((l) => l.expires), Infinity),
    }
  }
  lease(id) {
    return this.atomic(() => {
      this.clean()
      const s = this.one('SELECT * FROM sessions WHERE id=?', id)
      demand(s, 'Session expired', 410)
      const existing = this.one('SELECT id,tile,expires FROM leases WHERE session=?', id)
      if (existing) return { ...existing }
      const state = this.state(),
        order = state[s.mode + 'Order']
      if (!order.length) {
        // A final in-flight task may still be lost. Let the remaining volunteers
        // stay available within their original deadlines without locking a cell.
        if (s.mode === 'compute' && state.active.some((a) => a.mode === 'compute'))
          return { waiting: true }
        return { empty: true }
      }
      const review = s.mode === 'review'
      const audit = review && state.ranking.auditNext
      const tile = order[audit ? Math.floor(Math.random() * order.length) : 0]
      const lease = {
        id: randomUUID(),
        tile,
        expires: Math.min(this.now() + (review ? 60000 : 12000), s.expires),
      }
      this.run('INSERT INTO leases VALUES (?,?,?,?,?)', lease.id, id, s.mode, tile, lease.expires)
      if (!review)
        this.run('INSERT INTO compute_claims(id,session,tile) VALUES (?,?,?)', lease.id, id, tile)
      else
        this.run(
          'INSERT INTO review_claims(id,tile,reason,created) VALUES(?,?,?,?)',
          lease.id,
          tile,
          JSON.stringify({
            ...state.ranking,
            reason: audit ? 'random' : state.tiles[tile].priority ? state.ranking.policy : 'grid',
            priority: state.tiles[tile].priority,
          }),
          this.now(),
        )
      return lease
    })
  }
  submit(session, { id, tile, value }) {
    demand(typeof id === 'string' && ids.includes(tile) && value !== undefined, 'Missing task')
    const payload = JSON.stringify(value)
    return this.atomic(() => {
      const prior = this.one('SELECT * FROM receipts WHERE id=?', id)
      if (prior) {
        demand(
          prior.session === session && prior.tile === tile && prior.payload === payload,
          'Conflicting retry',
          409,
        )
        return { id, tile, status: prior.status }
      }
      const l = this.one('SELECT * FROM leases WHERE id=? AND session=? AND tile=?', id, session, tile)
      demand(l && l.expires > this.now(), 'Task expired or revoked', 409)
      let status = 'recorded'
      if (l.mode === 'compute') {
        demand(valid(value), 'Malformed or outdated model result')
        if (!matches(value, tile)) status = 'quarantined'
      } else {
        demand(validReview(value), 'Invalid review or location')
        if (value === 'skip') status = 'skipped'
      }
      this.run(
        'INSERT INTO receipts VALUES (?,?,?,?,?,?,?)',
        id,
        session,
        l.mode,
        tile,
        payload,
        status,
        this.now(),
      )
      this.run('DELETE FROM leases WHERE id=?', id)
      if (status === 'quarantined') this.stop(session)
      return { id, tile, status }
    })
  }
  history() {
    return this.all(
      'SELECT decisions.*,finding,reason,enabled FROM decisions LEFT JOIN findings USING(seq) LEFT JOIN priority_events USING(seq) ORDER BY seq',
    )
  }
  decide({ id, verdict, revision = 0, finding, follow = false, reason = 'visual' }) {
    demand(
      ['confirmed', 'rejected', 'pending'].includes(verdict) &&
        typeof id === 'string' &&
        ['visual', 'structure', 'shadow', 'alignment', 'unclear'].includes(reason),
      'Invalid decision',
    )
    return this.atomic(() => {
      const r = this.one("SELECT * FROM receipts WHERE id=? AND mode='review' AND status='recorded'", id)
      demand(r, 'Unknown report', 404)
      const current = this.one('SELECT MAX(seq) seq FROM decisions WHERE id=?', id).seq ?? 0
      demand(revision === current, 'Report changed. Reopen the cell before deciding.', 409)
      const p = JSON.parse(r.payload)
      const resolved = verdict === 'confirmed' ? (finding ?? p.vote ?? p) : null
      if (verdict === 'confirmed')
        demand(['change', 'same'].includes(resolved), 'No conclusive review', 409)
      else demand(finding === undefined, 'Unexpected finding')
      const before = this.state()
      demand(
        typeof follow === 'boolean' &&
          (!follow ||
            (resolved === 'change' && p.mark?.year === 'after' && before.tiles[r.tile].computeId)),
        'Follow-up requires a confirmed 2025 pin and a recorded model result',
      )
      const seq = Number(
        this.run('INSERT INTO decisions(id,verdict,created) VALUES (?,?,?)', id, verdict, this.now())
          .lastInsertRowid,
      )
      this.run('INSERT INTO findings VALUES(?,?,?)', seq, resolved, reason)
      this.run('INSERT INTO priority_events VALUES(?,?,?)', seq, Number(follow), '{}')
      const after = this.state()
      const details = {
        ...after.ranking,
        trigger: r.tile,
        reason,
        model: 'roof-v2',
        previous: before.ranking.policy,
        moves: after.reviewOrder.map((tile) => ({
          tile,
          from: before.tiles[tile].priority,
          to: after.tiles[tile].priority,
        })),
      }
      this.run('UPDATE priority_events SET details=? WHERE seq=?', JSON.stringify(details), seq)
      return { id, verdict, revision: seq }
    })
  }
  receipt(id) {
    const r = this.one(
      "SELECT id,tile,mode,created,status,payload FROM receipts WHERE id=? AND status='recorded'",
      id,
    )
    demand(r, 'Unknown receipt', 404)
    const { payload, ...meta } = r
    const data = JSON.parse(payload)
    return {
      ...meta,
      evidence: r.mode === 'compute' ? { model: data.version, ...describe(data) } : data,
      history: this.history().filter((d) => d.id === id),
    }
  }
  roofs() {
    if (!this.geometry) {
      const rows = this.all(
        "SELECT id,tile,payload FROM receipts WHERE mode='compute' AND status='recorded' ORDER BY tile",
      )
      demand(rows.length === ids.length, 'Complete all 48 model checks first', 409)
      this.geometry = boundaries(
        rows.map((r) => ({ id: r.id, tile: r.tile, value: JSON.parse(r.payload) })),
      )
    }
    return this.geometry
  }
  export(points = false) {
    const features = []
    for (const t of this.state().tiles) {
      if (t.finding !== 'change' || (points && !t.mark)) continue
      const id = t.reviewId
      const props = {
        tile: t.tile,
        receipt: id,
        decision: t.revision,
        report: t.vote,
        status: 'confirmed',
        kind: points ? 'reported location' : 'review area',
      }
      let geometry = { type: 'Polygon', coordinates: [ref[t.tile].polygon.toReversed()] }
      if (points) {
        const { x, y, year } = t.mark
        props.survey = year === 'before' ? '2015-16' : '2025'
        props.status = 'reported point in confirmed cell'
        geometry = {
          type: 'Point',
          coordinates: position([128 * (t.tile % 8) + x + 0.5, 128 * Math.floor(t.tile / 8) + y + 0.5]),
        }
      }
      features.push({ type: 'Feature', id, properties: props, geometry })
    }
    return collection(
      points ? 'HIVE · reported points in confirmed areas' : 'HIVE · confirmed review cells',
      features,
    )
  }
  audit() {
    return this.atomic(() => {
      const rows = this.all(
        "SELECT id,tile,mode,status,payload,created FROM receipts WHERE status!='skipped' ORDER BY created,rowid",
      )
      const receipts = rows.map(({ payload, ...row }) => ({ ...row, value: JSON.parse(payload) }))
      const complete =
        rows.filter((r) => r.mode === 'compute' && r.status === 'recorded').length === ids.length
      return {
        schema: 'hive-audit-1',
        survey: 'christchurch-2015-2025',
        assets,
        receipts,
        decisions: this.history(),
        rankingEvents: this.all('SELECT details FROM priority_events ORDER BY seq').map((r) =>
          JSON.parse(r.details),
        ),
        assignments: this.all('SELECT * FROM review_claims ORDER BY seq').map((r) => ({
          ...r,
          reason: JSON.parse(r.reason),
        })),
        areas: this.export(),
        points: this.export(true),
        candidates: complete ? this.roofs().geojson : null,
      }
    })
  }
}
