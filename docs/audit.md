> Historical review. See the [29 December audit](submission/judge-review.md) for release 4287c53.

# HIVE submission audit · 27 December 2026

**Decision: ready for a release rehearsal. Submission remains open.** The last participant-reported public deployment used 0ff6f1d. The browser and Worker tests below cover local builds. A pass on an older release cannot certify the next upload.

Sources: [official rules §§1–6](https://cognizant-agenticweb.devpost.com/rules), [submission checklist](https://cognizant-agenticweb.devpost.com/), [opening specification §6](https://github.com/cognizant-ai-labs/agentic-web/blob/e4a8727d5c6807233b8976f28494bbdac7bc1c6e/docs/worldwide_agentic_web_mvp_spec.md). The submission deadline converts to 11 January 2027 at 21:30 IST. Maintain free access through 19 January at 06:30 IST. Check Devpost for changes.

## No-key practice and judging access

On the public hub, choose **Try a practice review** or use the [Christchurch practice link](https://hive-host.bhavsarmanav14.workers.dev/?practice=mission) or [Pointe-Noire practice link](https://hive-host.bhavsarmanav14.workers.dev/?practice=field) after deploying Phase 18B. Submit the ordinary hub root as the competition URL. Practice is a separate, static exercise without chat. It uses real imagery, never leases work, and discards the answer on reload. It adds no evidence of human outcomes. Both public queues can still empty.

The pinned Cognizant [key guidance](https://github.com/cognizant-ai-labs/agentic-web/blob/588a6b150af31d513a3a8df1be2349d51eabeb58/conformance/README.md#keys) and [batch instructions](https://github.com/cognizant-ai-labs/agentic-web/blob/588a6b150af31d513a3a8df1be2349d51eabeb58/conformance/judging.md) document an optional checker-side provider key. A missing key skips real inference and can still yield a technical pass. This does not guarantee that a judge has a key for interactive chat or separately resolve the free-access rule. Do not use scripted-only mode as proof of real inference.

## First minute for a reviewer

1. Open the [volunteer hub](https://hive-host.bhavsarmanav14.workers.dev/). In Ask HIVE, try the 5 MB **local tool**. It checks eligibility without inference. Chat is a separate path.
2. If using a provider key, ask “I have one minute and 5 MB. What can I do right now?” Decline the publisher request first. Eligibility can still be known, availability cannot. Ask again and approve. Look for a live count, budget and a review link. The publisher still requires a separate Start.
3. Without a key, View open tasks performs a direct public count lookup. Expand the report and verify the named source and time. The browser needs no account to review. Do not submit invented votes for a demo.
4. Open [Evidence](https://hive-evidence.bhavsarmanav14.workers.dev/). Compare ten cells with one cell in area 029031 and then all 48. Download the timing records. Link the [publisher starter](../examples/publisher/README.md) for reproduction.

## Interoperability evidence

| Requirement | Evidence and remaining check |
| --- | --- |
| Published network, runtime, browser UI | All four origins previously passed scripted checks. The updated release check compares the checkout, build time and selected public assets including the manifest, links, networks, scripts, bridge and notices. |
| Published default and user selection | The host previously returned a real Groq response. The override test intercepts a visitor-selected router and model. Repeat real inference on the final host and separately verify a user-selected provider before claiming both. |
| Internal delegation and grounded action | A scripted model drives the real browser engine through hive_guide, resource_advisor and website_estimate_budget. A model can choose a different path in conversation. |
| Named partner and refusal | Both directions in the chain passed the earlier public rehearsal with programmatic approval and denial. Only host to mission and mission to evidence are configured by default. Field is an alternative publisher. These sites share a maintainer. |
| Key and context isolation | Partner tests check authorization headers and a private sentinel. The override fixture checks the chosen router across a peer call. Never put a provider key in a prompt or a submission. |
| Invalid graph, cycle, denied origin and limits | Local tests inspect engine error messages for malformed references, repeated networks, composition depth, disallowed destinations and a six-step loop. They do not certify how every error is presented in the chat UI. |

## Review against the four equally weighted criteria

- **Implementation.** Lead with a consent decision and a grounded result. The model may request a tool but cannot assign itself work. The direct finder is useful during provider outages. It does not prove chat inference.
- **Design.** The hub has two paths with different purposes. Show one clear question, then the publisher's explicit start. When changing the preview, the guide still uses its default publisher.
- **Impact.** The audience is a mapper with scarce inspection capacity. The [four-area comparison](phase17.md) measures expected coverage of reference omissions. Human detection rates, time savings, real deployment speedups and historical change accuracy remain unknown.
- **Idea.** A portable host connects volunteers to separate queues under a budget. Show the reusable publisher and the [work handoff](coordination.md). No external adoption or independent operator has been verified.

## Release and entrant gates

- Rebuild from a clean merged checkout and deploy all four roles using [the release guide](judging.md). Keep the same .edge directory for verification. A rebuild changes the timestamp. Run node scripts/edge-check.mjs and npm run edge:partners. Repeat the organizer checker on all four sites. Verify a real answer privately with the host script in scripts/check-groq.ps1. Check quota before using a key.
- **Free access risk.** HIVE charges nothing, but chat requires a visitor key and provider quota. Ask the organizer whether judges supply a key for BYOK sites. Do not assume a keyless tool satisfies the full testing requirement. Never embed a shared key. Check queue capacity and hosting limits through judging. Preserve completed work.
- Verify registration, age, region, team, employment and conflicts personally. Confirm original authorship, assistance, project dates, rights to all contributions, [dependency and imagery credits](../NOTICE) and permission to show every asset. This audit cannot establish legal ownership or eligibility.
- Submit the public host link, English description, current screenshots and a public YouTube browser demo under two minutes. Explain it yourself. Avoid AI narration, visible secrets, unauthorized trademarks and music. If Otari was actually used, include the matching account email privately and genuine feedback. Availability in a menu alone is not evidence of use.
