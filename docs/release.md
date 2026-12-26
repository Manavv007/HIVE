# HIVE release guide

## Free, temporary demo

Use a dedicated checkout with Git, Node 24, npm, curl and [cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) on PATH. On Windows, install the tunnel client with `winget install --id Cloudflare.cloudflared` and reopen PowerShell. Use a clean environment without tunnel configuration, provider keys or local .env files. Stop any other server using this checkout because the build replaces dist.

```sh
npm ci
npm run demo
```

This publishes four sites on random HTTPS addresses through Cloudflare. Anyone with a URL can visit, contribute and read public results. Use demonstration data only. Each launch reserves its own loopback sockets, rebuilds with the four addresses and creates a new .local/demo-* directory. Curator approval is disabled. Cloudflare handles traffic and sees request metadata. Avoid entering keys in a shared demo. The image review and worker run without paid inference.

Wait for the Open line. Check the starter URL in a private window on a second device before sharing. Keep the laptop awake and online. Press Ctrl+C to stop sharing and confirm the URLs stop responding. Local copies remain in the printed directory. Run npm run dev to rebuild for localhost. Quick Tunnels have no uptime guarantee, no stable URL and no event streams. The mission polls every two seconds instead. If setup fails, check cloudflared on PATH, network restrictions and existing .cloudflared/config.yaml. Use the local walkthrough for recording if tunnels are unavailable. Do not submit a temporary link as permanent hosting.

## Submission walkthrough (110 seconds)

Use your own English narration over a real browser recording. Keep chat keys, private tabs, third-party branding and unlicensed material out of frame. Include image credits in the video and description.

1. **0–15 s** Show two aerial surveys. Explain why a mapper needs help choosing where to look first.
2. **15–45 s** On the host ask the guide what fits 5 MB without a GPU. Show the named peer, explicit permission and a real queue response. Record this only after live inference succeeds.
3. **45–75 s** Open image review, compare both dates, submit a genuine observation or mark it unsure, then stop. Show the receipt. Do not present a prediction as verified change.
4. **75–95 s** Inspect the [evidence](evidence.md). Explain the role of human confirmation and the limits of the 48-cell sample.
5. **95–110 s** Switch [publisher](../examples/publisher/README.md) and show how a second organisation can offer work without taking the visitor’s private chat history.

See [submission checks and free hosting](judging.md) before recording.

## Persistent deployment on an existing Linux server

Budget separately for infrastructure. Keep the release private until validation finishes.

1. Use a clean Git checkout per revision under /opt/hive/releases. Install Node 24 at /usr/bin/node. Create a non-login hive user and a private writable /var/lib/hive owned by it. Keep the checkout read-only to hive. Use one coordinator process and local persistent storage.
2. Copy [environment.example](../deploy/environment.example) to /etc/hive/server.env with root-only permissions. Set four distinct HTTPS origins without paths or trailing slashes. Set HIVE_DB and HIVE_FIELD_DB to separate absolute SQLite files under /var/lib/hive and HIVE_CONTROL_DIR to that directory. Leave CURATOR_KEY empty until a trusted operator sets a private random key. Never use VITE variables for credentials.
3. Run npm ci, npm run build, npm test and npm run e2e with local defaults and Chromium installed. Then export only the four origin variables and run npm run build again. Retain dist/release.json with its release. It detects drift relative to a trusted build. Protect the inventory itself.
4. Point /opt/hive/current at the release. Install [hive.service](../deploy/hive.service) under /etc/systemd/system and run `systemctl daemon-reload && systemctl enable --now hive`. Configure DNS for all four names and give Caddy only the four origin variables. Install the [Caddyfile](../deploy/Caddyfile) on a dedicated instance. Expose only 80 and 443 for web traffic. Keep Node loopback-only. Restrict preview traffic until approval.
5. With the four origins exported, run `npm run release:check`. Inspect evidence, both publishers and finally the host. Compare the printed commit with the deployed revision. Recheck session expiry, decline, consent, worker stop and review from a clean external browser. Run `node .cache/cognizant/conformance/check_site.mjs "$origin/"` for each public origin once provider terms, quota and potential spend are approved. Scripted checks skip live inference.
6. Verify [credits](../NOTICE), model terms, imagery reuse, dependency notices, retention and local privacy obligations before promotion. No publisher-funded model is enabled. Visitor-funded chat can incur provider costs. Keep proxy logging minimal and avoid storing tokens, request bodies or visitor identifiers.

## Operations and recovery

Read /api/health per site for build time, observation time, open work, errors, HTTP rejections and p95 over up to 1,000 recent non-stream requests. Counters reset on restart. Observation time is server time, not the imagery date. Durable daily usage and external provider billing require separate monitoring.

Create empty files in HIVE_CONTROL_DIR to switch controls on. Remove only the corresponding marker to resume.

- pause blocks new session grants. Allow existing leases to drain.
- freeze blocks the export routes during re-verification. Previously downloaded data remains available.
- chat-off disables chat loading on new pages. Existing visitor sessions may still contact their providers.

Before migration, pause, drain, save a redacted export and stop the service. With both DB paths exported, run `npm run backup -- /private/unused-directory` as the storage owner. Both copies must pass integrity checks. Keep backups private and outside the repository. Use additive migrations and retain the previous release with matching manifests.

For rollback, stop writes, preserve the failed state and switch current to the previous compatible release. Prefer the current databases if compatible. Otherwise reconcile newer writes first, copy both backup files into a fresh private directory under /var/lib/hive, update both paths and ownership, then restart. Never mix old WAL files with restored databases. Run release:check and compare exports against the saved baseline before reopening. The restore test covers both databases with fixtures. A production restore still needs an operator rehearsal.
