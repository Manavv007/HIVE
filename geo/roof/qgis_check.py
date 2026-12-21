"""Run with QGIS's Python interpreter on the output of verify.py."""

import json
import sys
from pathlib import Path

from qgis.core import Qgis, QgsApplication, QgsVectorLayer


def inspect(path):
    layer = QgsVectorLayer(str(path), path.stem, "ogr")
    expected = json.loads(path.read_text())["features"]
    if (
        not layer.isValid()
        or layer.crs().authid() != "EPSG:4326"
        or layer.featureCount() != len(expected)
    ):
        raise ValueError(path)
    key = "receipts" if path.stem == "candidates" else "receipt"
    links = []
    for f in layer.getFeatures():
        if f.geometry().isEmpty() or not f.geometry().isGeosValid():
            raise ValueError((path, f.id()))
        links.append(str(f[key]))
    if sorted(links) != sorted(f["properties"][key] for f in expected):
        raise ValueError(f"Lost receipt links in {path}")
    print(path.name, len(links), layer.crs().authid())


if __name__ == "__main__":
    app = QgsApplication([], False)
    app.initQgis()
    try:
        print(Qgis.QGIS_VERSION)
        for name in ("areas", "points", "candidates"):
            inspect(Path(sys.argv[1]) / (name + ".geojson"))
    finally:
        app.exitQgis()
