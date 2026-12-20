# Christchurch change pilot

## Source and reuse

New Zealand Imagery was accessed on 20 December 2026 via the [AWS Open Data registry](https://registry.opendata.aws/nz-imagery/). Licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Toitū Te Whenua Land Information New Zealand hosts and processes the source imagery.

| Survey | Licensor | Producer |
|---|---|---|
| [Christchurch 2015–16](https://nz-imagery.s3.ap-southeast-2.amazonaws.com/canterbury/christchurch_2015-2016_0.075m/rgb/2193/collection.json) | Christchurch City Council | AAM NZ |
| [Christchurch 2025](https://nz-imagery.s3.ap-southeast-2.amazonaws.com/canterbury/christchurch_2025_0.075m/rgb/2193/collection.json) | Environment Canterbury | Aerial Surveys |

HIVE crops, resamples, mosaics and compresses two survey layers. These images and their derivatives retain the above credits. No endorsement is implied.

## Reproduce

The checked-in app assets work without Python. To rebuild from source, use a clean Python 3.12 virtual environment from the repository root. The optional preparation step downloads roughly 170 MiB of imagery and verifies all eight TIFFs against `geo/sources.sha256`. Set `HIVE_GEO` to reuse an existing download folder.

```sh
python -m pip install -r geo/requirements.txt
python geo/prepare.py
```

The script checks EPSG:2193 and matching extents, resamples 7.5 cm pixels to 46.875 cm, combines sheets BX24_500_025025 and BX24_500_025026 and creates a 480 × 360 m north-up mosaic. The 8 × 6 grid covers 48 areas of 60 m square each. Projection to GeoJSON uses longitude first. Numerical results and binary hashes can vary with the installed GDAL, WebP and numerical libraries. Regenerate both the reference file and assets together. Start a fresh database if changing data or model.

## What the model does

A class-balanced logistic regression uses 18 RGB features from paired 16 × 16 pixel patches. Inputs are average absolute change, absolute change of averages, both survey averages and both variances. Training uses eight approximate hand-marked rectangles on separate adjacent sheets ending in 024 and 027. All unmarked training patches are treated as negatives, which introduces label noise. This deliberately small model is a pipeline baseline. It has no independent roof labels, calibrated probabilities or measured generalization result. Differences in season, camera angle, image alignment and vegetation can dominate.

The ONNX graph computes 64 change scores for each 128 × 128 cell. The displayed priority score averages the top eight patch scores and scales to 100. Browser results are compared against a Python ONNX Runtime CPU run on the same published images, allowing mean absolute error up to 2 and maximum 10 on a byte scale. A mismatch quarantines the result. Reference values in this public repository can be copied. This is a numerical consistency check and offers no proof of work or mapping truth.

Review candidates use 55% change score and 45% similarity to the closest curator-confirmed change, with zero for missing signals. Similarity uses a clipped Euclidean distance over 12 coarse image features. Every fifth review assignment at a given completed count samples randomly. This heuristic is unvalidated. Decisions are reversible, and a review area is exported only after a curator confirms a volunteer change report. Areas are never labelled as building footprints. No changes are sent to OpenStreetMap.
