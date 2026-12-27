import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { features, plan, sorted, auditDue, version } from '../server/ranking.mjs'
import pack from '../public/data/pack.json' with { type: 'json' }

// For each prefix track the distribution of how many members remain.
// A priority pick consumes one if possible. An audit samples uniformly.
export function inclusion(n, audit = auditDue) {
  const weights = Array.from({ length: n }, () => [])
  for (let k = 1; k <= n; k++) {
    let probability = Array(k + 1).fill(0)
    probability[k] = 1
    for (let step = 0; step < n; step++) {
      const next = Array(k + 1).fill(0)
      probability.forEach((p, left) => {
        if (!p) return
        const take = audit(step) ? left / (n - step) : Number(left > 0)
        next[left] += p * (1 - take)
        if (left) next[left - 1] += p * take
      })
      probability = next
      const inspected = k - next.reduce((sum, p, left) => sum + p * left, 0)
      // Difference from the preceding prefix gives this rank's probability.
      const row = weights[step]
      row.push(inspected - row.reduce((a, b) => a + b, 0))
    }
  }
  return weights
}

export function compare(input) {
  assert.equal(input.model, pack['roof.onnx'].sha256)
  assert.deepEqual(Object.keys(input.blocks).sort(), ['023034', '025025', '027019', '029031'])
  const weights = inclusion(48)
  const blocks = {}
  for (const [name, { predictions, missed }] of Object.entries(input.blocks)) {
    assert.equal(predictions.length, 48)
    assert.equal(missed.length, 48)
    assert(missed.every((x) => Number.isSafeInteger(x) && x >= 0))
    const rows = predictions.map((p, i) => features(i, p))
    const grid = rows.map((r) => r.tile)
    const density = plan(
      grid.map((tile) => ({ tile })),
      new Map(rows.map((r) => [r.tile, r])),
      [],
      [],
    )
    const uncertainty = sorted(rows, 'u').map((r) => r.tile)
    const total = missed.reduce((a, b) => a + b, 0)
    const round = (x) => +x.toFixed(6)
    const curve = (order) =>
      weights.map((w) => round(order.reduce((sum, id, i) => sum + missed[id] * w[i], 0)))
    blocks[name] = {
      total,
      density: curve(density),
      uncertainty: curve(uncertainty),
      grid: curve(grid),
      random: grid.map((i) => round((total * (i + 1)) / 48)),
    }
  }
  return { model: input.model, version, blocks }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const input = JSON.parse(readFileSync('.cache/roof/ranking.json', 'utf8'))
  const json = JSON.stringify(compare(input), null, 2) + '\n'
  if (process.argv.includes('--check')) assert.equal(json, readFileSync('geo/roof/impact.json', 'utf8'))
  else process.stdout.write(json)
}
