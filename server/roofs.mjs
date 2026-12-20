import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { contours } from 'd3-contour'
import grid from './reference.json' with { type: 'json' }

export const expected = JSON.parse(gunzipSync(readFileSync(new URL('./masks.json.gz', import.meta.url))))
const dates = ['before', 'after']
const byte = (n) => Number.isInteger(n) && n >= 0 && n <= 255
const vector = (a, n) => Array.isArray(a) && a.length === n && a.every(byte)
const keys = (a, n) => a && typeof a === 'object' && !Array.isArray(a) && Object.keys(a).length === n
const maskOK = (s) =>
  typeof s === 'string' &&
  s.length === 2732 &&
  Buffer.from(s, 'base64').toString('base64') === s &&
  s.endsWith('=') &&
  !s.endsWith('==')
const popcount = Uint8Array.from({ length: 256 }, (_, i) => i.toString(2).replaceAll('0', '').length)
export function valid(v) {
  return (
    keys(v, 4) &&
    v.version === 'roof-v2' &&
    vector(v.scores, 64) &&
    dates.every((k) => {
      const d = v[k]
      return keys(d, 3) && maskOK(d.mask) && byte(d.uncertainty) && vector(d.embedding, 24)
    })
  )
}
function near(a, b) {
  const e = a.map((x, i) => Math.abs(x - b[i]))
  return Math.max(...e) <= 10 && e.reduce((s, x) => s + x, 0) <= 2 * a.length
}
export function matches(v, tile) {
  return (
    near(v.scores, grid[tile].scores) &&
    dates.every((k) => {
      const d = v[k],
        r = expected[tile][k]
      if (!near(d.embedding, r.embedding) || Math.abs(d.uncertainty - r.uncertainty) > 3) return false
      const a = Buffer.from(d.mask, 'base64'),
        b = Buffer.from(r.mask, 'base64')
      let errors = 0
      for (let i = 0; i < a.length; i++) errors += popcount[a[i] ^ b[i]]
      return errors <= 82
    })
  )
}

export function describe(v) {
  const area = (k) =>
    Math.round((Buffer.from(v[k].mask, 'base64').reduce((s, b) => s + popcount[b], 0) * 3600) / 16384)
  return {
    uncertainty: Math.round((100 * v.after.uncertainty) / 255),
    roofArea: [area('before'), area('after')],
  }
}
export function similarity(a, b) {
  const x = a.after.embedding,
    y = b.after.embedding
  return Math.min(
    1,
    x.reduce((s, v, i) => s + v * y[i], 0) / Math.max(1, Math.hypot(...x) * Math.hypot(...y)),
  )
}

export function position([x, y]) {
  const i = Math.min(7, Math.floor(x / 128)),
    j = Math.min(5, Math.floor(y / 128))
  const [a, b, c, d] = grid[j * 8 + i].polygon
  const u = x / 128 - i,
    v = y / 128 - j
  return a.map((_, k) =>
    Number(((1 - v) * ((1 - u) * a[k] + u * b[k]) + v * ((1 - u) * d[k] + u * c[k])).toFixed(8)),
  )
}
function signedArea(ring) {
  let sum = 0
  for (let i = 1; i < ring.length; i++) sum += ring[i - 1][0] * ring[i][1] - ring[i - 1][1] * ring[i][0]
  return sum / 2
}
// Remove only redundant vertices on straight runs. Preserve the marching-squares topology.
function compact(ring) {
  return ring.filter(([x, y], i) => {
    if (!i || i === ring.length - 1) return true
    const [a, b] = ring[i - 1],
      [c, d] = ring[i + 1]
    return (x - a) * (d - y) !== (y - b) * (c - x)
  })
}
function mosaic(rows, key) {
  const pixels = new Uint8Array(1024 * 768)
  for (const { tile, value } of rows) {
    const bits = Buffer.from(value[key].mask, 'base64')
    const origin = Math.floor(tile / 8) * 128 * 1024 + (tile % 8) * 128
    for (let i = 0; i < 16384; i++)
      pixels[origin + (i >> 7) * 1024 + (i % 128)] = (bits[i >> 3] >> (i % 8)) & 1
  }
  return pixels
}
// Compare the full masks before vectorizing. A 3 px square tolerance absorbs small offsets.
function novel(current, previous) {
  const result = new Uint8Array(current.length)
  for (let i = 0; i < current.length; i++) {
    if (!current[i] || previous[i]) continue
    const x = i % 1024,
      y = Math.floor(i / 1024)
    let overlap = false
    for (let j = Math.max(0, y - 3); j <= Math.min(767, y + 3) && !overlap; j++)
      for (let k = Math.max(0, x - 3); k <= Math.min(1023, x + 3); k++)
        if (previous[j * 1024 + k]) {
          overlap = true
          break
        }
    result[i] = overlap ? 0 : 1
  }
  return result
}
export function boundaries(rows) {
  const before = mosaic(rows, 'before'),
    after = mosaic(rows, 'after')
  const sources = new Map(rows.map((row) => [row.tile, row.id]))
  const paths = {},
    features = []
  for (const [kind, mask] of Object.entries({ before, after, unmatched: novel(after, before) })) {
    const shapes = contours().size([1024, 768]).thresholds([0.5])(mask)[0].coordinates
    paths[kind] = []
    for (const polygon of shapes) {
      const area = Math.abs(polygon.reduce((s, ring) => s + signedArea(ring), 0)) * (60 / 128) ** 2
      if (area < 10) continue
      const rings = polygon.map(compact)
      paths[kind].push(rings.map((r) => 'M' + r.join('L') + 'Z').join(''))
      // Include all source cells in the contour bounds plus the comparison halo.
      const halo = kind === 'unmatched' ? 3 : 0
      let left = 1024,
        right = 0,
        top = 768,
        bottom = 0
      for (const [x, y] of rings[0]) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
      const receipts = []
      for (
        let j = Math.max(0, Math.floor((top - halo) / 128));
        j < Math.min(6, Math.ceil((bottom + halo) / 128));
        j++
      )
        for (
          let i = Math.max(0, Math.floor((left - halo) / 128));
          i < Math.min(8, Math.ceil((right + halo) / 128));
          i++
        )
          receipts.push(sources.get(j * 8 + i))
      const properties = {
        receipts: receipts.join(','),
        model: 'roof-v2',
        status: 'unverified',
        kind,
        survey: kind === 'before' ? '2015-16' : '2025',
        area_m2: Math.round(area * 10) / 10,
      }
      features.push({
        type: 'Feature',
        id: kind + '-' + paths[kind].length,
        properties,
        geometry: { type: 'Polygon', coordinates: rings.map((r) => r.map(position)) },
      })
    }
  }
  return {
    paths,
    geojson: {
      type: 'FeatureCollection',
      name: 'HIVE · Unverified roof candidates',
      attribution:
        'Christchurch City Council / AAM NZ and Environment Canterbury / Aerial Surveys via LINZ. Model trained on Environment Canterbury / Landpro imagery and Crown copyright LINZ NZ Building Outlines. CC BY 4.0. Derived predictions.',
      features,
    },
  }
}
