"""Prepare content using the existing scripts, then publish the same source."""
import base64
import hashlib
import io
import os
import time
from urllib.parse import urlparse

import requests
from PIL import Image, ImageOps

import content
import drive
import facebook
import instagram
from config import WorkflowError
from studio.uploads import Uploads, validate_description, validate_media
from studio.news import NewsService, public_url
from studio.store import media_url

# The public gateway that serves temporary media links (STUDIO.md "Password gateway").
DEFAULT_GATEWAY = "https://alfred-studio-gateway.kourgeorge.workers.dev"
VIDEO_LINK_TTL = 6 * 3600  # Reels may take a while; the link is removed once Instagram finishes.


class InstagramUncertain(Exception):
    """Instagram was asked to publish but did not confirm; never retry it blindly."""
    uncertain = True


def digest(data):
    return hashlib.sha256(data).hexdigest()


def google_image(url):
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname or not any(parsed.hostname.endswith(suffix) for suffix in
                                           (".googleusercontent.com", ".ggpht.com", ".google.com")):
        raise ValueError("The question image must come from Google Forms.")
    response = requests.get(url, timeout=60)
    response.raise_for_status()
    if len(response.content) > 20 * 1024 * 1024:
        raise ValueError("The question image is too large.")
    return response.content


def thumbnail(data):
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        img.thumbnail((720, 480))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=65)
        return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
    except (OSError, ValueError):
        return None


class MediaService:
    def __init__(self, config, uploads=None):
        self.config = config
        self.store = uploads  # Also stages the temporary public links Instagram fetches.
        self.uploads = Uploads(uploads) if uploads else None
        self.sleep = time.sleep

    def check_upload(self, post_type, upload_id):
        item, data = self.uploads.read(upload_id)
        if item["type"] != post_type:
            raise ValueError("The uploaded file does not match the selected post format.")
        validate_media(item, data)
        preview = thumbnail(data) if post_type == "image" else None
        if post_type == "image" and not preview:
            raise ValueError("This image could not be previewed. Choose a different image.")
        source = {"key": f"upload:{upload_id}", "upload_id": upload_id, "name": item["name"],
                  "sha256": item["sha256"], "size": item["size"], "mime": item["mime"], "parts": item["parts"]}
        return source, preview

    def prepare_upload(self, post_type, upload_id, description, prompt=None):
        description = validate_description(description)
        source, preview = self.check_upload(post_type, upload_id)
        text = content.generate_upload_post_text(self.config, post_type, description, system_prompt=prompt)
        return {"source": {**source, "description": description}, "text": text, "preview": preview}

    def prepare_upload_text(self, post_type, upload_id, text, description=None):
        """An upload whose caption was already written and approved (the Telegram bot)."""
        source, preview = self.check_upload(post_type, upload_id)
        source["origin"] = "telegram"
        if description:
            source["description"] = validate_description(description)
        return {"source": source, "text": text, "preview": preview}

    def prepare(self, post_type, posted, prompt=None, *, selection_prompt=None, folder_id=None):
        """folder_id: the chosen Drive source's folder; empty means the old setting in config."""
        c = self.config
        if post_type == "news":
            return NewsService(c).prepare(posted, prompt=prompt, selection_prompt=selection_prompt)
        if post_type == "question":
            item = drive.pick_question(c, posted_ids=set(posted), folder_id=folder_id)
            data = google_image(item["question"]["image"])
            source = {"key": drive.question_key(item), "form_id": item["form_id"],
                      "question_id": item["question_id"], "name": item["form_title"],
                      "question": item["question"]["text"], "answers": item["answers"],
                      "url": f"https://docs.google.com/forms/d/{item['form_id']}/edit"}
            text = content.generate_question_post_text(c, item, system_prompt=prompt)
        else:
            item = (drive.pick_video if post_type == "video" else drive.pick_image)(
                c, posted_ids=set(posted), folder_id=folder_id)
            data = drive.download_drive_file(c, item["id"])
            source = {"key": item["id"], "id": item["id"], "name": item["name"],
                      "url": f"https://drive.google.com/file/d/{item['id']}/view"}
            text = (content.generate_video_post_text(c, item["name"], system_prompt=prompt) if post_type == "video"
                    else content.generate_image_post_text(c, item["id"], item["name"], system_prompt=prompt))
        source["sha256"] = digest(data)
        return {"source": source, "text": text, "preview": None if post_type == "video" else thumbnail(data)}

    def instagram_caption(self, post_type, text, lines):
        """A separate Instagram caption made from the shared one and the post type's Instagram lines."""
        return content.generate_instagram_caption(self.config, post_type, text, lines)

    def download(self, draft):
        source = draft["source"]
        if draft["type"] == "news":
            if not public_url(source.get("url")):
                raise ValueError("The news source URL is invalid. Generate a new draft.")
            data = source["url"].encode()
        elif source.get("upload_id"):
            item, data = self.uploads.read(source["upload_id"])
            if item["type"] != draft["type"]:
                raise ValueError("The uploaded file does not match this draft.")
        elif draft["type"] == "question":
            form = drive.build_forms_service(self.config).forms().get(formId=source["form_id"]).execute()
            item = next((x for x in drive._questions_with_images(form)
                         if x["question_id"] == source["question_id"]), None)
            if not item or item["question"]["text"] != source["question"] or item["answers"] != source["answers"]:
                raise ValueError("This question changed in Google Forms. Please generate a new draft.")
            data = google_image(item["question"]["image"])
        else:
            data = drive.download_drive_file(self.config, source["id"])
        if digest(data) != source["sha256"]:
            raise ValueError("The source media changed after preview. Please generate a new draft.")
        return data

    def publish(self, draft, data):
        if draft["type"] == "news":
            return facebook.post_link_to_page(self.config, draft["source"]["url"], draft["text"])
        if draft["type"] == "video":
            return facebook.post_video_to_page(self.config, data, draft["text"])
        return facebook.post_photo_to_page(self.config, data, draft["text"])

    def video_status(self, video_id):
        c = self.config
        r = requests.get(f"https://graph.facebook.com/{c.fb_graph_version}/{video_id}",
                         headers={"Authorization": "Bearer " + c.fb_page_access_token},
                         params={"fields": "id,permalink_url,status"}, timeout=30)
        r.raise_for_status()
        return r.json()

    # Instagram. Photos must come from a public link; Reels are sent as bytes when
    # Meta allows it, otherwise from a temporary link too.
    def _link(self, data, content_type, ttl):
        if self.store is None:
            raise ValueError("Instagram needs the studio storage to share the media by link.")
        token = self.store.stage_media(data, content_type, ttl)
        gateway = os.environ.get("STUDIO_GATEWAY_URL") or DEFAULT_GATEWAY
        return token, media_url(gateway, token, content_type)

    def remove_media(self, token):
        try:
            self.store.remove_media(token)
        except Exception:
            pass  # Links expire on their own; removing early is only tidier.

    def publish_instagram(self, draft, data):
        """Returns {status: published|processing, container_id, id, url, media_token}.
        An error before the publish request means nothing was posted; an error
        during it is raised as InstagramUncertain."""
        c, caption = self.config, draft.get("instagram_text") or draft["text"]
        if draft["type"] == "video":
            token = None
            try:
                container = instagram.create_reel_from_bytes(c, caption, data)
            except Exception:
                # Byte uploads need "Facebook Login for Business"; fall back to a link.
                token, url = self._link(data, "video/mp4", VIDEO_LINK_TTL)
                try:
                    container = instagram.create_reel_container(c, caption, video_url=url)
                except Exception:
                    self.remove_media(token)
                    raise
            # Reels take time to process; the service publishes them once FINISHED.
            return {"status": "processing", "container_id": container, "id": None, "url": None,
                    "media_token": token}
        token, url = self._link(instagram.prepare_jpeg(data), "image/jpeg", 3600)
        try:
            container = instagram.create_photo_container(c, url, caption)
            status = instagram.container_status(c, container)
            for _ in range(10):
                if status != "IN_PROGRESS":
                    break
                self.sleep(3)
                status = instagram.container_status(c, container)
            if status != "FINISHED":
                raise WorkflowError(f"Instagram photo was not ready (status {status}).")
            result = self.finish_instagram(container)
        finally:
            self.remove_media(token)
        return {"status": "published", "container_id": container, "media_token": None, **result}

    def finish_instagram(self, container_id):
        """Publish a FINISHED container; returns {id, url}."""
        try:
            media_id = instagram.publish_container(self.config, container_id)
        except Exception as error:
            raise InstagramUncertain(str(error)) from error
        try:
            link = instagram.permalink(self.config, media_id)
        except Exception:
            link = None  # The post is live; only its link is missing.
        return {"id": media_id, "url": link if link and link.startswith("https://www.instagram.com/") else None}

    def instagram_status(self, container_id):
        return instagram.container_status(self.config, container_id)

    def instagram_stats(self, media_id):
        return instagram.media_stats(self.config, media_id)
