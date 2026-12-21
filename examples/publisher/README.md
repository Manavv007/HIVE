# Start a second HIVE publisher

This example runs a small, single-date image review at a fourth origin. The campus page needs no API key or React integration to check the queue. Both publishers are operated by the same maintainer in this local demonstration.

## Run the example

From the repository root, install Node 24 and run the following commands.

```sh
npm ci
npm run publisher:check
npm run dev
```

The check validates the local package and exercises a claim, vote, duplicate and export in temporary SQLite. It does not start a listener. The first build needs the pinned Cognizant runtime. No imagery download, cloud service or Python environment is required to run the checked-in pack.

1. Open the [standalone club page](http://localhost:4174/starter.html). Choose Christchurch and check availability. The host contacts only the selected publisher after you click.
2. Change to Pointe-Noire. The earlier proposal disappears. Check again, then open the review. The new tab or page remains idle until you start.
3. Start one 60-second review. Choose whether a roof is visible, or select Unsure. Stop or hide the page to release the task. A lost release expires after 60 seconds.
4. Download [unverified observations](http://localhost:4176/api/observations). A feature is the approximate WGS84 bounding box of a reviewed image. It is neither a building footprint nor a damage assessment.

The 12 cells have separate storage in .local/field.sqlite. Use HIVE_FIELD_DB to select another database. Setting HIVE_DB to :memory: also makes the second queue temporary unless HIVE_FIELD_DB is set. No vote or session is shared with Christchurch.

## Install the host component

Serve [starter.html](../../public/starter.html), [embed.js](../../public/embed.js) and the generated dist/sites/host/publishers.json and dist/sites/host/trust.js together at the root of the approved host. The component also works inside an existing page.

```html
<script type="module" src="/embed.js"></script>
<hive-missions></hive-missions>
```

The catalogue holds the selected ID, titles, survey dates, releases and origins. Keep the reviewed origin allowlist separate in trust.js. Setting the selected ID in publishers.json changes the initial card. The older [plain link](../../public/example.html) works without the catalogue.

To move the **agent binding and default card together**, stop the server and rebuild with HIVE_PUBLISHER set to field. No host source changes are needed. Use mission to restore Christchurch.

```sh
HIVE_PUBLISHER=field npm run dev
```

In PowerShell use `$env:HIVE_PUBLISHER='field'` before `npm run dev`. The dropdown affects the card only. The browser agent contacts the default publisher through its separate consent flow. The named mission_desk network exposes a read action and cannot create a claim. Set HOST_ORIGIN, MISSION_ORIGIN, EVIDENCE_ORIGIN and FIELD_ORIGIN to four distinct exact origins when rebuilding for another host. Keep HOST_ORIGIN set at server startup. The bundled server listens on loopback. A public deployment needs separate HTTPS routing and a production review.

## Data and release rules

The [original image item](https://data.source.coop/open-cities/ai-challenge/train_tier_1/ptn/f49f31/f49f31.json) in the [Open Cities AI Challenge archive](https://source.coop/open-cities/ai-challenge) identifies scene f49f31 in Pointe-Noire, Republic of the Congo, on 4 January 2019. Its [item metadata](source.json) lists [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The collection has mixed terms. Use this attribution for the image derivative and retain the source and licence links. Open Cities AI Challenge, Open Cities Africa / GFDRR, Tier 1 f49f31, cropped and compressed by HIVE. No endorsement is implied. This pack uses no project labels, external model weights or Christchurch predictions.

[prepare.py](prepare.py) verifies the original TIFF digest, selects a 1280 × 960 RGB crop, checks coverage and splits it into twelve 320 × 320 views. Each covers about 64 × 64 metres. The browser checks the 211,212-byte WebP before claiming a cell. The 5 MB value is a planning budget, not a browser-enforced cap on total traffic. The site also loads page assets and the optional agent runtime.

To regenerate the example, install geo/roof/requirements.txt in Python 3.12 and run `python examples/publisher/prepare.py`. Different image codecs can produce different bytes. Review the result and bump the version for a new release.

To build another pack, copy this directory outside public, replace the source and preparation logic, and review the individual image rights. The starter deliberately supports only this atlas layout, the approved Open Cities item URL format, CC BY 4.0, a 5 MB budget and the roof-visibility operation with no model. Provide twelve distinct west, south, east, north boxes in row-major order, an expiry, credits and a SHA-256 asset catalogue. Run `npm run publisher:check -- path/to/pack`, then set HIVE_PACK to that directory for the build. Only validated data and the fixed-name atlas are copied. Never run an untrusted preparation script. The validator checks structure and consistency. A maintainer must still check image content, geographic accuracy and rights.

The release ID includes the pack ID, version and a digest of the manifest. Old links and mismatched submissions fail closed. A changed pack gets its own rows. Keep the previous build and database available for rollback.

## Protocol and limits

- The host reads GET /api/availability with the exact approved Origin, no credentials, query string or referrer. Reports expire after 30 seconds. Hostnames and IP addresses are visible to the network. A public read is not authentication.
- The field site uses GET /api/state and first-party POST /api/review for start, vote and stop. Repeating the same vote returns the saved answer. A conflicting vote fails. A fresh claim always needs another click.
- Automated checks use the real local queues for the normal path. Browser fixtures supply stale, mismatched, compute-only and empty replies. To test a switched binding, set HIVE_PUBLISHER=field for both the build and `npm run e2e -- agents.spec.mjs publisher.spec.mjs`. The chat router is scripted in these tests.
- Single observations can be wrong or fabricated. There is no identity check, adjudication or accuracy claim for this pilot. Keep these exports separate from curator-confirmed areas.
