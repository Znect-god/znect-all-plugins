#!/usr/bin/env python3
"""Read-only check of an explicitly selected CI Bridge static local preview ZIP."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import stat
import sys
from zipfile import BadZipFile, ZIP_STORED, ZipFile

# Independent, fixed inventory for the existing v1 static-preview package.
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
MANIFEST = "MANIFEST.json"
MAX_FILE_BYTES = 1_048_576
MAX_MANIFEST_BYTES = 65_536
MAX_ARCHIVE_BYTES = len(PREVIEW_FILES) * MAX_FILE_BYTES + MAX_MANIFEST_BYTES + 131_072

def read_local_zip(path):
    try:
        if path.is_symlink() or not path.is_file():
            raise OSError
        if path.stat().st_size > MAX_ARCHIVE_BYTES:
            raise ValueError("Archive exceeds size limit.")
        with path.open("rb") as selected:
            data = selected.read(MAX_ARCHIVE_BYTES + 1)
    except OSError as exc:
        raise ValueError("Unable to read local ZIP.") from exc
    if len(data) > MAX_ARCHIVE_BYTES:
        raise ValueError("Archive exceeds size limit.")
    return data

def unique_fields(pairs):
    result = {}
    for k, v in pairs:
        if k in result:
            raise ValueError("Manifest has repeated fields.")
        result[k] = v
    return result

def read_manifest(data):
    try:
        m = json.loads(data.decode("utf-8"), object_pairs_hook=unique_fields)
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError) as exc:
        raise ValueError("Manifest is not valid UTF-8 JSON.") from exc
    if (not isinstance(m, dict) or set(m) != {"format", "scope", "files"}
            or m["format"] != "znect-ci-bridge-local-preview-v1"
            or m["scope"] != "offline-human-preview-only"
            or not isinstance(m["files"], list) or len(m["files"]) != len(PREVIEW_FILES)):
        raise ValueError("Manifest format, scope or file inventory does not match.")
    rows = {}
    for row in m["files"]:
        if (not isinstance(row, dict) or set(row) != {"path", "bytes", "sha256"}
                or not isinstance(row["path"], str) or row["path"] not in PREVIEW_FILES
                or row["path"] in rows or type(row["bytes"]) is not int
                or not 0 <= row["bytes"] <= MAX_FILE_BYTES
                or not isinstance(row["sha256"], str)
                or not re.fullmatch(r"[0-9a-f]{64}", row["sha256"])):
            raise ValueError("Manifest file record is invalid.")
        rows[row["path"]] = row
    if set(rows) != set(PREVIEW_FILES):
        raise ValueError("Manifest file inventory does not match.")
    return rows

def verify_archive(data):
    try:
        with ZipFile(BytesIO(data), "r") as z:
            infos = z.infolist()
            names = [i.filename for i in infos]
            expected = {*PREVIEW_FILES, MANIFEST}
            if len(names) != len(expected) or set(names) != expected:
                raise ValueError("Unexpected archive file inventory.")
            for info in infos:
                # The existing staging tool makes regular ZIP_STORED members.
                limit = MAX_MANIFEST_BYTES if info.filename == MANIFEST else MAX_FILE_BYTES
                if (info.orig_filename != info.filename or info.is_dir()
                        or info.compress_type != ZIP_STORED or info.flag_bits & 1
                        or info.compress_size != info.file_size
                        or info.create_system != 3
                        or not stat.S_ISREG(info.external_attr >> 16)):
                    raise ValueError("Unsupported archive member format.")
                if not 0 <= info.file_size <= limit:
                    raise ValueError("Archive member exceeds size limit.")
            rows = read_manifest(z.read(MANIFEST))
            for name in PREVIEW_FILES:
                row = rows[name]
                info = z.getinfo(name)
                if row["bytes"] != info.file_size:
                    raise ValueError("File length mismatch: " + name)
                content = z.read(info)  # bounded stored member; CRC checked by ZipFile
                if len(content) != row["bytes"]:
                    raise ValueError("File length mismatch: " + name)
                if sha256(content).hexdigest() != row["sha256"]:
                    raise ValueError("File SHA-256 mismatch: " + name)
    except (BadZipFile, EOFError, RuntimeError, NotImplementedError, UnicodeError) as exc:
        raise ValueError("Invalid ZIP or unreadable member.") from exc

def main(argv=None):
    parser = argparse.ArgumentParser(description="Verify one explicitly selected local static preview ZIP without extraction.")
    parser.add_argument("zip_path", type=Path, help="local preview ZIP file")
    parser.add_argument("--sha256", help="optional expected whole-archive SHA-256 from an independently trusted copy")
    args = parser.parse_args(argv)
    if args.sha256 is not None and not re.fullmatch(r"[0-9a-fA-F]{64}", args.sha256):
        parser.error("--sha256 requires exactly 64 hexadecimal characters")
    try:
        data = read_local_zip(args.zip_path)
        actual = sha256(data).hexdigest()
        if args.sha256 is not None and actual != args.sha256.lower():
            raise ValueError("Archive SHA-256 does not match the supplied expected value.")
        verify_archive(data)
    except ValueError as exc:
        print("Integrity NOT CONFIRMED: " + str(exc), file=sys.stderr)
        return 1
    print("Integrity PASS: 12 static files match the internal manifest.")
    print("Archive SHA-256: " + actual)
    print("Trusted archive digest: " + ("matches supplied value" if args.sha256 else "not supplied"))
    print("Local consistency only; not proof of origin, runtime readiness or provider acceptance.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
