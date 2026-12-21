"""Negative controls for the complete Playwright evidence fixture."""

import base64

import json
import sys
from copy import deepcopy
from pathlib import Path

from verify import audit, reference

data = json.loads(Path(sys.argv[1]).read_text())
ref = reference()
print(audit(data, ref, True))
for case in (
    "duplicate",
    "bad mask",
    "disagreement",
    "stale approval",
    "missing pin",
    "shift",
    "lost link",
    "missing polygon",
):
    d = deepcopy(data)
    compute = next(r for r in d["receipts"] if r["mode"] == "compute")
    mask = compute["value"]["after"]
    if case == "duplicate":
        d["receipts"].append(compute)
    if case == "bad mask":
        mask["mask"] = "AA=="
    if case == "disagreement":
        mask["mask"] = base64.b64encode(
            bytes(b ^ 255 for b in base64.b64decode(mask["mask"]))
        ).decode()
    if case == "stale approval":
        d["areas"]["features"][0]["properties"]["decision"] += 1
    if case == "missing pin":
        d["points"]["features"].clear()
    if case == "shift":
        d["points"]["features"][0]["geometry"]["coordinates"][0] += 0.001
    if case == "lost link":
        d["candidates"]["features"][0]["properties"]["receipts"] = ""
    if case == "missing polygon":
        d["candidates"]["features"].pop()
    try:
        audit(d, ref, True)
    except ValueError as e:
        print("Rejected", case, str(e)[:80])
    else:
        raise AssertionError(case)
