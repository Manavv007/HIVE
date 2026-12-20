"""Tiled FP32 inference used for both testing and the pilot replay fixture."""

import base64
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

OUT = Path("public/data")
MODEL = OUT / "roof.onnx"
THRESHOLD = 0.5


def session(path=MODEL):
    config = ort.SessionOptions()
    config.intra_op_num_threads = 2
    return ort.InferenceSession(str(path), config, providers=["CPUExecutionProvider"])


def cells(array):
    return array.reshape(6, 128, 8, 128).transpose(0, 2, 1, 3).reshape(48, 128, 128)


def predict(net, rgb):
    x = np.pad(rgb, ((0, 0), (16, 16), (16, 16)), mode="edge")
    p = np.empty((768, 1024), dtype=np.float32)
    features = []
    for y in range(0, 768, 128):
        for col in range(0, 1024, 128):
            patch = x[None, :, y : y + 160, col : col + 160].astype(np.float32) / 255
            mask, embedding = net.run(None, {"rgb": patch})
            p[y : y + 128, col : col + 128] = mask[0, 0]
            f = embedding[0]
            features.append(
                np.rint(255 * f / max(1.0e-8, np.linalg.norm(f))).astype(int)
            )
    assert np.isfinite(p).all() and np.isfinite(features).all()
    return p, np.stack(features)


def uncertainty(p):
    return np.rint((4 * p * (1 - p)).mean(axis=(-1, -2)) * 255).astype(int)


def layer(p, features):
    masks = cells(p)
    return [
        {
            "mask": base64.b64encode(
                np.packbits(m >= THRESHOLD, bitorder="little")
            ).decode(),
            "embedding": f.tolist(),
            "uncertainty": int(u),
        }
        for m, f, u in zip(masks, features, uncertainty(masks))
    ]


if __name__ == "__main__":
    net = session()
    rows = [{} for _ in range(48)]
    for name in ["before", "after"]:
        image = np.asarray(Image.open(OUT / (name + ".webp"))).transpose(2, 0, 1)
        for row, out in zip(rows, layer(*predict(net, image))):
            row[name] = out
    data = json.dumps(rows, separators=(",", ":")).encode()
    Path("server/masks.json.gz").write_bytes(gzip.compress(data, mtime=0))
    assets = {
        p.name: {
            "bytes": p.stat().st_size,
            "sha256": hashlib.sha256(p.read_bytes()).hexdigest(),
        }
        for p in sorted(OUT.iterdir())
        if p.suffix in (".onnx", ".webp")
    }
    (OUT / "pack.json").write_text(json.dumps(assets, indent=2) + "\n")
