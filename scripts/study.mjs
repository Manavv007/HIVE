import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { features, plan, auditDue } from '../server/ranking.mjs'
import masks from '../server/masks.mjs'
import pack from '../public/data/pack.json' with { type: 'json' }

const ids = Array.from({ length: 48 }, (_, i) => i)
const computed = new Map(ids.map((i) => [i, features(i, masks[i].after)]))
function schedule(code) {
  let seed = 157 + Math.floor((code - 1) / 4)
  function take(pool) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return pool.splice(Math.floor((seed * pool.length) / 2 ** 32), 1)[0]
  }
  if (code === 0) {
    const pool = ids.slice()
    return [{ method: 'mapper', tiles: ids.map(() => take(pool)) }]
  }
  const groups = [[], []]
  // Keep adjacent pairs balanced between two disjoint candidate pools.
  for (let i = 0; i < 48; i += 2) {
    const pair = [i, i + 1]
    groups[0].push(take(pair))
    groups[1].push(pair[0])
  }
  const density = plan(
    groups[(code - 1) % 2].map((tile) => ({ tile })),
    computed,
    [],
    [],
  )
  const random = groups[code % 2].slice()
  const rounds = [
    {
      method: 'density',
      tiles: ids.slice(0, 8).map((i) => (auditDue(i) ? take(density) : density.shift())),
    },
    { method: 'random', tiles: ids.slice(0, 8).map(() => take(random)) },
  ]
  return (code - 1) % 4 < 2 ? rounds : rounds.reverse()
}
export function makeStudy(code) {
  assert(Number.isInteger(code) && code >= 0 && code <= 999, 'Use 0 for mapper or 1–999 for volunteers')
  const rounds = schedule(code)
  const pictures = ['before.webp', 'after.webp'].map((file) => {
    const bytes = readFileSync('public/data/' + file)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), pack[file].sha256)
    return 'data:image/webp;base64,' + bytes.toString('base64')
  })
  const plan = rounds.map((r) => r.tiles)
  const version = createHash('sha256')
    .update(JSON.stringify({ pack, masks, study: 1 }))
    .digest('hex')
  const html = readFileSync('study/session.html', 'utf8').replace('/*INPUT*/', () =>
    JSON.stringify({ version, code, plan, pictures }),
  )
  return { html, plan, version }
}
export function summarize(files) {
  const { version } = makeStudy(0)
  const seen = new Set()
  const entries = files.map(({ code, version: v, rounds }) => {
    assert.equal(v, version, 'Different study version')
    assert(
      Number.isInteger(code) && code >= 0 && code <= 999 && !seen.has(code),
      'Invalid or repeated participant',
    )
    seen.add(code)
    const expected = schedule(code)
    assert.equal(rounds.length, expected.length)
    return {
      code,
      rounds: rounds.map(({ answers, ms }, i) => {
        const { method, tiles } = expected[i]
        assert(Number.isSafeInteger(ms) && ms > 0, 'Missing duration')
        assert(
          Array.isArray(answers) &&
            answers.length === tiles.length &&
            answers.every((a) => ['changed', 'same', 'unsure'].includes(a)),
          'Incomplete responses',
        )
        return { method, ms, answers, tiles }
      }),
    }
  })
  const mapper = entries.find((r) => r.code === 0)?.rounds[0]
  assert(mapper && entries.length > 1, 'Include one mapper and at least one volunteer')
  const reference = new Map(mapper.tiles.map((tile, i) => [tile, mapper.answers[i]]))
  const results = []
  for (const { code, rounds } of entries)
    if (code)
      for (const { method, answers, tiles, ms } of rounds) {
        let agreedChanges = 0,
          disputedChanges = 0,
          unresolved = 0,
          missedChanges = 0
        answers.forEach((a, i) => {
          const truth = reference.get(tiles[i])
          if (truth === 'unsure' || a === 'unsure') unresolved++
          else if (a === 'changed' && truth === 'changed') agreedChanges++
          else if (a === 'changed') disputedChanges++
          else if (truth === 'changed') missedChanges++
        })
        results.push({
          code,
          method,
          ms,
          agreedChanges,
          disputedChanges,
          missedChanges,
          unresolved,
          agreedPer10Min: (agreedChanges * 600000) / ms,
        })
      }
  const mean = (method) =>
    results.filter((r) => r.method === method).reduce((s, r) => s + r.agreedPer10Min, 0) /
    (entries.length - 1)
  return {
    volunteers: entries.length - 1,
    mapperMs: mapper.ms,
    results,
    meanPairedDifferencePer10Min: mean('density') - mean('random'),
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [arg, ...files] = process.argv.slice(2)
  if (arg === 'report')
    console.log(
      JSON.stringify(summarize(files.map((f) => JSON.parse(readFileSync(f, 'utf8')))), null, 2),
    )
  else {
    assert(/^\d{1,3}$/.test(arg), 'Run npm run study -- 1')
    mkdirSync('.local', { recursive: true })
    const out = '.local/study-' + Number(arg) + '.html'
    writeFileSync(out, makeStudy(Number(arg)).html, { mode: 0o600 })
    console.log('Open ' + out + ' offline. Keep results private.')
  }
}
