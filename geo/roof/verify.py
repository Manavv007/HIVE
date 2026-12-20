"""Independent audit of a HIVE export. Never imports server code or trusts cached reference masks."""

import argparse
import base64
import hashlib
import json
import math
from pathlib import Path
from uuid import UUID

import numpy as np
from infer import OUT, layer, predict, session
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import maximum_filter
from shapely import build_area, get_parts
from shapely.geometry import MultiLineString, Polygon, shape
from skimage.measure import find_contours

GSD = 60 / 128
TO_GRID = Transformer.from_crs(4326, 2193, always_xy=True)
DATES = ("before", "after")


def check(condition, what):
    if not condition:
        raise ValueError(what)


def reference():
    assets = json.loads((OUT / "pack.json").read_text())
    for name, info in assets.items():
        raw = (OUT / name).read_bytes()
        check(
            len(raw) == info["bytes"]
            and hashlib.sha256(raw).hexdigest() == info["sha256"],
            "Local asset mismatch: " + name,
        )
    net = session()
    rgb = {
        k: np.asarray(Image.open(OUT / (k + ".webp"))).transpose(2, 0, 1) for k in DATES
    }
    layers = {k: layer(*predict(net, img)) for k, img in rgb.items()}
    baseline = session(OUT / "change.onnx")
    result = []
    for i in range(48):
        x, y = i % 8 * 128, i // 8 * 128
        data = {
            k: v[None, :, y : y + 128, x : x + 128].astype(np.float32) / 255
            for k, v in rgb.items()
        }
        scores = baseline.run(None, data)[0]
        result.append(
            {
                "scores": np.rint(scores.ravel() * 255).astype(int),
                **{k: v[i] for k, v in layers.items()},
            }
        )
    return assets, result


def byte(n):
    return type(n) is int and 0 <= n <= 255


def near(v, w):
    check(
        isinstance(v, list) and len(v) == len(w) and all(map(byte, v)),
        "Invalid byte vector",
    )
    delta = np.abs(np.array(v) - w)
    return delta.max() <= 10 and delta.mean() <= 2


def unpack(s):
    raw = base64.b64decode(s, validate=True)
    check(len(raw) == 2048 and base64.b64encode(raw).decode() == s, "Malformed mask")
    return np.unpackbits(np.frombuffer(raw, np.uint8), bitorder="little").reshape(
        128, 128
    )


def replay(v, ref):
    check(
        set(v) == {"version", "scores", *DATES} and v["version"] == "roof-v2",
        "Wrong model or fields",
    )
    ok = near(v["scores"], ref["scores"])
    masks = {}
    for k in DATES:
        d, r = v[k], ref[k]
        check(
            set(d) == {"mask", "embedding", "uncertainty"} and byte(d["uncertainty"]),
            "Invalid layer",
        )
        masks[k] = unpack(d["mask"])
        ok &= near(d["embedding"], r["embedding"])
        ok &= abs(d["uncertainty"] - r["uncertainty"]) <= 3
        ok &= np.count_nonzero(masks[k] != unpack(r["mask"])) <= 82
    return ok, masks


def pixels(coords):
    a = np.asarray(coords, dtype=float)
    check(
        a.ndim == 2 and a.shape[1] == 2 and np.isfinite(a).all(), "Invalid coordinate"
    )
    x, y = TO_GRID.transform(*a.T)
    xy = np.column_stack((x - 1569760, 5181360 - y)) / GSD
    snapped = np.rint(xy * 2) / 2
    check(np.allclose(xy, snapped, rtol=0, atol=0.005), "Geometry off the survey grid")
    return snapped


def features(collection):
    check(
        collection["type"] == "FeatureCollection"
        and "CC BY 4.0" in collection["attribution"],
        "Missing attribution or invalid collection",
    )
    ids = set()
    for f in collection["features"]:
        check(
            f["type"] == "Feature" and f["id"] not in ids,
            "Duplicate or invalid feature",
        )
        ids.add(f["id"])
        check(shape(f["geometry"]).is_valid, "Invalid geometry")
        yield f["id"], f["properties"], f["geometry"]


def candidates(fc, compute):
    check(
        bool(fc) == (len(compute) == 48), "Candidate release requires exactly 48 cells"
    )
    if fc is None:
        return 0
    images = {k: np.zeros((768, 1024), dtype=np.uint8) for k in DATES}
    for tile, (_, masks) in compute.items():
        y, x = tile // 8 * 128, tile % 8 * 128
        for k in DATES:
            images[k][y : y + 128, x : x + 128] = masks[k]
    images["unmatched"] = images["after"] & (
        1 - maximum_filter(images["before"], size=7, mode="constant")
    )
    # Rebuild the contour topology independently with scikit-image and GEOS.
    expected = {}
    for k, m in images.items():
        lines = [
            ring[:, ::-1] - 0.5
            for ring in find_contours(np.pad(m, 1), 0.5, fully_connected="low")
        ]
        polygons = build_area(MultiLineString(lines))
        for p in get_parts(polygons):
            if p.area * GSD**2 >= 10:
                expected.setdefault((k, p.bounds), []).append(p)
    count = 0
    for fid, props, geo in features(fc):
        kind = props["kind"]
        check(
            kind in images
            and fid.startswith(kind + "-")
            and props["status"] == "unverified"
            and props["model"] == "roof-v2",
            "Wrong candidate layer",
        )
        check(
            props["survey"] == ("2015-16" if kind == "before" else "2025"),
            "Wrong survey",
        )
        check(geo["type"] == "Polygon", "Expected outline")
        rings = list(map(pixels, geo["coordinates"]))
        poly = Polygon(rings[0], rings[1:])
        group = expected.get((kind, poly.bounds), [])
        match = next((p for p in group if p.equals(poly)), None)
        check(match is not None, "Mask does not support " + fid)
        group.remove(match)
        check(abs(props["area_m2"] - poly.area * GSD**2) <= 0.050001, "Wrong area")
        x0, y0, x1, y1 = poly.bounds
        pad = 3 if kind == "unmatched" else 0
        ids = [
            compute[8 * j + i][0]
            for j in range(
                max(0, math.floor((y0 - pad) / 128)),
                min(6, math.ceil((y1 + pad) / 128)),
            )
            for i in range(
                max(0, math.floor((x0 - pad) / 128)),
                min(8, math.ceil((x1 + pad) / 128)),
            )
        ]
        check(props["receipts"] == ",".join(ids), "Wrong contributing receipts")
        count += 1
    check(not any(expected.values()), "Missing candidate polygons")
    return count


def audit(data, ref, complete=False):
    assets, results = ref
    check(
        data["schema"] == "hive-audit-1"
        and data["survey"] == "christchurch-2015-2025"
        and data["assets"] == assets,
        "Wrong release",
    )
    compute, reviews, approved = {}, {}, {}
    seen, accepted = set(), set()
    quarantined = 0
    for r in data["receipts"]:
        i, t, v = r["id"], r["tile"], r["value"]
        check(
            str(UUID(i)) == i and i not in seen and type(t) is int and 0 <= t < 48,
            "Bad receipt or tile",
        )
        seen.add(i)
        key = r["mode"], t
        check(key not in accepted, "Repeated recorded cell")
        if r["mode"] == "compute":
            ok, masks = replay(v, results[t])
            check(
                r["status"] == ("recorded" if ok else "quarantined"),
                "Incorrect validation status for " + i,
            )
            if not ok:
                quarantined += 1
                continue
            compute[t] = (i, masks)
        else:
            check(
                r["mode"] == "review" and r["status"] == "recorded",
                "Unexpected receipt",
            )
            mark = None
            if isinstance(v, dict):
                mark = v["mark"]
                check(
                    set(v) == {"vote", "mark"}
                    and v["vote"] == "change"
                    and set(mark) == {"year", "x", "y"}
                    and mark["year"] in DATES
                    and all(byte(mark[k]) and mark[k] < 128 for k in ("x", "y")),
                    "Invalid pin",
                )
                v = v["vote"]
            check(v in ("change", "same", "unsure"), "Invalid vote")
            reviews[i] = (t, v, mark)
        accepted.add(key)
    check(not complete or len(compute) == 48, "Incomplete compute run")
    for seq, d in enumerate(data["decisions"], 1):
        i = d["id"]
        check(
            d["seq"] == seq
            and i in reviews
            and d["reason"]
            in ("visual", "structure", "shadow", "alignment", "unclear"),
            "Invalid decision chain",
        )
        if d["verdict"] == "confirmed":
            check(d["finding"] in ("change", "same"), "Missing finding")
        else:
            check(
                d["verdict"] in ("rejected", "pending") and d["finding"] is None,
                "Invalid verdict",
            )
        if d["finding"] == "change":
            approved[i] = seq
        else:
            approved.pop(i, None)
    for layer_name in ("areas", "points"):
        point = layer_name == "points"
        need = {i for i in approved if not point or reviews[i][2]}
        for i, p, g in features(data[layer_name]):
            check(
                i in need and p["receipt"] == i and p["decision"] == approved[i],
                "Stale or unconfirmed feature",
            )
            need.remove(i)
            t, v, m = reviews[i]
            check(p["tile"] == t and p["report"] == v, "Wrong source report")
            origin = np.array([t % 8, t // 8]) * 128
            if point:
                check(
                    p["kind"] == "reported location"
                    and p["status"] == "reported point in confirmed cell"
                    and p["survey"] == ("2025" if m["year"] == "after" else "2015-16"),
                    "Wrong pin survey",
                )
                check(
                    g["type"] == "Point"
                    and np.array_equal(
                        pixels([g["coordinates"]])[0],
                        origin + [m["x"] + 0.5, m["y"] + 0.5],
                    ),
                    "Pin moved",
                )
            else:
                check(
                    p["status"] == "confirmed"
                    and p["kind"] == "review area"
                    and g["type"] == "Polygon"
                    and len(g["coordinates"]) == 1,
                    "Wrong area type",
                )
                check(
                    np.array_equal(
                        pixels(g["coordinates"][0]),
                        origin
                        + np.array([[0, 0], [0, 128], [128, 128], [128, 0], [0, 0]]),
                    ),
                    "Cell moved",
                )
        check(not need, "Missing " + layer_name)
    count = candidates(data["candidates"], compute)
    return {
        "checks": len(compute),
        "quarantined": quarantined,
        "reports": len(reviews),
        "areas": len(approved),
        "points": len(data["points"]["features"]),
        "candidates": count,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("file", type=Path)
    parser.add_argument("--complete", action="store_true")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    snapshot = json.loads(args.file.read_text())
    summary = audit(snapshot, reference(), args.complete)
    if args.out:
        args.out.mkdir(parents=True, exist_ok=False)
        for k in ["areas", "points", "candidates"]:
            if snapshot[k] is not None:
                (args.out / (k + ".geojson")).write_text(json.dumps(snapshot[k]) + "\n")
    print(json.dumps(summary))
