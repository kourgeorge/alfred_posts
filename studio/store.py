"""Private GitHub branch storage with optimistic, atomic state updates."""
import base64
import contextlib
import copy
import fcntl
import json
import hashlib
import math
import os
import re
import secrets
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

BRANCH = "studio-state"
FILE = "state.json"


def now_iso():
    return datetime.now(timezone.utc).isoformat()


# Temporary public media links (Instagram fetches photos and videos by URL).
# Files go to media/<128-bit random token>/ on the private branch, in the same
# 2 MiB part format as uploads; the gateway serves them at /media/<token>.jpg
# (or .mp4) until the manifest's expiry time, and never anything else.
MEDIA_CHUNK = 2 * 1024 * 1024
MEDIA_TYPES = {"image/jpeg": "jpg", "video/mp4": "mp4"}
MEDIA_LIMIT = 50 * 1024 * 1024
MEDIA_TOKEN = re.compile(r"[0-9a-f]{32}")
MEDIA_TTL = 3600
MEDIA_MAX_TTL = 24 * 3600


def media_url(gateway_url, token, content_type):
    """The public address the gateway serves this staged file at."""
    if not MEDIA_TOKEN.fullmatch(str(token)) or content_type not in MEDIA_TYPES:
        raise ValueError("Invalid media link.")
    base = str(gateway_url or "").rstrip("/")
    if not base.startswith("https://"):
        raise ValueError("The gateway address must start with https://.")
    return f"{base}/media/{token}.{MEDIA_TYPES[content_type]}"


class MediaLinks:
    """Shared staging logic; stores provide read_file, _list and _save."""

    def stage_media(self, data, content_type, ttl=MEDIA_TTL):
        if content_type not in MEDIA_TYPES:
            raise ValueError("Only JPEG photos and MP4 videos can be shared by link.")
        if not isinstance(data, (bytes, bytearray)) or not data or len(data) > MEDIA_LIMIT:
            raise ValueError("The media file is empty or too large.")
        if not isinstance(ttl, int) or not 60 <= ttl <= MEDIA_MAX_TTL:
            raise ValueError("The media link must last between 1 minute and 1 day.")
        data = bytes(data)
        token = secrets.token_hex(16)
        parts = math.ceil(len(data) / MEDIA_CHUNK)
        manifest = {"type": content_type, "size": len(data), "parts": parts,
                    "sha256": hashlib.sha256(data).hexdigest(), "expires_at": int(time.time()) + ttl}
        writes = {f"media/{token}/part-{i:02d}.bin": data[i * MEDIA_CHUNK:(i + 1) * MEDIA_CHUNK]
                  for i in range(parts)}
        writes[f"media/{token}/manifest.json"] = json.dumps(manifest).encode()
        try:
            expired = self._expired_media_files()
        except Exception:
            expired = []  # Clean-up is best effort; staging must still work.
        self._save(writes, expired, "Stage temporary media link")
        return token

    def remove_media(self, token):
        if not isinstance(token, str) or not MEDIA_TOKEN.fullmatch(token):
            raise ValueError("Invalid media link.")
        files = self._list(f"media/{token}") or []
        if not files:
            return False
        self._save({}, [f"media/{token}/{name}" for name in files], "Remove temporary media link")
        return True

    def cleanup_media(self):
        """Delete every expired (or broken) media folder; returns how many were removed."""
        expired = self._expired_media_files()
        if expired:
            self._save({}, expired, "Remove expired media links")
        return len({path.split("/")[1] for path in expired})

    def _expired_media_files(self, now=None):
        now = time.time() if now is None else now
        paths = []
        for token in self._list("media") or []:
            if not MEDIA_TOKEN.fullmatch(token):
                continue
            try:
                manifest = json.loads(self.read_file(f"media/{token}/manifest.json", 8192))
                expired = not isinstance(manifest.get("expires_at"), int) or manifest["expires_at"] <= now
            except Exception:
                expired = True  # Stages are one commit, so a broken folder is never half-written.
            if expired:
                paths += [f"media/{token}/{name}" for name in self._list(f"media/{token}") or []]
        return paths


PREVIEW_PREFIX = "data:image/jpeg;base64,"
PREVIEW_ID = re.compile(r"[A-Za-z0-9_-]{1,100}")


def preview_path(draft_id):
    return f"previews/{draft_id}.jpg"


def split_previews(state):
    """Move inline draft images out of state.json; returns {file path: JPEG bytes}.

    A moved draft gets preview=None and has_preview=True; the page fetches the
    image on demand from previews/<draft id>.jpg. Runs on every state write, so
    old drafts that still hold an inline image are migrated on the next change.
    """
    files = {}
    for draft in state.get("drafts", []):
        preview = draft.get("preview")
        if isinstance(preview, str) and preview.startswith(PREVIEW_PREFIX):
            try:
                data = base64.b64decode(preview[len(PREVIEW_PREFIX):], validate=True)
            except ValueError:
                data = b""
            if data and PREVIEW_ID.fullmatch(str(draft.get("id", ""))):
                files[preview_path(draft["id"])] = data
                draft["preview"] = None
                draft["has_preview"] = True
            else:
                draft["preview"] = None  # Unusable image: drop it rather than bloat state.json.
        elif draft.get("has_preview") and not draft.get("preview") and draft.get("status") == "deleted":
            draft["has_preview"] = False
    return files


def empty_state():
    return {"version": 1, "updated_at": now_iso(), "drafts": [], "schedules": [],
            "operations": [], "posted": {"image": [], "video": [], "question": [], "news": []}}


class GitHubStore(MediaLinks):
    def __init__(self):
        self.repo = os.environ["GITHUB_REPOSITORY"]
        self.base = f"https://api.github.com/repos/{self.repo}"
        self.session = requests.Session()
        self.session.headers.update({"Authorization": "Bearer " + os.environ["GITHUB_TOKEN"],
                                     "Accept": "application/vnd.github+json",
                                     "X-GitHub-Api-Version": "2022-11-28"})

    def api(self, method, path, **kwargs):
        response = self.session.request(method, self.base + path, timeout=60, **kwargs)
        if response.status_code not in (404, 409, 422):
            response.raise_for_status()
        return response

    def initialize(self):
        repo = self.api("GET", "").json()
        if not repo.get("private"):
            raise ValueError("The automation repository must be private to protect drafts and history.")
        if self.api("GET", f"/git/ref/heads/{BRANCH}").status_code != 404:
            return
        state = empty_state()
        # Optional import preserves history from the original command-line workflow.
        if os.environ.get("INITIAL_POSTED_HISTORY"):
            state["posted"] = json.loads(os.environ["INITIAL_POSTED_HISTORY"])
        tree = self.api("POST", "/git/trees", json={"tree": [{"path": FILE, "mode": "100644",
                       "type": "blob", "content": json.dumps(state, ensure_ascii=False)}]}).json()
        commit = self.api("POST", "/git/commits", json={"message": "Initialize private studio state",
                          "tree": tree["sha"], "parents": []}).json()
        response = self.api("POST", "/git/refs", json={"ref": f"refs/heads/{BRANCH}", "sha": commit["sha"]})
        if response.status_code == 422 and self.api("GET", f"/git/ref/heads/{BRANCH}").status_code == 200:
            return  # Another worker initialized the branch first.
        response.raise_for_status()

    def read(self):
        response = self.api("GET", f"/contents/{FILE}", params={"ref": BRANCH})
        response.raise_for_status()
        entry = response.json()
        if entry.get("encoding") == "base64":
            state = json.loads(base64.b64decode(entry["content"]))
        else:
            raw = self.api("GET", f"/git/blobs/{entry['sha']}")
            raw.raise_for_status()
            state = json.loads(base64.b64decode(raw.json()["content"]))
        return state, entry["sha"]

    def read_file(self, path, limit):
        response = self.api("GET", f"/contents/{path}", params={"ref": BRANCH})
        if response.status_code == 404:
            raise ValueError("The uploaded file is incomplete or unavailable. Upload it again.")
        response.raise_for_status()
        entry = response.json()
        if not isinstance(entry.get("size"), int) or entry["size"] > limit:
            raise ValueError("The uploaded file is too large.")
        if entry.get("encoding") != "base64":
            response = self.api("GET", f"/git/blobs/{entry['sha']}")
            response.raise_for_status()
            entry = response.json()
        data = base64.b64decode(entry["content"], validate=False)
        if len(data) > limit:
            raise ValueError("The uploaded file is too large.")
        return data

    def _list(self, path):
        """Names in a folder of the state branch, or None when it does not exist."""
        response = self.api("GET", f"/contents/{path}", params={"ref": BRANCH})
        if response.status_code == 404:
            return None
        response.raise_for_status()
        entries = response.json()
        return [entry["name"] for entry in entries] if isinstance(entries, list) else None

    def _save(self, writes, deletes, message):
        """Write and delete files on the state branch in one commit."""
        blobs = {}
        for path, data in writes.items():
            response = self.api("POST", "/git/blobs", json={"content": base64.b64encode(data).decode(),
                                                             "encoding": "base64"})
            response.raise_for_status()
            blobs[path] = response.json()["sha"]
        for attempt in range(8):
            ref = self.api("GET", f"/git/ref/heads/{BRANCH}")
            ref.raise_for_status()
            parent = ref.json()["object"]["sha"]
            commit = self.api("GET", f"/git/commits/{parent}")
            commit.raise_for_status()
            tree = [{"path": path, "mode": "100644", "type": "blob", "sha": sha} for path, sha in blobs.items()]
            tree += [{"path": path, "mode": "100644", "type": "blob", "sha": None} for path in deletes]
            response = self.api("POST", "/git/trees", json={"base_tree": commit.json()["tree"]["sha"], "tree": tree})
            response.raise_for_status()
            response = self.api("POST", "/git/commits", json={"message": message,
                                "tree": response.json()["sha"], "parents": [parent]})
            response.raise_for_status()
            response = self.api("PATCH", f"/git/refs/heads/{BRANCH}",
                                json={"sha": response.json()["sha"], "force": False})
            if response.status_code in (409, 422):
                time.sleep(min(0.4 * (attempt + 1), 2))
                continue
            response.raise_for_status()
            return
        raise RuntimeError("State is busy. Please try again after the current operation finishes.")

    def change(self, mutate):
        # mutate must only change state, never make external calls: it may be retried.
        for attempt in range(8):
            state, sha = self.read()
            result = mutate(state)
            state["updated_at"] = now_iso()
            previews = split_previews(state)
            if previews:
                self._save(previews, [], "Save draft previews")
            payload = base64.b64encode(json.dumps(state, ensure_ascii=False).encode()).decode()
            response = self.api("PUT", f"/contents/{FILE}", json={"branch": BRANCH,
                                "sha": sha, "content": payload, "message": "Update studio state"})
            if response.status_code in (409, 422):
                time.sleep(min(0.4 * (attempt + 1), 2))
                continue
            response.raise_for_status()
            return result
        raise RuntimeError("State is busy. Please try again after the current operation finishes.")


class FileStore(MediaLinks):
    """State kept in a local directory (state.json plus previews/, uploads/, media/).

    change() holds an exclusive flock for the whole read-modify-write and
    writes through a temporary file and an atomic rename, so concurrent
    processes never lose updates or act on the same draft twice.
    """

    def __init__(self, root=None):
        self.root = Path(root or os.environ["STUDIO_STATE_DIR"])
        self._local = threading.local()
        self._thread_lock = threading.RLock()

    def _path(self, path):
        parts = str(path).split("/")
        if not path or any(p in ("", ".", "..") for p in parts) or str(path).startswith("/"):
            raise ValueError("Invalid file path.")
        return self.root.joinpath(*parts)

    @contextlib.contextmanager
    def _lock(self):
        """Exclusive lock across processes; re-entrant within one thread."""
        with self._thread_lock:
            depth = getattr(self._local, "depth", 0)
            if depth:
                self._local.depth = depth + 1
                try:
                    yield
                finally:
                    self._local.depth -= 1
                return
            self.root.mkdir(parents=True, exist_ok=True)
            fd = os.open(self.root / ".lock", os.O_RDWR | os.O_CREAT, 0o600)
            try:
                fcntl.flock(fd, fcntl.LOCK_EX)
                self._local.depth = 1
                try:
                    yield
                finally:
                    self._local.depth = 0
            finally:
                os.close(fd)  # Closing releases the flock.

    def _write_atomic(self, target, data):
        target.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=target.parent, prefix=".tmp-")
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            os.chmod(tmp, 0o600)
            os.replace(tmp, target)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise

    def initialize(self):
        with self._lock():
            self.root.mkdir(parents=True, exist_ok=True)
            os.chmod(self.root, 0o700)
            target = self.root / FILE
            if target.exists():
                return
            state = empty_state()
            if os.environ.get("INITIAL_POSTED_HISTORY"):
                state["posted"] = json.loads(os.environ["INITIAL_POSTED_HISTORY"])
            self._write_atomic(target, json.dumps(state, ensure_ascii=False).encode())

    def _read_state(self):
        target = self.root / FILE
        raw = target.read_bytes()
        return json.loads(raw), hashlib.sha1(raw).hexdigest()

    def read(self):
        # Writers replace the file atomically, so a reader needs no lock.
        return self._read_state()

    def read_file(self, path, limit):
        target = self._path(path)
        try:
            size = target.stat().st_size
            if size > limit:
                raise ValueError("The uploaded file is too large.")
            data = target.read_bytes()
        except (FileNotFoundError, NotADirectoryError, IsADirectoryError):
            raise ValueError("The uploaded file is incomplete or unavailable. Upload it again.")
        if len(data) > limit:
            raise ValueError("The uploaded file is too large.")
        return data

    def _list(self, path):
        folder = self._path(path.rstrip("/"))
        if not folder.is_dir():
            return None
        names = sorted(p.name for p in folder.iterdir() if not p.name.startswith(".tmp-"))
        return names or None

    def _save(self, writes, deletes, message):
        with self._lock():
            for path in deletes:
                target = self._path(path)
                try:
                    target.unlink()
                except (FileNotFoundError, IsADirectoryError):
                    continue
                parent = target.parent
                while parent != self.root:  # Drop folders left empty, like git does.
                    try:
                        parent.rmdir()
                    except OSError:
                        break
                    parent = parent.parent
            for path, data in writes.items():
                self._write_atomic(self._path(path), bytes(data))

    def change(self, mutate):
        with self._lock():
            state, _ = self._read_state()
            result = mutate(state)
            state["updated_at"] = now_iso()
            previews = split_previews(state)
            if previews:
                self._save(previews, [], "Save draft previews")
            self._write_atomic(self.root / FILE, json.dumps(state, ensure_ascii=False).encode())
            return result


class MemoryStore(MediaLinks):
    """Test store; mirrors transaction isolation without network requests."""
    def __init__(self, state=None):
        self.state = state or empty_state()
        self.files = {}

    def read_file(self, path, limit):
        if path not in self.files:
            raise ValueError("The uploaded file is incomplete or unavailable. Upload it again.")
        if len(self.files[path]) > limit:
            raise ValueError("The uploaded file is too large.")
        return self.files[path]

    def _list(self, path):
        prefix = path.rstrip("/") + "/"
        names = {name[len(prefix):].split("/")[0] for name in self.files if name.startswith(prefix)}
        return sorted(names) or None

    def _save(self, writes, deletes, message):
        for path in deletes:
            self.files.pop(path, None)
        self.files.update(writes)

    def read(self):
        return copy.deepcopy(self.state), "test"

    def change(self, mutate):
        state = copy.deepcopy(self.state)
        result = mutate(state)
        state["updated_at"] = now_iso()
        self._save(split_previews(state), [], "Save draft previews")
        self.state = state
        return result
