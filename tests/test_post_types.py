"""Post types (studio/post_types.py). JavaScript twin: tests/server/post_types.test.js."""
import unittest

from content import DEFAULT_PROMPTS
from studio.media import digest
from studio.post_types import (post_type_list, post_type_prompt, schedules_using_post_type, seed_post_types,
                               validate_post_type)
from studio.service import Studio
from studio.store import MemoryStore

ID = "1AbC-dEf_GhIjKlMnOpQrStUvWxYz0123"
OTHER = "9ZyXwVuTsRqPoNmLkJiHgFeDcBa98765"


def link(folder):
    return f"https://drive.google.com/drive/folders/{folder}"


class FakeMedia:
    def __init__(self):
        self.count = 0
        self.last_prompt = None

    def prepare(self, kind, used, prompt=None, **_):
        self.count += 1
        self.last_prompt = prompt
        return {"text": "Caption", "source": {"key": f"{kind}-{self.count}", "name": "A source",
                                              "sha256": digest(b"x")}, "preview": None}


class PostTypesTest(unittest.TestCase):
    def setUp(self):
        self.store = MemoryStore()
        self.media = FakeMedia()
        self.app = Studio(self.store, lambda: self.media)

    def refused(self, command, pattern):
        with self.assertRaisesRegex(RuntimeError, pattern):
            self.app.command(command)

    def test_validation(self):
        self.assertEqual(validate_post_type({"name": "  Arabic video ", "format": "video", "prompt": "  اكتب بالعربية  "}),
                         {"name": "Arabic video", "format": "video", "prompt": "اكتب بالعربية", "source_id": None, "targets": None})
        self.assertEqual(validate_post_type({"name": "News", "format": "news", "source_id": "drive-image",
                                             "targets": ["instagram", "facebook"]}),
                         {"name": "News", "format": "news", "prompt": None, "source_id": None, "targets": ["facebook", "instagram"]})
        for value, pattern in (
                ({"name": "", "format": "image"}, "name of 1–100"), ({"name": "x" * 101, "format": "image"}, "name of 1–100"),
                ({"name": "X", "format": "story"}, "Choose a format"), ({"name": "X"}, "Choose a format"),
                ({"name": "X", "format": "image", "prompt": "  "}, "1–8,000"),
                ({"name": "X", "format": "image", "prompt": "x" * 8001}, "1–8,000"),
                ({"name": "X", "format": "image", "prompt": 5}, "1–8,000"),
                ({"name": "X", "format": "image", "source_id": "a b"}, "same format"),
                ({"name": "X", "format": "image", "targets": []}, "Facebook, Instagram"),
                ({"name": "X", "format": "image", "targets": ["x"]}, "Facebook, Instagram")):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, pattern):
                validate_post_type(value)

    def test_migration_from_saved_prompts_and_sources(self):
        state = {"schedules": [], "prompts": {"image": "My photo voice", "news": "My news voice", "news_selection": "Pick local"},
                 "prompt_revisions": {"image": 3},
                 "connection_settings": {"values": {"DRIVE_FOLDER_ID": ID, "DRIVE_FOLDER_ID_QUESTIONS": OTHER}}}
        self.assertEqual(seed_post_types(state), [
            {"id": "type-image", "name": "Photo", "format": "image", "prompt": "My photo voice", "source_id": "drive-image",
             "targets": None, "revision": 3},
            {"id": "type-video", "name": "Video", "format": "video", "prompt": DEFAULT_PROMPTS["video"], "source_id": None,
             "targets": None, "revision": 0},
            {"id": "type-question", "name": "Question", "format": "question", "prompt": DEFAULT_PROMPTS["question"],
             "source_id": "drive-question", "targets": None, "revision": 0},
            {"id": "type-news", "name": "News", "format": "news", "prompt": "My news voice", "source_id": None,
             "targets": None, "revision": 0}])
        self.assertNotIn("post_types", state)
        state["sources"] = [{"id": "v2", "kind": "video", "name": "B", "folder_id": OTHER, "link": link(OTHER)},
                            {"id": "v1", "kind": "video", "name": "A", "folder_id": ID, "link": link(ID)}]
        self.assertEqual([t["source_id"] for t in post_type_list(state)], [None, "v2", None, None])
        self.assertEqual(post_type_prompt(state, "image"), "My photo voice")
        self.assertEqual(post_type_prompt({}, "question"), DEFAULT_PROMPTS["question"])

    def test_new_type_gets_copied_prompt_and_first_source(self):
        self.store.state["prompts"] = {"image": "My photo voice"}
        self.store.state["connection_settings"] = {"values": {"DRIVE_FOLDER_ID": ID}}
        new_id = self.app.command({"id": "pt-add-1", "action": "save_post_type",
                                   "post_type": {"name": "Simulator posts", "format": "image"}})
        self.assertEqual(new_id, "pt-add-1")
        types = self.store.state["post_types"]
        self.assertEqual([(t["id"], t["name"], t["format"]) for t in types], [
            ("type-image", "Photo", "image"), ("type-video", "Video", "video"), ("type-question", "Question", "question"),
            ("type-news", "News", "news"), ("pt-add-1", "Simulator posts", "image")])
        self.assertEqual(types[0]["prompt"], "My photo voice")
        self.assertEqual(types[4], {"id": "pt-add-1", "name": "Simulator posts", "format": "image",
                                    "prompt": DEFAULT_PROMPTS["image"], "source_id": "drive-image", "targets": None, "revision": 0})
        self.refused({"id": "pt-dup-1", "action": "save_post_type", "post_type": {"name": " simulator POSTS ", "format": "video"}},
                     "already has this name")
        self.refused({"id": "pt-src-1", "action": "save_post_type",
                      "post_type": {"name": "X", "format": "video", "source_id": "drive-image"}}, "same format")
        self.refused({"id": "pt-fmt-1", "action": "save_post_type", "post_type_id": "pt-add-1", "revision": 0,
                      "post_type": {"name": "Sim", "format": "video"}}, "keeps its format")
        self.refused({"id": "pt-gone-1", "action": "save_post_type", "post_type_id": "nope", "revision": 0,
                      "post_type": {"name": "Sim", "format": "image"}}, "no longer exists")
        self.app.command({"id": "pt-edit-1", "action": "save_post_type", "post_type_id": "pt-add-1", "revision": 0,
                          "post_type": {"name": "Simulator", "format": "image", "prompt": "Simulator voice",
                                        "source_id": "drive-image"}})
        self.refused({"id": "pt-edit-2", "action": "save_post_type", "post_type_id": "pt-add-1", "revision": 0,
                      "post_type": {"name": "Stale", "format": "image", "prompt": "Stale"}}, "another session")
        self.assertEqual(self.store.state["post_types"][4], {"id": "pt-add-1", "name": "Simulator", "format": "image",
                                                             "prompt": "Simulator voice", "source_id": "drive-image",
                                                             "targets": None, "revision": 1})

    def test_caption_prompt_lookup_by_post_type(self):
        self.store.state["prompts"] = {"image": "Old photo voice"}
        self.store.state["post_types"] = [
            {"id": "sim", "name": "Simulator posts", "format": "image", "prompt": "Simulator voice", "source_id": None,
             "targets": None, "revision": 0},
            {"id": "type-image", "name": "Photo", "format": "image", "prompt": "Photo voice", "source_id": None,
             "targets": None, "revision": 0}]
        self.assertEqual(post_type_prompt(self.store.state, "image", "type-image"), "Photo voice")
        self.assertEqual(post_type_prompt(self.store.state, "image", "missing"), "Simulator voice")
        self.assertEqual(post_type_prompt(self.store.state, "video"), DEFAULT_PROMPTS["video"])
        self.app.command({"id": "gen-pt-1", "action": "generate", "type": "image"})
        self.assertEqual(self.media.last_prompt, "Simulator voice")
        self.app.command({"id": "gen-pt-2", "action": "generate", "type": "image", "caption_style": "funny"})
        self.assertRegex(self.media.last_prompt, r"(?s)^Simulator voice\n\n.*Funny")
        self.app.command({"id": "old-save-1", "action": "save_prompt", "type": "image", "prompt": "Saved the old way",
                          "revision": 0})
        self.assertEqual(self.store.state["post_types"][0]["prompt"], "Saved the old way")
        self.assertEqual(self.store.state["post_types"][0]["revision"], 1)

    def test_delete_in_use_is_refused(self):
        self.store.state["schedules"] = [{"id": "s1", "name": "Morning photos", "type": "image", "mode": "draft", "days": [0],
                                          "time": "09:00", "timezone": "UTC", "enabled": True}]
        self.app.command({"id": "pt-add-2", "action": "save_post_type",
                          "post_type": {"name": "Simulator posts", "format": "image"}})
        self.assertEqual([s["name"] for s in schedules_using_post_type(self.store.state, "type-image")], ["Morning photos"])
        self.refused({"id": "pt-del-1", "action": "delete_post_type", "post_type_id": "type-image"}, r"used by: Morning photos\.")
        self.app.command({"id": "pt-del-2", "action": "delete_post_type", "post_type_id": "pt-add-2"})
        self.app.command({"id": "pt-del-3", "action": "delete_post_type", "post_type_id": "type-video"})
        self.assertEqual([t["id"] for t in self.store.state["post_types"]], ["type-image", "type-question", "type-news"])
        self.refused({"id": "pt-del-4", "action": "delete_post_type", "post_type_id": "type-video"}, "no longer exists")
        self.assertEqual(post_type_prompt(self.store.state, "video"), DEFAULT_PROMPTS["video"])


if __name__ == "__main__":
    unittest.main()
