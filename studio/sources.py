"""Named Google Drive sources: shared folders the owner adds in Settings, each for one
post type. Schedules and the composer pick one by id. Mirrors server/sources.js."""
import re

from studio.scheduler import TYPES

SOURCE_LIMIT = 30
NAME_ERROR = "Give the source a name of 1–100 characters."
LINK_ERROR = "Paste a Google Drive folder link (https://drive.google.com/drive/folders/…) or a folder ID."
KIND_ERROR = "Choose whether this source holds photos, videos, or question forms."
LIMIT_ERROR = "A maximum of 30 sources is supported."
MISSING_ERROR = "This source no longer exists."
CHOOSE_ERROR = "Choose a source for this post format."

_FOLDER_ID = r"[A-Za-z0-9_-]{10,200}"
# A folder share link, also the /u/0/ form and with ?usp=sharing or other query text.
_LINK = re.compile(rf"https://drive\.google\.com/drive/(?:u/[0-9]{{1,2}}/)?folders/({_FOLDER_ID})/?(?:[?#][!-~]*)?", re.ASCII)
_BARE = re.compile(rf"({_FOLDER_ID})", re.ASCII)
_SOURCE_ID = re.compile(r"[A-Za-z0-9_-]{1,100}", re.ASCII)

# The three old settings, in the order they become sources.
LEGACY = (
    ("image", "DRIVE_FOLDER_ID", "Photos"),
    ("video", "DRIVE_FOLDER_ID_VIDEO", "Videos"),
    ("question", "DRIVE_FOLDER_ID_QUESTIONS", "Questions"),
)


def parse_drive_folder(value):
    """The folder ID inside a Drive folder share link, or a bare folder ID. Anything else is refused."""
    if not isinstance(value, str):
        raise ValueError(LINK_ERROR)
    text = value.strip()
    match = _LINK.fullmatch(text) or _BARE.fullmatch(text)
    if not match:
        raise ValueError(LINK_ERROR)
    return match.group(1)


def folder_link(folder_id):
    return f"https://drive.google.com/drive/folders/{folder_id}"


def valid_source_id(value):
    return isinstance(value, str) and bool(_SOURCE_ID.fullmatch(value))


def validate_source(value):
    name = str(value.get("name", "")).strip()
    if not name or len(name) > 100:
        raise ValueError(NAME_ERROR)
    kind = value.get("kind")
    if kind not in TYPES:
        raise ValueError(KIND_ERROR)
    folder_id = parse_drive_folder(value.get("link"))
    return {"name": name, "kind": kind, "folder_id": folder_id, "link": folder_link(folder_id)}


def seed_sources(values):
    """Sources made from the old DRIVE_FOLDER_ID* settings or environment variables."""
    sources = []
    for kind, setting, name in LEGACY:
        raw = str((values or {}).get(setting) or "").strip()
        if not raw:
            continue
        try:
            folder_id = parse_drive_folder(raw)
        except ValueError:
            folder_id = raw  # An old value keeps working as it was.
        sources.append({"id": f"drive-{kind}", "name": name, "kind": kind,
                        "folder_id": folder_id, "link": folder_link(folder_id)})
    return sources


def source_list(state):
    """The saved list, or (until one is saved) the sources seeded from the old settings."""
    if isinstance(state.get("sources"), list):
        return state["sources"]
    return seed_sources((state.get("connection_settings") or {}).get("values"))


def migrate_sources(state):
    """Save the seeded list once, the first time the owner changes sources."""
    if not isinstance(state.get("sources"), list):
        state["sources"] = seed_sources((state.get("connection_settings") or {}).get("values"))
    return state["sources"]


def resolve_source(sources, post_type, source_id):
    """The chosen source of this type, else the first source of that type, else None."""
    of_kind = [s for s in sources if s.get("kind") == post_type]
    return next((s for s in of_kind if s.get("id") == source_id), of_kind[0] if of_kind else None)


def schedule_source_id(state, schedule):
    """The source a schedule picks from: its own choice, else its post type's source
    (the first post type of its format for old schedules), else the first of its type.
    (studio/post_types.py imports this file, so the post type lookup is repeated here.)"""
    if schedule.get("source_id"):
        return schedule["source_id"]
    types = (state or {}).get("post_types")
    if not isinstance(types, list):
        return None
    of_format = [t for t in types if t.get("format") == schedule.get("type")]
    chosen = next((t for t in of_format if t.get("id") == schedule.get("post_type_id")), of_format[0] if of_format else None)
    return (chosen or {}).get("source_id")


def schedules_using(state, source_id):
    """The schedules that would read from this source, including old ones without source_id."""
    sources = source_list(state)
    return [s for s in state.get("schedules", [])
            if (resolve_source(sources, s.get("type"), schedule_source_id(state, s)) or {}).get("id") == source_id]


def in_use_error(schedules):
    names = ", ".join(s["name"] for s in schedules)
    return f"This source is used by: {names}. Choose another source for those schedules first."


def folder_for(state, post_type, source_id=None):
    """The Drive folder a post of this type reads from. None means the old setting
    (config) is used, because no source list was saved yet."""
    source = resolve_source(source_list(state), post_type, source_id)
    if source:
        return source["folder_id"]
    if isinstance(state.get("sources"), list):
        raise ValueError(CHOOSE_ERROR)
    return None


def save_source(state, command):
    """save_source: add or change one source. Returns its id."""
    value = validate_source(command.get("source") or {})
    sources = migrate_sources(state)
    source_id = command.get("source_id") or command.get("id")
    if not valid_source_id(source_id):
        raise ValueError(MISSING_ERROR)
    existing = next((s for s in sources if s["id"] == source_id), None)
    if existing:
        if existing["kind"] != value["kind"]:
            users = [s for s in schedules_using(state, existing["id"]) if s.get("type") == existing["kind"]]
            if users:
                raise ValueError(in_use_error(users))
        existing.update(value)
    else:
        if command.get("source_id"):
            raise ValueError(MISSING_ERROR)
        if len(sources) >= SOURCE_LIMIT:
            raise ValueError(LIMIT_ERROR)
        sources.append({"id": source_id, **value})
    return source_id


def delete_source(state, command):
    """delete_source: refused while a schedule still reads from it."""
    sources = migrate_sources(state)
    item = next((s for s in sources if s["id"] == command.get("source_id")), None)
    if not item:
        raise ValueError(MISSING_ERROR)
    users = schedules_using(state, item["id"])
    if users:
        raise ValueError(in_use_error(users))
    sources.remove(item)
