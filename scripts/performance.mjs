import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

export function summarize(raw) {
  const [environment, ...runs] = raw
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.ok(environment.chrome && environment.node)
  assert.equal(runs.length, 20, 'Expected five complete rounds')
  const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
  const groups = []
  for (const cache of ['cold', 'repeat'])
    for (const clients of [1, 2]) {
      const trials = runs.filter((r) => r.cache === cache && r.clients === clients)
      assert.deepEqual(trials.map((r) => r.repeat).sort(), [0, 1, 2, 3, 4])
      for (const { ms, counts, workers } of trials) {
        assert.ok(Number.isSafeInteger(ms) && ms > 0)
        assert.equal(counts.length, clients)
        assert.ok(counts.every((n) => Number.isInteger(n) && n > 0))
        assert.equal(
          counts.reduce((sum, n) => sum + n, 0),
          48,
        )
        assert.equal(workers.length, clients)
        for (const w of workers) {
          assert.equal(w.reused, cache === 'repeat')
          assert.ok(Number.isSafeInteger(w.transferBytes) && w.transferBytes > 0)
        }
      }
      const times = trials.map((r) => r.ms)
      groups.push({
        cache,
        clients,
        medianMs: median(times),
        minMs: Math.min(...times),
        maxMs: Math.max(...times),
        medianTotalBytes: median(
          trials.map((r) => r.workers.reduce((sum, w) => sum + w.transferBytes, 0)),
        ),
      })
    }
  return { environment, groups }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = JSON.stringify(summarize(readFileSync('docs/phase17.jsonl', 'utf8')), null, 2) + '\n'
  if (process.argv.includes('--check'))
    assert.equal(output, readFileSync('docs/performance.json', 'utf8'))
  else process.stdout.write(output)
}
