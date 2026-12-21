# HIVE pilot verification

21 December 2026 · Local research build · Node 24.24.0 · Headless Chromium 158.0.8127.0

## Checks executed

| Check | Result |
|---|---|
| Production build | TypeScript check, Vite bundle and all four Cognizant network builds succeeded. Generative CRUSE UI is deliberately disabled. |
| Node tests | Nineteen passed, including pack integrity, review expiry, last-cell recovery, cross-cell boundaries, masks, expiry, replay, 1,000 duplicate attempts, quarantine, adjudication, undo and skipped work. |
| Browser tests | Twenty passed, including publisher switching, origin denial, stale and late responses, cross-window priority changes and undo, a lost acknowledgement, offline snapshot validation, a three-context disconnection, timeouts, CPU fallback, corrupted assets, cache recovery, two browser workers, candidate export, overlay isolation, review-only download isolation, mobile viewport, curator gate, tab visibility, host embed and approved or declined peer composition. |
| Official scripted conformance | Local pass for Christchurch, campus host, evidence and Pointe-Noire. HTTP warning on all four. Page model check skipped. |
| Data | The preparation script checked source hashes, CRS and geographic extents. All 48 browser results passed the numerical tolerance check in each timing run. The [separate matched-year benchmark](../geo/roof/README.md) also passed with zero different mask pixels in Chromium. |
| Export | [Independent replay and QGIS](evidence.md) checked 545 proposal polygons, one test review area and one pin. Geometric validity alone cannot verify what changed. |

The environment blocks network-interface enumeration. For the local official checker only, a Node startup shim supplied the loopback addresses 127.0.0.1 and ::1 when the system call failed. The checker source was unchanged. This does not verify DNS or security for any public host. Playwright used an installed headless Chromium executable. The agent tests use a scripted model response with the actual browser engine and two-origin website bridge. An approved lookup returned live queue data. A denied lookup made no publisher request. A [separate loopback run](coordination.md#local-inference) exercised a real CPU model. No paid provider, sponsor credits, public hosting, physical phone or GPU were used.

## Timing experiment before the handoff board

The timing and byte figures below describe the earlier roof-v1 build. Run `node scripts/benchmark.mjs` after the build. Each trial starts a fresh in-memory queue. One or two isolated browser contexts on a single machine process the same 48 cells. Each starts with an already loaded page. Timing begins before the Start clicks and ends on the last successful result response. It includes worker initialization, runtime and model loading, local transfers, inference, numerical comparison and result writes. It excludes initial page load, data preparation, precomputing reference scores, human decisions, export and the final empty-queue UI.

| Browser contexts | First visit median (range) | Repeat visit median (range) |
|---|---|---|
| One | 3,218 ms (3,156–3,267) | 3,202 ms (2,867–3,305) |
| Two | 2,188 ms (2,081–2,599) | 1,869 ms (1,793–2,092) |

| Worker session | Median resource transfer | Median setup |
|---|---:|---:|
| First visit | 15,590,475 bytes | 603 ms |
| Repeat visit | 741,323 bytes | 388 ms |

The resource measurements use the worker's Resource Timing entries for the WASM binary, two models and two images. They exclude the worker script itself, the initial page, streaming updates, requests to the coordinator and uploads. Each condition includes 15 individual worker sessions. All 15 returning workers loaded a verified cached runtime. The worker reports no byte figure if it cannot find the expected timing entries. Setup begins in the worker and includes model and image preparation plus one synthetic roof inference. This experiment measures one headless Chromium version on loopback. Real networks and storage policies can give different results.

Five trials per condition, alternating client count order. The repeat visit reuses each context without assuming a cache hit. The first visit starts with a fresh browser context, with possible OS and process caching. The [20 session trials](session-benchmark.jsonl) include the task split, setup time and transfer counts. The [first segmentation experiment](roof-benchmark.jsonl) predates the runtime cache and calibration step. All runs ended with 48 unique completed cells and zero mismatches.

Two local contexts completed the new workload faster than one in these runs. They share a machine. Results cannot establish speedups on remote devices or over a cloud service. The [earlier change-only timings](benchmark.jsonl) used a smaller workload. Human review speed and accuracy still need an independent field trial.

## Asset sizes

The worker bundle, WASM binary, two ONNX files and two WebP images total 15,668,048 raw bytes in the session-control benchmark build. The largest asset is the 14,848,852-byte WASM binary. This sum excludes page resources, uploads, cache behaviour, server-sent events and optional overlay and export requests. A review-only session loads neither ONNX file nor the WASM runtime.

## Session controls

The participant chooses a 30, 60 or 180 second limit. Opening a session or requesting a lease has a 10 second timeout. After session creation the worker gets up to 15 seconds to verify and load its assets, initialize WASM and run a synthetic 160 × 160 grey image through the roof model. A probe over two seconds offers manual review before requesting a cell. These are pilot defaults, chosen to leave time for two segmentation passes and upload inside a 12 second compute lease. Real low-end hardware still needs testing. Review stays opt-in.

The server sends the time remaining on each lease. The page subtracts the measured round trip, stops at the earlier of the session and lease limits and displays a shorter cell deadline on long reviews. A hidden page, a manual stop or a timeout terminates the worker, aborts client fetches and requests lease release. Server expiration covers failed release requests. In-flight uploads can reach the server before cancellation.

The hive-cpu Cache Storage entry holds only a public WASM binary. Each read checks its exact size and SHA-256. Corruption triggers eviction and a verified fetch. Unavailable storage falls back to the network. Update the pinned digest and size in src/inference.ts alongside any runtime dependency change. The browser suite exercises a stalled transfer, cancellation before leasing, same-length model corruption, a damaged cache, a simulated slow CPU, and both review deadlines.
