"""Expose an allowlisted snapshot of non-secret worker configuration."""
import base64
import hashlib
import hmac
import json
import os

from studio.store import now_iso


VISIBLE_SETTINGS = (
    "FB_PAGE_ID", "IG_USER_ID", "DRIVE_FOLDER_ID", "DRIVE_FOLDER_ID_VIDEO", "DRIVE_FOLDER_ID_QUESTIONS",
    "OPENAI_MODEL", "OPENAI_MODEL_VIDEO", "OPENAI_MODEL_QUESTION", "OPENAI_BASE_URL",
)


SECRET_NAMES = (
    "FB_PAGE_ACCESS_TOKEN", "FB_PAGE_ID", "IG_USER_ID", "OPENAI_API_KEY", "OPENAI_BASE_URL", "TAVILY_API_KEY",
    "OPENAI_MODEL", "OPENAI_MODEL_VIDEO", "OPENAI_MODEL_QUESTION", "GOOGLE_SERVICE_ACCOUNT_JSON",
    "DRIVE_FOLDER_ID", "DRIVE_FOLDER_ID_VIDEO", "DRIVE_FOLDER_ID_QUESTIONS",
)


def read_local_secrets(environ=None):
    """Open STUDIO_STATE_DIR/secrets.enc (written by local/secrets.js) with STUDIO_SETTINGS_KEY.

    Returns {} when there is no file. Values are never printed or put in error messages.
    """
    environ = os.environ if environ is None else environ
    state_dir = environ.get("STUDIO_STATE_DIR", "").strip()
    path = os.path.join(state_dir, "secrets.enc") if state_dir else ""
    if not path or not os.path.exists(path):
        return {}
    key = environ.get("STUDIO_SETTINGS_KEY", "")
    if len(key) < 32:
        raise RuntimeError("Saved keys exist but STUDIO_SETTINGS_KEY is missing or too short.")
    try:
        with open(path, encoding="utf-8") as f:
            box = json.load(f)
        salt, nonce, ct, mac = (base64.b64decode(box[name]) for name in ("salt", "nonce", "ct", "mac"))
        raw = key.encode()
        enc = hmac.new(raw, b"enc" + salt, hashlib.sha256).digest()
        mac_key = hmac.new(raw, b"mac" + salt, hashlib.sha256).digest()
        if not hmac.compare_digest(hmac.new(mac_key, salt + nonce + ct, hashlib.sha256).digest(), mac):
            raise ValueError
        stream = b"".join(hmac.new(enc, nonce + i.to_bytes(4, "big"), hashlib.sha256).digest()
                          for i in range((len(ct) + 31) // 32))
        values = json.loads(bytes(a ^ b for a, b in zip(ct, stream)).decode("utf-8"))
        return {name: str(value) for name, value in values.items() if name in SECRET_NAMES and value}
    except Exception:
        raise RuntimeError("The saved keys could not be opened. Check STUDIO_SETTINGS_KEY.") from None


def apply_local_secrets(environ=None):
    """Make keys saved in the dashboard visible to this runner (they replace older environment values)."""
    environ = os.environ if environ is None else environ
    environ.update(read_local_secrets(environ))


def capture_settings(state, environ=None):
    environ = os.environ if environ is None else environ
    # Never copy an environment/config object wholesale: it contains credentials.
    values = {name: environ.get(name, "").strip() for name in VISIBLE_SETTINGS}
    for name in VISIBLE_SETTINGS:
        if name.startswith("OPENAI_MODEL") and not values[name]:
            values[name] = "gpt-4.1-mini"
    run_number = int(environ.get("GITHUB_RUN_NUMBER") or 0)
    previous = state.get("connection_settings", {})
    # Without a GitHub run number (local server) there is nothing to compare: always update.
    if run_number > 0 and run_number < previous.get("run_number", 0):
        return  # A delayed older job must not replace a newer settings snapshot.
    state["connection_settings"] = {"values": values, "updated_at": now_iso(), "run_number": run_number}
