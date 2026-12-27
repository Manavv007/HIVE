import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inclusion } from '../scripts/impact.mjs'
import report from '../geo/roof/impact.json' with { type: 'json' }

test('exact inclusion agrees with enumeration of mixed priority and uniform draws', () => {
  const audit = (i) => i === 1 || i === 3
  const actual = inclusion(6, audit)
  const expected = actual.map((row) => row.map(() => 0))
  function walk(left, p) {
    if (!left.length) return
    const n = 6 - left.length
    const options = audit(n) ? left : left.slice(0, 1)
    for (const id of options) {
      for (let k = n; k < 6; k++) expected[k][id] += p / options.length
      walk(
        left.filter((x) => x !== id),
        p / options.length,
      )
    }
  }
  walk([0, 1, 2, 3, 4, 5], 1)
  actual.forEach((row, i) => row.forEach((x, j) => assert(Math.abs(x - expected[i][j]) < 1e-10)))
})
test('all four curves are cumulative and meet at full inspection', () => {
  const blocks = Object.values(report.blocks)
  assert.equal(
    blocks.reduce((s, b) => s + b.total, 0),
    229,
  )
  for (const { total, ...methods } of blocks)
    for (const curve of Object.values(methods)) {
      assert.equal(curve.length, 48)
      assert.equal(curve.at(-1), total)
      curve.forEach((n, i) => assert(n >= (curve[i - 1] ?? 0)))
    }
})
import { makeStudy, summarize } from '../scripts/study.mjs'
test('two disjoint study rounds, balanced order and valid reports only', () => {
  const trials = [1, 2, 3, 4].map(makeStudy)
  const { version } = trials[0]
  for (const { plan } of trials) assert.equal(new Set(plan.flat()).size, 16)
  assert.deepEqual(trials[0].plan[0], trials[2].plan[1])
  assert.equal(new Set(makeStudy(0).plan.flat()).size, 48)
  const mapper = { code: 0, version, rounds: [{ answers: Array(48).fill('changed'), ms: 600000 }] }
  const volunteer = {
    code: 1,
    version,
    rounds: [
      { answers: Array(8).fill('changed'), ms: 60000 },
      { answers: Array(8).fill('unsure'), ms: 30000 },
    ],
  }
  const report = summarize([mapper, volunteer])
  assert.equal(report.meanPairedDifferencePer10Min, 80)
  assert.equal(report.results[1].unresolved, 8)
  assert.throws(() => summarize([volunteer]))
  assert.throws(() => summarize([mapper, { ...volunteer, version: 'other' }]))
  volunteer.rounds[0].ms = 0
  assert.throws(() => summarize([mapper, volunteer]))
})

import { sensitivity } from '../src/robustness.mjs'
import { summarize as performanceReport } from '../scripts/performance.mjs'
import { readFileSync } from 'node:fs'

test('dropping each area in turn preserves the ten-cell advantage and full coverage ties', () => {
  const result = sensitivity(report.blocks, 10)
  assert.equal(result.wins, 4)
  assert.equal(result.low.toFixed(1), '28.7')
  assert.equal(result.high.toFixed(1), '55.1')
  assert.deepEqual(sensitivity(report.blocks, 48), { wins: 0, ties: 4, losses: 0, low: 0, high: 0 })
  const areas = Object.values(report.blocks)
  for (let n = 1; n < 48; n++) {
    const s = sensitivity(report.blocks, n)
    assert.equal(s.wins + s.ties + s.losses, 4)
    assert.ok(s.low > 0)
    assert.ok(areas.reduce((sum, b) => sum + b.density[n - 1] - b.random[n - 1], 0) > 0)
  }
})

test('performance summary matches raw Chromium trials and rejects incomplete or invalid runs', () => {
  const raw = readFileSync('docs/phase17.jsonl', 'utf8')
  assert.deepEqual(performanceReport(raw), JSON.parse(readFileSync('docs/performance.json', 'utf8')))
  const lines = raw.trim().split('\n')
  assert.throws(() => performanceReport(lines.slice(0, -1).join('\n')))
  for (const patch of [
    { counts: [47] },
    { repeat: 1 },
    { ms: -1 },
    { workers: [{ reused: false, transferBytes: null }] },
  ]) {
    const copy = lines.slice()
    copy[1] = JSON.stringify({ ...JSON.parse(copy[1]), ...patch })
    assert.throws(() => performanceReport(copy.join('\n')))
  }
})
