"""Matched-year imagery and labels. Run from repository root."""

import argparse
import hashlib
import json
import os
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parent
CACHE = Path(os.getenv("HIVE_ROOF", ".cache/roof"))
CACHE.mkdir(exist_ok=True, parents=True)
TRAIN = ["021023", "021031", "024029", "026034", "028023"]
VALID = ["024020"]
TEST = ["025025", "029031"]
FRESH = ["023034", "027019"]
BASE = "https://nz-imagery.s3.ap-southeast-2.amazonaws.com/canterbury/christchurch_2020-2021_0.075m/rgb/2193/"
SOURCE = "https://services.arcgis.com/xdsHIIxuCWByZiCB/arcgis/rest/services/LINZ_NZ_Building_Outlines/FeatureServer/0/query"


def bounds(key):
    x = 1569760 + (int(key[3:]) - 25) * 240
    y = 5181000 - (int(key[:3]) - 25) * 360
    return x, y, x + 480, y + 360


def sheet(key, offset=0):
    return f"BX24_500_{int(key) + offset:06d}"


def load(key, objects=False):
    prefix = "additional-" if key in FRESH else ""
    checks = json.loads((ROOT / (prefix + "sources.json")).read_text())
    images = []
    x, y, right, top = bounds(key)
    for k in range(2):
        name = sheet(key, k) + ".tiff"
        path = CACHE / name
        if not path.exists():
            urlretrieve(BASE + name, path)
        if hashlib.sha256(path.read_bytes()).hexdigest() != checks[name]:
            raise ValueError("Raster changed, review provenance for " + name)
        with rasterio.open(path) as src:
            expected = [x + k * 240, y, x + (k + 1) * 240, top]
            assert src.crs.to_epsg() == 2193 and np.allclose(
                src.bounds, expected, atol=0.01, rtol=0
            )
            images.append(
                src.read(
                    [1, 2, 3],
                    out_shape=(3, 768, 512),
                    resampling=rasterio.enums.Resampling.average,
                )
            )
    # All rings including internal holes are burned with even-odd topology.
    data = json.loads((ROOT / (prefix + "labels.json")).read_text())[key]
    polygons = []
    for rings in data:
        shape = Polygon()
        for ring in rings:
            shape = shape.symmetric_difference(
                Polygon(np.asarray(ring) * 0.01 + [x, y]).buffer(0)
            )
        polygons.append(shape)
    shapes = [(p, i + 1) for i, p in enumerate(polygons)] if objects else polygons
    label = rasterize(
        shapes,
        out_shape=(768, 1024),
        transform=from_bounds(x, y, right, top, 1024, 768),
    )
    return np.concatenate(images, axis=2), label


if __name__ == "__main__":
    # Maintainer-only refresh. Preserve a fixed capture source, reject incomplete responses.
    labels, checks = {}, {}
    parser = argparse.ArgumentParser()
    parser.add_argument("--additional", action="store_true")
    additional = parser.parse_args().additional
    prefix = "additional-" if additional else ""
    for key in FRESH if additional else TRAIN + VALID + TEST:
        x, y, right, top = bounds(key)
        raw = CACHE / (sheet(key) + ".json")
        if not raw.exists():
            urlretrieve(
                SOURCE
                + f"?geometry={x},{y},{right},{top}&geometryType=esriGeometryEnvelope&inSR=2193&outSR=2193&outFields=capture_source_id&f=json",
                raw,
            )
        body = json.loads(raw.read_text())
        if (
            body.get("exceededTransferLimit")
            or body["spatialReference"]["wkid"] != 2193
        ):
            raise ValueError(key)
        rows = body["features"]
        assert rows and all(f["attributes"]["capture_source_id"] == 1240 for f in rows)
        labels[key] = [
            [
                np.rint((np.array(ring) - [x, y]) * 100).astype(int).tolist()
                for ring in f["geometry"]["rings"]
            ]
            for f in rows
        ]
        for k in range(2):
            name = sheet(key, k) + ".tiff"
            if not (CACHE / name).exists():
                urlretrieve(BASE + name, CACHE / name)
            checks[name] = hashlib.sha256((CACHE / name).read_bytes()).hexdigest()
    (ROOT / (prefix + "labels.json")).write_text(
        json.dumps(labels, separators=(",", ":")) + "\n"
    )
    (ROOT / (prefix + "sources.json")).write_text(json.dumps(checks, indent=2) + "\n")
