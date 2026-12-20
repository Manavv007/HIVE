# HIVE pilot verification

20 December 2026 · Local research build · Node 24.24.0 · Headless Chromium 158.0.8127.0

## Checks executed

| Check | Result |
|---|---|
| Production build | TypeScript check, Vite bundle and all three Cognizant network builds succeeded. Generative CRUSE UI is deliberately disabled. |
| Node tests | Nine passed, including cross-cell boundaries, masks, expiry, replay, 1,000 duplicate attempts, quarantine, adjudication, undo and skipped work. |
| Browser tests | Six passed, including two browser workers, candidate export, overlay isolation, review-only download isolation, mobile viewport, curator gate, tab visibility, host embed and approved or declined peer composition. |
| Official scripted conformance | Local pass for mission, host and evidence. HTTP warning on all three. Page model check skipped. |
| Data | The preparation script checked source hashes, CRS and geographic extents. All 48 browser results passed the numerical tolerance check in each timing run. The [separate matched-year benchmark](../geo/roof/README.md) also passed with zero different mask pixels in Chromium. |
| Export | Shapely validated 659 browser-generated polygons including 290 older, 266 newer and 103 unmatched regions. Geometric validity alone cannot verify what changed. |

The environment blocks network-interface enumeration. For the local official checker only, a Node startup shim supplied the loopback addresses 127.0.0.1 and ::1 when the system call failed. The checker source was unchanged. This does not verify DNS or security for any public host. Playwright used an installed headless Chromium executable. The agent tests use a scripted model response with the actual browser engine and two-origin website bridge. An approved lookup returned live queue data. A denied lookup made no publisher request. No real provider inference, sponsor credit usage, public hosting, physical phone or GPU test was performed.

## Timing experiment

Run `node scripts/benchmark.mjs` after the build. Each trial starts a fresh in-memory queue. One or two isolated browser contexts on a single machine process the same 48 cells. Each starts with an already loaded page. Timing begins before the Start clicks and ends on the last successful result response. It includes worker initialization, runtime and model loading, local transfers, inference, numerical comparison and result writes. It excludes initial page load, data preparation, precomputing reference scores, human decisions, export and the final empty-queue UI.

| Browser contexts | First visit median (range) | Repeat visit median (range) |
|---|---|---|
| One | 2,987 ms (2,933–3,124) | 2,854 ms (2,828–3,149) |
| Two | 1,838 ms (1,815–1,946) | 1,938 ms (1,855–1,953) |

Five trials per condition, alternating client count order. The repeat visit reuses each context without assuming a cache hit. The first visit starts with a fresh browser context, with possible OS and process caching. The [20 recorded trials with segmentation](roof-benchmark.jsonl) include the task split. All runs ended with 48 unique completed cells and zero mismatches.

Two local contexts completed the new workload faster than one in these runs. They share a machine. Results cannot establish speedups on remote devices or over a cloud service. The [earlier change-only timings](benchmark.jsonl) used a smaller workload. Human review speed and accuracy still need an independent field trial.

## Asset sizes

The worker bundle, WASM binary, two ONNX files and two WebP images total 15,667,032 raw bytes in this production build. The largest asset is the 14,848,852-byte WASM binary. This sum excludes page resources, uploads, cache behaviour, server-sent events and optional overlay and export requests. A review-only session loads neither ONNX file nor the WASM runtime.
