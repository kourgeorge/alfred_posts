import io
import json
import os
import tempfile
from contextlib import redirect_stdout
from datetime import datetime, timezone
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from studio import runner
from studio.store import FileStore

SCHEDULE = {"id": "s1", "name": "Daily", "type": "image", "mode": "draft", "timezone": "UTC",
            "time": "10:00", "days": [0, 1, 2, 3, 4, 5, 6], "enabled": True,
            "created_at": "2026-01-01T00:00:00+00:00"}


def at(hour, minute, day=5):
    return datetime(2026, 1, day, hour, minute, tzinfo=timezone.utc)


class DueTests(TestCase):
    def test_schedule_due_only_from_its_time(self):
        state = {"drafts": [], "schedules": [dict(SCHEDULE, last_slot="2026-01-04@10:00")]}
        self.assertFalse(runner.is_due(state, at(9, 59)))
        self.assertTrue(runner.is_due(state, at(10, 0)))

    def test_done_disabled_and_empty_are_not_due(self):
        self.assertFalse(runner.is_due({"drafts": [], "schedules": [dict(SCHEDULE, last_slot="2026-01-05@10:00")]}, at(10, 5)))
        self.assertFalse(runner.is_due({"drafts": [], "schedules": [dict(SCHEDULE, enabled=False)]}, at(10, 5)))
        self.assertFalse(runner.is_due({}, at(10, 5)))

    def test_missed_time_is_caught_up(self):
        old = dict(SCHEDULE, last_slot="2026-01-02@10:00", days=[0, 1, 2, 3, 4, 5, 6])
        self.assertTrue(runner.is_due({"drafts": [], "schedules": [old]}, at(10, 5, day=5)))

    def test_approved_draft_with_time(self):
        draft = {"id": "d", "status": "scheduled", "scheduled_at": "2026-01-05T10:00:00+00:00"}
        state = {"drafts": [draft], "schedules": []}
        self.assertFalse(runner.is_due(state, at(9, 59)))
        self.assertTrue(runner.is_due(state, at(10, 0)))

    def test_due_command_prints_yes_or_no_and_changes_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = FileStore(tmp)
            store.initialize()
            store.change(lambda s: s["schedules"].append(dict(SCHEDULE, time="00:00", days=[0, 1, 2, 3, 4, 5, 6])))
            before = (Path(tmp) / "state.json").read_bytes()
            for fixed, expected in ((at(0, 5), "yes"),):
                out = io.StringIO()
                with patch.dict(os.environ, {"STUDIO_STATE_DIR": tmp}), redirect_stdout(out), \
                        patch.object(runner, "datetime", wraps=datetime) as fake:
                    fake.now.return_value = fixed
                    runner.check_due()
                self.assertEqual(out.getvalue().strip(), expected)
            self.assertEqual((Path(tmp) / "state.json").read_bytes(), before)
        out = io.StringIO()
        with patch.dict(os.environ, {"STUDIO_STATE_DIR": "/nonexistent-dir-x"}), redirect_stdout(out):
            runner.check_due()
        self.assertEqual(out.getvalue().strip(), "no")
