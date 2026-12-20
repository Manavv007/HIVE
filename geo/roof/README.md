# HIVE roof-v1 · Model and evaluation

**Use this model to direct inspection.** It finds some roofs, splits others and can confuse vegetation, road surfaces and shadows for structures. Never import these polygons into a public map without independent verification.

## Evidence and rights

Accessed 20 December 2026. Both inputs below are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retain these credits with the derived labels, model, masks, figures and exports. No endorsement is implied.

- [Christchurch 0.075 m Urban Aerial Photos, 2020–21](https://nz-imagery.s3.ap-southeast-2.amazonaws.com/canterbury/christchurch_2020-2021_0.075m/rgb/2193/collection.json), licensed by Environment Canterbury, photographed by Landpro, processed and hosted by Toitū Te Whenua Land Information New Zealand (LINZ). HIVE checks 16 [raster hashes](sources.json), crops, averages to 46.875 cm, mosaics and augments the imagery.
- [NZ Building Outlines](https://data.linz.govt.nz/layer/101290-nz-building-outlines/) from the [LINZ feature service](https://www.arcgis.com/home/item.html?id=ef40ae8beaff4b6eb43f3c6971b34d1b), © 2016 Crown copyright, Land Information New Zealand. HIVE retained only polygon rings, rounded them to centimetres relative to the southwest bounds in NZTM2000 (EPSG:2193), then rasterized them. Every feature in the snapshot has capture_source_id 1240, the 2020–21 survey. The outlines are an external reference made from imagery. They can contain omissions and geometry errors.
- [Pilot survey credits](../README.md) apply to the separate 2015–16 and 2025 layers, their overlays, change model, screenshots and exports. No outlines from the test blocks enter training or are served by the app.

The two evaluation blocks are geographically separate from training and validation. One covers the pilot extent in the matched survey year. The endpoint surveys differ in year, image compression, lighting and possibly alignment. These results measure **single-date roof segmentation**. Validating new buildings or demolitions will require dated independent labels for both endpoints.

| Role | First sheet suffix per two-sheet block | Intersecting outline records |
|---|---|---:|
| Train | 021023, 021031, 024029, 026034, 028023 | 1,052 |
| Validation | 024020 | 237 |
| Test | 025025, 029031 | 154 + 106 |

Each block joins two consecutive BX24_500 sheets eastward and covers 480 × 360 m. The compact U-Net uses 8/16/24/40 channels, Dice plus binary cross entropy, AdamW, a one-cycle schedule, batch size 8, flips, rotations and colour jitter. Training ran on CPU for 1,200 steps with seed 23. The best whole-block validation IoU was 0.5909 at step 1,080. The fixed inference graph takes a 160 × 160 RGB patch with 16 pixels of context on each side and repeats edge pixels at the outer border. Its two outputs are a central 128 × 128 sigmoid map and a 24-channel spatial mean from the decoder. The binary threshold is 0.5. The probabilities have no calibration guarantee.

## Results

[Counts by block and pooled metrics](results.json) cover 1,572,864 pixels. Each pixel is counted once. Object evaluation uses four-connected components of each stitched mask and reference feature IDs clipped to image bounds. Both sides exclude areas below 10 m². Greedy one-to-one matching uses descending IoU ≥ 0.5. Of 260 intersecting reference features, 259 pass the area filter. Merged neighbouring roofs can increase pixel IoU while hurting object recall. The comparison uses raw binary masks, with no instance separation or polygon regularization.

| Model | File bytes | Pixel precision | Pixel recall | Pixel IoU | Object precision | Object recall |
|---|---:|---:|---:|---:|---:|---:|
| HIVE roof-v1 FP32 | 271,824 | 81.48% | 66.20% | 57.55% | 35.90% | 57.53% |
| HOT fAIr DINOv3-S | 219,574,600 | 85.94% | 88.70% | 77.46% | 64.38% | 36.29% |
| WHU U-Net++ EfficientNet-B4 | 84,027,346 | 91.22% | 87.19% | 80.44% | 70.76% | 46.72% |

HIVE matched 149 objects among 415 proposals. Its pixel IoUs were 61.29% and 54.80% by block. Object recall dropped from 69.94% to 39.62% on the second block. Treat these two samples as exploratory. The pretrained models had better pixel overlap. They exceed the browser size target, and possible pretraining overlap with Christchurch makes the comparison diagnostic. They ran offline and supplied no training targets, features or predictions to the app.

### What happens after a correction?

We simulated a mapper who can perfectly replace a reviewed cell with reference pixels. Each of the 110 unmatched objects counts once in its largest intersecting cell, including split and merged predictions. We tried each of the 57 cells containing a miss as the initial correction. The same seed was excluded from the subsequent 20 or 50 inspections for every policy. The yield is the average number of additional unmatched objects in those inspected cells. IoU includes the seed edit. Random results average 50 permutations per seed. The other policies sort once, with ties broken by cell index.

| Policy | Misses in 20 | IoU after 21 edits | Misses in 50 | IoU after 51 edits |
|---|---:|---:|---:|---:|
| Random | 22.67 | 65.97% | 56.82 | 78.67% |
| Predicted roof coverage | 40.84 | 70.49% | 83.75 | 88.95% |
| Mean uncertainty | 37.65 | 74.38% | 86.95 | 91.77% |
| Colour similarity + uncertainty | 36.93 | 74.37% | 86.93 | 91.68% |
| Learned similarity + uncertainty | 35.26 | 73.94% | 82.42 | 90.07% |

Coverage found the most missed objects in 20 inspections. Uncertainty gave the highest simulated pixel IoU at both budgets and highest yield at 50. We selected uncertainty for the pilot on that basis. A new holdout is needed to evaluate that selection. The two similarity runs weight cosine similarity 45% and uncertainty 55%. Colour uses channel means and standard deviations. The learned representation uses the quantized 24-channel embedding. It did not beat uncertainty alone, so curator-confirmed reports unlock a separate similarity view. Revoking confirmation removes the seed.

These are idealized edits on one matched survey. The live app collects cell-level reports of change and leaves model weights and outlines intact. No human performance, time savings, retraining effect or actual change-detection improvement has been measured. The live random audit is also absent from this controlled policy comparison.

## Runtime

- The opt-in worker returns two bit-packed masks, two normalized byte embeddings, uncertainty values and the original change scores. Uncertainty is the cell mean of 4p(1−p), quantized to one byte. The queue ranks the most uncertain computed 2025 cells first. Uncomputed cells fall back to grid order. When the completed review count ends in 4 or 9, a lease samples randomly. Concurrent leases and skips can change the resulting audit fraction.
- Each layer may differ from the CPU reference by at most 82 mask pixels, 3 uncertainty units and a mean of 2 and maximum of 10 embedding units. The same mean and maximum limits apply to legacy change scores. The public reference allows replay and provides no proof of computation. The server only uses recorded submissions to generate geometry. Neither the fixture nor the reference labels are static browser assets.
- When all 48 results have passed, the coordinator stitches two mosaics, extracts marching-squares contours, retains holes, removes collinear vertices and drops polygons under 10 m². The unmatched layer subtracts the older mask expanded by 3 pixels in each axis (about 1.41 m) from the newer mask. Fragments can be changes in segmentation or alignment. They overlap the 2025 layer, so avoid summing the three layers. Cell areas use all positive pixels before filtering. GeoJSON interpolates longitude and latitude from projected cell corners. The field named kind distinguishes before, after and unmatched.
- The optional overlay disappears during an active review. Candidate GeoJSON always carries unverified status. The separate curator export contains only approved grid cells. The comparison view is an inspection aid, not a blinded research protocol.

## Reproduce from the repository root

The local app needs no Python or model download beyond its checked-in assets. For evaluation only, use Python 3.12 in a clean environment. Set HIVE_ROOF to change the default .cache/roof folder. Use the frozen labels for an exact replay. Running data.py directly is a maintainer refresh of the live outlines and raster digest list, which can change over time.

```sh
python -m pip install -r geo/roof/requirements.txt
python geo/roof/evaluate.py --check --browser
npm ci
npx playwright install chromium
node geo/roof/browser.mjs
```

The test build serves two lossless images in memory in place of the pilot layers. It uses the production worker code, both model files and the usual integrity checks. The images cover different areas. Only the two independent segmentation outputs are compared. On headless Chromium 158.0.8127.0 every mask bit matched Python ONNX Runtime CPU across 96 cells. Maximum embedding and uncertainty byte error was zero.

For a new training run, install the CPU build of PyTorch 2.7.1. Run `python geo/roof/train.py` and inspect the new model in the cache. To adopt it, replace public/data/roof.onnx, run `python geo/roof/infer.py`, update the version and benchmark, rebuild the site and use a fresh database. Retraining may differ across CPU and library builds. Regenerate the roof fixture after rebuilding the original imagery as well.

### Optional challengers

Check the applicable terms before obtaining external weights. The script verifies each SHA-256 and never fetches weights. Place the following files in the cache.

- [HOT fAIr model card](https://huggingface.co/hotosm/dinov3s-buildings) and [pinned ONNX](https://huggingface.co/hotosm/dinov3s-buildings/resolve/f7254545dfbbf10a40594d5a5fb62136902000ae/model.onnx) as hot.onnx. The card lists CC BY 4.0 with separate DINOv3 backbone terms. We use [serving normalization](https://github.com/kshitijrajsharma/dinov3-hot-ablation/blob/dee030e/src/dinov3_hot/serve.py), 256 px windows, 128 px stride, Gaussian blending and foreground sigmoid threshold 0.4371.
- [WHU model card](https://huggingface.co/giswqs/whu-building-unetplusplus-efficientnet-b4) and [pinned weights](https://huggingface.co/giswqs/whu-building-unetplusplus-efficientnet-b4/resolve/09df9efd323bbd3d56b98b4857129eb9b5baa2d3/model.pth) as whu.pth. The card lists Apache-2.0. Validation selected RGB divided by 255 over ImageNet normalization. We use 512 px windows, 256 px stride, Gaussian blending and a foreground softmax threshold of 0.5.

With CPU PyTorch 2.7.1, torchvision 0.22.1, segmentation-models-pytorch 0.5.0 and timm 1.0.32 installed, run the following commands.

```sh
python geo/roof/challengers.py
python geo/roof/evaluate.py --challengers --check
```
