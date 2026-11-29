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

    def prepare(self, kind, used, prompt=None, folder_id=None, **_):
        self.count += 1
        self.last_prompt = prompt
        self.last_folder = folder_id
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
                         {"name": "Arabic video", "format": "video", "prompt": "اكتب بالعربية", "source_id": None, "targets": None, "instagram_caption": None})
        self.assertEqual(validate_post_type({"name": "News", "format": "news", "source_id": "drive-image",
                                             "targets": ["instagram", "facebook"]}),
                         {"name": "News", "format": "news", "prompt": None, "source_id": None, "targets": ["facebook", "instagram"], "instagram_caption": None})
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
                                    "prompt": DEFAULT_PROMPTS["image"], "source_id": "drive-image", "targets": None, "instagram_caption": None, "revision": 0})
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
                                                             "targets": None, "instagram_caption": None, "revision": 1})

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


# Part 2: schedules and Create a post choose a post type.
SOURCES = [{"id": "lessons", "name": "Lesson photos", "kind": "image", "folder_id": ID, "link": link(ID)},
           {"id": "sim", "name": "Simulator photos", "kind": "image", "folder_id": OTHER, "link": link(OTHER)}]
SCHEDULE = {"name": "Simulator mornings", "type": "image", "mode": "draft", "days": [0], "time": "09:00", "timezone": "UTC"}


def types():
    return [{"id": "type-image", "name": "Photo", "format": "image", "prompt": "Photo voice", "source_id": "lessons",
             "targets": None, "revision": 0},
            {"id": "simulator", "name": "Simulator posts", "format": "image", "prompt": "Simulator voice", "source_id": "sim",
             "targets": None, "revision": 0},
            {"id": "type-news", "name": "News", "format": "news", "prompt": "News voice", "source_id": None,
             "targets": None, "revision": 0},
            {"id": "local-news", "name": "Local news", "format": "news", "prompt": "Local news voice", "source_id": None,
             "targets": None, "revision": 0}]


class PostTypesInUseTest(unittest.TestCase):
    setUp = PostTypesTest.setUp
    refused = PostTypesTest.refused

    def draft(self, draft_id):
        return next(d for d in self.store.state["drafts"] if d["id"] == draft_id)

    def test_schedule_with_post_type_uses_its_prompt_source_and_extra_instructions(self):
        self.store.state.update(sources=SOURCES, post_types=types())
        self.app.command({"id": "sch-pt-1", "action": "save_schedule",
                          "schedule": {**SCHEDULE, "post_type_id": "simulator", "source_id": None, "instructions": "Sign as Alfred."}})
        self.assertEqual(self.store.state["schedules"][0]["post_type_id"], "simulator")
        # Layers in order: post type prompt, schedule instructions, then the post's style.
        self.app.command({"id": "gen-sch-1", "action": "generate", "type": "image", "schedule_id": "sch-pt-1",
                          "caption_style": "funny"})
        self.assertRegex(self.media.last_prompt,
                         r"(?s)^Simulator voice\n\nInstructions for this scheduled post:\nSign as Alfred\.\n.*Caption style for this draft: Funny")
        self.assertEqual(self.media.last_folder, OTHER)
        self.assertEqual(self.draft("gen-sch-1")["post_type_id"], "simulator")
        # The schedule can still pick another source.
        self.app.command({"id": "sch-pt-2", "action": "save_schedule", "schedule_id": "sch-pt-1",
                          "schedule": {**SCHEDULE, "post_type_id": "simulator", "source_id": "lessons", "instructions": ""}})
        self.app.command({"id": "gen-sch-2", "action": "generate", "type": "image", "schedule_id": "sch-pt-1"})
        self.assertEqual(self.media.last_prompt, "Simulator voice")
        self.assertEqual(self.media.last_folder, ID)
        # The post type must exist and match the schedule's format.
        self.refused({"id": "sch-pt-3", "action": "save_schedule", "schedule": {**SCHEDULE, "post_type_id": "nope"}},
                     "Choose a post type")
        self.refused({"id": "sch-pt-4", "action": "save_schedule",
                      "schedule": {**SCHEDULE, "type": "video", "post_type_id": "simulator"}}, "Choose a post type")
        # A source the schedule reads through its post type cannot be deleted.
        self.app.command({"id": "sch-pt-5", "action": "save_schedule", "schedule_id": "sch-pt-1",
                          "schedule": {**SCHEDULE, "post_type_id": "simulator", "source_id": None}})
        self.refused({"id": "src-del-1", "action": "delete_source", "source_id": "sim"}, "used by: Simulator mornings")
        # A bot edit that changes the format (no post type sent) goes back to that format's first post type.
        self.app.command({"id": "sch-pt-6", "action": "save_schedule", "schedule_id": "sch-pt-1",
                          "schedule": {**SCHEDULE, "type": "video"}})
        self.assertNotIn("post_type_id", self.store.state["schedules"][0])

    def test_old_schedule_maps_to_built_in_post_type_unchanged(self):
        old = {"id": "old-1", **SCHEDULE, "enabled": True, "instructions": "Extra."}
        # Before any post type is saved: the saved format prompt and the first source, as before.
        self.store.state.update(sources=SOURCES, prompts={"image": "My photo voice"}, schedules=[dict(old)])
        self.app.command({"id": "gen-old-1", "action": "generate", "type": "image", "schedule_id": "old-1"})
        self.assertRegex(self.media.last_prompt, r"^My photo voice\n\nInstructions for this scheduled post:\nExtra\.")
        self.assertEqual(self.media.last_folder, ID)
        self.assertEqual(self.draft("gen-old-1")["post_type_id"], "type-image")
        # After post types are saved: the built-in Photo type, and the schedule keeps its own source.
        self.store.state.update(post_types=types(), schedules=[{**old, "source_id": "sim"}])
        self.app.command({"id": "gen-old-2", "action": "generate", "type": "image", "schedule_id": "old-1"})
        self.assertRegex(self.media.last_prompt, r"^Photo voice\n\n")
        self.assertEqual(self.media.last_folder, OTHER)
        self.assertEqual(self.draft("gen-old-2")["post_type_id"], "type-image")

    def test_create_a_post_with_a_custom_post_type(self):
        self.store.state.update(sources=SOURCES, post_types=types())
        self.app.command({"id": "gen-cp-1", "action": "generate", "type": "image", "post_type_id": "simulator"})
        self.assertEqual([self.media.last_prompt, self.media.last_folder, self.draft("gen-cp-1")["post_type_id"]],
                         ["Simulator voice", OTHER, "simulator"])
        self.app.command({"id": "gen-cp-2", "action": "generate", "type": "image", "post_type_id": "simulator",
                          "source_id": "lessons"})
        self.assertEqual([self.media.last_prompt, self.media.last_folder], ["Simulator voice", ID])
        self.app.command({"id": "gen-cp-3", "action": "generate", "type": "image"})
        self.assertEqual([self.media.last_prompt, self.media.last_folder, self.draft("gen-cp-3")["post_type_id"]],
                         ["Photo voice", ID, "type-image"])
        self.app.command({"id": "gen-cp-4", "action": "generate", "type": "news", "post_type_id": "local-news"})
        self.assertEqual(self.media.last_prompt, "Local news voice")
        self.assertEqual([self.draft("gen-cp-4")["type"], self.draft("gen-cp-4")["post_type_id"]], ["news", "local-news"])


if __name__ == "__main__":
    unittest.main()
