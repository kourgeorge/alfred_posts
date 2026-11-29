"""The OpenAI-compatible base URL (LiteLLM): completions, model list and the Settings Test button."""
import json
import os
import subprocess
import unittest
from dataclasses import fields
from types import SimpleNamespace
from unittest.mock import patch

import content
from config import Config, WorkflowError
from studio.models import fetch_models, run_openai_test
from studio.service import Studio
from studio.settings import VISIBLE_SETTINGS, capture_settings
from studio.store import MemoryStore


def config(base=""):
    values = {field.name: "unused" for field in fields(Config)}
    values.update(openai_api_key="private-key", openai_base_url=base, openai_model_image="m", timezone="UTC")
    return Config(**values)


class OpenAIBaseUrlTest(unittest.TestCase):
    def complete(self, base):
        with patch("content.OpenAI") as client:
            client.return_value.chat.completions.create.return_value = SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=" Caption "))])
            text = content._complete(config(base), "m", "system", "user")
        self.assertEqual(text, "Caption")
        return client.call_args.kwargs

    def test_empty_base_url_uses_openai(self):
        self.assertEqual(self.complete("")["base_url"], "https://api.openai.com/v1")

    def test_set_base_url_is_used_for_completions(self):
        kwargs = self.complete("https://litellm.example.com/v1/")
        self.assertEqual(kwargs["base_url"], "https://litellm.example.com/v1")
        self.assertEqual(kwargs["api_key"], "private-key")

    def test_bad_base_url_is_refused_before_any_request(self):
        with patch("content.OpenAI") as client:
            with self.assertRaises(WorkflowError):
                content._complete(config("http://litellm.example.com"), "m", "system", "user")
        client.assert_not_called()

    def test_environment_variable_and_visible_setting(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "k", "FB_PAGE_ID": "1", "FB_PAGE_ACCESS_TOKEN": "t",
                                     "OPENAI_BASE_URL": " https://litellm.example.com "}), patch("config.load_dotenv"):
            self.assertEqual(Config.from_env(require_google=False).openai_base_url, "https://litellm.example.com")
        self.assertIn("OPENAI_BASE_URL", VISIBLE_SETTINGS)
        state = {}
        capture_settings(state, {"GITHUB_RUN_NUMBER": "1", "OPENAI_BASE_URL": " https://litellm.example.com ", "OPENAI_API_KEY": "secret"})
        self.assertEqual(state["connection_settings"]["values"]["OPENAI_BASE_URL"], "https://litellm.example.com")
        self.assertNotIn("secret", json.dumps(state))

    def test_model_list_script_receives_the_base_url_and_never_the_key_in_output(self):
        done = SimpleNamespace(stdout='{"ids":["a"],"refreshed_at":"x"}')
        with patch("studio.models.subprocess.run", return_value=done) as run:
            self.assertEqual(fetch_models()["ids"], ["a"])
        self.assertTrue(run.call_args.args[0][1].endswith("scripts/openai-models.mjs"))
        # The script reads OPENAI_BASE_URL and OPENAI_API_KEY from the worker's environment.
        self.assertNotIn("env", run.call_args.kwargs)

    def test_test_button_result_is_saved_without_the_key(self):
        store = MemoryStore()
        app = Studio(store, lambda: self.fail("The test must not initialize media"))
        cases = [({"ok": True, "models": 4}, True), ({"ok": False, "reason": "unauthorized", "status": 401}, False),
                 ({"ok": False, "reason": "unreachable"}, False)]
        for result, ok in cases:
            done = SimpleNamespace(stdout=json.dumps(result))
            with patch("studio.models.subprocess.run", return_value=done) as run:
                app.execute({"action": "test_openai"})
            self.assertIn("--test", run.call_args.args[0])
            saved = store.state["openai_test"]
            self.assertEqual(saved["ok"], ok)
            self.assertEqual(saved.get("reason"), result.get("reason"))
            self.assertNotIn("private-key", json.dumps(saved))
        with patch("studio.models.subprocess.run", side_effect=subprocess.TimeoutExpired("node", 1)):
            self.assertEqual(run_openai_test()["reason"], "unreachable")


if __name__ == "__main__":
    unittest.main()
