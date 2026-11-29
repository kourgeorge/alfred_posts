"""Timezone-aware schedules with explicit detection of missed occurrences."""
import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

TYPES = ("image", "video", "question")
LATE_LIMIT = timedelta(hours=24)
INSTRUCTIONS_LIMIT = 2000
INSTRUCTIONS_ERROR = "Extra instructions must be text of up to 2,000 characters."
SOURCE_ERROR = "Choose a source for this post format."
POST_TYPE_ERROR = "Choose a post type for this schedule."


def validate_schedule(value):
    name = str(value.get("name", "")).strip()
    if not name or len(name) > 100:
        raise ValueError("Give the schedule a name of 1–100 characters.")
    if value.get("type") not in TYPES:
        raise ValueError("Choose a photo, video, or question.")
    if value.get("mode") not in ("draft", "publish"):
        raise ValueError("Choose whether to prepare a draft or publish automatically.")
    ZoneInfo(value.get("timezone", "Asia/Jerusalem"))
    datetime.strptime(value.get("time", ""), "%H:%M")
    days = value.get("days", [])
    if not days or any(type(d) is not int or d not in range(7) for d in days):
        raise ValueError("Choose at least one weekday.")
    # Extra caption instructions for posts from this schedule only. Line breaks are kept.
    raw = value.get("instructions")
    if raw is not None and not isinstance(raw, str):
        raise ValueError(INSTRUCTIONS_ERROR)
    instructions = (raw or "").strip()
    if len(instructions) > INSTRUCTIONS_LIMIT:
        raise ValueError(INSTRUCTIONS_ERROR)
    result = {"name": name, "type": value["type"], "mode": value["mode"],
              "timezone": value.get("timezone", "Asia/Jerusalem"), "time": value["time"],
              "days": sorted(set(days)), "enabled": bool(value.get("enabled", True)),
              "instructions": instructions}
    # The Drive source to read from. Only schedules that send it get the field;
    # None or a missing field means the first source of the schedule's post type.
    if "source_id" in value:
        source_id = value["source_id"]
        if source_id not in (None, "") and (not isinstance(source_id, str)
                                             or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", source_id, re.ASCII)):
            raise ValueError(SOURCE_ERROR)
        result["source_id"] = source_id or None
    # The post type this schedule makes (its prompt and default source). Only schedules
    # that send it get the field; old ones use the first post type of their format.
    if "post_type_id" in value:
        post_type_id = value["post_type_id"]
        if post_type_id not in (None, "") and (not isinstance(post_type_id, str)
                                               or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", post_type_id, re.ASCII)):
            raise ValueError(POST_TYPE_ERROR)
        result["post_type_id"] = post_type_id or None
    # Only schedules that choose networks get the field, so older ones stay identical.
    if "targets" in value:
        result["targets"] = validate_targets(value["targets"])
    return result


NETWORKS = ("facebook", "instagram")


def validate_targets(value):
    """Where a post goes: a list with facebook, instagram or both."""
    if (not isinstance(value, list) or not value or len(value) != len(set(value))
            or any(target not in NETWORKS for target in value)):
        raise ValueError("Choose Facebook, Instagram, or both.")
    return [network for network in NETWORKS if network in value]


def draft_targets(item):
    """The networks a draft or schedule posts to; older ones without the field mean Facebook."""
    return item.get("targets") or ["facebook"]


def recent_slots(schedule, now=None, days_back=7):
    """Yield eligible local occurrences newest first within the requested history."""
    if not schedule["enabled"]:
        return
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(ZoneInfo(schedule["timezone"]))
    hour, minute = map(int, schedule["time"].split(":"))
    for days_ago in range(days_back + 1):
        target = (local - timedelta(days=days_ago)).replace(hour=hour, minute=minute, second=0, microsecond=0, fold=0)
        if target.weekday() not in schedule["days"]:
            continue
        utc_target = target.astimezone(timezone.utc)
        # A nonexistent spring-forward time must not become a different local time.
        if utc_target.astimezone(local.tzinfo).replace(tzinfo=None) != target.replace(tzinfo=None):
            continue
        starts_at = schedule.get("starts_at") or schedule.get("created_at")
        if starts_at and utc_target < datetime.fromisoformat(starts_at):
            continue
        if utc_target <= now:
            yield f"{target.date()}@{schedule['time']}", utc_target


def due_slot(schedule, now=None):
    now = now or datetime.now(timezone.utc)
    latest = next(recent_slots(schedule, now), None)
    if latest:
        slot, target = latest
        if (now - target <= LATE_LIMIT and slot > schedule.get("last_slot", "")
                and slot > schedule.get("last_missed_slot", "")):
            return slot
    return None


def missed_slot(schedule, now=None):
    now = now or datetime.now(timezone.utc)
    for slot, target in recent_slots(schedule, now):
        if (now - target > LATE_LIMIT and slot > schedule.get("last_slot", "")
                and slot > schedule.get("last_missed_slot", "")):
            return slot
    return None


def parse_future(value, now=None):
    try:
        result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        raise ValueError("Choose a valid publication date and time.") from None
    if result.tzinfo is None or result <= (now or datetime.now(timezone.utc)):
        raise ValueError("Publication time must be in the future and include a timezone.")
    return result.astimezone(timezone.utc).isoformat()
