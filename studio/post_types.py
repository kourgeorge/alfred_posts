"""Post types: owner-defined kinds of post (e.g. "Arabic video", "Simulator posts"),
each built on one of the four fixed formats (image, video, question, news) with its
own caption prompt and Google Drive source. Formats stay in code; a post type is
configuration. Mirrors server/post_types.js."""
import re

from content import DEFAULT_PROMPTS
from studio.sources import source_list

FORMATS = ("image", "video", "question", "news")
TARGETS = ("facebook", "instagram")
POST_TYPE_LIMIT = 30
PROMPT_LIMIT = 8000
# The post types made from today's setup, one per format, in this order.
BUILT_IN = (("image", "Photo"), ("video", "Video"), ("question", "Question"), ("news", "News"))

NAME_ERROR = "Give the post type a name of 1–100 characters."
DUPLICATE_ERROR = "Another post type already has this name."
FORMAT_ERROR = "Choose a format: photo, video, question or news."
PROMPT_ERROR = "The prompt must contain 1–8,000 characters."
SOURCE_ERROR = "Choose a source of the same format as this post type."
TARGETS_ERROR = "Choose Facebook, Instagram, or both."
NEWS_INSTAGRAM_ERROR = "News posts share a link, which Instagram cannot post. Add Facebook to publish this post."
INSTAGRAM_CAPTION_ERROR = "The Instagram caption lines must be text of up to 2,000 characters."
INSTAGRAM_LINES_LIMIT = 2000
LIMIT_ERROR = "A maximum of 30 post types is supported."
MISSING_ERROR = "This post type no longer exists."
FORMAT_CHANGE_ERROR = "A post type keeps its format. Add a new post type for another format."
REVISION_ERROR = "This post type changed in another session. Discard your changes to load the saved version before editing again."

_ID = re.compile(r"[A-Za-z0-9_-]{1,100}", re.ASCII)


def valid_post_type_id(value):
    return isinstance(value, str) and bool(_ID.fullmatch(value))


def validate_post_type(value):
    """Check one post type from the dashboard. prompt, source_id and targets may be None (not given)."""
    name = str(value.get("name", "")).strip()
    if not name or len(name) > 100:
        raise ValueError(NAME_ERROR)
    fmt = value.get("format")
    if fmt not in FORMATS:
        raise ValueError(FORMAT_ERROR)
    prompt = value.get("prompt")
    if prompt is not None:
        if not isinstance(prompt, str):
            raise ValueError(PROMPT_ERROR)
        prompt = prompt.strip()
        if not prompt or len(prompt) > PROMPT_LIMIT:
            raise ValueError(PROMPT_ERROR)
    source_id = value.get("source_id")
    if fmt == "news" or source_id == "":
        source_id = None
    if source_id is not None and not valid_post_type_id(source_id):
        raise ValueError(SOURCE_ERROR)
    targets = value.get("targets")
    if targets is not None:
        if (not isinstance(targets, list) or not targets or not all(isinstance(t, str) and t in TARGETS for t in targets)
                or len(set(targets)) != len(targets)):
            raise ValueError(TARGETS_ERROR)
        targets = [t for t in TARGETS if t in targets]
        if fmt == "news" and "instagram" in targets and "facebook" not in targets:
            raise ValueError(NEWS_INSTAGRAM_ERROR)
    return {"name": name, "format": fmt, "prompt": prompt, "source_id": source_id, "targets": targets,
            "instagram_caption": validate_instagram_caption(value.get("instagram_caption"))}


def validate_instagram_caption(value):
    """None (not given or off), or {"separate": bool, "lines": text}: extra prompt lines for
    the Instagram caption (e.g. hashtags) and whether a post to both gets its own caption."""
    if value is None:
        return None
    lines = value.get("lines", "") if isinstance(value, dict) else None
    if not isinstance(lines, str) or len(lines.strip()) > INSTAGRAM_LINES_LIMIT:
        raise ValueError(INSTAGRAM_CAPTION_ERROR)
    separate = value.get("separate", False)
    if not isinstance(separate, bool):
        raise ValueError(INSTAGRAM_CAPTION_ERROR)
    lines = lines.strip()
    return {"separate": separate, "lines": lines} if (separate or lines) else None


def first_source_id(state, fmt):
    """The id of the first Drive source holding this format, or None (news has none)."""
    if fmt == "news":
        return None
    return next((s["id"] for s in source_list(state) if s.get("kind") == fmt), None)


def seed_post_types(state):
    """One post type per format, made from today's saved prompts and sources."""
    prompts = (state or {}).get("prompts") or {}
    revisions = (state or {}).get("prompt_revisions") or {}
    return [{"id": f"type-{fmt}", "name": name, "format": fmt,
             "prompt": prompts.get(fmt) or DEFAULT_PROMPTS[fmt],
             "source_id": first_source_id(state or {}, fmt), "targets": None,
             "revision": revisions.get(fmt, 0)} for fmt, name in BUILT_IN]


def post_type_list(state):
    """The saved list, or (until one is saved) the four made from today's setup."""
    if isinstance(state.get("post_types"), list):
        return state["post_types"]
    return seed_post_types(state)


def migrate_post_types(state):
    """Save the seeded list once, the first time the owner changes post types."""
    if not isinstance(state.get("post_types"), list):
        state["post_types"] = seed_post_types(state)
    return state["post_types"]


def resolve_post_type(types, fmt, post_type_id):
    """The chosen post type of this format, else the first of that format, else None."""
    of_format = [t for t in types if t.get("format") == fmt]
    return next((t for t in of_format if t.get("id") == post_type_id), of_format[0] if of_format else None)


def post_type_prompt(state, fmt, post_type_id=None):
    """The caption prompt for a post of this format and (optional) post type. Falls
    back to the format's saved prompt, then the built-in one. The automatic rules
    (accuracy, question choices and links, date, caption style) are added later."""
    chosen = resolve_post_type(post_type_list(state), fmt, post_type_id)
    return ((chosen or {}).get("prompt") or (state.get("prompts") or {}).get(fmt)
            or DEFAULT_PROMPTS[fmt])


def schedules_using_post_type(state, post_type_id):
    """The schedules that would use this post type (they pick by format until they choose one)."""
    types = post_type_list(state)
    return [s for s in state.get("schedules", [])
            if (resolve_post_type(types, s.get("type"), s.get("post_type_id")) or {}).get("id") == post_type_id]


def in_use_error(schedules):
    names = ", ".join(s["name"] for s in schedules)
    return f"This post type is used by: {names}. Change or delete those schedules first."


def save_post_type(state, command):
    """save_post_type: add or change one post type. Returns its id."""
    given = command.get("post_type") or {}
    value = validate_post_type(given)
    types = migrate_post_types(state)
    post_type_id = command.get("post_type_id") or command.get("id")
    if not valid_post_type_id(post_type_id):
        raise ValueError(MISSING_ERROR)
    lower = value["name"].lower()
    if any(t["id"] != post_type_id and str(t.get("name")).lower() == lower for t in types):
        raise ValueError(DUPLICATE_ERROR)
    if value["source_id"] is not None:
        source = next((s for s in source_list(state) if s.get("id") == value["source_id"]), None)
        if not source or source.get("kind") != value["format"]:
            raise ValueError(SOURCE_ERROR)
    source_id = value["source_id"] if value["source_id"] is not None else first_source_id(state, value["format"])
    existing = next((t for t in types if t["id"] == post_type_id), None)
    if existing:
        if existing["format"] != value["format"]:
            raise ValueError(FORMAT_CHANGE_ERROR)
        revision = command.get("revision")
        if type(revision) is not int or revision != existing.get("revision", 0):
            raise ValueError(REVISION_ERROR)
        existing.update(name=value["name"], prompt=value["prompt"] or existing["prompt"], source_id=source_id,
                        revision=existing.get("revision", 0) + 1)
        if "targets" in given:
            existing["targets"] = value["targets"]
        if "instagram_caption" in given:
            existing["instagram_caption"] = value["instagram_caption"]
    else:
        if command.get("post_type_id"):
            raise ValueError(MISSING_ERROR)
        if len(types) >= POST_TYPE_LIMIT:
            raise ValueError(LIMIT_ERROR)
        # A new post type starts with a copy of its format's built-in prompt, so it is never empty.
        types.append({"id": post_type_id, "name": value["name"], "format": value["format"],
                      "prompt": value["prompt"] or DEFAULT_PROMPTS[value["format"]], "source_id": source_id,
                      "targets": value["targets"], "instagram_caption": value["instagram_caption"], "revision": 0})
    return post_type_id


def delete_post_type(state, command):
    """delete_post_type: refused while a schedule still uses it."""
    types = migrate_post_types(state)
    item = next((t for t in types if t["id"] == command.get("post_type_id")), None)
    if not item:
        raise ValueError(MISSING_ERROR)
    users = schedules_using_post_type(state, item["id"])
    if users:
        raise ValueError(in_use_error(users))
    types.remove(item)


def sync_format_prompt(state, fmt, prompt):
    """After save_prompt for a format: keep the first post type of that format in step."""
    if not isinstance(state.get("post_types"), list):
        return
    chosen = resolve_post_type(state["post_types"], fmt, None)
    if chosen:
        chosen.update(prompt=prompt, revision=chosen.get("revision", 0) + 1)
