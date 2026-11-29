"""Publishing to Facebook and/or Instagram, with fake Meta calls and an in-memory store."""
import hashlib
import io
import json
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from PIL import Image

from config import WorkflowError
from studio.media import MediaService
from studio.scheduler import validate_schedule
from studio.service import Studio
from studio.store import MemoryStore
from studio.uploads import CHUNK_SIZE

UPLOAD_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
NEWS_URL = "https://www.ynet.co.il/transport/article/test"


class FakeInstagram:
    """Stands in for instagram.py; records calls and serves container statuses."""
    def __init__(self):
        self.calls = []
        self.statuses = {}
        self.fail_create = None
        self.fail_publish = None
        self.bytes_refused = False

    def create_photo_container(self, config, image_url, caption):
        self.calls.append(("photo", image_url, caption))
        if self.fail_create:
            raise self.fail_create
        self.statuses["c-photo"] = "FINISHED"
        return "c-photo"

    def create_reel_from_bytes(self, config, caption, data):
        self.calls.append(("reel_bytes", len(data)))
        if self.bytes_refused:
            raise WorkflowError('Instagram video upload failed (400): {"error":{"code":1}}')
        self.statuses["c-reel"] = "IN_PROGRESS"
        return "c-reel"

    def create_reel_container(self, config, caption, video_url=None):
        self.calls.append(("reel_link", video_url))
        self.statuses["c-reel"] = "IN_PROGRESS"
        return "c-reel"

    def container_status(self, config, container_id):
        self.calls.append(("status", container_id))
        return self.statuses[container_id]

    def publish_container(self, config, container_id):
        self.calls.append(("publish", container_id))
        if self.fail_publish:
            raise self.fail_publish
        return "ig-" + container_id

    def permalink(self, config, media_id):
        return f"https://www.instagram.com/p/{media_id}/"

    def prepare_jpeg(self, data):
        return b"\xff\xd8jpeg" + data[:10]


class InstagramPublishTest(TestCase):
    def setUp(self):
        image = io.BytesIO()
        Image.new("RGB", (32, 20), (85, 130, 105)).save(image, format="PNG")
        self.image = image.getvalue()
        self.store = MemoryStore()
        self.config = SimpleNamespace(fb_graph_version="v23.0", fb_page_access_token="token", fb_page_id="page",
                                      ig_user_id="ig-user")
        self.media = MediaService(self.config, uploads=self.store)
        self.media.sleep = lambda seconds: None
        self.app = Studio(self.store, lambda: self.media)
        self.ig = FakeInstagram()
        self.fb_calls = []
        self.fb_fail = False
        patches = [patch(f"studio.media.instagram.{name}", getattr(self.ig, name)) for name in
                   ("create_photo_container", "create_reel_from_bytes", "create_reel_container",
                    "container_status", "publish_container", "permalink", "prepare_jpeg")]
        for name in ("post_photo_to_page", "post_video_to_page", "post_link_to_page"):
            patches.append(patch(f"studio.media.facebook.{name}", self.fake_facebook(name)))
        patches.append(patch.dict("os.environ", {"STUDIO_GATEWAY_URL": "https://gateway.example"}))
        patches.append(patch.object(self.media, "video_status",
                                    lambda video_id: {"status": {"publishing_phase": {"publish_status": "pending"}}}))
        patches.append(patch("requests.get", side_effect=AssertionError("no network in tests")))
        for item in patches:
            item.start()
            self.addCleanup(item.stop)

    def fake_facebook(self, name):
        def post(config, data, message):
            self.fb_calls.append((name, message))
            if self.fb_fail:
                raise TimeoutError("No answer")
            return {"id": "fb-1", "post_id": "page_fb-1"} if name != "post_video_to_page" else {"id": "fb-video"}
        return post

    def add_draft(self, kind="image", targets=None, text="A caption"):
        if kind == "news":
            source = {"key": "news:1", "url": NEWS_URL, "sha256": hashlib.sha256(NEWS_URL.encode()).hexdigest()}
        else:
            data = self.image if kind == "image" else b"\x00\x00\x00\x20ftypisom" + b"\x00" * 80
            mime = "image/png" if kind == "image" else "video/mp4"
            manifest = {"id": UPLOAD_ID, "name": "lesson." + mime.split("/")[1], "type": kind, "mime": mime,
                        "size": len(data), "parts": 1, "sha256": hashlib.sha256(data).hexdigest()}
            self.store.files[f"uploads/{UPLOAD_ID}/manifest.json"] = json.dumps(manifest).encode()
            self.store.files[f"uploads/{UPLOAD_ID}/part-00.bin"] = data
            source = {"key": f"upload:{UPLOAD_ID}", "upload_id": UPLOAD_ID, "sha256": manifest["sha256"]}
        draft = {"id": f"draft-{kind}", "type": kind, "status": "draft", "revision": 1, "text": text,
                 "source": source, "preview": None}
        if targets is not None:
            draft["targets"] = targets
        self.store.state["drafts"].insert(0, draft)
        return draft

    def publish(self, draft, request_id="publish-0001", **extra):
        return self.app.command({"id": request_id, "action": "publish", "draft_id": draft["id"],
                                 "revision": draft["revision"], **extra})

    def saved(self, draft):
        return next(d for d in self.store.state["drafts"] if d["id"] == draft["id"])

    def staged(self):
        return [path for path in self.store.files if path.startswith("media/")]

    def test_old_draft_without_targets_posts_to_facebook_only(self):
        draft = self.add_draft()
        self.publish(draft)
        item = self.saved(draft)
        self.assertEqual(self.fb_calls, [("post_photo_to_page", "A caption")])
        self.assertEqual(self.ig.calls, [])
        self.assertNotIn("instagram", item)
        self.assertNotIn("targets", item)
        self.assertEqual((item["status"], item["facebook_id"], item["facebook_url"]),
                         ("published", "fb-1", "https://www.facebook.com/page_fb-1"))

    def test_both_targets_photo_posts_to_each_network_by_temporary_link(self):
        draft = self.add_draft(targets=["facebook", "instagram"])
        self.publish(draft)
        item = self.saved(draft)
        self.assertEqual(item["status"], "published")
        self.assertEqual(item["facebook_id"], "fb-1")
        self.assertEqual(item["instagram"], {"status": "published", "container_id": "c-photo", "id": "ig-c-photo",
                                             "url": "https://www.instagram.com/p/ig-c-photo/", "error": None, "reason": None})
        link = self.ig.calls[0][1]
        self.assertRegex(link, r"^https://gateway\.example/media/[0-9a-f]{32}\.jpg$")
        self.assertEqual(self.staged(), [])  # The public copy is removed after publishing.
        self.assertEqual(self.store.state["posted"]["image"], [f"upload:{UPLOAD_ID}"])

    def test_instagram_only_drives_the_overall_status(self):
        draft = self.add_draft(targets=["instagram"])
        self.publish(draft)
        item = self.saved(draft)
        self.assertEqual(self.fb_calls, [])
        self.assertEqual(item["status"], "published")
        self.assertNotIn("facebook_id", item)
        self.assertEqual(item["instagram"]["status"], "published")
        self.assertEqual(self.store.state["posted"]["image"], [f"upload:{UPLOAD_ID}"])

    def test_instagram_only_failure_fails_the_post_without_marking_history(self):
        self.ig.fail_create = WorkflowError('Instagram media container failed (400): {"error":{"code":36003}}')
        draft = self.add_draft(targets=["instagram"])
        with self.assertRaisesRegex(RuntimeError, "photo shape"):
            self.publish(draft)
        item = self.saved(draft)
        self.assertEqual(item["status"], "failed")
        self.assertIn("photo shape", item["error"])
        self.assertEqual(self.store.state["posted"]["image"], [])
        self.assertEqual(self.staged(), [])

    def test_news_skips_instagram_visibly_and_instagram_only_news_is_refused(self):
        draft = self.add_draft("news", targets=["facebook", "instagram"])
        self.publish(draft)
        item = self.saved(draft)
        self.assertEqual(self.fb_calls, [("post_link_to_page", "A caption")])
        self.assertEqual(self.ig.calls, [])
        self.assertEqual(item["status"], "published")
        self.assertEqual(item["instagram"]["status"], "skipped")
        self.assertEqual(item["instagram"]["reason"], "link")
        self.store.state["drafts"] = []
        draft = self.add_draft("news", targets=["instagram"])
        with self.assertRaisesRegex(RuntimeError, "News posts share a link"):
            self.publish(draft, "publish-0002")
        self.assertEqual(self.saved(draft)["status"], "draft")

    def test_facebook_ok_instagram_fails_keeps_post_published_with_warning(self):
        self.ig.fail_create = WorkflowError('Instagram media container failed (400): {"error":{"code":36003}}')
        draft = self.add_draft(targets=["facebook", "instagram"])
        self.publish(draft)  # The command still succeeds: Facebook has the post.
        item = self.saved(draft)
        self.assertEqual(item["status"], "published")
        self.assertEqual(item["facebook_id"], "fb-1")
        self.assertEqual(item["instagram"]["status"], "failed")
        self.assertIn("photo shape", item["instagram"]["error"])
        self.assertEqual(self.staged(), [])
        calls = len(self.ig.calls)
        self.app.tick(datetime(2099, 1, 1, tzinfo=timezone.utc))
        self.assertEqual(len(self.ig.calls), calls)  # Never retried automatically.

    def test_instagram_publish_without_answer_is_uncertain(self):
        self.ig.fail_publish = TimeoutError("No answer")
        draft = self.add_draft(targets=["facebook", "instagram"])
        self.publish(draft)
        item = self.saved(draft)
        self.assertEqual(item["status"], "published")
        self.assertEqual(item["instagram"]["status"], "uncertain")
        self.assertIn("will not be retried", item["instagram"]["error"])

    def test_facebook_uncertain_means_instagram_is_not_tried(self):
        self.fb_fail = True
        draft = self.add_draft(targets=["facebook", "instagram"])
        with self.assertRaises(RuntimeError):
            self.publish(draft)
        item = self.saved(draft)
        self.assertEqual(item["status"], "uncertain")
        self.assertEqual(self.ig.calls, [])
        self.assertEqual(item["instagram"], {"status": "skipped", "reason": "facebook_uncertain"})
        self.assertEqual(self.staged(), [])

    def test_reel_processing_then_finished_on_a_scheduled_run(self):
        self.ig.bytes_refused = True  # Meta refuses bytes, so a temporary .mp4 link is used.
        draft = self.add_draft("video", targets=["instagram"])
        self.publish(draft)
        item = self.saved(draft)
        self.assertRegex(next(c for c in self.ig.calls if c[0] == "reel_link")[1],
                         r"^https://gateway\.example/media/[0-9a-f]{32}\.mp4$")
        self.assertEqual((item["status"], item["instagram"]["status"]), ("processing", "processing"))
        self.assertTrue(self.staged())
        self.app.tick(datetime(2099, 1, 1, tzinfo=timezone.utc))
        self.assertEqual(self.saved(draft)["instagram"]["status"], "processing")
        self.ig.statuses["c-reel"] = "FINISHED"
        self.app.tick(datetime(2099, 1, 1, 0, 5, tzinfo=timezone.utc))
        item = self.saved(draft)
        self.assertEqual(item["status"], "published")
        self.assertEqual(item["instagram"]["id"], "ig-c-reel")
        self.assertNotIn("media_token", item["instagram"])
        self.assertEqual(self.staged(), [])
        self.app.tick(datetime(2099, 1, 1, 0, 10, tzinfo=timezone.utc))
        self.assertEqual([c for c in self.ig.calls if c[0] == "publish"], [("publish", "c-reel")])

    def test_reel_sent_as_bytes_and_error_status_becomes_uncertain(self):
        draft = self.add_draft("video", targets=["facebook", "instagram"])
        self.publish(draft)
        self.assertIn(("reel_bytes", 92), self.ig.calls)
        self.assertEqual(self.staged(), [])
        self.assertEqual(self.saved(draft)["status"], "processing")  # Facebook's video is processing.
        self.ig.statuses["c-reel"] = "ERROR"
        self.app.tick(datetime(2099, 1, 1, tzinfo=timezone.utc))
        item = self.saved(draft)
        self.assertEqual(item["instagram"]["status"], "uncertain")
        self.assertEqual(item["facebook_id"], "fb-video")
        self.assertNotEqual(item["status"], "uncertain")  # Facebook still owns the overall status.

    def test_caption_too_long_for_instagram_is_refused(self):
        draft = self.add_draft(targets=["facebook", "instagram"], text="x" * 2201)
        with self.assertRaisesRegex(RuntimeError, "too long for Instagram"):
            self.publish(draft)
        self.assertEqual(self.saved(draft)["status"], "draft")
        self.assertEqual(self.fb_calls, [])
        # Choosing Facebook only in the same request is allowed.
        self.publish(draft, "publish-0002", targets=["facebook"])
        self.assertEqual(self.saved(draft)["status"], "published")
        self.assertEqual(self.ig.calls, [])

    def test_targets_on_schedules_and_drafts(self):
        base = {"name": "Morning", "type": "image", "mode": "draft", "time": "09:00", "days": [1]}
        self.assertNotIn("targets", validate_schedule(base))
        self.assertEqual(validate_schedule({**base, "targets": ["instagram", "facebook"]})["targets"],
                         ["facebook", "instagram"])
        for bad in ([], ["twitter"], ["facebook", "facebook"], "facebook"):
            with self.assertRaisesRegex(ValueError, "Facebook, Instagram, or both"):
                validate_schedule({**base, "targets": bad})
        draft = self.add_draft()
        self.app.command({"id": "save-draft-1", "action": "save_draft", "draft_id": draft["id"], "revision": 1,
                          "targets": ["instagram"]})
        self.assertEqual(self.saved(draft)["targets"], ["instagram"])


class InstagramOnlyScheduleTest(InstagramPublishTest):
    """Instagram-only schedules and the separate Instagram caption (T-21)."""

    def setUp(self):
        super().setUp()
        self.prompts = []

        def prepare(kind, used, prompt=None, **_):
            self.prompts.append(prompt)
            draft = self.add_draft(kind)
            self.store.state["drafts"].remove(draft)
            return {"text": "Shared caption", "source": draft["source"], "preview": None}
        patcher = patch.object(self.media, "prepare", prepare)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.captions = []

        def write(post_type, text, lines):
            self.captions.append((post_type, text, lines))
            return "IG caption #tips"
        patcher = patch.object(self.media, "instagram_caption", write)
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_schedule(self, targets=None, post_type=None):
        value = {"name": "Daily", "type": "image", "mode": "publish", "days": [0, 1, 2, 3, 4, 5, 6],
                 "time": "09:00", "timezone": "UTC", "enabled": True}
        if targets:
            value["targets"] = targets
        schedule = {"id": "sched-1", **validate_schedule(value)}
        if post_type:
            schedule["post_type_id"] = post_type
        self.store.state["schedules"] = [schedule]
        self.app.tick(datetime(2030, 1, 7, 9, 5, tzinfo=timezone.utc))
        return self.store.state["drafts"][0]

    def test_instagram_only_schedule_validates_and_publishes_only_to_instagram(self):
        self.assertEqual(validate_schedule({"name": "A", "type": "image", "mode": "publish", "days": [1],
                                            "time": "09:00", "targets": ["instagram"]})["targets"], ["instagram"])
        item = self.run_schedule(["instagram"])
        self.assertEqual(self.fb_calls, [])
        self.assertEqual([call[0] for call in self.ig.calls if call[0] == "photo"], ["photo"])
        self.assertEqual((item["status"], item["targets"]), ("published", ["instagram"]))
        self.assertEqual(item["instagram"]["status"], "published")
        self.assertNotIn("facebook_id", item)

    def test_facebook_only_and_both_schedules_are_unchanged(self):
        item = self.run_schedule()
        self.assertEqual(len(self.fb_calls), 1)
        self.assertEqual(self.ig.calls, [])
        self.assertNotIn("targets", item)
        self.assertNotIn("instagram_text", item)

    def test_post_type_default_targets_apply_when_the_schedule_has_none(self):
        self.store.state["post_types"] = [{"id": "ig-type", "name": "IG", "format": "image", "prompt": "Write.",
                                            "source_id": None, "targets": ["instagram"], "revision": 0}]
        item = self.run_schedule(post_type="ig-type")
        self.assertEqual(self.fb_calls, [])
        self.assertEqual((item["status"], item["targets"]), ("published", ["instagram"]))

    def test_separate_instagram_caption_is_generated_and_used(self):
        self.store.state["post_types"] = [{"id": "both", "name": "Both", "format": "image", "prompt": "Write.",
                                            "source_id": None, "targets": ["facebook", "instagram"], "revision": 0,
                                            "instagram_caption": {"separate": True, "lines": "Add hashtags"}}]
        item = self.run_schedule(post_type="both")
        self.assertEqual(self.captions, [("image", "Shared caption", "Add hashtags")])
        self.assertEqual(item["instagram_text"], "IG caption #tips")
        self.assertEqual(self.fb_calls, [("post_photo_to_page", "Shared caption")])
        self.assertEqual(self.ig.calls[0][2], "IG caption #tips")

    def test_shared_caption_stays_the_default(self):
        self.store.state["post_types"] = [{"id": "both", "name": "Both", "format": "image", "prompt": "Write.",
                                            "source_id": None, "targets": ["facebook", "instagram"], "revision": 0}]
        item = self.run_schedule(post_type="both")
        self.assertEqual(self.captions, [])
        self.assertNotIn("instagram_text", item)
        self.assertEqual(self.ig.calls[0][2], "Shared caption")

    def test_instagram_only_adds_the_instagram_lines_to_the_prompt(self):
        self.store.state["post_types"] = [{"id": "ig", "name": "IG", "format": "image", "prompt": "Write.",
                                            "source_id": None, "targets": ["instagram"], "revision": 0,
                                            "instagram_caption": {"separate": False, "lines": "Add hashtags"}}]
        self.run_schedule(post_type="ig")
        self.assertIn("Add hashtags", self.prompts[0])
        self.assertEqual(self.captions, [])

    def test_composer_can_edit_the_instagram_caption_and_its_length_is_checked(self):
        draft = self.add_draft(targets=["facebook", "instagram"])
        self.app.command({"id": "save-draft-1", "action": "save_draft", "draft_id": draft["id"], "revision": 1,
                          "text": "Facebook text", "instagram_text": "Instagram text"})
        self.assertEqual(self.saved(draft)["instagram_text"], "Instagram text")
        with self.assertRaisesRegex(RuntimeError, "too long for Instagram"):
            self.app.command({"id": "save-draft-2", "action": "save_draft", "draft_id": draft["id"], "revision": 2,
                              "text": "Facebook text", "instagram_text": "x" * 2201})
        self.publish(self.saved(draft))
        self.assertEqual(self.fb_calls, [("post_photo_to_page", "Facebook text")])
        self.assertEqual(self.ig.calls[0][2], "Instagram text")

    def test_news_post_type_cannot_default_to_instagram_only(self):
        from studio.post_types import validate_post_type
        with self.assertRaisesRegex(ValueError, "cannot post"):
            validate_post_type({"name": "N", "format": "news", "targets": ["instagram"]})
