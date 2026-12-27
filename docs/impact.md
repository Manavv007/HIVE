# Phase 13 · What an inspection budget buys

## Observed reference coverage

The first ten cells selected by HIVE's density policy cover an expected **17.24 missed reference buildings per 48-cell block**, versus **11.93** under random order (+44.5% using unrounded means). Both methods have a budget of ten inspections. These are model omissions located in selected cells. No volunteer detections or time savings are implied.

| 2020–21 block | All misses | Density | Uncertainty | Grid | Random |
| --- | ---: | ---: | ---: | ---: | ---: |
| 025025 | 49 | 20.70 | 13.86 | 16.62 | 10.21 |
| 029031 | 67 | 16.62 | 19.39 | 9.87 | 13.96 |
| 023034 | 63 | 16.78 | 12.62 | 12.62 | 13.13 |
| 027019 | 50 | 14.86 | 13.04 | 8.28 | 10.42 |
| Mean | 57.25 | 17.24 | 14.73 | 11.85 | 11.93 |

Density beat random at ten in all four blocks. Uncertainty did better than density in 029031. The advantage depends on the budget. At 48 cells every order covers every miss. Four nearby blocks cannot establish generalization. The team has seen these blocks in prior evaluations and chose density after examining the earlier replay. This comparison is exploratory.

The [earlier replay](ranking.md) pooled blocks and supplied one known omission. Here each block starts independently with no prior correction. All its predictions are assumed available. HIVE uses the same priority planner as the server. Grid proceeds in row-major order. Uncertainty prioritizes model uncertainty. All ranked methods make a uniform draw without replacement every fifth pick. Random makes a uniform draw every time. All methods score the same fixed [reference matches](../geo/roof/README.md). Each missed building belongs to the cell with the largest overlapping area, regardless of whether a reviewer could recognize it there.

The benchmark computes expected coverage without sampling. For each prefix of a fixed order, track the distribution of how many prefix cells remain. A priority draw removes one if any remain. On an audit, the probability of removing one is the number remaining in the prefix divided by all remaining cells. Differences between successive expected prefix counts inspected give the inclusion probability for each rank. Multiply by the missed buildings at each rank and sum. The unit tests compare this calculation with exhaustive enumeration on a small queue.

### Reproduce

Use Python 3.12 and Node 24 from the project root. The first Python run fetches eight TIFFs (approximately 161 MiB) and checks hashes. No model key is required.

```sh
npm ci
python -m pip install -r geo/roof/requirements.txt
python geo/roof/ranking.py
node scripts/ranking.mjs --check
npm run impact
npm test
```

The two checks compare regenerated results with the committed reports. Open Evidence and move the inspection slider from 1 to 48. The published [curves](../geo/roof/impact.json) do not enter task assignment.

## Separate human study · no completed participants yet

This study asks a different question. Do volunteers identify more **mapper-agreed changed cells per ten active minutes** when starting with dense cells? The 2015–16 and 2025 images have no independent historical ground truth. A single mapper provides a comparison, not certification. Keep the broader [first-visit usability protocol](phase-8.md) separate.

1. Recruit consenting adult volunteers and one independent experienced mapper. Aim for eight first-time volunteers in two sets of four. Explain the timing, right to decline, what will be shared, who can see the data and when you will delete it. Assign a random unused number in each set. Don't encode names or contact details.
2. Run the PowerShell commands below. Give each person only their own generated HTML file. Code 0 is for the mapper. Open locally in a browser. The files embed the licensed public photos and run offline. The page shows neither ranking nor other votes. The mapper independently rates all 48 cells. No live queue, agent, API key or server participates.
3. Each volunteer gets eight cells per round from two disjoint 24-cell pools. Each horizontal pair contributes one cell to each pool. Within every four codes the policy-to-pool assignment and round order are counterbalanced. Density includes a random fifth draw. Baseline is random without replacement. A break between rounds is excluded from timing. A hidden tab ends participation. Do not count rehearsals or silently replace incomplete trials.
4. Participants may decline to return the download. Keep returned JSON files private in .local and delete withdrawn records before analysis. Never commit raw results. If distributing files digitally, the delivery channel may identify participants even though the study omits names. Use aggregate reporting only.
5. Run the report with the mapper file and each returned volunteer file once. The command below shows a four-volunteer example. Record sample size, incomplete trials and both orders. Check disputed reports, missed changes and unresolved answers alongside speed. Do not pool repeated views of one cell into a count of unique buildings.

```powershell
0..8 | ForEach-Object { npm run study -- $_ }
# After receiving the response files
node scripts/study.mjs report .local/study-0.json .local/study-1.json .local/study-2.json .local/study-3.json .local/study-4.json
```

Each result gives the participant's agreed change votes multiplied by 600,000 and divided by that round's milliseconds. The summary averages within-person density minus random rates. An unsure response by either reviewer is unresolved. Mapper time is separate. No claims about end-to-end throughput, independence of repeated cells or statistical significance follow from these rates. Responses are self-reported, editable files. Review implausible timing and document exclusions before interpreting results.
