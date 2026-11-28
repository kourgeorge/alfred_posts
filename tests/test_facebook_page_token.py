"""Tests for scripts/facebook_page_token.py with fake requests (no network) and a temp .env."""
import contextlib
import importlib.util
import io
import os
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from dotenv import dotenv_values

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "facebook_page_token.py"
spec = importlib.util.spec_from_file_location("facebook_page_token", SCRIPT)
fpt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fpt)

SECRET = "APPSECRET123"
SHORT = "SHORTTOKEN123"
LONG = "LONGTOKEN123"
PAGE_TOKEN = "PAGETOKEN123"
ALL_SCOPES = ["pages_show_list", "instagram_basic", "instagram_content_publish"]


class Response:
    def __init__(self, body, status=200):
        self.status_code = status
        self.ok = status < 400
        self.text = str(body)
        self._body = body

    def json(self):
        return self._body


class FakeGraph:
    """Answers Graph API paths from a dict and records which paths were called."""

    def __init__(self, routes):
        self.routes = routes
        self.calls = []

    def __call__(self, url, params=None, timeout=None):
        path = url.split("/v23.0/", 1)[1]
        self.calls.append((path, dict(params or {})))
        body = self.routes[path]
        return body if isinstance(body, Response) else Response(body)


def routes(accounts, page_answer=None):
    result = {
        "oauth/access_token": {"access_token": LONG},
        "me/accounts": {"data": accounts},
        "debug_token": {"data": {"expires_at": 0, "scopes": ALL_SCOPES}},
    }
    page = {"id": "P1", "name": "My Page", "instagram_business_account": {"id": "IG9"}}
    if page_answer is not None:
        page = {**page_answer, "instagram_business_account": {"id": "IG9"}}
    result["P1"] = page
    return result


class FacebookPageTokenTest(TestCase):
    def run_script(self, fake, env_text="FB_PAGE_ID=P1\n", inputs=()):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env_file = Path(tmp.name) / ".env"
        env_file.write_text(env_text)
        out = io.StringIO()
        environ = {k: v for k, v in os.environ.items() if not k.startswith(("FB_", "IG_"))}
        with patch.dict(os.environ, environ, clear=True), \
                patch.object(fpt, "ENV_FILE", env_file), \
                patch.object(fpt.requests, "get", fake), \
                patch.object(fpt, "getpass", side_effect=[SECRET, SHORT]), \
                patch("builtins.input", side_effect=["APPID", *inputs]), \
                contextlib.redirect_stdout(out):
            try:
                fpt.main()
                error = None
            except SystemExit as exc:
                error = str(exc)
        return dotenv_values(env_file), out.getvalue(), error

    def assert_no_secrets(self, text):
        for secret in (SECRET, SHORT, LONG, PAGE_TOKEN):
            self.assertNotIn(secret, text)

    def test_empty_accounts_uses_page_id_fallback(self):
        fake = FakeGraph(routes([], {"id": "P1", "name": "My Page", "access_token": PAGE_TOKEN}))
        saved, out, error = self.run_script(fake)
        self.assertIsNone(error)
        self.assertEqual(saved["FB_PAGE_ACCESS_TOKEN"], PAGE_TOKEN)
        self.assertEqual(saved["FB_PAGE_ID"], "P1")
        self.assertEqual(saved["IG_USER_ID"], "IG9")
        fallback = [p for path, p in fake.calls if path == "P1" and "access_token" in p.get("fields", "").split(",")]
        self.assertEqual(fallback[0]["access_token"], LONG)
        self.assert_no_secrets(out)

    def test_empty_accounts_without_env_page_id_asks_for_it(self):
        fake = FakeGraph(routes([], {"id": "P1", "name": "My Page", "access_token": PAGE_TOKEN}))
        saved, out, error = self.run_script(fake, env_text="", inputs=["P1"])
        self.assertIsNone(error)
        self.assertEqual(saved["FB_PAGE_ACCESS_TOKEN"], PAGE_TOKEN)
        self.assertEqual(saved["IG_USER_ID"], "IG9")
        self.assert_no_secrets(out)

    def test_accounts_with_page_keeps_old_path(self):
        fake = FakeGraph(routes([{"id": "P1", "name": "My Page", "access_token": PAGE_TOKEN}]))
        saved, out, error = self.run_script(fake)
        self.assertIsNone(error)
        self.assertEqual(saved["FB_PAGE_ACCESS_TOKEN"], PAGE_TOKEN)
        self.assertEqual(saved["IG_USER_ID"], "IG9")
        page_fields = [p.get("fields") for path, p in fake.calls if path == "P1"]
        self.assertEqual(page_fields, ["instagram_business_account"])
        self.assert_no_secrets(out)

    def test_fallback_without_access_token_exits_clearly(self):
        fake = FakeGraph(routes([], {"id": "P1", "name": "My Page"}))
        saved, out, error = self.run_script(fake)
        self.assertIn("no Page token", error)
        self.assertIn("full control", error)
        self.assertNotIn("FB_PAGE_ACCESS_TOKEN", saved)
        self.assert_no_secrets(out + error)

    def test_fallback_error_exits_clearly(self):
        answers = routes([])
        answers["P1"] = Response({"error": {"message": "Unsupported get request"}}, status=400)
        saved, out, error = self.run_script(FakeGraph(answers))
        self.assertIn("Could not get Page P1", error)
        self.assertIn("full control", error)
        self.assert_no_secrets(out + error)
