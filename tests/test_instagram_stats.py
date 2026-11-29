"""Instagram stats for published posts, with Graph calls faked."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

import instagram
from config import WorkflowError
from studio.media import MediaService
from studio.service import Studio
from studio.store import MemoryStore

NOW = datetime(2026, 11, 29, 12, 0, tzinfo=timezone.utc)
CONFIG = SimpleNamespace(fb_graph_version="v23.0", fb_page_access_token="token", fb_page_id="page", ig_user_id="ig")


class Reply:
    def __init__(self, status, body):
        self.status_code, self._body = status, body
        self.ok = status < 400
        self.text = str(body)

    def json(self):
        return self._body


def graph(insights_reply):
    def get(url, params=None, timeout=None):
        if url.endswith("/insights"):
            return insights_reply
        return Reply(200, {"like_count": 4, "comments_count": 2})
    return get


INSIGHTS = Reply(200, {"data": [{"name": "reach", "values": [{"value": 90}]},
                                {"name": "views", "values": [{"value": 120}]},
                                {"name": "saved", "values": [{"value": 3}]},
                                {"name": "shares", "values": [{"value": 1}]}]})
DENIED = Reply(400, {"error": {"code": 10, "message": "(#10) Application does not have permission: instagram_manage_insights"}})


class StatsTest(TestCase):
    def setUp(self):
        self.store = MemoryStore()
        self.media = MediaService(CONFIG, uploads=self.store)
        self.app = Studio(self.store, lambda: self.media)
        for kind in ("image", "video"):
            self.store.state["drafts"].append({
                "id": kind, "type": kind, "status": "published", "revision": 1, "text": "x", "source": {"key": kind},
                "targets": ["instagram"], "published_at": (NOW - timedelta(days=2)).isoformat(),
                "instagram": {"status": "published", "id": "m-" + kind}})

    def stats(self, kind):
        return next(d for d in self.store.state["drafts"] if d["id"] == kind)["instagram"].get("stats")

    def test_stats_saved_for_image_and_reel(self):
        with patch("requests.get", graph(INSIGHTS)):
            self.app.refresh_instagram_stats(now=NOW)
        for kind in ("image", "video"):
            stats = self.stats(kind)
            self.assertEqual((stats["like_count"], stats["comments_count"], stats["reach"], stats["views"]), (4, 2, 90, 120))
            self.assertEqual((stats["saved"], stats["shares"]), (3, 1))
            self.assertTrue(stats["fetched_at"])

    def test_missing_permission_keeps_likes_and_notes_it(self):
        with patch("requests.get", graph(DENIED)):
            self.app.refresh_instagram_stats(now=NOW)
        stats = self.stats("image")
        self.assertTrue(stats["missing_permission"])
        self.assertEqual(stats["like_count"], 4)

    def test_recent_fetch_is_skipped_unless_forced_and_old_posts_ignored(self):
        calls = []
        def get(url, params=None, timeout=None):
            calls.append(url)
            return graph(INSIGHTS)(url)
        with patch("requests.get", get):
            self.app.refresh_instagram_stats(now=NOW)
            first = len(calls)
            self.app.refresh_instagram_stats(now=NOW + timedelta(hours=1))
            self.assertEqual(len(calls), first)
            self.app.refresh_instagram_stats(force=True, now=NOW + timedelta(hours=1))
            self.assertGreater(len(calls), first)
            self.app.refresh_instagram_stats(now=NOW + timedelta(days=40))
            self.assertEqual(len(calls), first * 2)

    def test_graph_error_never_breaks_the_schedule_check(self):
        def boom(*args, **kwargs):
            raise OSError("down")
        with patch("requests.get", boom):
            self.app.tick(NOW)
        self.assertIsNone(self.stats("image"))
        self.assertTrue(self.store.state["scheduler"]["last_started_at"])

    def test_media_stats_raises_permission_error_with_partial_numbers(self):
        with patch("requests.get", graph(DENIED)):
            with self.assertRaises(instagram.InsightsPermissionError) as caught:
                instagram.media_stats(CONFIG, "m")
        self.assertEqual(caught.exception.partial["like_count"], 4)
        with patch("requests.get", graph(Reply(500, {}))):
            with self.assertRaises(WorkflowError):
                instagram.media_stats(CONFIG, "m")
