import base64
import hashlib
import json
import re
from unittest import TestCase
from unittest.mock import patch

from studio import store as store_module
from studio.store import MEDIA_CHUNK, GitHubStore, MemoryStore, media_url


class FakeResponse:
    def __init__(self, status, data=None):
        self.status_code = status
        self.data = data

    def json(self):
        return self.data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


class FakeGitHub:
    """Just enough of the GitHub contents and git data APIs, with files kept in a dict."""
    def __init__(self):
        self.files = {}
        self.blobs = {}
        self.commits = 0
        self.conflict_once = True

    def __call__(self, method, path, **kwargs):
        body = kwargs.get("json")
        if method == "POST" and path == "/git/blobs":
            data = base64.b64decode(body["content"])
            sha = hashlib.sha1(data).hexdigest()
            self.blobs[sha] = data
            return FakeResponse(201, {"sha": sha})
        if method == "GET" and path == "/git/ref/heads/studio-state":
            return FakeResponse(200, {"object": {"sha": f"commit-{self.commits}"}})
        if method == "GET" and path.startswith("/git/commits/"):
            return FakeResponse(200, {"tree": {"sha": "tree"}})
        if method == "POST" and path == "/git/trees":
            self.pending = body["tree"]
            return FakeResponse(201, {"sha": "new-tree"})
        if method == "POST" and path == "/git/commits":
            assert body["parents"] == [f"commit-{self.commits}"]
            return FakeResponse(201, {"sha": "new-commit"})
        if method == "PATCH" and path == "/git/refs/heads/studio-state":
            assert body["force"] is False
            if self.conflict_once:  # Someone else committed first: the store must retry.
                self.conflict_once = False
                return FakeResponse(422)
            for entry in self.pending:
                if entry["sha"] is None:
                    self.files.pop(entry["path"])
                else:
                    self.files[entry["path"]] = self.blobs[entry["sha"]]
            self.commits += 1
            return FakeResponse(200, {})
        if method == "GET" and path.startswith("/contents/"):
            assert kwargs["params"] == {"ref": "studio-state"}
            name = path[len("/contents/"):]
            if name in self.files:
                data = self.files[name]
                return FakeResponse(200, {"size": len(data), "encoding": "base64",
                                          "content": base64.b64encode(data).decode()})
            names = sorted({p[len(name) + 1:].split("/")[0] for p in self.files if p.startswith(name + "/")})
            return FakeResponse(200, [{"name": n} for n in names]) if names else FakeResponse(404)
        raise AssertionError(f"Unexpected request {method} {path}")


def github_store():
    with patch.dict("os.environ", {"GITHUB_REPOSITORY": "owner/repo", "GITHUB_TOKEN": "test"}):
        store = GitHubStore()
    fake = FakeGitHub()
    store.api = fake
    store.files = fake.files
    return store


class MediaLinkTest(TestCase):
    def check_store(self, store):
        data = bytes(range(256)) * (MEDIA_CHUNK // 256) + b"tail"
        token = store.stage_media(data, "image/jpeg", ttl=600)
        self.assertRegex(token, r"^[0-9a-f]{32}$")
        manifest = json.loads(store.files[f"media/{token}/manifest.json"])
        self.assertEqual(manifest["type"], "image/jpeg")
        self.assertEqual(manifest["size"], len(data))
        self.assertEqual(manifest["parts"], 2)
        self.assertEqual(manifest["sha256"], hashlib.sha256(data).hexdigest())
        self.assertEqual(store.files[f"media/{token}/part-00.bin"], data[:MEDIA_CHUNK])
        self.assertEqual(store.files[f"media/{token}/part-01.bin"], b"tail")
        self.assertTrue(all(path.startswith(f"media/{token}/") for path in store.files))
        self.assertNotEqual(store.stage_media(b"video", "video/mp4"), token)

        self.assertTrue(store.remove_media(token))
        self.assertFalse(any(path.startswith(f"media/{token}/") for path in store.files))
        self.assertFalse(store.remove_media(token))
        for bad in ["../state", "A" * 32, token + "/x", None]:
            with self.assertRaises(ValueError):
                store.remove_media(bad)

    def test_memory_store_stages_and_removes(self):
        self.check_store(MemoryStore())

    def test_github_store_stages_and_removes_in_single_commits(self):
        store = github_store()
        self.check_store(store)
        self.assertEqual(store.api.commits, 3)  # stage, stage, remove

    def test_expired_media_is_cleaned_up(self):
        for store in (MemoryStore(), github_store()):
            with patch.object(store_module.time, "time", return_value=1000):
                old = store.stage_media(b"old", "image/jpeg", ttl=60)
                kept = store.stage_media(b"kept", "image/jpeg", ttl=3600)
            store.files["media/" + "f" * 32 + "/part-00.bin"] = b"broken, no manifest"
            with patch.object(store_module.time, "time", return_value=1100):
                self.assertEqual(store.cleanup_media(), 2)
                self.assertEqual(store.cleanup_media(), 0)
            self.assertFalse(any(old in path or "f" * 32 in path for path in store.files))
            self.assertIn(f"media/{kept}/manifest.json", store.files)
            # Staging a new file also clears what expired in the meantime.
            with patch.object(store_module.time, "time", return_value=5000):
                fresh = store.stage_media(b"fresh", "image/jpeg")
            self.assertEqual({path.split("/")[1] for path in store.files}, {fresh})

    def test_invalid_input_is_refused(self):
        store = MemoryStore()
        for args in [(b"x", "image/png"), (b"", "image/jpeg"), (b"x" * (50 * 1024 * 1024 + 1), "image/jpeg"),
                     (b"x", "image/jpeg", 10), (b"x", "image/jpeg", 100000)]:
            with self.assertRaises(ValueError):
                store.stage_media(*args)
        self.assertEqual(store.files, {})

    def test_public_url_from_gateway_address(self):
        token = "0123456789abcdef" * 2
        self.assertEqual(media_url("https://gateway.example/", token, "image/jpeg"),
                         f"https://gateway.example/media/{token}.jpg")
        self.assertEqual(media_url("https://gateway.example", token, "video/mp4"),
                         f"https://gateway.example/media/{token}.mp4")
        self.assertTrue(re.fullmatch(r"https://gateway\.example/media/[0-9a-f]{32}\.jpg",
                                     media_url("https://gateway.example", token, "image/jpeg")))
        for args in [("http://gateway.example", token, "image/jpeg"), ("https://g", "../x", "image/jpeg"),
                     ("https://g", token, "image/png")]:
            with self.assertRaises(ValueError):
                media_url(*args)

    def test_instagram_link_uses_env_gateway_with_fallback(self):
        from studio.media import DEFAULT_GATEWAY, MediaService
        service = object.__new__(MediaService)
        service.store = MemoryStore()
        with patch.dict("os.environ", {"STUDIO_GATEWAY_URL": "https://new.example"}):
            token, url = service._link(b"x", "image/jpeg", 3600)
        self.assertEqual(url, f"https://new.example/media/{token}.jpg")
        with patch.dict("os.environ", {}, clear=False) as env:
            env.pop("STUDIO_GATEWAY_URL", None)
            token, url = service._link(b"x", "image/jpeg", 3600)
        self.assertEqual(url, f"{DEFAULT_GATEWAY}/media/{token}.jpg")
