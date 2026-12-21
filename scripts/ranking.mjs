import { readFileSync } from 'node:fs'
import { plan, features, score, sorted, diverse, auditDue, version } from '../server/ranking.mjs'
import assets from '../public/data/pack.json' with { type: 'json' }
const input = JSON.parse(
  readFileSync(process.argv.slice(2).find((a) => a !== '--check') ?? '.cache/roof/ranking.json'),
)
if (input.model !== assets['roof.onnx'].sha256) throw Error('Model mismatch')
const blocks = Object.entries(input.blocks)
const cells = blocks.flatMap(([, b], i) => b.predictions.map((p, j) => features(i * 48 + j, p)))
const missed = blocks.flatMap(([, b]) => b.missed)
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const repeats = 20
const results = {}
for (const policy of ['random', 'density', 'u', 'assisted']) {
  const stats = blocks.map(([name]) => ({ name, n: 0, next20: 0, next50: 0 }))
  for (const seed of cells.filter((c) => missed[c.tile])) {
    const pool = sorted(
      cells.filter((c) => c !== seed).map((c) => score(c, [seed])),
      policy === 'random' ? 'tile' : policy,
    )
    const row = stats[Math.floor(seed.tile / 48)]
    for (let t = 0; t < repeats; t++) {
      let state = 23 + seed.tile * repeats + t
      const open = pool.slice(),
        recent = [seed.tile]
      let found = 0
      for (let step = 1; step <= 50; step++) {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0
        const pick =
          policy === 'random' || auditDue(step)
            ? open[Math.floor((open.length * state) / 2 ** 32)]
            : policy === 'assisted'
              ? diverse(open, recent)
              : open[0]
        open.splice(open.indexOf(pick), 1)
        recent.push(pick.tile)
        found += missed[pick.tile]
        if (step === 20) row.next20 += found
      }
      row.next50 += found
      row.n++
    }
  }
  const mean = (key) => +(sum(stats.map((r) => r[key])) / sum(stats.map((r) => r.n))).toFixed(4)
  results[policy] = { next20: mean('next20'), next50: mean('next50'), bySeedBlock: stats }
}
const trigger = cells.find((c) => missed[c.tile])
const pool = cells
  .slice(0, 48)
  .filter((c) => c !== trigger)
  .map(({ tile }) => ({ tile }))
const order = plan(pool, new Map(cells.map((c) => [c.tile, c])), [trigger], [trigger.tile])
const example = {
  block: blocks[0][0],
  trigger: trigger.tile,
  rows: order
    .map((tile) => ({ tile, ...pool.find((c) => c.tile === tile).priority }))
    .filter((r) => r.rank <= 3 || r.baseRank <= 3),
}
const report =
  JSON.stringify(
    {
      version,
      model: input.model,
      cells: cells.length,
      missed: sum(missed),
      seeds: missed.filter(Boolean).length,
      repeats,
      example,
      results,
    },
    null,
    2,
  ) + '\n'
if (process.argv.includes('--check') && report !== readFileSync('geo/roof/ranking.json', 'utf8'))
  throw Error('Replay changed')
process.stdout.write(report)
