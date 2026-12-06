#!/usr/bin/env python3
"""Build the module ZIP, the repository bundle, and print their SHA-256."""
import hashlib
import pathlib
import sys
import zipfile

root = pathlib.Path(__file__).resolve().parent.parent
version = sys.argv[1] if len(sys.argv) > 1 else "0.1.0"
bundle_version = sys.argv[2] if len(sys.argv) > 2 else "1"

module_zip = root / f"tatami-hispano-{version}.zip"
with zipfile.ZipFile(module_zip, "w", zipfile.ZIP_DEFLATED) as z:
    for name in ("module.json", "index.js"):
        z.write(root / "tatami-hispano" / name, f"tatami-hispano/{name}")

bundle_zip = root / f"Tatami-Hispano-Bundle-{bundle_version}.zip"
with zipfile.ZipFile(bundle_zip, "w", zipfile.ZIP_DEFLATED) as z:
    z.write(module_zip, module_zip.name)

for path in (module_zip, bundle_zip):
    print(path.name, path.stat().st_size, "bytes", hashlib.sha256(path.read_bytes()).hexdigest())
