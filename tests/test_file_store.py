import base64
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from studio import runner
from studio.settings import capture_settings
from studio.store import MEDIA_CHUNK, FileStore, GitHubStore, PREVIEW_PREFIX

ROOT = Path(__file__).resolve().parent.parent
WORKER = """
import sys
from studio.store import FileStore
store = FileStore(sys.argv[1])
def bump(state):
    state.setdefault("operations", []).append(sys.argv[2])
for _ in range(int(sys.argv[3])):
    store.change(bump)
"""


class FileStoreTests(TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.store = FileStore(Path(self.tmp.name) / "state")
        self.store.initialize()

    def test_initialize_and_read(self):
        state, sha = self.store.read()
        self.assertEqual(state["drafts"], [])
        self.assertTrue(sha)
        self.store.initialize()  # Second call keeps the existing state.
        self.assertEqual(self.store.read()[0]["version"], 1)

    def test_initial_history(self):
        other = FileStore(Path(self.tmp.name) / "other")
        with patch.dict(os.environ, {"INITIAL_POSTED_HISTORY": '{"image": ["a"]}'}):
            other.initialize()
        self.assertEqual(other.read()[0]["posted"], {"image": ["a"]})

    def test_change_persists_and_returns_result(self):
        def mutate(state):
            state["drafts"].append({"id": "d1"})
            return "ok"
        self.assertEqual(self.store.change(mutate), "ok")
        again = FileStore(self.store.root)
        self.assertEqual(again.read()[0]["drafts"], [{"id": "d1"}])

    def test_failed_change_keeps_state(self):
        def mutate(state):
            state["drafts"].append({"id": "x"})
            raise RuntimeError("boom")
        with self.assertRaises(RuntimeError):
            self.store.change(mutate)
        self.assertEqual(self.store.read()[0]["drafts"], [])

    def test_files_list_and_delete(self):
        self.store._save({"uploads/a/part-00.bin": b"abc", "uploads/a/part-01.bin": b"d"}, [], "m")
        self.assertEqual(self.store.read_file("uploads/a/part-00.bin", 10), b"abc")
        self.assertEqual(self.store._list("uploads/a"), ["part-00.bin", "part-01.bin"])
        with self.assertRaises(ValueError):
            self.store.read_file("uploads/a/part-00.bin", 2)
        with self.assertRaises(ValueError):
            self.store.read_file("uploads/missing", 10)
        self.assertIsNone(self.store._list("uploads/missing"))
        self.store._save({}, ["uploads/a/part-00.bin", "uploads/a/part-01.bin"], "m")
        self.assertIsNone(self.store._list("uploads/a"))
        self.assertIsNone(self.store._list("uploads"))

    def test_rejects_paths_outside_root(self):
        for bad in ("../x", "/etc/passwd", "a//b", ""):
            with self.assertRaises(ValueError):
                self.store.read_file(bad, 10)

    def test_previews_split_out(self):
        image = base64.b64encode(b"jpeg").decode()
        def mutate(state):
            state["drafts"].append({"id": "d1", "preview": PREVIEW_PREFIX + image})
        self.store.change(mutate)
        draft = self.store.read()[0]["drafts"][0]
        self.assertIsNone(draft["preview"])
        self.assertTrue(draft["has_preview"])
        self.assertEqual(self.store.read_file("previews/d1.jpg", 100), b"jpeg")

    def test_media_links(self):
        data = b"x" * (MEDIA_CHUNK + 5)
        token = self.store.stage_media(data, "video/mp4")
        manifest = json.loads(self.store.read_file(f"media/{token}/manifest.json", 8192))
        self.assertEqual(manifest["parts"], 2)
        self.assertEqual(self.store.cleanup_media(), 0)
        self.assertTrue(self.store.remove_media(token))
        self.assertFalse(self.store.remove_media(token))
        expired = self.store.stage_media(b"y", "image/jpeg")
        manifest = json.loads(self.store.read_file(f"media/{expired}/manifest.json", 8192))
        manifest["expires_at"] = 1
        self.store._save({f"media/{expired}/manifest.json": json.dumps(manifest).encode()}, [], "m")
        self.assertEqual(self.store.cleanup_media(), 1)
        self.assertIsNone(self.store._list("media"))

    def test_concurrent_processes_lose_no_updates(self):
        procs = [subprocess.Popen([sys.executable, "-c", WORKER, str(self.store.root), f"p{i}", "25"],
                                  cwd=ROOT, env={**os.environ, "PYTHONPATH": str(ROOT)})
                 for i in range(4)]
        for proc in procs:
            self.assertEqual(proc.wait(timeout=120), 0)
        ops = self.store.read()[0]["operations"]
        self.assertEqual(len(ops), 100)
        for i in range(4):
            self.assertEqual(ops.count(f"p{i}"), 25)

    def test_threads_share_lock(self):
        import threading
        def work():
            for _ in range(20):
                self.store.change(lambda s: s["operations"].append("t"))
        threads = [threading.Thread(target=work) for _ in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(len(self.store.read()[0]["operations"]), 80)


class RunnerStoreTests(TestCase):
    def test_runner_picks_file_store(self):
        with patch.dict(os.environ, {"STUDIO_STATE_DIR": "/tmp/some-dir"}):
            store = runner.make_store()
        self.assertIsInstance(store, FileStore)
        self.assertEqual(store.root, Path("/tmp/some-dir"))

    def test_runner_defaults_to_github(self):
        env = {"GITHUB_REPOSITORY": "a/b", "GITHUB_TOKEN": "t"}
        with patch.dict(os.environ, env):
            os.environ.pop("STUDIO_STATE_DIR", None)
            self.assertIsInstance(runner.make_store(), GitHubStore)


class SettingsRunNumberTests(TestCase):
    def test_missing_run_number_still_updates(self):
        state = {"connection_settings": {"values": {}, "run_number": 57}}
        capture_settings(state, {"FB_PAGE_ID": "123"})
        self.assertEqual(state["connection_settings"]["values"]["FB_PAGE_ID"], "123")
        self.assertEqual(state["connection_settings"]["run_number"], 0)

    def test_older_github_run_still_blocked(self):
        state = {"connection_settings": {"values": {"FB_PAGE_ID": "new"}, "run_number": 57}}
        capture_settings(state, {"FB_PAGE_ID": "old", "GITHUB_RUN_NUMBER": "3"})
        self.assertEqual(state["connection_settings"]["values"]["FB_PAGE_ID"], "new")
