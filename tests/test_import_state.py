import base64
import hashlib
import importlib.util
import json
import tempfile
from pathlib import Path
from unittest import TestCase

from studio.store import FileStore

SPEC = importlib.util.spec_from_file_location(
    "import_state", Path(__file__).resolve().parent.parent / "scripts" / "import_state.py")
import_state = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(import_state)

TOKEN = "a" * 32
BIG = (b"0123456789abcdef" * 131072) + b"tail"  # a bit over 2 MiB: needs two parts


class ImportStateTests(TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.src = self.tmp / "src"
        self.target = self.tmp / "state"
        (self.src / ".git").mkdir(parents=True)
        (self.src / ".git" / "HEAD").write_text("ref")
        state = {"version": 1, "updated_at": "x", "schedules": [], "operations": [],
                 "posted": {"image": [], "video": [], "question": [], "news": []},
                 "drafts": [{"id": "d1", "has_preview": True, "preview": None}]}
        self.write("state.json", json.dumps(state).encode())
        self.write("previews/d1.jpg", b"jpegdata")
        self.write("telegram.json", b'{"offset": 5}')
        manifest = {"type": "video/mp4", "size": len(BIG), "parts": 2,
                    "sha256": hashlib.sha256(BIG).hexdigest(), "expires_at": 1}
        for base in ("uploads/u1", f"media/{TOKEN}"):
            self.write(f"{base}/manifest.json", json.dumps(manifest).encode())
            self.write(f"{base}/part-00.bin", BIG[:2 * 1024 * 1024])
            self.write(f"{base}/part-01.bin", BIG[2 * 1024 * 1024:])
        self.lines = []

    def write(self, rel, data):
        path = self.src / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def run_import(self, **kw):
        return import_state.run(str(self.src), str(self.target), out=self.lines.append, **kw)

    def test_copies_everything_and_filestore_reads_it(self):
        self.assertEqual(self.run_import(), 0)
        for rel in import_state.source_files(self.src):
            self.assertEqual((self.target / rel).read_bytes(), (self.src / rel).read_bytes())
        self.assertFalse((self.target / ".git").exists())
        store = FileStore(self.target)
        self.assertEqual(store.read()[0]["drafts"][0]["id"], "d1")
        data = b"".join(store.read_file(f"uploads/u1/part-{i:02d}.bin", 2 * 1024 * 1024) for i in range(2))
        self.assertEqual(data, BIG)
        self.assertIn("Check passed", self.lines[-1])

    def test_dry_run_changes_nothing(self):
        self.assertEqual(self.run_import(dry_run=True), 0)
        self.assertFalse(self.target.exists())
        self.assertIn("Dry run", "\n".join(self.lines))

    def test_refuses_without_force_then_backs_up(self):
        self.target.mkdir()
        (self.target / "state.json").write_text('{"old": true}')
        self.assertEqual(self.run_import(), 1)
        self.assertEqual((self.target / "state.json").read_text(), '{"old": true}')
        self.assertEqual(self.run_import(force=True), 0)
        backups = list(self.tmp.glob("state.backup-*"))
        self.assertEqual(len(backups), 1)
        self.assertEqual((backups[0] / "state.json").read_text(), '{"old": true}')
        self.assertEqual(FileStore(self.target).read()[0]["version"], 1)

    def test_check_reports_missing_preview(self):
        (self.src / "previews" / "d1.jpg").unlink()
        self.assertEqual(self.run_import(), 2)
        self.assertIn("preview file is missing", "\n".join(self.lines))

    def test_source_without_state_json(self):
        (self.src / "state.json").unlink()
        self.assertEqual(self.run_import(), 1)
        self.assertFalse(self.target.exists())
