"""Run both fixed models on the new geographic holdouts. No fitting."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

from data import FRESH, ROOT, load
from evaluate import counts, metrics
from infer import MODEL, THRESHOLD, predict, session


def evaluate(path):
    net = session(path)
    scores = {}
    for key in FRESH:
        rgb, ids = load(key, objects=True)
        p, _ = predict(net, rgb)
        scores[key], _ = counts(p >= THRESHOLD, ids)
    scores["pooled"] = sum(scores.values())
    return {
        "sha256": sha256(path.read_bytes()).hexdigest(),
        **{k: metrics(v) for k, v in scores.items()},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = {"current": evaluate(MODEL)}
    if args.baseline:
        result["baseline"] = evaluate(args.baseline)
    if args.check:
        saved = json.loads((ROOT / "comparison.json").read_text())
        if any(v != saved[k] for k, v in result.items()):
            raise ValueError("Comparison changed")
    print(json.dumps(result, indent=2))
