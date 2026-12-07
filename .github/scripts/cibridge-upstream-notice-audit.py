#!/usr/bin/env python3
"""Read only six public npm archives pinned by the accepted Cibridge lock.
No npm install, extraction, package execution, account credentials or deployment.
An integrity receipt is not independent legal clearance.
"""
import base64
import gzip
import hashlib
import io
import json
import re
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

LOCK = Path("plugins/znect-ci-bridge/package-lock.json")
LOCK_BLOB = "46be5d17752d8de8b5ea8bd2956902a8b7f976c2"
PINS = {
    "@cfworker/json-schema": ("4.1.6", "MIT"),
    "@napi-rs/wasm-runtime": ("1.2.6", "MIT"),
    "@rolldown/binding-linux-x64-gnu": ("1.3.2", "MIT"),
    "@rolldown/binding-linux-x64-musl": ("1.3.2", "MIT"),
    "caniuse-lite": ("1.0.30001826", "CC-BY-4.0"),
    "lightningcss": ("1.33.0", "MPL-2.0"),
}
MAX_COMPRESSED = 32 * 1024 * 1024
MAX_TOTAL = 96 * 1024 * 1024
MAX_INFLATED = 128 * 1024 * 1024
MAX_NOTICE = 256 * 1024
NOTICE_NAME = re.compile(r"^(?:licen[cs]e|copying|notice|copyright|authors)(?:[._-].*)?$", re.I)


def need(condition, code):
    if not condition:
        raise ValueError(code)


def unique_pairs(items):
    result = {}
    for key, value in items:
        need(key not in result, "duplicate_json_key")
        result[key] = value
    return result


def decode_json(data):
    return json.loads(data, object_pairs_hook=unique_pairs)


def sha512_sri(data):
    return "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode("ascii")


def load_pins():
    data = LOCK.read_bytes()
    blob = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
    need(blob == LOCK_BLOB, "lock_blob_changed")
    packages = decode_json(data)["packages"]
    rows = []
    for name, (version, license_id) in PINS.items():
        row = packages["node_modules/" + name]
        expected_url = "https://registry.npmjs.org/" + name + "/-/" + name.rsplit("/", 1)[-1] + "-" + version + ".tgz"
        need(row["version"] == version and row["license"] == license_id and row["resolved"] == expected_url, "lock_pin_mismatch")
        need(re.fullmatch(r"sha512-[A-Za-z0-9+/]{86}==", row["integrity"]), "integrity_format")
        rows.append((name, version, license_id, expected_url, row["integrity"]))
    return rows


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError("redirect_denied")


def download(url, limit, deadline):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    req = urllib.request.Request(url, headers={"Accept-Encoding": "identity", "User-Agent": "Znect-Cibridge-notice-audit/1"})
    with opener.open(req, timeout=15) as response:
        need(response.status == 200 and response.geturl() == url, "download_identity")
        need(response.headers.get("Content-Encoding", "identity") == "identity", "unexpected_encoding")
        content_length = response.headers.get("Content-Length")
        if content_length is not None:
            need(content_length.isdecimal() and int(content_length) <= limit, "download_limit")
        data = bytearray()
        while True:
            need(time.monotonic() < deadline, "download_deadline")
            chunk = response.read(min(65536, limit + 1 - len(data)))
            if not chunk:
                break
            data.extend(chunk)
            need(len(data) <= limit, "download_limit")
        if content_length is not None:
            need(len(data) == int(content_length), "download_length")
        return bytes(data)


def inflate(data, maximum=MAX_INFLATED):
    with gzip.GzipFile(fileobj=io.BytesIO(data), mode="rb") as stream:
        result = stream.read(maximum + 1)
        need(len(result) <= maximum, "inflated_limit")
        return result


def inspect(data, name, version, license_id, integrity):
    need(sha512_sri(data) == integrity, "integrity_mismatch")
    raw = inflate(data)
    paths = set()
    notices = []
    payloads = {}
    metadata = None
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as archive:
        for member in archive:
            path = member.name.rstrip("/")
            parts = path.split("/")
            need(len(path) <= 1024 and parts[0] == "package" and not any(x in ("", ".", "..") for x in parts) and "\\" not in path, "unsafe_path")
            need(path not in paths, "duplicate_path")
            paths.add(path)
            need(len(paths) <= 20000, "member_limit")
            need(member.isdir() or member.isfile(), "unsupported_member")
            if member.isdir():
                continue
            need(len(parts) > 1 and 0 <= member.size <= MAX_INFLATED, "member_size")
            if path == "package/package.json":
                need(member.size <= MAX_NOTICE, "metadata_limit")
                metadata = decode_json(archive.extractfile(member).read())
            if NOTICE_NAME.fullmatch(parts[-1]):
                need(len(notices) < 64 and member.size <= MAX_NOTICE, "notice_limit")
                body = archive.extractfile(member).read()
                need(len(body) == member.size, "notice_length")
                digest = hashlib.sha256(body).hexdigest()
                notices.append({"path": path, "bytes": len(body), "sha256": digest})
                payloads[digest] = body
    need(isinstance(metadata, dict) and metadata.get("name") == name and metadata.get("version") == version and metadata.get("license") == license_id, "package_metadata_mismatch")
    return {
        "name": name, "version": version, "license": license_id,
        "compressed_bytes": len(data), "sha512": integrity,
        "sha256": hashlib.sha256(data).hexdigest(), "members": len(paths),
        "notices": sorted(notices, key=lambda x: x["path"]),
        "top_level_notice_present": any(n["path"].count("/") == 1 for n in notices),
        "integrity_verified": True,
    }, payloads


def fixture(extra=(), license_id="MIT", with_notice=True):
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w:gz") as archive:
        rows = [("package/package.json", json.dumps({"name": "fixture", "version": "1.0.0", "license": license_id}).encode())]
        if with_notice:
            rows.append(("package/LICENSE", b"fixture notice\n"))
        rows.extend(extra)
        for path, body in rows:
            info = tarfile.TarInfo(path)
            if body is None:
                info.type = tarfile.SYMTYPE
                info.linkname = "/outside"
                archive.addfile(info)
            else:
                info.size = len(body)
                archive.addfile(info, io.BytesIO(body))
    return output.getvalue()


def self_test():
    def parse(data, integrity=None):
        return inspect(data, "fixture", "1.0.0", "MIT", integrity or sha512_sri(data))
    def rejects(fn, expected):
        try:
            fn()
        except ValueError as exc:
            need(str(exc) == expected, "wrong_fixture_rejection")
        else:
            raise AssertionError("fixture_accepted")
    data = fixture()
    row, bodies = parse(data)
    assert row["integrity_verified"] and row["top_level_notice_present"] and list(bodies.values()) == [b"fixture notice\n"]
    assert not parse(fixture(with_notice=False))[0]["top_level_notice_present"]
    rejects(lambda: parse(data, sha512_sri(b"wrong")), "integrity_mismatch")
    rejects(lambda: parse(fixture([("package/LICENSE", b"duplicate")])), "duplicate_path")
    rejects(lambda: parse(fixture([("package/../escape", b"bad")])), "unsafe_path")
    rejects(lambda: parse(fixture([("package/link", None)])), "unsupported_member")
    rejects(lambda: parse(fixture(license_id="Apache-2.0")), "package_metadata_mismatch")
    rejects(lambda: inflate(data, 10), "inflated_limit")
    rejects(lambda: decode_json(b'{"x":1,"x":2}'), "duplicate_json_key")
    print("notice audit fixture checks 9/9 PASS")


def main():
    self_test()
    if sys.argv[1:] == ["--self-test"]:
        return
    need(len(sys.argv) == 2, "output_argument")
    output = Path(sys.argv[1])
    output.mkdir(mode=0o700, parents=False, exist_ok=False)
    (output / "notices").mkdir(mode=0o700)
    receipt = {"schema": 1, "lock_blob": LOCK_BLOB, "scope": "six_public_registry_archives", "legal_clearance": False, "package_execution": False, "rows": []}
    deadline = time.monotonic() + 180
    total = 0
    failed = False
    try:
        for name, version, license_id, url, integrity in load_pins():
            try:
                remaining = min(MAX_COMPRESSED, MAX_TOTAL - total)
                need(remaining > 0, "total_limit")
                data = download(url, remaining, deadline)
                total += len(data)
                row, bodies = inspect(data, name, version, license_id, integrity)
                for digest, body in bodies.items():
                    target = output / "notices" / (digest + ".notice")
                    if target.exists():
                        need(target.read_bytes() == body, "notice_collision")
                    else:
                        with target.open("xb") as file:
                            file.write(body)
                receipt["rows"].append(row)
                print(name, version, "integrity PASS", "notices", len(row["notices"]), flush=True)
            except Exception as exc:
                failed = True
                # Do not publish uncontrolled response bodies or exception strings.
                reason = str(exc) if isinstance(exc, ValueError) and re.fullmatch(r"[a-z_]{1,60}", str(exc)) else type(exc).__name__
                receipt["rows"].append({"name": name, "version": version, "integrity_verified": False, "error": reason})
                print(name, version, "BLOCKED", reason, flush=True)
                break
    finally:
        receipt["downloaded_bytes"] = total
        receipt["complete"] = len(receipt["rows"]) == len(PINS) and all(row.get("integrity_verified") for row in receipt["rows"])
        (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    if failed or not receipt["complete"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
