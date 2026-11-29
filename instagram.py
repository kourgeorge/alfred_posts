"""Instagram publishing through the Facebook Graph API (Page token).

Instagram posts are made in two steps: create a media "container", wait until
its status is FINISHED, then publish it. Photos must come from a public link;
videos (Reels) can come from a link or be sent as bytes (resumable upload).
"""

import io

import requests

from config import Config, WorkflowError

CAPTION_LIMIT = 2200
MAX_JPEG_BYTES = 8 * 1024 * 1024
MIN_RATIO = 4 / 5      # tallest allowed shape (width / height)
MAX_RATIO = 1.91       # widest allowed shape
STATUSES = ("IN_PROGRESS", "FINISHED", "ERROR", "EXPIRED", "PUBLISHED")


def _base(config: Config) -> str:
    return f"https://graph.facebook.com/{config.fb_graph_version}"


def _user_id(config: Config) -> str:
    user_id = getattr(config, "ig_user_id", None)
    if not user_id:
        raise WorkflowError("Instagram account ID (IG_USER_ID) is not set.")
    return user_id


def _check(response, what: str) -> dict:
    if not response.ok:
        raise WorkflowError(f"Instagram {what} failed ({response.status_code}): {response.text}")
    return response.json()


def _create(config: Config, data: dict) -> str:
    data = {**data, "access_token": config.fb_page_access_token}
    response = requests.post(f"{_base(config)}/{_user_id(config)}/media", data=data, timeout=60)
    body = _check(response, "media container")
    if not body.get("id"):
        raise WorkflowError("Instagram media container failed: no container ID returned.")
    return body["id"]


def create_photo_container(config: Config, image_url: str, caption: str) -> str:
    """Create a photo container from a public JPEG link. Returns the container ID."""
    return _create(config, {"image_url": image_url, "caption": caption})


def create_reel_container(config: Config, caption: str, video_url: str | None = None) -> str:
    """Create a Reel container. With video_url, Instagram fetches the video;
    without it, the container waits for bytes from upload_video()."""
    data = {"media_type": "REELS", "caption": caption}
    if video_url:
        data["video_url"] = video_url
    else:
        data["upload_type"] = "resumable"
    return _create(config, data)


def upload_video(config: Config, container_id: str, video_bytes: bytes) -> dict:
    """Send the video bytes for a resumable Reel container in one request."""
    response = requests.post(
        f"https://rupload.facebook.com/ig-api-upload/{config.fb_graph_version}/{container_id}",
        headers={
            "Authorization": f"OAuth {config.fb_page_access_token}",
            "offset": "0",
            "file_size": str(len(video_bytes)),
        },
        data=video_bytes,
        timeout=300,
    )
    return _check(response, "video upload")


def create_reel_from_bytes(config: Config, caption: str, video_bytes: bytes) -> str:
    """Create a resumable Reel container and upload the bytes. Returns the container ID."""
    container_id = create_reel_container(config, caption)
    upload_video(config, container_id, video_bytes)
    return container_id


def container_status(config: Config, container_id: str) -> str:
    """Return IN_PROGRESS, FINISHED, ERROR, EXPIRED or PUBLISHED."""
    response = requests.get(
        f"{_base(config)}/{container_id}",
        params={"fields": "status_code", "access_token": config.fb_page_access_token},
        timeout=60,
    )
    status = _check(response, "status check").get("status_code")
    if status not in STATUSES:
        raise WorkflowError(f"Instagram status check failed: unknown status {status!r}.")
    return status


def publish_container(config: Config, container_id: str) -> str:
    """Publish a FINISHED container. Returns the Instagram media ID."""
    response = requests.post(
        f"{_base(config)}/{_user_id(config)}/media_publish",
        data={"creation_id": container_id, "access_token": config.fb_page_access_token},
        timeout=60,
    )
    body = _check(response, "publish")
    if not body.get("id"):
        raise WorkflowError("Instagram publish failed: no media ID returned.")
    return body["id"]


def permalink(config: Config, media_id: str) -> str | None:
    """Return the public link of a published post, if Instagram gives one."""
    response = requests.get(
        f"{_base(config)}/{media_id}",
        params={"fields": "permalink", "access_token": config.fb_page_access_token},
        timeout=60,
    )
    return _check(response, "permalink").get("permalink")


def prepare_jpeg(image_bytes: bytes) -> bytes:
    """Make a photo Instagram accepts: JPEG, shape between 4:5 and 1.91:1
    (padded with white, never cropped) and smaller than 8 MB."""
    from PIL import Image, ImageOps

    try:
        image = Image.open(io.BytesIO(image_bytes))
        image = ImageOps.exif_transpose(image)
    except Exception as error:
        raise WorkflowError("Instagram photo could not be read as an image.") from error
    if image.mode in ("RGBA", "LA", "P"):
        image = image.convert("RGBA")
        background = Image.new("RGB", image.size, "white")
        background.paste(image, mask=image.getchannel("A"))
        image = background
    else:
        image = image.convert("RGB")

    width, height = image.size
    ratio = width / height
    if ratio < MIN_RATIO:
        new_size = (-(-height * 4 // 5), height)   # widen to 4:5 (round up)
    elif ratio > MAX_RATIO:
        new_size = (width, -(-width * 100 // 191))  # heighten to 1.91:1 (round up)
    else:
        new_size = (width, height)
    if new_size != (width, height):
        canvas = Image.new("RGB", new_size, "white")
        canvas.paste(image, ((new_size[0] - width) // 2, (new_size[1] - height) // 2))
        image = canvas

    quality = 90
    while True:
        out = io.BytesIO()
        image.save(out, "JPEG", quality=quality, optimize=True)
        data = out.getvalue()
        if len(data) <= MAX_JPEG_BYTES:
            return data
        if quality > 50:
            quality -= 10
        else:
            image = image.resize((max(1, image.width * 3 // 4), max(1, image.height * 3 // 4)))


STATS_METRICS = "reach,views,saved,shares"


class InsightsPermissionError(WorkflowError):
    """Instagram refused the insights because instagram_manage_insights is missing."""


def media_stats(config: Config, media_id: str) -> dict:
    """Likes, comments (media fields) and reach / views / saved / shares (insights)
    of one published post. Photos and Reels use the same metrics; Reels count
    plays as views. Raises InsightsPermissionError only when the likes and
    comments were read but the insights need instagram_manage_insights."""
    params = {"access_token": config.fb_page_access_token}
    response = requests.get(f"{_base(config)}/{media_id}",
                            params={**params, "fields": "like_count,comments_count"}, timeout=60)
    body = _check(response, "stats")
    stats = {"like_count": body.get("like_count"), "comments_count": body.get("comments_count")}
    response = requests.get(f"{_base(config)}/{media_id}/insights",
                            params={**params, "metric": STATS_METRICS}, timeout=60)
    if not response.ok:
        text = response.text or ""
        if response.status_code in (400, 403) and ("instagram_manage_insights" in text or '"code":10' in text
                                                  or '"code": 10' in text or '"code":200' in text
                                                  or '"code": 200' in text):
            error = InsightsPermissionError("Stats need the instagram_manage_insights permission")
            error.partial = stats
            raise error
        raise WorkflowError(f"Instagram insights failed ({response.status_code}): {text}")
    for item in response.json().get("data", []):
        values = item.get("values") or [{}]
        value = item.get("total_value", {}).get("value", values[0].get("value"))
        if item.get("name") in STATS_METRICS.split(","):
            stats[item["name"]] = value
    return stats
