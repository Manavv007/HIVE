"""Rebuild the derivative from the pinned Open Cities Tier 1 image."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlretrieve

import rasterio
from PIL import Image
from rasterio.warp import transform_bounds
from rasterio.windows import Window

root = Path(__file__).parent
source = json.loads((root / "source.json").read_text())
url = "https://data.source.coop/open-cities/ai-challenge/train_tier_1/ptn/f49f31/"
path = Path(".cache/ptn.tif")
path.parent.mkdir(exist_ok=True)
if not path.exists():
    urlretrieve(url + "f49f31.tif", path)
if hashlib.sha256(path.read_bytes()).hexdigest() != "681da707dfed69c0c6290d97a22c081809e95498d9815ccf23ab0942609da789":
    raise ValueError("Unexpected image revision")
if source["properties"]["license"] != "CC BY 4.0":
    raise ValueError("Check image rights")
with rasterio.open(path) as src:
    window = Window(1550, 1200, 1280, 960)
    rgb = src.read([1, 2, 3], window=window)
    if not src.read(4, window=window).all():
        raise ValueError("Missing image coverage")
    Image.fromarray(rgb.transpose(1, 2, 0)).save(root / "atlas.webp", quality=87)
    boxes = [
        [round(x, 8) for x in transform_bounds(src.crs, "EPSG:4326", *src.window_bounds(
            Window(1550 + i % 4 * 320, 1200 + i // 4 * 320, 320, 320)))]
        for i in range(12)
    ]
raw = (root / "atlas.webp").read_bytes()
pack = dict(schema=1, id="pointe-noire", version=1, title="Pointe-Noire",
            survey="2019-01-04", expires="2028-01-01T00:00:00Z",
            credit="Open Cities AI Challenge · Open Cities Africa / GFDRR · Tier 1 f49f31 · cropped and compressed",
            license="CC BY 4.0", source=url+"f49f31.json",
            operation="roof-visibility", model=None, budgetMB=5, boxes=boxes,
            asset=dict(file="atlas.webp", bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest()))
(root / "pack.json").write_text(json.dumps(pack, indent=2, ensure_ascii=False)+"\n")
