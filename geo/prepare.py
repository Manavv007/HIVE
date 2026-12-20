"""Build the small two-survey benchmark. Run from the repository root."""
import hashlib
import json
import os
import urllib.request
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import rasterio
from onnx import TensorProto, helper, numpy_helper
from PIL import Image
from pyproj import Transformer
from sklearn.linear_model import LogisticRegression

cache = Path(os.environ.get("HIVE_GEO", ".cache/imagery"))
cache.mkdir(exist_ok=True, parents=True)
out = Path("public/data")
out.mkdir(exist_ok=True, parents=True)
for record in Path("geo/sources.sha256").read_text().splitlines():
    digest, name = record.split()
    target = cache / name
    if not target.exists():
        survey = "2015-2016" if name.startswith("old") else "2025"
        url = ("https://nz-imagery.s3.ap-southeast-2.amazonaws.com/canterbury/"
               f"christchurch_{survey}_0.075m/rgb/2193/{name.removeprefix('old')}")
        urllib.request.urlretrieve(url, target)
    if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Check upstream revision and download of {name}")


def image(col, prefix):
    with rasterio.open(cache / f"{prefix}BX24_500_0250{col}.tiff") as src:
        assert src.crs.to_epsg() == 2193
        x = 1569520 + (col - 24) * 240
        assert np.allclose(src.bounds, (x, 5181000, x+240, 5181360), rtol=0, atol=.01)
        return src.read([1, 2, 3], out_shape=(3, 768, 512),
                        resampling=rasterio.enums.Resampling.average).transpose(1, 2, 0)


def tensor(rgb):
    return rgb.astype(np.float32).transpose(2, 0, 1)[None] / 255


# Approximate hand-marked change boxes on 480 x 720 previews. Weak labels,
# including removal/replacement. No roof outlines or operational ground truth.
boxes = {
    24: [(20, 17, 69, 83), (384, 52, 437, 124), (80, 237, 112, 301)],
    27: [(0, 66, 105, 132), (121, 232, 193, 290), (218, 385, 271, 446),
         (144, 627, 169, 682), (452, 217, 478, 374)]
}
X, y = [], []
for col, regions in boxes.items():
    a, b = [tensor(image(col, p))[0] for p in ('old', '')]
    for j in range(0, 768, 16):
        for i in range(0, 512, 16):
            u, v = [p[:, j:j+16, i:i+16] for p in (a, b)]
            avg = lambda t: t.mean((1, 2))
            X.append(np.r_[avg(abs(u-v)), abs(avg(u)-avg(v)), avg(u), avg(v),
                           avg(u*u)-avg(u)**2, avg(v*v)-avg(v)**2])
            x0, y0 = (i+8)*480/512, (j+8)*720/768
            y.append(any(l <= x0 < r and t <= y0 < d for l, t, r, d in regions))

model = LogisticRegression(C=3, class_weight='balanced', max_iter=500).fit(X, y)
nodes = []


def op(kind, name, *inputs, **attrs):
    nodes.append(helper.make_node(kind, list(inputs), [name], **attrs))
    return name


def pool(name, x):
    return op("AveragePool", name, x, kernel_shape=[16, 16], strides=[16, 16])


def var(x, m):
    return op("Sub", x+'var', pool(x+'s', op("Mul", x+'2', x, x)), op("Mul", m+'2', m, m))


u, v = pool('u', 'before'), pool('v', 'after')
p = pool('p', op("Abs", 'diff', op('Sub', 'delta', 'before', 'after')))
q = op('Abs', 'q', op('Sub', 'means', u, v))
features = op('Concat', 'features', p, q, u, v, var('before', u), var('after', v), axis=1)
op('Sigmoid', 'scores', op('Conv', 'logits', features, 'w', 'b', kernel_shape=[1, 1]))
inputs = [helper.make_tensor_value_info(n, TensorProto.FLOAT, [1, 3, 128, 128])
          for n in ('before', 'after')]
outputs = [helper.make_tensor_value_info('scores', TensorProto.FLOAT, [1, 1, 8, 8])]
params = [numpy_helper.from_array(model.coef_.astype('float32').reshape(1, 18, 1, 1), 'w'),
          numpy_helper.from_array(model.intercept_.astype('float32'), 'b')]
graph = helper.make_graph(nodes, 'HIVE-change-v1', inputs, outputs, params)
net = helper.make_model(graph, opset_imports=[helper.make_opsetid('', 17)], ir_version=9)
onnx.checker.check_model(net)
onnx.save(net, out/'change.onnx')
session = ort.InferenceSession(str(out/'change.onnx'), providers=['CPUExecutionProvider'])
pair = {}
for label, prefix in [('before', 'old'), ('after', '')]:
    mosaic = np.concatenate([image(c, prefix) for c in (25, 26)], axis=1)
    target = out / (label+'.webp')
    Image.fromarray(mosaic).save(target, quality=86)
    pair[label] = np.array(Image.open(target))

# Private server reference verifies numerics only. It never establishes mapping truth.
project = Transformer.from_crs(2193, 4326, always_xy=True)
rows = []
for n in range(48):
    i, j = n % 8, n // 8
    patches = {k: tensor(a[j*128:(j+1)*128, i*128:(i+1)*128]) for k, a in pair.items()}
    scores = session.run(None, patches)[0].ravel()
    descriptors = [t.mean((0, 2, 3)) for t in patches.values()]
    dx = np.abs(patches['before'] - patches['after'])
    features = np.r_[*descriptors, dx.mean((0, 2, 3)), dx.std((0, 2, 3))]
    corners = [project.transform(1569760+(i+x)*60, 5181360-(j+y)*60)
               for x, y in [(0, 0), (1, 0), (1, 1), (0, 1), (0, 0)]]
    rows.append(dict(scores=np.rint(scores*255).astype(int).tolist(),
                     features=np.rint(features*255).astype(int).tolist(),
                     polygon=[[round(x, 8), round(y, 8)] for x, y in corners]))
Path('server/reference.json').write_text(json.dumps(rows, separators=(',', ':'))+'\n')
assets = {p.name: dict(bytes=p.stat().st_size, sha256=hashlib.sha256(p.read_bytes()).hexdigest())
          for p in sorted(out.iterdir()) if p.suffix in ('.onnx', '.webp')}
(out / 'pack.json').write_text(json.dumps(assets, indent=2)+'\n')
print(len(rows), "tiles prepared", assets)
