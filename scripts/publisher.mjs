// Local maintainer tool. This never starts a listener or changes a pilot database.
import assert from 'node:assert/strict'
import { loadPack, Publisher } from '../server/publisher.mjs'
const input = loadPack(process.argv[2] || process.env.HIVE_PACK)
const { release, pack } = input
const queue = new Publisher(input)
const start = { action: 'start', release, seconds: 60, mb: 5 }
const { token } = queue.submit(start)
const answer = { action: 'vote', release, token, vote: 'unclear' }
assert.deepEqual(queue.submit(answer), queue.submit(answer))
assert.equal(queue.export().features.length, 1)
assert.equal(queue.state().open.review, 11)
console.log(
  JSON.stringify(
    {
      release,
      survey: pack.survey,
      source: pack.source,
      attribution: pack.credit,
      license: pack.license,
      expires: pack.expires,
      operation: pack.operation,
      images: pack.boxes.length,
      atlasBytes: pack.asset.bytes,
      reviewBudgetMB: pack.budgetMB,
      dryRun: 'One temporary observation, duplicate ignored',
    },
    null,
    2,
  ),
)
