# Phase 17 · How far the evidence travels

## Inspection coverage

At ten cells per block, the density policy covered an expected 17.24 missed reference buildings per block, compared with 11.93 for uniform random inspection. The relative difference was +44.5%. This answers where the model's omissions fall. It does not tell us how many a person would recognize.

We repeated the comparison four times, each time excluding a different block. For each subset we divided the sum of density coverage by the sum of random coverage, subtracted one and converted to percent. The planner and predictions stayed fixed.

| Area left out | Difference at 10 cells |
| --- | ---: |
| 025025 | +28.7% |
| 029031 | +55.1% |
| 023034 | +50.9% |
| 027019 | +45.1% |

All four three-block averages stayed above random at budgets 1 through 47. Full coverage ties at 48. **There is a local exception.** Block 029031 trails random at the first three budgets. On the Evidence site, set the slider to one cell and select 029031 to see it. The team had already seen these nearby areas when choosing the policy. Removing an area from the reported average is a sensitivity check, not an independent test or a confidence interval. See the [underlying experiment](impact.md).

## Local browser measurements

The [raw observations](phase17.jsonl) come from commit 14efec6cbedfdf8f97a739cb4fb6b6fb2d59b040. The [summary](performance.json) reports five runs per configuration. The machine ran headless Chromium against a fresh in-memory Node queue per run. The order of the one-context and two-context trials alternated by round. Within each pair a first visit preceded a repeat visit in the same contexts.

| Browser contexts | Visit | Median ms | Range ms | Combined tracked MB |
| --- | --- | ---: | ---: | ---: |
| 1 | First | 7,524 | 5,252–8,037 | 15.60 |
| 2 | First | 6,082 | 5,412–6,590 | 31.20 |
| 1 | Repeat | 6,890 | 5,392–7,525 | 0.75 |
| 2 | Repeat | 5,185 | 4,656–7,031 | 1.50 |

Two contexts had lower median elapsed times in both conditions but doubled aggregate tracked bytes. The timing ranges overlap. Cache reuse reduced tracked transfers per context by 95.2%. A person with a tight data plan should still use the review path. A cache hit is not guaranteed.

Timing starts immediately before the Start clicks and ends at the last successful result response. The harness checks 48 scored cells, zero quarantined results and 48 recorded contributions per run. These are repeated computations of one dataset. Initial page load, the final idle display, human work and export are outside this timing window.

Worker transfer totals sum browser Resource Timing transfer sizes for the tracked model, imagery and runtime assets across contexts. Cached runtime reuse reduces these bytes. They exclude API traffic and the initial site download. All MB figures use decimal units. The client contexts share a machine and the server is on loopback. These are neither physical devices nor live Cloudflare latency measurements.

## Reproduction

Use Node 24 and Chromium from the repository root. Follow [coverage preparation](impact.md#reproduce) for the optional source image replay.

```sh
npm ci
npm run build
npm test
node scripts/performance.mjs --check
npx playwright install chromium
node scripts/benchmark.mjs
```

The check recomputes the published summary from the recorded observations. The last command prints a fresh JSONL stream. Expect elapsed times to change. Do not combine runs across builds. To summarize a separate experiment, call the exported summarize function in scripts/performance.mjs with the complete UTF-8 stream.

## Human outcomes remain open

No participant results were supplied. Run the [offline study](impact.md) with consenting volunteers before making claims about human accuracy or time. Keep the protocol, assignment order, withdrawals and exclusions visible alongside any future aggregate. Do not count automated tests, repeated sessions or accepted worker outputs as people.
