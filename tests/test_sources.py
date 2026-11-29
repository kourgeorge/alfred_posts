"""Named Google Drive sources (studio/sources.py). JavaScript twin: tests/server/sources.test.js."""
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import drive
from studio.media import MediaService, digest
from studio.scheduler import validate_schedule
from studio.service import Studio
from studio.sources import folder_for, parse_drive_folder, seed_sources, source_list
from studio.store import MemoryStore

ID = "1AbC-dEf_GhIjKlMnOpQrStUvWxYz0123"
OTHER = "9ZyXwVuTsRqPoNmLkJiHgFeDcBa98765"
BASE = {"name": "Morning", "type": "image", "time": "09:00", "timezone": "UTC", "mode": "draft", "days": [0]}


class FakeMedia:
    def __init__(self):
        self.folders = []

    def prepare(self, kind, used, prompt=None, folder_id=None):
        self.folders.append(folder_id)
        return {"text": "Caption", "source": {"key": f"{kind}-{len(self.folders)}", "name": "A source",
                                              "sha256": digest(b"x")}, "preview": None}


class SourcesTest(unittest.TestCase):
    def setUp(self):
        self.store = MemoryStore()
        self.media = FakeMedia()
        self.app = Studio(self.store, lambda: self.media)

    def refused(self, command, pattern):
        with self.assertRaisesRegex(RuntimeError, pattern):
            self.app.command(command)

    def test_links_and_bare_ids_are_accepted_other_urls_refused(self):
        for link in (f"https://drive.google.com/drive/folders/{ID}?usp=sharing", f"https://drive.google.com/drive/folders/{ID}",
                     f"https://drive.google.com/drive/u/0/folders/{ID}?usp=drive_link",
                     f"  https://drive.google.com/drive/folders/{ID}/  ", ID):
            self.assertEqual(parse_drive_folder(link), ID, link)
        for link in ("https://example.com/drive/folders/" + ID, f"http://drive.google.com/drive/folders/{ID}",
                     f"https://drive.google.com/file/d/{ID}/view", f"https://docs.google.com/forms/d/{ID}/edit",
                     "short", "", f"{ID} extra", 42, None):
            with self.assertRaisesRegex(ValueError, "Google Drive folder link"):
                parse_drive_folder(link)

    def test_old_settings_and_env_vars_seed_sources(self):
        self.assertEqual(seed_sources({"DRIVE_FOLDER_ID": ID, "DRIVE_FOLDER_ID_QUESTIONS": OTHER}), [
            {"id": "drive-image", "name": "Photos", "kind": "image", "folder_id": ID,
             "link": f"https://drive.google.com/drive/folders/{ID}"},
            {"id": "drive-question", "name": "Questions", "kind": "question", "folder_id": OTHER,
             "link": f"https://drive.google.com/drive/folders/{OTHER}"}])
        self.assertEqual(seed_sources({}), [])
        state = {"schedules": [], "connection_settings": {"values": {"DRIVE_FOLDER_ID_VIDEO": OTHER}}}
        self.assertEqual([s["id"] for s in source_list(state)], ["drive-video"])
        self.assertEqual(folder_for(state, "video"), OTHER)
        self.assertIsNone(folder_for({"schedules": []}, "image"))  # Nothing seeded: config's own setting.
        state["sources"] = []
        with self.assertRaisesRegex(ValueError, "Choose a source"):
            folder_for(state, "video")

    def test_first_change_saves_migrated_list(self):
        self.store.state["connection_settings"] = {"values": {"DRIVE_FOLDER_ID": ID, "DRIVE_FOLDER_ID_VIDEO": OTHER}}
        self.app.command({"id": "source-add-1", "action": "save_source", "source": {
            "name": " Lesson photos ", "kind": "image", "link": f"https://drive.google.com/drive/folders/{OTHER}?usp=sharing"}})
        self.assertEqual([(s["id"], s["name"], s["kind"], s["folder_id"]) for s in self.store.state["sources"]], [
            ("drive-image", "Photos", "image", ID), ("drive-video", "Videos", "video", OTHER),
            ("source-add-1", "Lesson photos", "image", OTHER)])
        self.app.command({"id": "source-edit-1", "action": "save_source", "source_id": "drive-image",
                          "source": {"name": "Old photos", "kind": "image", "link": ID}})
        self.assertEqual(self.store.state["sources"][0]["name"], "Old photos")
        self.refused({"id": "source-bad-1", "action": "save_source",
                      "source": {"name": "X", "kind": "image", "link": "https://example.com/x"}}, "Google Drive folder link")
        self.refused({"id": "source-bad-2", "action": "save_source", "source": {"name": "", "kind": "image", "link": ID}},
                     "name of 1–100")
        self.refused({"id": "source-bad-3", "action": "save_source", "source": {"name": "X", "kind": "news", "link": ID}},
                     "photos, videos, or question")

    def test_schedule_source_picks_folder_and_old_schedule_falls_back(self):
        self.store.state["sources"] = [
            {"id": "first", "name": "First", "kind": "image", "folder_id": ID, "link": ""},
            {"id": "second", "name": "Second", "kind": "image", "folder_id": OTHER, "link": ""}]
        self.app.command({"id": "sched-src-1", "action": "save_schedule", "schedule": {**BASE, "source_id": "second"}})
        old = {k: v for k, v in self.store.state["schedules"][0].items() if k != "source_id"}
        self.store.state["schedules"].append({**old, "id": "old-schedule", "name": "Old"})
        self.assertEqual(self.store.state["schedules"][0]["source_id"], "second")
        self.app.command({"id": "gen-src-1", "action": "generate", "type": "image", "schedule_id": "sched-src-1"})
        self.app.command({"id": "gen-src-2", "action": "generate", "type": "image", "schedule_id": "old-schedule"})
        self.app.command({"id": "gen-src-3", "action": "generate", "type": "image", "source_id": "second"})
        self.assertEqual(self.media.folders, [OTHER, ID, OTHER])
        self.app.command({"id": "sched-src-2", "action": "save_schedule", "schedule_id": "sched-src-1", "schedule": BASE})
        self.assertEqual(self.store.state["schedules"][0]["source_id"], "second")
        self.refused({"id": "sched-src-3", "action": "save_schedule",
                      "schedule": {**BASE, "type": "video", "source_id": "second"}}, "Choose a source")
        with self.assertRaisesRegex(ValueError, "Choose a source"):
            validate_schedule({**BASE, "source_id": "bad id!"})
        self.assertIsNone(validate_schedule({**BASE, "source_id": ""})["source_id"])
        self.assertNotIn("source_id", validate_schedule(BASE))

    def test_deleting_source_in_use_is_refused(self):
        self.store.state["sources"] = [
            {"id": "first", "name": "First", "kind": "image", "folder_id": ID, "link": ""},
            {"id": "second", "name": "Second", "kind": "image", "folder_id": OTHER, "link": ""}]
        self.store.state["schedules"] = [{"id": "s1", **BASE, "name": "Picks second", "source_id": "second", "enabled": True},
                                         {"id": "s2", **BASE, "name": "Old one", "enabled": True}]
        self.refused({"id": "del-src-1", "action": "delete_source", "source_id": "second"}, r"used by: Picks second\.")
        self.refused({"id": "del-src-2", "action": "delete_source", "source_id": "first"}, r"used by: Old one\.")
        self.store.state["schedules"] = []
        self.app.command({"id": "del-src-3", "action": "delete_source", "source_id": "second"})
        self.assertEqual([s["id"] for s in self.store.state["sources"]], ["first"])
        self.store.state["schedules"] = [{"id": "s3", **BASE, "name": "Photos run", "enabled": True}]
        self.refused({"id": "kind-src-1", "action": "save_source", "source_id": "first",
                      "source": {"name": "First", "kind": "video", "link": ID}}, r"used by: Photos run\.")

    def test_drive_pickers_use_chosen_folder_else_old_setting(self):
        config = SimpleNamespace(drive_folder_id_image="old-image", drive_folder_id_video="old-video",
                                 drive_folder_id_questions="old-questions")
        listed = []

        def fake_list(cfg, folder, mime, extra_fields=""):
            listed.append(folder)
            return [{"id": "f1", "name": "File", "size": "10"}]
        with patch("drive.list_drive_files", side_effect=fake_list):
            drive.pick_image(config, folder_id=OTHER)
            drive.pick_image(config)
            drive.pick_video(config, folder_id=ID)
            drive.pick_video(config)
        self.assertEqual(listed, [OTHER, "old-image", ID, "old-video"])
        with patch("studio.media.drive.pick_question", side_effect=RuntimeError("stop")) as pick:
            with self.assertRaises(RuntimeError):
                MediaService(config).prepare("question", [], folder_id=ID)
        self.assertEqual(pick.call_args.kwargs["folder_id"], ID)


if __name__ == "__main__":
    unittest.main()
