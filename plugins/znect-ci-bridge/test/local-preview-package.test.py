from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_STORED
from html.parser import HTMLParser
import hashlib
import json
import posixpath
import shutil
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = "scripts/stage-local-preview.py"
ALLOWED = sorted([
    "AUTHORS.md", "COPYRIGHT.md", "LICENSE.md", "THIRD_PARTY_NOTICES.md",
    "documentation/SETUP_WIZARD.html", "documentation/SETUP_WIZARD.md",
    "preview/index.html", "preview/LOCAL_WORKSPACE.md",
    "preview/browser-compatibility/index.html", "preview/browser-compatibility/README.md",
    "preview/resource-observation/index.html", "preview/resource-observation/README.md",
])
MANIFEST = "MANIFEST.json"

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.targets = []
        self.resources = []
    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if tag == "a" and name == "href":
                self.targets.append(value)
            elif name in ("src", "href") and value:
                self.resources.append(value)

def run(root, *args):
    return subprocess.run([sys.executable, str(root / SCRIPT), *map(str, args)],
                          capture_output=True, text=True, check=False)

class LocalPreviewPackage(unittest.TestCase):
    def stage(self, root, output):
        self.assertTrue((root / SCRIPT).is_file(), "offline packaging utility absent")
        proc = run(root, output)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertTrue(output.is_file(), "local ZIP was not created")
        return output

    def copied_root(self, parent):
        root = parent / "source"
        for rel in [SCRIPT, *ALLOWED]:
            p = root / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            self.assertTrue((ROOT / rel).is_file(), "expected source absent: " + rel)
            shutil.copyfile(ROOT / rel, p)
        return root

    def test_exact_real_package_manifest_and_static_notices(self):
        with TemporaryDirectory() as d:
            z = self.stage(ROOT, Path(d) / "first.zip")
            with ZipFile(z) as f:
                self.assertIsNone(f.testzip())
                self.assertEqual(set(f.namelist()), set(ALLOWED + [MANIFEST]))
                self.assertEqual(len(f.namelist()), len(ALLOWED) + 1)
                manifest = json.loads(f.read(MANIFEST))
                self.assertEqual(manifest["format"], "znect-ci-bridge-local-preview-v1")
                self.assertEqual(manifest["scope"], "offline-human-preview-only")
                self.assertEqual([r["path"] for r in manifest["files"]], ALLOWED)
                for r in manifest["files"]:
                    b = f.read(r["path"])
                    self.assertEqual(b, (ROOT / r["path"]).read_bytes())
                    self.assertEqual(r["bytes"], len(b))
                    self.assertEqual(r["sha256"], hashlib.sha256(b).hexdigest())
                self.assertTrue(all(info.compress_type == ZIP_STORED and info.date_time == (1980, 1, 1, 0, 0, 0)
                                    for info in f.infolist()))

    def test_reproducible_built_archives_byte_identical(self):
        with TemporaryDirectory() as d:
            first = self.stage(ROOT, Path(d) / "first.zip")
            second = self.stage(ROOT, Path(d) / "second.zip")
            self.assertEqual(first.read_bytes(), second.read_bytes())

    def test_unpack_human_launcher_links_and_no_external_resources(self):
        with TemporaryDirectory() as d:
            p = Path(d)
            z = self.stage(ROOT, p / "preview.zip")
            dst = p / "unpacked"
            with ZipFile(z) as f:
                f.extractall(dst)
            launcher = dst / "preview/index.html"
            links = Links()
            links.feed(launcher.read_text())
            self.assertEqual(set(links.targets), {
                "browser-compatibility/index.html", "resource-observation/index.html",
                "../documentation/SETUP_WIZARD.html", "LOCAL_WORKSPACE.md",
                "../LICENSE.md", "../THIRD_PARTY_NOTICES.md", "../COPYRIGHT.md", "../AUTHORS.md"})
            self.assertEqual(links.resources, [])
            all_files = {p.relative_to(dst).as_posix() for p in dst.rglob("*") if p.is_file()}
            self.assertEqual(all_files, set(ALLOWED + [MANIFEST]))
            for link in links.targets:
                rel = posixpath.normpath(posixpath.join("preview", link))
                self.assertIn(rel, all_files)
                self.assertTrue((launcher.parent / link).resolve().is_file())
            for rel in [p for p in ALLOWED if p.endswith(".html")]:
                parsed = Links()
                parsed.feed((dst / rel).read_text())
                self.assertEqual(parsed.resources, [], rel)
                for target in parsed.targets:
                    self.assertIn(posixpath.normpath(posixpath.join(str(PurePosixPath(rel).parent), target)), all_files)
            text = launcher.read_text()
            self.assertIn("не рабочая система CI", text)
            self.assertIn("Not a CI runtime", text)
            self.assertNotIn("<script", text.lower())
            self.assertNotIn("<form", text.lower())

    def test_excludes_unlisted_synthetic_runtime_logs_and_files(self):
        with TemporaryDirectory() as d:
            p = Path(d)
            root = self.copied_root(p)
            for rel in ["preview/extra-private-report.json", "src/runtime.ts", "secret-fixture.txt",
                        "documentation/EXPANSION_3_0_PLAN.md", "scripts/other.sh", "test/fixture.txt"]:
                target = root / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text("synthetic-unlisted-marker")
            z = self.stage(root, p / "preview.zip")
            with ZipFile(z) as f:
                self.assertEqual(set(f.namelist()), set(ALLOWED + [MANIFEST]))
                self.assertNotIn(b"synthetic-unlisted-marker", b"".join(f.read(n) for n in f.namelist()))

    def test_existing_output_refused_and_untouched(self):
        with TemporaryDirectory() as d:
            p = Path(d) / "existing.zip"
            p.write_bytes(b"keep")
            self.assertTrue((ROOT / SCRIPT).is_file(), "offline packaging utility absent")
            r = run(ROOT, p)
            self.assertNotEqual(r.returncode, 0)
            self.assertEqual(p.read_bytes(), b"keep")

    def test_missing_whitelist_asset_never_creates_archive(self):
        with TemporaryDirectory() as d:
            p = Path(d)
            root = self.copied_root(p)
            (root / "preview/resource-observation/index.html").unlink()
            target = p / "preview.zip"
            self.assertNotEqual(run(root, target).returncode, 0)
            self.assertFalse(target.exists())

    def test_symlinked_and_oversized_static_input_refused(self):
        with TemporaryDirectory() as d:
            p = Path(d)
            root = self.copied_root(p)
            asset = root / "preview/browser-compatibility/README.md"
            other = p / "unlisted-synthetic.txt"
            other.write_bytes(b"unlisted local fixture")
            asset.unlink()
            asset.symlink_to(other)
            target = p / "preview.zip"
            self.assertNotEqual(run(root, target).returncode, 0)
            self.assertFalse(target.exists())
            asset.unlink()
            asset.write_bytes(b"x" * 1_048_577)
            self.assertNotEqual(run(root, target).returncode, 0)
            self.assertFalse(target.exists())

    def test_relative_or_non_zip_target_refused(self):
        with TemporaryDirectory() as d:
            p = Path(d)
            self.assertTrue((ROOT / SCRIPT).is_file(), "offline packaging utility absent")
            # Use a relative path that resolves within the isolated temporary cwd via absolute checkout-neutral subprocess.
            r = subprocess.run([sys.executable, str(ROOT / SCRIPT), "relative.zip"], cwd=p, capture_output=True)
            self.assertNotEqual(r.returncode, 0)
            self.assertFalse((p / "relative.zip").exists())
            dest = p / "not-zip.txt"
            self.assertNotEqual(run(ROOT, dest).returncode, 0)
            self.assertFalse(dest.exists())

if __name__ == "__main__":
    unittest.main()
