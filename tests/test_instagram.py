"""Instagram client tests with a fake HTTP layer (no network)."""
import io
import json
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from PIL import Image

import instagram
from config import WorkflowError
from studio.service import safe_error

CONFIG = SimpleNamespace(fb_graph_version="v23.0", fb_page_access_token="TOKEN", ig_user_id="IG1")
BASE = "https://graph.facebook.com/v23.0"


class Response:
    def __init__(self, body, status=200):
        self.status_code = status
        self.ok = status < 400
        self.text = json.dumps(body)
        self._body = body

    def json(self):
        return self._body


class FakeHTTP:
    """Records every call and answers from a queue."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.calls = []

    def post(self, url, **kwargs):
        self.calls.append(("POST", url, kwargs))
        return self.answers.pop(0)

    def get(self, url, **kwargs):
        self.calls.append(("GET", url, kwargs))
        return self.answers.pop(0)


def fake(*answers):
    http = FakeHTTP(*answers)
    return http, patch.multiple(instagram.requests, post=http.post, get=http.get)


class InstagramClientTest(TestCase):
    def test_photo_container(self):
        http, p = fake(Response({"id": "C1"}))
        with p:
            self.assertEqual(instagram.create_photo_container(CONFIG, "https://x/a.jpg", "Hi"), "C1")
        method, url, kw = http.calls[0]
        self.assertEqual((method, url), ("POST", f"{BASE}/IG1/media"))
        self.assertEqual(kw["data"], {"image_url": "https://x/a.jpg", "caption": "Hi", "access_token": "TOKEN"})

    def test_reel_container_by_link(self):
        http, p = fake(Response({"id": "C2"}))
        with p:
            self.assertEqual(instagram.create_reel_container(CONFIG, "Cap", video_url="https://x/v.mp4"), "C2")
        data = http.calls[0][2]["data"]
        self.assertEqual(data["media_type"], "REELS")
        self.assertEqual(data["video_url"], "https://x/v.mp4")
        self.assertNotIn("upload_type", data)

    def test_resumable_upload(self):
        http, p = fake(Response({"id": "C3"}), Response({"success": True}))
        with p:
            self.assertEqual(instagram.create_reel_from_bytes(CONFIG, "Cap", b"12345"), "C3")
        create, upload = http.calls
        self.assertEqual(create[2]["data"]["upload_type"], "resumable")
        self.assertEqual(create[2]["data"]["media_type"], "REELS")
        self.assertNotIn("video_url", create[2]["data"])
        self.assertEqual(upload[1], "https://rupload.facebook.com/ig-api-upload/v23.0/C3")
        self.assertEqual(upload[2]["headers"], {"Authorization": "OAuth TOKEN", "offset": "0", "file_size": "5"})
        self.assertEqual(upload[2]["data"], b"12345")

    def test_status(self):
        http, p = fake(Response({"status_code": "IN_PROGRESS"}), Response({"status_code": "FINISHED"}),
                       Response({"status_code": "WEIRD"}))
        with p:
            self.assertEqual(instagram.container_status(CONFIG, "C1"), "IN_PROGRESS")
            self.assertEqual(instagram.container_status(CONFIG, "C1"), "FINISHED")
            with self.assertRaises(WorkflowError):
                instagram.container_status(CONFIG, "C1")
        method, url, kw = http.calls[0]
        self.assertEqual((method, url), ("GET", f"{BASE}/C1"))
        self.assertEqual(kw["params"], {"fields": "status_code", "access_token": "TOKEN"})

    def test_publish_and_permalink(self):
        http, p = fake(Response({"id": "M1"}), Response({"permalink": "https://www.instagram.com/p/abc/"}))
        with p:
            self.assertEqual(instagram.publish_container(CONFIG, "C1"), "M1")
            self.assertEqual(instagram.permalink(CONFIG, "M1"), "https://www.instagram.com/p/abc/")
        publish, link = http.calls
        self.assertEqual(publish[1], f"{BASE}/IG1/media_publish")
        self.assertEqual(publish[2]["data"], {"creation_id": "C1", "access_token": "TOKEN"})
        self.assertEqual((link[0], link[1]), ("GET", f"{BASE}/M1"))
        self.assertEqual(link[2]["params"]["fields"], "permalink")

    def test_error_and_missing_account(self):
        body = {"error": {"code": 100, "error_subcode": 2207052}}
        http, p = fake(Response(body, 400))
        with p, self.assertRaises(WorkflowError) as error:
            instagram.create_photo_container(CONFIG, "https://x/a.jpg", "Hi")
        self.assertTrue(str(error.exception).startswith("Instagram"))
        self.assertEqual(safe_error(error.exception),
                         "Instagram could not fetch the photo or video link. Try again later.")
        with self.assertRaises(WorkflowError):
            instagram.create_photo_container(SimpleNamespace(**{**vars(CONFIG), "ig_user_id": ""}), "u", "c")

    def test_caption_limit(self):
        self.assertEqual(instagram.CAPTION_LIMIT, 2200)


def image_bytes(size, mode="RGB", fmt="PNG"):
    out = io.BytesIO()
    Image.new(mode, size, "red").save(out, fmt)
    return out.getvalue()


class PrepareJpegTest(TestCase):
    def test_pads_tall_9_16_photo_to_4_5(self):
        data = instagram.prepare_jpeg(image_bytes((900, 1600)))
        image = Image.open(io.BytesIO(data))
        self.assertEqual(image.format, "JPEG")
        self.assertEqual(image.size, (1280, 1600))
        self.assertGreaterEqual(image.width / image.height, 0.8)
        self.assertLess(len(data), 8 * 1024 * 1024)
        # The photo stays in the middle, padding goes to the sides.
        self.assertGreater(image.getpixel((640, 800))[0], 200)
        self.assertGreater(image.getpixel((5, 800))[1], 200)

    def test_pads_wide_photo(self):
        image = Image.open(io.BytesIO(instagram.prepare_jpeg(image_bytes((3000, 1000), "RGBA"))))
        self.assertLessEqual(image.width / image.height, 1.91)
        self.assertEqual(image.width, 3000)

    def test_keeps_allowed_shape(self):
        image = Image.open(io.BytesIO(instagram.prepare_jpeg(image_bytes((1000, 1000)))))
        self.assertEqual(image.size, (1000, 1000))

    def test_rejects_non_image(self):
        with self.assertRaises(WorkflowError):
            instagram.prepare_jpeg(b"not an image")


def ig(code, subcode=None):
    error = {"code": code}
    if subcode is not None:
        error["error_subcode"] = subcode
    return WorkflowError(f"Instagram publish failed (400): {json.dumps({'error': error})}")


class SafeErrorTest(TestCase):
    FETCH = "Instagram could not fetch the photo or video link. Try again later."
    SHAPE = "Instagram did not accept the photo shape. It must be between 4:5 (tall) and 1.91:1 (wide)."
    VIDEO = "Instagram did not accept the video format. Use an MP4 or MOV video (H.264, AAC audio)."
    CAPTION = "The caption is too long for Instagram. Keep it under 2,200 characters."
    LIMIT = "Instagram's daily posting limit was reached. Try again tomorrow."

    def test_messages(self):
        cases = [
            (ig(190), "Instagram access token is invalid or expired. Update the Page token in Settings."),
            (ig(9004), self.FETCH), (ig(9004, 2207052), self.FETCH), (ig(100, 2207052), self.FETCH),
            (ig(36003), self.SHAPE), (ig(100, 2207009), self.SHAPE),
            (ig(36001), "Instagram did not accept the photo format. Use a JPEG photo."),
            (ig(352), self.VIDEO), (ig(100, 2207026), self.VIDEO),
            (ig(36004), self.CAPTION), (ig(100, 2207010), self.CAPTION),
            (ig(9), self.LIMIT), (ig(4, 2207042), self.LIMIT),
            (ig(100, 2207050), "The Instagram account is restricted. Check it in the Instagram app."),
            (ig(100), "Instagram rejected the request (code 100). Check the account link and permissions."),
            (WorkflowError("Instagram status check failed: unknown status"),
             "Instagram rejected the request. Check the account link and permissions."),
        ]
        for error, message in cases:
            with self.subTest(error=str(error)):
                self.assertEqual(safe_error(error), message)

    def test_facebook_messages_unchanged(self):
        self.assertEqual(safe_error(Exception('Facebook post failed (400): {"error":{"code":190}}')),
                         "Facebook access token is invalid or expired. Update it in Settings.")
        self.assertEqual(safe_error(Exception('Facebook post failed (400): {"error":{"code":9004}}')),
                         "Facebook rejected the request (code 9004). Check page permissions and credentials.")
