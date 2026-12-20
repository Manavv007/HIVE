# HIVE pilot verification

20 December 2026 · Local research build · Node 24.24.0 · Headless Chromium 158.0.8127.0

## Checks executed

| Check | Result |
|---|---|
| Production build | TypeScript check, Vite bundle and all three Cognizant network builds succeeded. Generative CRUSE UI is deliberately disabled. |
| Node tests | Six passed, including expiry, replay, 1,000 duplicate attempts, quarantine, adjudication, undo and skipped work. |
| Browser tests | Six passed, including two browser workers, review-only download isolation, mobile viewport, curator gate, tab visibility, host embed and approved or declined peer composition. |
| Official scripted conformance | Local pass for mission, host and evidence. HTTP warning on all three. Page model check skipped. |
| Data | The preparation script checked source hashes, CRS and geographic extents. All 48 browser inferences passed the numerical tolerance check in each timing run. |

The environment blocks network-interface enumeration. For the local official checker only, a Node startup shim supplied the loopback addresses 127.0.0.1 and ::1 when the system call failed. The checker source was unchanged. This does not verify DNS or security for any public host. Playwright used an installed headless Chromium executable. The agent tests use a scripted model response with the actual browser engine and two-origin website bridge. An approved lookup returned live queue data. A denied lookup made no publisher request. No real provider inference, sponsor credit usage, public hosting, physical phone or GPU test was performed.

## Timing experiment

Run `node scripts/benchmark.mjs` after the build. Each trial starts a fresh in-memory queue. One or two isolated browser contexts on a single machine process the same 48 cells. Each starts with an already loaded page. Timing begins before the Start clicks and ends on the last successful result response. It includes worker initialization, runtime and model loading, local transfers, inference, numerical comparison and result writes. It excludes initial page load, data preparation, precomputing reference scores, human decisions, export and the final empty-queue UI.

| Browser contexts | First visit median (range) | Repeat visit median (range) |
|---|---|---|
| One | 838 ms (687–1,148) | 858 ms (770–936) |
| Two | 724 ms (698–881) | 806 ms (694–822) |

Five trials per condition, alternating client count order. The repeat visit reuses each context without assuming a cache hit. The first visit starts with a fresh browser context, with possible OS and process caching. The [20 recorded trials](benchmark.jsonl) include the task split. All runs ended with 48 unique completed cells and zero mismatches.

These ranges overlap. The model and work pool are small enough for setup and coordination to dominate. The paired browser measurements do not demonstrate an advantage over one CPU process, remote devices or a cloud deployment. Correct coordination, consent and replay handling are the main engineering results. Scientific validation requires a larger held-out area, real reviewers, instrumented physical devices and a quality comparison with baseline rankings.
