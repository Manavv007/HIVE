"""Frozen spatial test split. Replay uses a perfect reference edit, never real votes."""

import argparse
import json
from collections import Counter
from hashlib import sha256

import numpy as np
from data import CACHE, ROOT, TEST, load
from infer import MODEL, THRESHOLD, cells, layer, predict, session, uncertainty
from PIL import Image
from scipy.ndimage import label

MIN_PIXELS = int(np.ceil(10 / 0.46875**2))


def counts(mask, ids):
    y = ids > 0
    pred, _ = label(mask)
    a, b = np.bincount(pred.ravel()), np.bincount(ids.ravel())
    keep_a, keep_b = a >= MIN_PIXELS, b >= MIN_PIXELS
    keep_a[0] = keep_b[0] = False
    overlap = Counter(zip(pred[mask & y].tolist(), ids[mask & y].tolist()))
    pairs = [
        (n / (int(a[i]) + int(b[j]) - n), i, j)
        for (i, j), n in overlap.items()
        if keep_a[i] and keep_b[j]
    ]
    used, found = set(), set()
    for iou, i, j in sorted(pairs, reverse=True):
        if iou >= 0.5 and i not in used and j not in found:
            used.add(i)
            found.add(j)
    pixel = np.array([(mask & y).sum(), mask.sum(), y.sum()])
    objects = np.array([len(found), keep_a.sum(), keep_b.sum()])
    missing = [j for j in np.flatnonzero(keep_b) if j not in found]
    # Assign each unmatched reference object to its largest intersecting cell once.
    missed = np.zeros(48, dtype=int)
    chunks = cells(ids)
    for j in missing:
        missed[(chunks == j).sum((1, 2)).argmax()] += 1
    return np.stack([pixel, objects]), missed


def metrics(rows):
    out = {}
    for name, (tp, n, m) in zip(["pixel", "object"], rows):
        sub = {
            "matched": int(tp),
            "predicted": int(n),
            "reference": int(m),
            "precision": round(float(tp / max(1, n)), 5),
            "recall": round(float(tp / max(1, m)), 5),
        }
        if name == "pixel":
            sub["iou"] = round(float(tp / (m + n - tp)), 5)
        out[name] = sub
    return out


def replay(blocks):
    # Sweep every possible positive seed. Exclude it from follow-up yield.
    p, e, ids, missed, rgb = [np.concatenate(items) for items in zip(*blocks)]
    u = uncertainty(p) / 255
    y = ids > 0
    mask = p >= THRESHOLD
    error = (mask != y).sum((1, 2))
    union = (mask | y).sum((1, 2))
    tp = (mask & y).sum((1, 2))
    results = {}
    rng = np.random.default_rng(23)
    for name, features in [
        ("random", None),
        ("density", None),
        ("uncertainty", None),
        ("colour", rgb),
        ("embedding", e),
    ]:
        stats = []
        for seed in np.flatnonzero(missed):
            if features is None:
                priority = mask.mean((1, 2)) if name == "density" else u
            else:
                f = features / np.maximum(
                    1e-8, np.linalg.norm(features, axis=1, keepdims=True)
                )
                priority = 0.45 * (f @ f[seed]) + 0.55 * u
            for _ in range(50 if name == "random" else 1):
                order = (
                    rng.permutation(len(u))
                    if name == "random"
                    else np.argsort(-priority, kind="stable")
                )
                other = order[order != seed]
                row = []
                for budget in [20, 50]:
                    selected = other[:budget]
                    edit = np.r_[seed, selected]
                    corrected_iou = (tp.sum() + (y[edit] & ~mask[edit]).sum()) / (
                        union.sum() - (mask[edit] & ~y[edit]).sum()
                    )
                    row.extend([missed[selected].sum(), corrected_iou])
                stats.append(row)
        results[name] = dict(
            zip(
                ["misses20", "iou21", "misses50", "iou51"],
                np.mean(stats, axis=0).round(5).tolist(),
            )
        )
    return {
        "cells": len(u),
        "positiveSeeds": int((missed > 0).sum()),
        "missedObjects": int(missed.sum()),
        "errorPixels": int(error.sum()),
        "results": results,
    }


def evaluate(models, browser):
    parity = {}
    net = session()
    blocks = []
    output = {"sha256": sha256(MODEL.read_bytes()).hexdigest(), "threshold": THRESHOLD}
    runs = {}
    for key in TEST:
        rgb, ids = load(key, objects=True)
        p, e = predict(net, rgb)
        if browser:
            side = "before" if key == TEST[0] else "after"
            Image.fromarray(rgb.transpose(1, 2, 0)).save(
                CACHE / (side + ".webp"), lossless=True
            )
            parity[side] = layer(p, e)
        preds = {"hive": p >= THRESHOLD}
        if models:
            preds.update(
                hot=np.load(CACHE / ("hot" + key + ".npy")) >= 0.4371,
                whu=np.load(CACHE / ("whu" + key + ".npy")) >= 0.5,
            )
        for name, mask in preds.items():
            totals, missed = counts(mask, ids)
            runs.setdefault(name, {})[key] = totals
            if name == "hive":
                colour = np.stack(
                    [cells(ch).mean((1, 2)) for ch in rgb]
                    + [cells(ch).std((1, 2)) for ch in rgb],
                    axis=1,
                )
                blocks.append((cells(p), e, cells(ids), missed, colour))
    for name, scores in runs.items():
        output[name] = {k: metrics(v) for k, v in scores.items()}
        output[name]["pooled"] = metrics(sum(scores.values()))
    if browser:
        (CACHE / "parity.json").write_text(json.dumps(parity))
    output["simulation"] = replay(blocks)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--challengers", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--browser", action="store_true")
    args = parser.parse_args()
    result = evaluate(args.challengers, args.browser)
    if args.check:
        saved = json.loads((ROOT / "results.json").read_text())
        if args.challengers:
            baseline = json.loads((ROOT / "results-v1.json").read_text())
            saved.update(hot=baseline["hot"], whu=baseline["whu"])
        assert all(saved[k] == v for k, v in result.items()), "Benchmark changed"
    print(json.dumps(result, indent=2))
