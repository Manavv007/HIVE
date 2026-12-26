# Phase 8 verification and participant protocol

## Local results

The 5 MB Christchurch link defers the assistant until Ask HIVE is selected. Text assets use negotiated gzip. Five fresh Chromium contexts each performed a first visit and a repeat visit to the same in-memory mission. At 390 × 844 with touch emulation, 80 ms latency, 5 Mbps down and 1 Mbps up, the median time from navigation through automatic Start, a visible Unsure control and both decoded survey images was 1,394 ms cold and 1,364 ms repeat. All ten runs were under five seconds and 618,000 bytes. The [trace](review-profile.jsonl) sums completed CDP response lengths and received event payloads, excluding transport overhead and unfinished stream headers. This measures a quiet local queue and excludes optional chat. No real phone or volunteer timing is implied.

| Area | Result and scope |
|---|---|
| Build and persistence | Production build and 20 Node tests passed. The mixed 1,000-submission test saved 40 distinct reviews with 40 expiries, 40 invalid submissions and 880 retries across database reopens. |
| Browser workflows | 26 Chromium tests. Firefox and WebKit each covered the 11 publisher and quality tests. The final redirect case used a real temporary HTTP server because WebKit cannot synthesize a 302 through Playwright. It passed separately in all three engines. |
| Accessibility | Axe found undersized cell buttons and a non-focusable conversation panel. After fixes the selected WCAG A/AA rules reported no violations on the five initial pages at 320 px. Keyboard tests cover starting review, focus and arrow-key pin placement. This is a partial automated check. |
| Integrity | A mismatched receipt now stops participation without awarding credit. The 96-mask CPU comparison passed before the UI changes. The vision code did not change. |
| Privacy | Review-only navigation made no external or runtime requests before chat opt-in. Local and session storage were empty in the fresh review context. Redirects, denied origin, stale report, under-budget start and malformed event cases were exercised. A CSP restricts scripts, workers, forms, objects and framing. Outbound provider access remains available. |
| Agents | All four scripted local checks passed using a loopback-only interface shim. The 40 budget inputs exercise the deterministic host action only. No 40-prompt model accuracy claim. |

## Repeat

Use Node 24, install dependencies with npm ci and install Playwright browsers and their system dependencies. Run from the project root.

```sh
npm run build
npm test
npm run e2e
HIVE_BROWSER=firefox npm run e2e -- quality.spec.mjs publisher.spec.mjs
HIVE_BROWSER=webkit npm run e2e -- quality.spec.mjs publisher.spec.mjs
node scripts/review-profile.mjs
```

Use CHROME_PATH only for Chromium. The profile starts temporary sites on ports 4601–4604. Leave the live pilot database out of all rehearsals.

## Still open

No first-time volunteers or expert mapper participated. Physical Android, a second physical computer, manual screen reader checks, real provider comparisons, a fresh throughput comparison including trusted merge, full geospatial edge cases, and a production security and licensing review remain open. There is no GPU path to test. WebKit automation does not establish iPhone support.

For a consented study recruit five first-time users and one experienced mapper. Use an isolated queue per trial. Explain the public imagery and what the server retains. Ask permission before timing and allow withdrawal without recording identifiers. Ask each participant to find a task within 5 MB, explain what will be sent, compare a cell, choose Unsure if appropriate, stop and find their result. Have the mapper independently adjudicate blinded cases. Counterbalance density and follow-up order on matched blocks. Include seed verification in elapsed time.

Record only a study code, device class, policy, seconds to first task, total review seconds, inspections, unique verified omissions, unresolved cases, errors and permission misunderstandings. Report unique verified omissions × 600 divided by review seconds and keep unverified reports separate. Do not infer human performance from synthetic votes.
