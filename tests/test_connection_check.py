"""The Facebook / Instagram connection check, with the Graph API faked (no network)."""
import json
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch
from urllib.parse import urlparse

from studio import connection
from studio.connection import check_connection
from studio.service import CONNECTION_SETTINGS_ERROR, Studio
from studio.store import MemoryStore

TOKEN = "SECRET-PAGE-TOKEN-123"
NOW = datetime(2026, 11, 29, tzinfo=timezone.utc)
ALL_SCOPES = ["pages_manage_posts", "pages_read_engagement", "pages_show_list", "instagram_basic",
              "instagram_content_publish", "instagram_manage_insights"]


def config(**extra):
    return SimpleNamespace(**{"fb_graph_version": "v23.0", "fb_page_access_token": TOKEN, "fb_page_id": "111",
                              "ig_user_id": "999", **extra})


class Response:
    def __init__(self, body, status=200):
        self.status_code, self.ok, self._body = status, status < 400, body

    def json(self):
        return self._body


class Graph:
    """Answers by path: debug_token and the Page."""

    def __init__(self, debug=None, page=None, debug_status=200, page_status=200):
        self.debug = debug if debug is not None else {"data": {"is_valid": True, "type": "PAGE", "profile_id": "111",
                                                               "expires_at": 0, "scopes": ALL_SCOPES}}
        self.page = page if page is not None else {"id": "111", "name": "Alfred", "instagram_business_account": {"id": "999"}}
        self.debug_status, self.page_status = debug_status, page_status
        self.calls = []

    def get(self, url, params=None, timeout=None):
        self.calls.append((url, params))
        path = urlparse(url).path
        if path.endswith("/debug_token"):
            return Response(self.debug, self.debug_status)
        if path.endswith("/111"):
            return Response(self.page, self.page_status)
        raise AssertionError(f"Unexpected request {url}")


def run(graph, cfg=None, **kwargs):
    with patch.object(connection.requests, "get", graph.get):
        return check_connection(cfg or config(), now=NOW, **kwargs)


def by_id(result, check_id, permission=None):
    return next(c for c in result["checks"] if c["id"] == check_id and c.get("permission") == permission)


class ConnectionCheckTest(TestCase):
    def test_all_good(self):
        result = run(Graph())
        self.assertTrue(result["ok"])
        self.assertTrue(all(c["ok"] is True for c in result["checks"]))
        self.assertEqual(by_id(result, "token_valid")["expires_at"], None)
        self.assertEqual(by_id(result, "page_access")["page_name"], "Alfred")
        self.assertEqual(by_id(result, "ig_linked")["ig_user_id"], "999")
        names = [c["permission"] for c in result["checks"] if c["id"] == "permission"]
        self.assertEqual(names, ["pages_manage_posts", "pages_read_engagement", "pages_show_list", "instagram_basic",
                                 "instagram_content_publish", "instagram_manage_insights"])

    def test_expiry_date_is_shown(self):
        graph = Graph()
        graph.debug["data"]["expires_at"] = int(datetime(2027, 1, 1, tzinfo=timezone.utc).timestamp())
        self.assertEqual(by_id(run(graph), "token_valid")["expires_at"], "2027-01-01T00:00:00Z")

    def test_expired_token(self):
        graph = Graph(debug={"data": {"is_valid": False, "expires_at": int(NOW.timestamp()) - 60, "scopes": ALL_SCOPES}})
        result = run(graph)
        self.assertFalse(result["ok"])
        self.assertEqual(by_id(result, "token_expired")["ok"], False)
        # The other checks are skipped, not failed, and the Page is not asked.
        self.assertIsNone(by_id(result, "permission", "pages_manage_posts")["ok"])
        self.assertEqual(len(graph.calls), 1)

    def test_invalid_token(self):
        result = run(Graph(debug={"error": {"code": 190, "message": f"Bad token {TOKEN}"}}, debug_status=400))
        self.assertFalse(result["ok"])
        self.assertEqual(by_id(result, "token_invalid")["ok"], False)

    def test_missing_permission_is_named(self):
        graph = Graph()
        graph.debug["data"]["scopes"] = [s for s in ALL_SCOPES if s != "pages_manage_posts"]
        result = run(graph)
        self.assertFalse(result["ok"])
        failed = [c for c in result["checks"] if c["ok"] is False]
        self.assertEqual([(c["id"], c["permission"]) for c in failed], [("permission", "pages_manage_posts")])

    def test_missing_optional_stats_permission_still_passes(self):
        graph = Graph()
        graph.debug["data"]["scopes"] = ALL_SCOPES[:-1]
        result = run(graph)
        self.assertTrue(result["ok"])
        self.assertIs(by_id(result, "permission", "instagram_manage_insights")["ok"], False)

    def test_token_for_another_page(self):
        graph = Graph()
        graph.debug["data"]["profile_id"] = "222"
        result = run(graph)
        self.assertFalse(result["ok"])
        self.assertEqual(by_id(result, "page_no_access")["page_id"], "111")

    def test_user_token_with_page_access(self):
        graph = Graph(page={"id": "111", "name": "Alfred", "access_token": "OTHER-SECRET", "instagram_business_account": {"id": "999"}})
        graph.debug["data"].update(type="USER", profile_id="5")
        result = run(graph)
        self.assertTrue(result["ok"])
        self.assertNotIn("OTHER-SECRET", json.dumps(result))
        self.assertIn("access_token", graph.calls[1][1]["fields"])

    def test_instagram_not_linked_to_page(self):
        result = run(Graph(page={"id": "111", "name": "Alfred"}))
        self.assertFalse(result["ok"])
        self.assertEqual(by_id(result, "ig_not_linked")["ok"], False)

    def test_instagram_linked_to_another_account(self):
        result = run(Graph(page={"id": "111", "name": "Alfred", "instagram_business_account": {"id": "888"}}))
        self.assertFalse(result["ok"])
        self.assertEqual(by_id(result, "ig_mismatch")["linked_id"], "888")

    def test_instagram_id_missing(self):
        result = run(Graph(), config(ig_user_id=""))
        self.assertEqual(by_id(result, "ig_id_missing")["ok"], False)

    def test_token_never_in_output(self):
        for graph in (Graph(), Graph(debug={"error": {"message": TOKEN}}, debug_status=400),
                      Graph(page={"error": {"message": TOKEN}}, page_status=400)):
            self.assertNotIn(TOKEN, json.dumps(run(graph)))

    def test_studio_command_saves_result_without_the_token(self):
        store = MemoryStore()
        app = Studio(store, lambda: SimpleNamespace(config=config()))
        with patch.object(connection.requests, "get", Graph().get):
            app.command({"id": "check-connection-1", "action": "check_connection"})
        state, _ = store.read()
        self.assertTrue(state["connection_check"]["ok"])
        self.assertEqual(state["operations"][0]["status"], "complete")
        self.assertNotIn(TOKEN, json.dumps(state))

    def test_studio_command_without_settings_says_what_to_save(self):
        store = MemoryStore()
        def no_settings():
            raise RuntimeError(f"Missing required env var: FB_PAGE_ACCESS_TOKEN {TOKEN}")
        app = Studio(store, no_settings)
        with self.assertRaises(RuntimeError) as error:
            app.command({"id": "check-connection-2", "action": "check_connection"})
        self.assertEqual(str(error.exception), CONNECTION_SETTINGS_ERROR)
