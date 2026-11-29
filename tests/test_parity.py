"""The shared cases in tests/parity/cases.json hold the Python worker's answers.

tests/server/parity.test.js checks the Cloudflare (JavaScript) worker against the
same file, so both servers stay identical. If a Python change makes this test fail
on purpose, regenerate the expected values and update the JavaScript worker too.
"""
import json
from datetime import datetime
from pathlib import Path
import unittest

from config import WorkflowError, openai_base_url
from content import caption_prompt
from studio.news import article_key, public_url
from studio.scheduler import due_slot, recent_slots, validate_schedule
from studio.service import safe_error
from studio.post_types import seed_post_types, validate_post_type
from studio.sources import parse_drive_folder, seed_sources

CASES = json.loads((Path(__file__).parent / "parity/cases.json").read_text(encoding="utf-8"))


class ParityTest(unittest.TestCase):
    def test_urls(self):
        for case in CASES["urls"]:
            with self.subTest(url=case["url"]):
                self.assertEqual(public_url(case["url"]), case["public_url"])
                if case["public_url"]:
                    self.assertEqual(article_key(case["public_url"]), case["article_key"])

    def test_schedules(self):
        for case in CASES["schedules"]:
            with self.subTest(case=case):
                now = datetime.fromisoformat(case["now"])
                self.assertEqual(due_slot(case["schedule"], now), case["due_slot"])
                slots = [[slot, t.isoformat()] for slot, t in recent_slots(case["schedule"], now, 9)]
                self.assertEqual(slots, case["slots"])

    def test_validate_schedule(self):
        for case in CASES["validate_schedule"]:
            with self.subTest(case=case):
                if "error" in case:
                    with self.assertRaises(ValueError) as error:
                        validate_schedule(case["input"])
                    self.assertEqual(str(error.exception), case["error"])
                else:
                    self.assertEqual(validate_schedule(case["input"]), case["value"])

    def test_drive_links_and_seed_sources(self):
        for case in CASES["drive_links"]:
            with self.subTest(case=case):
                if "error" in case:
                    with self.assertRaises(ValueError) as error:
                        parse_drive_folder(case["link"])
                    self.assertEqual(str(error.exception), case["error"])
                else:
                    self.assertEqual(parse_drive_folder(case["link"]), case["folder_id"])
        for case in CASES["seed_sources"]:
            self.assertEqual(seed_sources(case["values"]), case["sources"])

    def test_post_types(self):
        for case in CASES["validate_post_type"]:
            with self.subTest(case=case):
                if "error" in case:
                    with self.assertRaises(ValueError) as error:
                        validate_post_type(case["input"])
                    self.assertEqual(str(error.exception), case["error"])
                else:
                    self.assertEqual(validate_post_type(case["input"]), case["value"])
        for case in CASES["seed_post_types"]:
            self.assertEqual(seed_post_types(case["state"]), case["post_types"])

    def test_openai_base_url(self):
        for case in CASES["openai_base_url"]:
            with self.subTest(case=case):
                if "error" in case:
                    with self.assertRaises(WorkflowError) as error:
                        openai_base_url(case["input"])
                    self.assertEqual(str(error.exception), case["error"])
                else:
                    self.assertEqual(openai_base_url(case["input"]), case["value"])

    def test_caption_prompt_and_safe_error(self):
        for case in CASES["caption_prompt"]:
            self.assertEqual(caption_prompt(case["type"], case["prompt"], case["style"]), case["result"])
        for case in CASES["safe_error"]:
            self.assertEqual(safe_error(Exception(case["message"])), case["result"])


if __name__ == "__main__":
    unittest.main()
