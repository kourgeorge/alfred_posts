import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from studio.settings import apply_local_secrets, read_local_secrets

ROOT = Path(__file__).resolve().parent.parent
KEY = "k" * 40


def save_with_service(state, name, value):
    """Save through the same code the local service uses."""
    script = (
        "import { writeSecret } from './local/secrets.js';"
        "writeSecret(process.env, process.argv[1], process.argv[2]);"
    )
    subprocess.run(["node", "--input-type=module", "-e", script, name, value], cwd=ROOT, check=True,
                   env={**os.environ, "STUDIO_STATE_DIR": state, "STUDIO_SETTINGS_KEY": KEY})


class LocalSecretsTest(unittest.TestCase):
    def test_secret_saved_by_the_service_is_readable_by_the_runner(self):
        with tempfile.TemporaryDirectory() as state:
            save_with_service(state, "OPENAI_API_KEY", "sk-new-value")
            save_with_service(state, "TAVILY_API_KEY", "tv-value")
            env = {"STUDIO_STATE_DIR": state, "STUDIO_SETTINGS_KEY": KEY, "OPENAI_API_KEY": "old"}
            self.assertEqual(read_local_secrets(env), {"OPENAI_API_KEY": "sk-new-value", "TAVILY_API_KEY": "tv-value"})
            apply_local_secrets(env)
            self.assertEqual(env["OPENAI_API_KEY"], "sk-new-value")

    def test_no_file_changes_nothing_and_wrong_key_does_not_leak(self):
        with tempfile.TemporaryDirectory() as state:
            env = {"STUDIO_STATE_DIR": state}
            self.assertEqual(read_local_secrets(env), {})
            save_with_service(state, "OPENAI_API_KEY", "sk-secret-xyz")
            with self.assertRaises(RuntimeError) as caught:
                read_local_secrets({"STUDIO_STATE_DIR": state, "STUDIO_SETTINGS_KEY": "z" * 40})
            self.assertNotIn("sk-secret-xyz", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
