# How HIVE chooses the next cell

HIVE assigns the cells with the greatest predicted 2025 roof cover first. This policy found the most missed reference buildings in the replay below. A curator can switch to correction follow-up for a local investigation. Neither policy establishes that a building changed between surveys.

## Try it without a key

On the [local Evidence site](http://localhost:4175/), switch between 20 and 50 inspections. Select **Apply example correction** to compare the next three ranks with density alone. The first positive cell in matched-year test block 025025 is A1. Using its 2020–21 features moves A5 from fifth to first. The example uses a reference outline missed under our matching rule. It leaves the live mission untouched.

## Redirect the live queue

1. Run the [mission](../README.md#run-locally) with a private CURATOR_KEY. Let the browser finish compute and open a second mission window to watch the shared queue.
2. In an image review, pin the apparent change in the 2025 photo. Report only what the images support. A volunteer vote cannot alter the policy.
3. Stop reviewing. In the review inbox open the cell and compare both dates. If the change is supported, choose **Confirm roof change**, check **Use this 2025 correction to guide new assignments**, enter the key and save. Only a confirmed change with a 2025 pin and a recorded compute result qualifies. The pin identifies the report. Similarity uses the whole cell.
4. The second window shows the source cells, density ranks and new priorities. The host's permitted queue lookup also returns the policy and whether the next claim is random. An active reviewer keeps their assigned cell and sees no priority cards.
5. Clear the checkbox and save to remove that influence while retaining approval. Rejecting or reopening a report also removes its influence. Other enabled corrections remain in force. The last removal restores density ordering for the remaining cells.

## Assignment rules

- Computed cells precede uncomputed ones, which follow grid order. Ties break by cell ID. Every fifth new review claim samples uniformly from all open cells. Retries of an existing lease leave the counter unchanged. Skips and expiries still count as claims. The counter begins when this release starts recording claims.
- Follow-up v1 combines 45% maximum cosine similarity to an enabled source, 30% model uncertainty and 25% roof gap fraction. Each signal is on a 0–1 scale. The gap fraction measures how much predicted background has roof pixels within 12 pixels on both sides horizontally or vertically. Gaps can also be courtyards or spaces between buildings.
- Follow-up prefers a different 2 × 2 zone from the last assignment and limits a zone to two of five consecutive picks where possible. Random audits override these preferences. The preview assumes no new audits, claims, decisions or compute results.
- The coordinator caches the recorded 24-byte embeddings and derived features in memory. No additional model, vector service or training job runs per click. [Curator snapshots](evidence.md) include rankingEvents with the decision revision, trigger, policy version, reason, and before/after priorities. The assignments list records actual choices including audits. The Python verifier checks the model outputs and exported features. It does not certify ranking metadata or how random choices were made.

## Equal-budget replay

| Policy | Next 20 inspections | Next 50 inspections |
|---|---:|---:|
| Predicted roof density | 39.64 | 88.82 |
| Correction follow-up | 35.50 | 82.43 |
| Uncertainty | 33.82 | 78.26 |
| Random | 23.84 | 59.35 |

Values are mean additional unmatched reference buildings encountered. One cell can contain multiple buildings. The [raw report](../geo/roof/ranking.json) includes totals and run counts grouped by the starting block. Four matched-year blocks provide 192 cells and 229 unmatched objects under the [roof evaluation rules](../geo/roof/README.md#results). Each unmatched object belongs to its largest intersecting cell once. A split or merged outline can count as a miss.

Each of the 121 cells containing a miss served as the initial reference correction. All policies exclude that same cell and inspect the same remaining pool without replacement, with 20 deterministic random streams per starting cell. Each policy runs 2,420 times. The starting correction costs one additional inspection for all policies, giving 21 or 51 total. Only the first correction influences the ranking. Every fifth claim including the initial claim is an audit. The 50-cell budget requires pooling blocks because the live mission has only 48 cells.

Follow-up improved on uncertainty by 5.3% at 50 inspections, short of the 20% goal. Density led both budgets. Four nearby blocks and repeated draws over the same data are insufficient for reliable geographic confidence intervals. These exploratory results assume perfect identification on inspection. They measure neither curator time nor real volunteer accuracy, and the 2020–21 outlines cannot validate historical changes. A timed study with independent dated labels remains open.

## Reproduce

Use the repository root, Node 24 and Python 3.12. The Python step downloads the eight hash-checked imagery sheets on first use. The JS replay uses the same scoring and diversity functions as the server. The live ranker never reads benchmark labels.

```sh
npm ci
python -m pip install -r geo/roof/requirements.txt
python geo/roof/ranking.py
node scripts/ranking.mjs --check
```
