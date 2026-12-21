"""Export held-out predictions and object counts for the JS queue replay."""
import json
from hashlib import sha256

from data import CACHE, FRESH, TEST, load
from evaluate import counts
from infer import MODEL, THRESHOLD, layer, predict, session


def main():
    net = session()
    blocks = {}
    for name in TEST + FRESH:
        image, ids = load(name, objects=True)
        p, embeddings = predict(net, image)
        _, missed = counts(p >= THRESHOLD, ids)
        blocks[name] = dict(predictions=layer(p, embeddings), missed=missed.tolist())
    output = CACHE / "ranking.json"
    output.write_text(json.dumps(dict(model=sha256(MODEL.read_bytes()).hexdigest(), blocks=blocks)))
    print(output)


if __name__ == "__main__":
    main()
