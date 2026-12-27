# Phase 10 · Free hosting and judging checks

Release candidate. A local test or dry run does not establish public availability. Review the [official rules](https://cognizant-agenticweb.devpost.com/rules) and [submission page](https://cognizant-agenticweb.devpost.com/) again before entering.

## Deploy on Workers Free

Use a clean Git checkout, Node 24, npm, curl and an account on Workers Free with a workers.dev subdomain. No custom domain, tunnel, payment method in the code or always-on laptop is required. Verify the four names below are unused or already belong to this deployment before publishing. Do not overwrite unrelated Workers. Do not enable paid plans or add a provider key. Review [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [SQLite Durable Object quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/).

PowerShell, from the repository root, after choosing the subdomain in Cloudflare. Replace YOURLABEL with just the account label from YOURLABEL.workers.dev.

```powershell
npm ci
$env:HIVE_SUBDOMAIN = "YOURLABEL"
npm run edge:build
$roles = "evidence","field","mission","host"
foreach ($role in $roles) {
  npx --yes wrangler@4.177.0 deploy --dry-run --config ".edge/$role.json"
  if ($LASTEXITCODE) { throw "Check the $role build" }
}
```

The generated .edge folder is disposable. Each role gets its own public assets, manifest, HTTPS origin and closed peer policy. Only mission and field invoke persistent SQLite Durable Objects. Never upload the repository, .edge root, .local or database backups as static assets. Rebuild after changing the account label. Run npm run dev to return to localhost.

For a local rehearsal run `npx --yes wrangler@4.177.0 dev --local --config .edge/mission.json --port 8913` and start host, evidence and field in separate terminals on 8914, 8915 and 8916 respectively with the matching config. Use isolated local storage for each rehearsal. Run `node scripts/edge-test.mjs` once with fresh fixtures. It writes synthetic results only to loopback. Never use that script against live sites.

After rights and account review, publish from the same checkout. Login opens the provider's own browser flow. Keep tokens out of chat and Git.

```powershell
npx --yes wrangler@4.177.0 login
npx --yes wrangler@4.177.0 whoami
foreach ($role in $roles) {
  npx --yes wrangler@4.177.0 deploy --config ".edge/$role.json"
  if ($LASTEXITCODE) { throw "Stop at $role" }
}
node scripts/edge-check.mjs
```

Use https://hive-host.YOURLABEL.workers.dev/ as the candidate entry URL. Verify all links from a signed-out external browser, including /starter.html for the keyless flow. Do not submit a temporary URL. Test the provider path separately. If default chat requires the judge to purchase access, resolve this with the organizer or provide an approved free route before submission.

The free plan can return errors at quota limits. A visible mission tab polls every two seconds, about 1,800 reads per hour before other requests. Monitor CPU, requests, SQL reads and writes, remaining tasks and errors in the dashboard. The pilot is finite. Preserve completed work and prepare a separate, clearly labelled rehearsal dataset if tasks run out. Set PAUSE, FREEZE or CHAT_OFF as Worker secrets with value 1 to block new grants, export routes or new chat loads respectively. Curator actions require a separate mission-only CURATOR_KEY secret. Keep it unset for public review. Revert code through Worker versions without deleting SQLite namespaces. Node backup commands cover local databases only. Verify Cloudflare recovery options before storing important data.

## Submission gates

- Confirm Devpost registration, entrant eligibility, authorship, team membership, use of assistance and permission for every dependency, image, model and recording. Read [NOTICE](../NOTICE). Retain the original credits and document transformations. A code licence alone cannot clear all third-party rights.
- Target January 11, 2027 at 21:30 IST for submission. Maintain unrestricted free judging access through January 19 at 06:30 IST and check for organizer updates. Use English or include English translations. Only one prize per entry is possible.
- Compare the [start-of-contest specification, section 6](https://github.com/cognizant-ai-labs/agentic-web/blob/e4a8727d5c6807233b8976f28494bbdac7bc1c6e/docs/worldwide_agentic_web_mvp_spec.md) with the pinned December runtime. Test the public manifest, two-agent network, runtime, local action, approved peer, denial, invalid network, cycle, budget and timeout paths. Inspect network traffic to verify no key or private context reaches the peer.
- Run the upstream checker on each public origin using `node .cache/cognizant/conformance/check_site.mjs https://hive-host.YOURLABEL.workers.dev/` with the approved provider setup. Check inference costs first. Record live default and user-selected model results separately. A scripted pass skips real inference.
- Write an accurate feature description, include at least one current screenshot, and link a public YouTube [browser demonstration](release.md#submission-walkthrough-110-seconds) under two minutes with the entrant explaining it personally. Avoid AI narration, unauthorized music, logos and unrelated footage. Check the video in a private window.
- For Otari use, supply the matching account email privately in Devpost and describe a real problem and improvement from testing. Do not fabricate feedback. Link the [reusable publisher starter](../examples/publisher/README.md) as community tooling.

## Read-only partner checks

After the Worker build and deployment, run `npm run edge:partners` from the same checkout. If Playwright is missing Chromium, run `npx playwright install chromium` once. Keep the generated .edge/build.json from the deployment. No Groq key is required.

The four cases use the deployed engine with scripted router responses and programmatic consent. They verify that refusal prevents partner contact and approval returns queue data or benchmark evidence through the actual bridge. The browser blocks writes and only fulfills simulated Groq requests locally. This complements the official checker and does not verify real inference or the consent button UI.

The host targets the mission origin by default. Field implements the same mission_desk interface on a separate origin. A name match alone does not authorize a call. Mission targets evidence_desk on the evidence origin. Do not aim the general local browser suite at public sites.
