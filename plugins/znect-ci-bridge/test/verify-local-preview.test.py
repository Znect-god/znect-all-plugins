"""Explicitly local integrity checks of the ordinary static preview ZIP, no unpacking or execution."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile, ZipInfo, ZIP_STORED, ZIP_DEFLATED
import warnings

ROOT = Path(__file__).resolve().parents[1]
VERIFY = ROOT / "scripts/verify-local-preview.py"
STAGE = ROOT / "scripts/stage-local-preview.py"
FILES = tuple(sorted((
    "AUTHORS.md", "COPYRIGHT.md", "LICENSE.md", "THIRD_PARTY_NOTICES.md",
    "documentation/SETUP_WIZARD.html", "documentation/SETUP_WIZARD.md",
    "preview/index.html", "preview/LOCAL_WORKSPACE.md", "preview/browser-compatibility/index.html",
    "preview/browser-compatibility/README.md", "preview/resource-observation/index.html",
    "preview/resource-observation/README.md",
)))
MANIFEST = "MANIFEST.json"

def run(script, *args):
    return subprocess.run([sys.executable, str(script), *map(str, args)],
                          capture_output=True, text=True, check=False, timeout=15)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def make_zip(path, files, *, compression=ZIP_STORED):
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="Duplicate name:", category=UserWarning)
        with ZipFile(path, "w", compression=compression) as z:
            for name, data in files:
                info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                info.compress_type = compression
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                z.writestr(info, data)
    return path

class Integrity(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.z = self.base / "original.zip"
        built = run(STAGE, self.z)
        self.assertEqual(built.returncode, 0, built.stderr)
        with ZipFile(self.z) as z:
            self.entries = [(i.filename, z.read(i)) for i in z.infolist()]
        self.raw = self.z.read_bytes()

    def result(self, path=None, *args):
        self.assertTrue(VERIFY.is_file(), "existing local package has no verifier")
        return run(VERIFY, path or self.z, *args)

    def reject(self, path, reason=None, *args):
        before = path.read_bytes() if path.exists() and path.is_file() else None
        result = self.result(path, *args)
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertNotIn("Integrity PASS", result.stdout)
        if reason:
            self.assertIn(reason, result.stderr)
        if before is not None:
            self.assertEqual(path.read_bytes(), before)
        return result

    def replace(self, name, content):
        return [(n, content if n == name else data) for n, data in self.entries]

    def manifest(self):
        return json.loads(dict(self.entries)[MANIFEST])

    def variant(self, name, entries, **kwargs):
        return make_zip(self.base / (name + ".zip"), entries, **kwargs)

    def test_real_archive_integrity_without_writing_or_extracting(self):
        before = {p.relative_to(self.base): p.read_bytes() for p in self.base.iterdir()}
        result = self.result()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Integrity PASS: 12 static files", result.stdout)
        self.assertIn("Archive SHA-256: " + digest(self.raw), result.stdout)
        self.assertIn("Trusted archive digest: not supplied", result.stdout)
        self.assertIn("not proof of origin, runtime readiness or provider acceptance", result.stdout)
        self.assertEqual({p.relative_to(self.base): p.read_bytes() for p in self.base.iterdir()}, before)

    def test_optional_independent_expected_archive_sha(self):
        result = self.result(self.z, "--sha256", digest(self.raw).upper())
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Trusted archive digest: matches supplied value", result.stdout)
        self.reject(self.z, "Archive SHA-256 does not match", "--sha256", "0"*64)
        bad = self.reject(self.z, None, "--sha256", "not-a-digest")
        self.assertEqual(bad.returncode, 2)

    def test_reencoded_self_consistent_archive_not_equal_to_trusted_digest(self):
        m = self.manifest()
        name = "preview/index.html"
        changed = b"synthetic different preview"
        for row in m["files"]:
            if row["path"] == name:
                row["bytes"], row["sha256"] = len(changed), digest(changed)
        entries = [(n, changed if n == name else json.dumps(m).encode() if n == MANIFEST else v) for n, v in self.entries]
        path = self.variant("self-consistent", entries)
        allowed = self.result(path)
        self.assertEqual(allowed.returncode, 0, allowed.stderr)
        self.assertIn("Trusted archive digest: not supplied", allowed.stdout)
        self.reject(path, "Archive SHA-256 does not match", "--sha256", digest(self.raw))

    def test_each_of_twelve_exact_files_checked_including_equal_size_change(self):
        for i, name in enumerate(FILES):
            with self.subTest(name=name):
                data = dict(self.entries)[name]
                self.assertGreater(len(data), 0)
                changed = bytes([data[0] ^ 1])+data[1:]
                path = self.variant("changed-"+str(i), self.replace(name, changed))
                self.reject(path, "File SHA-256 mismatch: " + name)
        name = FILES[0]
        self.reject(self.variant("length", self.replace(name, b"")), "File length mismatch: " + name)

    def test_missing_extra_and_duplicate_archive_names_rejected(self):
        self.reject(self.variant("missing", [(n, b) for n, b in self.entries if n != FILES[0]]), "Unexpected archive file inventory")
        self.reject(self.variant("extra", self.entries+[("preview/unlisted.txt", b"synthetic")]), "Unexpected archive file inventory")
        self.reject(self.variant("duplicate", self.entries+[self.entries[0]]), "Unexpected archive file inventory")
        self.reject(self.variant("missing-manifest", [(n,b) for n,b in self.entries if n != MANIFEST]), "Unexpected archive file inventory")

    def test_strict_existing_manifest_format_scope_and_row_inventory(self):
        for i, alter in enumerate((
            lambda m: m.update(format="different"),
            lambda m: m.update(scope="runtime"),
            lambda m: m.update(extra=True),
            lambda m: m["files"].pop(),
            lambda m: m["files"].append(dict(m["files"][0])),
            lambda m: m["files"][0].update(path="unlisted"),
            lambda m: m["files"][0].update(bytes=True),
            lambda m: m["files"][0].update(bytes=-1),
            lambda m: m["files"][0].update(sha256="G"*64),
            lambda m: m["files"][0].update(extra=True),
        )):
            with self.subTest(case=i):
                m=self.manifest();alter(m)
                self.reject(self.variant("manifest-"+str(i),self.replace(MANIFEST,json.dumps(m).encode())), "Manifest")
        self.reject(self.variant("manifest-invalid", self.replace(MANIFEST,b"not JSON")), "Manifest")
        self.reject(self.variant("manifest-repeated-field", self.replace(MANIFEST,b'{"format":"a","format":"b","scope":"offline-human-preview-only","files":[]}')), "Manifest")

    def test_unsupported_or_oversized_records_rejected_without_unbounded_read(self):
        self.reject(self.variant("compressed", self.entries, compression=ZIP_DEFLATED), "Unsupported archive member format")
        self.reject(self.variant("oversize-member", self.replace(FILES[0], b"x"*1_048_577)), "Archive member exceeds size limit")
        self.reject(self.variant("oversize-manifest", self.replace(MANIFEST, b"x"*65_537)), "Archive member exceeds size limit")
        q=self.base/"large.zip"
        with q.open("wb") as f:
            f.truncate(13*1_048_576)
        self.reject(q, "Archive exceeds size limit")

    def test_invalid_or_truncated_zip_and_non_file_never_claim_success(self):
        for i, b in enumerate((b"not a ZIP", self.raw[:len(self.raw)//2], self.raw[:-10])):
            path=self.base/("bad-"+str(i)+".zip");path.write_bytes(b)
            self.reject(path, "Invalid ZIP")
        self.reject(self.base/"absent.zip", "Unable to read local ZIP")
        dirzip=self.base/"folder.zip";dirzip.mkdir()
        self.reject(dirzip, "Unable to read local ZIP")

    def test_actual_crc_corruption_fails_and_unmodified_source_zip_remains_exact(self):
        # Mutate one byte in an exact stored synthetic-preview member (no extraction).
        candidate=bytearray(self.raw)
        with ZipFile(self.z) as archive:
            info=archive.getinfo(FILES[0])
            offset=info.header_offset+30+len(info.filename.encode("utf-8"))+len(info.extra)
        candidate[offset] ^= 1
        path=self.base/"crc.zip";path.write_bytes(candidate)
        self.reject(path, "Invalid ZIP")
        self.assertEqual(self.z.read_bytes(), self.raw)

if __name__ == "__main__":
    unittest.main()
