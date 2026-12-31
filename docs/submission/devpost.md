# HIVE

HIVE connects volunteers with mapping projects through browser agents. Give a minute to review a roof or lend your CPU to check aerial photos.

## Inspiration

A mapper has two aerial surveys and enough time to inspect ten of 48 cells. A volunteer has a phone, one minute and 5 MB for a task. Which ten cells deserve attention, and how can the volunteer help without downloading a model or sharing their conversation with another website?

## What it does

HIVE’s guide checks the visitor’s constraints locally. To find out what is actually open, it asks permission to send a short public question to a mission website. Declining leaves availability unknown. Approving returns current counts. Starting work is a separate decision.

In Christchurch, volunteers compare roof shapes across two surveys. They can pin a possible change or mark uncertainty. A volunteer with more data can opt into CPU inference in a browser worker. A curator can inspect the evidence and export confirmed areas to GeoJSON. A second publisher in Pointe-Noire asks a different question about a single image. Can you see a roof clearly enough to inspect it?

Each session gives you a receipt. Open the photos behind a report and compare the volunteer’s answer with the curator’s decision. The export counts 60 × 60 m survey squares. The actual roof area and the cause of a change remain unknown.

A one-hour rehearsal room lets anyone try the review and compute workflow after public work runs out. Scan an invite on a phone, review a cell there, and run the roof model on a laptop. When one device leaves, the other can finish available tasks. Rehearsal results stay separate from the public board.

## How it works

Four HTTPS origins publish agent networks and browser runtimes using Cognizant’s Agentic Web reference implementation. Local actions expose budget rules, public queue counts and benchmark evidence. Cross-site calls use named peers and restricted action bridges. Groq is the default visitor-key provider. The task finder, budget examples and practice reviews work without a key.

TypeScript and React power the interface. ONNX Runtime Web runs a compact roof model on the CPU. Cloudflare Workers and SQLite-backed Durable Objects coordinate claims. A publisher starter lets other developers reproduce the second survey workflow.

## What was hard

A browser can disappear halfway through a task, or lose the response after a result was saved. HIVE expires abandoned leases and recognizes retries. The harder design problem was keeping a prediction, a volunteer observation and a curator decision distinct. Only a curator can confirm a review area.

## What the evidence shows

On four previously examined Christchurch blocks, inspecting ten cells per block in roof-density order covered an expected 17.24 buildings missed by the model, versus 11.93 in random order. That is 44.5% more reference omissions within the inspected area. Random order did better in one block at the first three inspections. At all 48 cells the methods tie.

This benchmark measures coverage. It does not establish volunteer accuracy, time saved or whether a particular roof changed. Twenty local browser trials also showed that caching reduced tracked worker transfers by 95.2% on repeat visits. These trials used one machine.

## What we shared

The [publisher starter](https://github.com/Manavv007/HIVE/tree/main/examples/publisher) shows how a plain HTML site can compare two separate queues. It includes a sample survey and verification steps. The [offline study](https://github.com/Manavv007/HIVE/blob/main/docs/impact.md) gives other teams a way to test whether an inspection order actually helps people.

## What comes next

Run the consent-based volunteer study, evaluate the policy on unseen locations and test on physical phones with constrained connections.

## Try it

Start at the hub. Try 5 MB, then 50 MB. With a provider key, ask which Christchurch tasks remain and inspect the permission prompt. Without a key, use Find my task and select Check and recommend. For an untimed introduction, choose Learn to review. For a repeatable demo, choose Create rehearsal room on the [mission site](https://hive-mission.bhavsarmanav14.workers.dev/). Check the board after one review. Model results, human observations and confirmed changes have different counts.

The local browser demo uses a scripted model for the permission sequence and an isolated test decision to illustrate export eligibility. The cross-site queue read and browser CPU computation run for real. The public chat uses a visitor-configured provider.

- [Volunteer hub](https://hive-host.bhavsarmanav14.workers.dev/)
- [Evidence and downloadable trials](https://hive-evidence.bhavsarmanav14.workers.dev/)
- [Source code](https://github.com/Manavv007/HIVE)
- [Reusable publisher starter](https://github.com/Manavv007/HIVE/tree/main/examples/publisher)
- [Imagery credits and licenses](https://github.com/Manavv007/HIVE/blob/main/NOTICE)

## Image credits

Christchurch City Council / AAM NZ and Environment Canterbury / Aerial Surveys via Toitū Te Whenua LINZ. Pointe-Noire imagery from Open Cities AI Challenge, Open Cities Africa / GFDRR, Tier 1 f49f31. Images cropped and compressed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
