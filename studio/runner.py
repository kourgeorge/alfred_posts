"""Entrypoint for GitHub Actions; reads commands as data, never shell code."""
import json
import os
from pathlib import Path
import tempfile

from config import Config
from studio.media import MediaService
from studio.models import apply_model
from studio.service import Studio
from studio.settings import apply_local_secrets, capture_settings
from studio.store import FileStore, GitHubStore
from studio.telegram import notify


def make_store():
    """A local directory store when STUDIO_STATE_DIR is set, GitHub otherwise."""
    state_dir = os.environ.get("STUDIO_STATE_DIR", "").strip()
    return FileStore(state_dir) if state_dir else GitHubStore()


def main():
    apply_local_secrets()  # keys saved in the local dashboard
    key = os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON")
    key_path = None
    try:
        if key:
            parsed = json.loads(key)
            with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
                json.dump(parsed, f)
                key_path = f.name
            os.chmod(key_path, 0o600)
            os.environ["GOOGLE_SERVICE_ACCOUNT_FILE"] = key_path
        store = make_store()
        store.initialize()
        store.change(capture_settings)
        app = Studio(store, lambda: MediaService(
            apply_model(Config.from_env(require_google=False), store.read()[0]), uploads=store))
        command = os.environ.get("STUDIO_COMMAND", "").strip()
        if command:
            command = json.loads(command)
            try:
                app.command(command)
            except RuntimeError as error:
                notify(command, store, str(error))
                raise
            notify(command, store)
        else:
            app.tick()
    finally:
        if key_path:
            Path(key_path).unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # No tracebacks: third-party exceptions can include authenticated URLs.
        print(f"Studio stopped: {type(error).__name__}. Check the dashboard activity and repository secrets.")
        raise SystemExit(1)
