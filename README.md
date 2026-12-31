# HIVE • One minute for a clearer map

A mapper can check ten of 48 cells. A volunteer can spare one minute. HIVE connects them across websites. Browser agents check a data budget, ask permission to read a publisher’s queue and leave the decision to start with the volunteer.

[Open the volunteer hub](https://hive-host.bhavsarmanav14.workers.dev/) · [Inspect the evidence](https://hive-evidence.bhavsarmanav14.workers.dev/) · [Judge walkthrough](docs/submission/judge-review.md) · [Architecture](docs/submission/README.md)

## Try it in a minute

1. **Check your budget.** In the hub, try 1, 5 and 50 MB. The local tool shows which activities fit. These limits cover session assets. Page loads, chat and network overhead are extra.
2. **Choose what to share.** With a configured model, ask “Which Christchurch tasks are open?” Inspect the proposed question before allowing or declining contact. Chat sends messages and tool results to your provider and requires a key and available quota. Without a key, **View open tasks** reads public counts directly.
3. **Test a full queue without taking public work.** On the [mission site](https://hive-mission.bhavsarmanav14.workers.dev/), choose **Create rehearsal room**. Use **Invite** on a second device. Try review on one device and CPU compute on the other. Rooms expire after one hour. [Details](#repeatable-mobile-and-compute-tests).
4. **Check what counted.** The board separates model checks, human reviews and confirmed changes. Only curators can confirm an area. A prediction alone cannot establish change.

For a quick image comparison, try [Christchurch](https://hive-host.bhavsarmanav14.workers.dev/?practice=mission) or [Pointe-Noire](https://hive-host.bhavsarmanav14.workers.dev/?practice=field). Practice never claims a task. [Add a publisher](examples/publisher/README.md) to connect your own survey.

[Deployment](docs/judging.md) · [Server guide](docs/release.md) · [License](LICENSE) · [Credits](NOTICE) · [Security](SECURITY.md)

## Follow your contribution

After a session, choose **Inspect** to see the photos behind your latest receipt. **Session receipts** lists all acknowledged areas from that session. This list lives in the current results screen. Note the area label before leaving so you can reopen it on the board.

Model checks and human reviews can arrive in either order. A curator can confirm a change, confirm the area stayed the same, reject a report or return it to pending. Only a current confirmed change appears in the area export. A later correction updates the next download. Previously downloaded files stay unchanged. Rehearsal results stay in the room. Pointe-Noire publishes unverified visibility observations separately.

## Read the public results

On the Christchurch mission, scroll to **What did volunteers find?** under **Mission progress**. Filter the reports by outcome and compare the dated photos. **Open evidence** shows the individual record. A volunteer can report a possible change and a curator can still conclude that the area stayed the same.

Each confirmed change adds one 60 × 60 m square (0.36 hectares) to the GeoJSON export. This measures the coverage of flagged squares. It cannot tell us how much roof surface changed or how many buildings changed. Before the first public report, the panel shows a labelled example from F4 with no effect on totals. The panel stays hidden during active image reviews and in rehearsal rooms.

## What the trial measured

[Explore inspection coverage and run an offline volunteer study](docs/impact.md). At ten cells per block, density ordering covered an expected 17.24 missed reference buildings versus 11.93 at random. Volunteer accuracy and time savings remain unmeasured.

[Inspect the four-area sensitivity check and 20 browser trials](docs/phase17.md). Download the underlying runs from the Evidence site.

Each Christchurch cell covers 60 m × 60 m. An opt-in CPU worker analyzes the images. Mappers can export curator-confirmed areas to GeoJSON.

This is a runnable, local research pilot for the Open Agentic Web Challenge. The sample covers 48 cells over 0.1728 km² with real 2015–16 and 2025 images. A browser worker detects roof pixels in both surveys. Inspect candidate outlines separately from the areas a curator approves. No live emergency decisions or external map edits are made.

![HIVE survey slider with predicted roofs in green and unmatched fragments in amber](docs/roof-overlay.jpg)

Green marks predicted roofs. Amber marks 2025 regions with no nearby older match. Image credits and model source details appear [below](#data-credits).

The 280,869-byte U-Net matched Python on all 96 held-out masks in Chromium. It reached 63.32% pixel IoU and 37.83% object precision against matched 2020–21 LINZ outlines. The new model matched 143 of 259 buildings, down from 149. The two endpoint surveys have no measured change accuracy. See the [evaluation, correction simulation and reproduction steps](geo/roof/README.md).

[Inspect and replay a complete evidence export](docs/evidence.md) using the Evidence site, Python and QGIS.

The [equal-budget replay](docs/ranking.md#equal-budget-replay) compared four review policies over 192 cells. Try a reference correction on the Evidence site without a curator key.

[Run the publisher starter](examples/publisher/README.md) to compare two queues on a plain HTML site. The second publisher uses a 2019 Open Cities image of Pointe-Noire for roof visibility review. Its observations stay separate from the Christchurch change survey.

[Phase 8 verification and volunteer study protocol](docs/phase-8.md) covers review load time, keyboard navigation, browser coverage and remaining field tests.

## Run locally

Use Node.js 24, npm and curl on the PATH. The first build downloads the pinned Cognizant runtime archive and verifies its digest. Python is optional for model evaluation, data preparation and independent verification. No cloud account or inference key is required for the survey.

```sh
git clone https://github.com/Manavv007/HIVE.git
cd HIVE
npm ci
npm run dev
```

Open the [Volunteer hub](http://localhost:4174/) to preview either survey and find a one-minute review. The previews come from the hub itself. **View open tasks** requests public counts from the selected publisher. Starting work takes a separate click. This command builds once and starts four loopback sites. After source edits, stop the server and rerun it. Use `npm start` to serve a previous build.

| Site | What to try |
|---|---|
| [Mission control](http://localhost:4173/) | Drag the year divider. Review a cell side by side or use **Slide to compare** without losing your pin. Alternatively opt into local compute. Inspect the progress strip. |
| [Volunteer hub](http://localhost:4174/) | Ask the browser guide “I have 5 MB and no GPU. Is there a task for me?” Approve or deny a publisher lookup. |
| [Evidence desk](http://localhost:4175/) | Inspect the data source, numerical checks and limitations. |
| [Publisher switcher](http://localhost:4174/starter.html) | Check a 5 MB review offer and change publisher without forwarding private context. |
| [Pointe-Noire publisher](http://localhost:4176/) | Review one image and inspect the unverified GeoJSON. |
| [Plain HTML embed](http://localhost:4174/example.html) | Open a review-only link. No work starts on page load. |

### Rehearse the full workflow

1. On the mission site, choose **Share compute** and a time limit. The first run loads about 15 MB of WASM and uses one CPU worker. The worker verifies its cached runtime before reuse. It checks CPU speed with a synthetic input before claiming any work. If setup stalls or the probe is too slow, select **Choose image review** and explicitly start a new review. The session summary lists setup time and measured worker transfers when available. The pilot is intentionally small. Work stops early once all checks are complete. For parallel operation open two separate browser windows and start them together.
2. Once all 48 checks are recorded, choose **Show roof outlines** below the map. Drag the divider and inspect a cell. **Unverified GeoJSON** downloads three layers of proposals. Unmatched regions overlap 2025 proposals and can be false positives.
3. Return to **Review images**. Compare roof shapes and ignore trees, shadows and traffic. Record a change only if you see evidence for it. Use **Unsure** when appropriate. Hiding the tab stops participation. Individual reviews have a maximum 60-second claim even in a three-minute session. A connection loss can leave the last receipt uncertain.
4. Open **Inspect grid** or select a cell in the progress strip. Volunteers only submit provisional reports. To adjudicate them, set a private `CURATOR_KEY` in the server process environment before starting the server. If unset, decisions are disabled. Never commit the value or use a Vite client variable.
5. In a reviewed cell, expand **Curator decision**. Record a finding and reason, reject the report or return it to pending. The original vote and any optional pin stay attached to the receipt. The default queue ranks predicted roof density and samples every fifth claim randomly. For a confirmed 2025 pin with a computed result, curators can [guide future assignments and undo the change](docs/ranking.md). **Confirmed areas** downloads a GeoJSON FeatureCollection for inspection in QGIS. An empty collection means no approved changes.
6. Local state persists in `.local/pilot-v3.sqlite`. Earlier database files stay untouched. Use a fresh database if overriding the default. To rehearse without touching saved results, start a new process with `HIVE_DB=:memory:` or choose a different SQLite filename. In PowerShell, use `$env:HIVE_DB=':memory:'` before `npm start`. An in-memory run ends with the process.

### Live coordination

**Compute contributions** shows the cell each session holds, the number of checks it finished and recent handoffs. Each bar uses all 48 cells as the denominator. A session number is local to this mission. The board does not identify a device or a person.

![Three browser sessions finished 25, 12 and 11 checks. Session 2 recovered D2 from session 1.](docs/session-handoff.png)

If every unfinished cell is claimed, workers stay available until the last result arrives or their own time runs out. A released or expired lease wakes them. A stale submission cannot replace the new holder’s result. Run `npx playwright test recovery.spec.mjs` after building to exercise the disconnection and stale replay. See the [test method](docs/coordination.md).

### Agent integration

HIVE generates a two-agent network per site from [the network definitions](agents/networks.mjs). The [build script](scripts/agents.mjs) emits JSON-form HOCON, resolved network JSON, public manifests, links, runtime files and action bridges. Each site runs the graph in the browser. Agents can inspect constraints, queue counts and evaluation limits. All session writes require direct user interaction on the mission page.

The optional chat uses the Cognizant provider settings. Groq is the default BYOK route using openai/gpt-oss-120b. Otari remains selectable. The reference UI also supports other providers. Connecting one may incur provider charges. Avoid personal data, use a limited key, and remove the saved browser profile after use. Neither API keys nor a paid model relay are bundled. For an existing local OpenAI-compatible streaming endpoint with tool support and browser CORS, set `HIVE_ROUTER` to its loopback base URL ending in /v1, `HIVE_MODEL` to the installed model identifier and `HIVE_LOCAL_MODEL=1` before building. Never put secrets in these public values. The [local model test](docs/coordination.md#local-inference) runs actual tool calls through the Cognizant engine without paid inference. The model can misstate counts. Check the board before acting on its answers.

The [pinned Cognizant repository](https://github.com/cognizant-ai-labs/agentic-web/tree/588a6b150af31d513a3a8df1be2349d51eabeb58) supplies the runtime, checker and builder. The runtime licence travels with the generated site. The local host, two publishers and evidence site share a maintainer. Their separate origins exercise the protocol boundary.

### Embed two publishers

The [standalone example](public/starter.html) uses the host's copy of embed.js and a local catalogue plus a separate allowlist. The [publisher guide](examples/publisher/README.md) explains origin configuration, the dry run, attribution, packaging and agent selection. Use `npm run publisher:check` to validate a pack without starting a server.

### Add a link to another site

Self-host [embed.js](public/embed.js) and supply a trusted publisher link. The component sets the initial duration and budget. A 5 MB selection disables compute. A simple link remains usable with scripting disabled on the host. To add protocol-based discovery as well, see [the campus host](agents/networks.mjs).

```html
<script type="module" src="/embed.js"></script>
<hive-contribute duration="60" max-data-mb="5">
  <a href="http://localhost:4173/">Review the Christchurch survey</a>
</hive-contribute>
```

### Verify

Stop local servers first for the automated browser suite. It creates a temporary in-memory run. The agent tests intercept language model responses. The vision tests run the actual ONNX models. Neither requires an API key.

```sh
npm run build
npm test
npx playwright install chromium
npm run e2e
node scripts/benchmark.mjs
```

For an installed Chrome-compatible binary set `CHROME_PATH` for Playwright and the benchmark. For the Cognizant checker, keep HIVE running and run `npm run check:agents` in another terminal. To select the browser, append `-- --chrome /path/to/chrome`. Repeat the following for each of ports 4173, 4174, 4175 and 4176.

```sh
node .cache/cognizant/conformance/check_site.mjs http://localhost:4173/ --local-site --scripted-only
```

See [test results and limitations](docs/verification.md), [raw timings](docs/session-benchmark.jsonl) and [data provenance, model details and reproduction](geo/README.md).

### Scope and next release gates

- This server listens on loopback and uses SQLite and server-sent events. Do not expose it directly to the public. There is no live deployment, hosted database, paid service or QR handoff to a physical phone in this build.
- The budgets govern the selected task mode and fixed session assets. The page, chat, stream, browser cache, retries and protocol overhead prevent an exact metered-data guarantee. Do not use this as a carrier billing cap.
- A matching score is reproducible, and reference values are public. The pilot cannot prove work, voter identity or the correctness of a particular change. It has one review slot per cell. Production needs independent audits, multi-review conflict handling, scoped curator authentication, privacy retention and abuse controls.
- Before judging, verify the applicable upstream spec revision, the chosen hosted model, public HTTPS origins, actual device performance and free-tier ceilings. Benchmark verified changes per reviewer-minute against simple alternatives on a withheld area. Keep human review as the default until those results support a different choice.

### Data credits

Imagery via Toitū Te Whenua Land Information New Zealand. Christchurch City Council / AAM NZ (2015–16) and Environment Canterbury / Aerial Surveys (2025). The roof model and evaluation also use Environment Canterbury / Landpro (2020–21) and NZ Building Outlines © 2016 Crown copyright, Land Information New Zealand. See [training sources](geo/roof/README.md). HIVE resampled, mosaicked and compressed the images. Reused under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [source links and modifications](geo/README.md). No institutional endorsement is implied.

### Repeatable mobile and compute tests

On the mission site choose **Create rehearsal room**, even when the public queue is empty.
Use **Invite** and scan the QR code from a second device, or share the room link.
Anyone with the link can participate for one hour. Keep both pages visible and start
image review on each device to compare cell IDs. Share compute runs the same browser
model on a separate 48-cell queue. Room activity stays out of public counts and exports.
**Start fresh room** creates another queue and invite while existing guests keep their
original room until expiry. **Exit rehearsal** returns to the public board.

Local Node rooms live in memory until expiry or restart. The mission Worker uses a
separate SQLite Durable Object per room with an expiry alarm (migration v2).
Room traffic counts toward Cloudflare usage. The public health check reports binding
availability and warns when a queue is empty without creating sessions.
