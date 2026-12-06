#!/usr/bin/env python3
"""Build the importable module ZIP and print its SHA-256."""
import hashlib
import pathlib
import sys
import zipfile

root = pathlib.Path(__file__).resolve().parent.parent
version = sys.argv[1] if len(sys.argv) > 1 else "0.1.0"
out = root / f"tatami-hispano-{version}.zip"

with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for name in ("module.json", "index.js"):
        z.write(root / "tatami-hispano" / name, f"tatami-hispano/{name}")

print(out.name, out.stat().st_size, "bytes")
print("sha256", hashlib.sha256(out.read_bytes()).hexdigest())
