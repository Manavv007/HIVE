# Trace a HIVE result back to its source

Start the [local pilot](../README.md#run-locally) with a private CURATOR_KEY in the server environment. Use a fresh database for roof-v2. The default pilot-v3.sqlite leaves earlier files untouched.

1. On the mission site, finish 48 compute cells. During a human review, mark a location in either image if useful. The review retains the year and pixel centre. Skip the pin when the location is unclear.
2. Stop reviewing and open **Review inbox**. Compare both surveys, choose a finding and reason and save with the curator key. Correcting a vote preserves the original report. A stale open form must be reopened after another decision. Returning a report to pending withdraws its approved features from future downloads.
3. Expand **Download evidence for verification**. Save hive-audit.json privately. It includes all recorded and quarantined payloads and the decision history. It omits skipped tasks, session credentials and the curator key. Existing files remain snapshots of their download time.
4. On the Evidence site at http://localhost:4175 choose the file for a local check of receipt links. The file stays in the browser. For full model and geometry verification, run the following commands from the repository root with Python 3.12. Choose a new output folder for each run.

![Local evidence check after a scripted review](evidence.jpg)

```sh
python -m pip install -r geo/roof/requirements.txt
python geo/roof/verify.py hive-audit.json --complete --out .local/verified
```

The verifier checks the local release assets, runs both ONNX models on CPU, applies the [numerical tolerances](../geo/roof/README.md#runtime), rebuilds contours independently, and compares the decision chain and exported geometry. Omit --complete for an unfinished mission. A partial run cannot include candidate geometry.

| File | What the feature means | How to trace it |
|---|---|---|
| areas.geojson | A 60 m cell with an approved change | receipt links to the original review. decision is its latest approval sequence. |
| points.geojson | A volunteer's optional location inside an approved cell | The review supplies the source survey and pixel. Approval of the cell does not independently verify this pin. |
| candidates.geojson | Unverified proposals after all 48 compute results | receipts lists computer results by bounding box, including a three-pixel margin for unmatched regions. Some listed cells may only touch the bounding box. |

Load the files as vector layers in QGIS. Preserve the [imagery credits](../geo/README.md) and [training credits](../geo/roof/README.md#evidence-and-rights). For an automated import check, use a Python interpreter with PyQGIS installed.

```sh
QT_QPA_PLATFORM=offscreen /usr/bin/python3 geo/roof/qgis_check.py .local/verified
```

## Repeat the release test

After npm ci, npm run build and npx playwright install chromium, run the commands below in a POSIX shell. The test uses isolated in-memory ports 4473–4475. The browser submits a scripted review and real worker outputs, loses a response after the server records the submission, retries and checks for double counting. It saves the snapshot before undoing approval.

```sh
mkdir -p .local
HIVE_AUDIT=.local/hive-audit.json npm run e2e -- evidence.spec.mjs
python geo/roof/check_audit.py .local/hive-audit.json
python geo/roof/verify.py .local/hive-audit.json --complete --out .local/replay
QT_QPA_PLATFORM=offscreen /usr/bin/python3 geo/roof/qgis_check.py .local/replay
```

QGIS 3.40.6 loaded 545 candidates, one area and one pin in EPSG:4326 with valid geometry and intact links. Eight altered snapshots failed verification. A coherent rewrite of the history could still pass. The snapshot is unsigned, the numerical references are public, and the test review is synthetic. The checks establish consistency within the snapshot. They cannot prove identity, independent computation or historical change.
