import { similarity } from './roofs.mjs'

export const version = 'follow-up-v1'
export const auditDue = (count) => count % 5 === 4
// A gap is background flanked by predicted roof on opposite sides within 12px.
// A proxy for interrupted roof shapes, never an observed missing building.
export function features(tile, after) {
  const mask = Buffer.from(after.mask, 'base64')
  const bit = (i) => (mask[i >> 3] >> (i & 7)) & 1
  const gaps = new Uint8Array(16384)
  let area = 0
  for (const step of [1, 128]) {
    for (let line = 0; line < 128; line++) {
      let last = -128
      const base = step === 1 ? line * 128 : line
      for (let i = 0; i < 128; i++) {
        if (!bit(base + i * step)) continue
        if (step === 1) area++
        for (let j = Math.max(last + 1, i - 12); j < Math.min(i, last + 13); j++)
          gaps[base + j * step] = 1
        last = i
      }
    }
  }
  return {
    tile,
    after,
    u: after.uncertainty / 255,
    density: area / 16384,
    gap: gaps.reduce((a, b) => a + b, 0) / Math.max(1, 16384 - area),
  }
}

export function score(cell, seeds) {
  let match = -1,
    source
  for (const seed of seeds) {
    const sim = similarity(cell, seed)
    if (sim > match) {
      match = sim
      source = seed.tile
    }
  }
  return {
    ...cell,
    source,
    match,
    assisted: source === undefined ? cell.u : 0.45 * match + 0.3 * cell.u + 0.25 * cell.gap,
  }
}

const zone = (i) => Math.floor(i / 16) * 4 + Math.floor((i % 8) / 2)
export function sorted(rows, policy) {
  return rows.toSorted((a, b) => b[policy] - a[policy] || a.tile - b.tile)
}
// Limit a 2x2 neighbourhood to two of the last five picks where possible.
export function diverse(rows, recent) {
  const count = new Map()
  for (const id of recent.slice(-4)) count.set(zone(id), (count.get(zone(id)) ?? 0) + 1)
  const preferred = rows.find(
    (r) => (count.get(zone(r.tile)) ?? 0) < 2 && zone(r.tile) !== zone(recent.at(-1)),
  )
  return preferred ?? rows.find((r) => (count.get(zone(r.tile)) ?? 0) < 2) ?? rows[0]
}

// Return a preview conditional on no intervening claims or random audits.
export function plan(open, computed, anchors, recent) {
  const seeds = anchors.map((t) => computed.get(t.tile))
  const rows = open.filter((t) => computed.has(t.tile)).map((t) => score(computed.get(t.tile), seeds))
  const baseline = sorted(rows, 'density')
  const pending = seeds.length ? sorted(rows, 'assisted') : baseline.slice()
  const order = [],
    history = recent.slice()
  while (pending.length) {
    const r = seeds.length ? diverse(pending, history) : pending[0]
    pending.splice(pending.indexOf(r), 1)
    history.push(r.tile)
    order.push(r.tile)
    const t = open.find((t) => t.tile === r.tile)
    const pct = (n) => Math.round(1000 * n) / 10
    t.priority = {
      baseRank: baseline.indexOf(r) + 1,
      rank: order.length,
      source: r.source,
      density: pct(r.density),
      gap: pct(r.gap),
      similarity: r.source === undefined ? undefined : pct(r.match),
      score: pct(seeds.length ? r.assisted : r.density),
    }
  }
  return order.concat(open.filter((t) => !computed.has(t.tile)).map((t) => t.tile))
}
