#!/usr/bin/env python3
"""Explicit local-only ZIP of existing human preview materials; not a runtime build."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys
from zipfile import ZIP_STORED, ZipFile, ZipInfo

PREVIEW_FILES = tuple(sorted((
    "AUTHORS.md",
    "COPYRIGHT.md",
    "LICENSE.md",
    "THIRD_PARTY_NOTICES.md",
    "documentation/SETUP_WIZARD.html",
    "documentation/SETUP_WIZARD.md",
    "preview/index.html",
    "preview/LOCAL_WORKSPACE.md",
    "preview/browser-compatibility/index.html",
    "preview/browser-compatibility/README.md",
    "preview/resource-observation/index.html",
    "preview/resource-observation/README.md",
)))
MAX_STATIC_FILE_BYTES = 1_048_576

def read_preview_assets():
    root = Path(__file__).resolve().parents[1]
    assets = {}
    for name in PREVIEW_FILES:
        path = root / name
        # The exact local static sources must exist. Never follow symlinked
        # inputs or discover extra files, runtime, reports or configuration.
        if path.resolve(strict=True) != path or not path.is_file():
            raise ValueError("Expected regular local static file: " + name)
        if path.stat().st_size > MAX_STATIC_FILE_BYTES:
            raise ValueError("Static file too large: " + name)
        with path.open("rb") as source:
            data = source.read(MAX_STATIC_FILE_BYTES + 1)
        if len(data) > MAX_STATIC_FILE_BYTES:
            raise ValueError("Static file too large: " + name)
        assets[name] = data
    return assets

def zip_info(name):
    info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
    info.compress_type = ZIP_STORED
    info.create_system = 3
    info.external_attr = 0o100644 << 16
    return info

def make_archive(assets):
    manifest = {
        "format": "znect-ci-bridge-local-preview-v1",
        "scope": "offline-human-preview-only",
        "files": [
            {"path": name, "bytes": len(data), "sha256": sha256(data).hexdigest()}
            for name, data in sorted(assets.items())
        ],
    }
    encoded = (json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")
    output = BytesIO()
    with ZipFile(output, "w", compression=ZIP_STORED) as archive:
        archive.writestr(zip_info("MANIFEST.json"), encoded)
        for name, data in sorted(assets.items()):
            archive.writestr(zip_info(name), data)
    return output.getvalue()

def main(argv):
    if len(argv) != 2:
        print("Usage: python3 scripts/stage-local-preview.py /absolute/new-preview.zip", file=sys.stderr)
        return 2
    target = Path(argv[1])
    if not target.is_absolute() or target.suffix.lower() != ".zip":
        print("Choose a new absolute .zip path in an existing directory.", file=sys.stderr)
        return 2
    if target.exists():
        print("Output already exists; choose a new file.", file=sys.stderr)
        return 2
    try:
        archive = make_archive(read_preview_assets())
        # Exclusive creation: neither source nor an existing target is replaced.
        with target.open("xb") as output:
            output.write(archive)
    except (OSError, ValueError) as exc:
        print("Local preview was not completed: " + str(exc), file=sys.stderr)
        return 1
    print("Local static preview only: " + str(target))
    print("SHA-256: " + sha256(archive).hexdigest())
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv))
