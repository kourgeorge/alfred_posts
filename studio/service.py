"""Commands shared by manual dispatches and the scheduled worker.

Every state mutation uses compare-and-swap. A publication is reserved durably
before sending bytes to Facebook; an ambiguous result is never retried blindly.
"""
import copy
import hashlib
import re
from datetime import datetime, timedelta, timezone

from content import caption_prompt, schedule_prompt
from instagram import CAPTION_LIMIT
from content import instagram_lines_prompt
from studio.connection import check_connection
from studio.post_types import (delete_post_type, post_type_list, post_type_prompt, resolve_post_type, save_post_type,
                                sync_format_prompt)
from studio.sources import delete_source, folder_for, resolve_source, save_source, source_list
from studio.scheduler import POST_TYPE_ERROR, SOURCE_ERROR, TYPES, draft_targets, due_slot, parse_future, validate_schedule, validate_targets
from studio.missed import capture_missed, find_missed, remember
from studio.store import now_iso
from studio.models import fetch_models, save_model, run_openai_test
from studio.uploads import validate_description, validate_id

POST_TYPES = (*TYPES, "news")
CONNECTION_SETTINGS_ERROR = ("Save the Facebook page access token, the Facebook page ID and the OpenAI API key, "
                             "then test the connection again.")
PROMPT_TYPES = (*POST_TYPES, "news_selection")

INSTAGRAM_ERRORS = {
    "190": "Instagram access token is invalid or expired. Update the Page token in Settings.",
    "9004": "Instagram could not fetch the photo or video link. Try again later.",
    "2207052": "Instagram could not fetch the photo or video link. Try again later.",
    "36003": "Instagram did not accept the photo shape. It must be between 4:5 (tall) and 1.91:1 (wide).",
    "2207009": "Instagram did not accept the photo shape. It must be between 4:5 (tall) and 1.91:1 (wide).",
    "36001": "Instagram did not accept the photo format. Use a JPEG photo.",
    "352": "Instagram did not accept the video format. Use an MP4 or MOV video (H.264, AAC audio).",
    "2207026": "Instagram did not accept the video format. Use an MP4 or MOV video (H.264, AAC audio).",
    "36004": "The caption is too long for Instagram. Keep it under 2,200 characters.",
    "2207010": "The caption is too long for Instagram. Keep it under 2,200 characters.",
    "9": "Instagram's daily posting limit was reached. Try again tomorrow.",
    "2207042": "Instagram's daily posting limit was reached. Try again tomorrow.",
    "2207050": "The Instagram account is restricted. Check it in the Instagram app.",
}


def _instagram_error(text):
    # Meta sends a general "code" and often a more exact "error_subcode".
    subcode = re.search(r'"error_subcode"\s*:\s*(\d+)', text)
    code = re.search(r'"code"\s*:\s*(\d+)', text)
    for match in (subcode, code):
        if match and match.group(1) in INSTAGRAM_ERRORS:
            return INSTAGRAM_ERRORS[match.group(1)]
    if code:
        return f"Instagram rejected the request (code {code.group(1)}). Check the account link and permissions."
    return "Instagram rejected the request. Check the account link and permissions."


def safe_error(error):
    if isinstance(error, ValueError):
        return str(error)
    if str(error).startswith("Instagram"):
        return _instagram_error(str(error))
    # The legacy Facebook wrapper embeds JSON in its error. Extract a numeric
    # provider code only, never persist the raw response or authenticated URLs.
    match = re.search(r'"code"\s*:\s*(\d+)', str(error))
    if match and "Facebook" in str(error):
        code = match.group(1)
        if code == "190":
            return "Facebook access token is invalid or expired. Update it in Settings."
        return f"Facebook rejected the request (code {code}). Check page permissions and credentials."
    return "The operation failed. Check credentials and the workflow log, then refresh the dashboard."


def find_draft(state, draft_id):
    draft = next((d for d in state["drafts"] if d["id"] == draft_id), None)
    if not draft:
        raise ValueError("This draft no longer exists.")
    return draft


def check_targets(draft):
    """Refuse what Instagram cannot take. News is a link: Instagram is skipped
    when Facebook is also chosen, and refused when it is the only network."""
    targets = draft_targets(draft)
    if "instagram" not in targets:
        return
    if draft["type"] == "news":
        if "facebook" not in targets:
            raise ValueError("News posts share a link, which Instagram cannot post. Add Facebook to publish this post.")
    elif len(draft.get("instagram_text") or draft["text"]) > CAPTION_LIMIT:
        raise ValueError("The caption is too long for Instagram. Keep it to 2,200 characters, or post to Facebook only.")


def edit_draft(state, command, check=True):
    draft = find_draft(state, command["draft_id"])
    if draft["status"] not in ("draft", "scheduled", "failed"):
        raise ValueError("This post is already being published or has been published.")
    if command.get("revision") != draft["revision"]:
        raise ValueError("This draft changed in another session. Refresh before editing.")
    text = str(command.get("text", draft["text"])).strip()
    if not text or len(text) > 12000:
        raise ValueError("The caption must contain 1–12,000 characters.")
    draft.update(text=text, revision=draft["revision"] + 1, error=None)
    if "instagram_text" in command:
        # A separate Instagram caption; empty or missing means the shared caption is used.
        ig_text = command["instagram_text"]
        ig_text = ig_text.strip() if isinstance(ig_text, str) else ""
        if len(ig_text) > 12000:
            raise ValueError("The Instagram caption must contain at most 12,000 characters.")
        if ig_text:
            draft["instagram_text"] = ig_text
        else:
            draft.pop("instagram_text", None)
    if command.get("targets") is not None:
        draft["targets"] = validate_targets(command["targets"])
    if check:
        check_targets(draft)
    return draft


def mark_posted(state, item):
    """Once any network has the post: resolve its missed run and remember the source."""
    for missed in state.get("missed_runs", []):
        if missed.get("draft_id") == item["id"]:
            missed.update(status=item["status"], resolved_at=now_iso())
    posted = state["posted"].setdefault(item["type"], [])
    if item["source"]["key"] not in posted:
        posted.append(item["source"]["key"])


STATS_WINDOW = timedelta(days=30)
STATS_EVERY = timedelta(hours=3)
IG_UNCERTAIN = " Check Instagram before taking any further action. This post will not be retried automatically."


class Studio:
    def __init__(self, store, media_factory):
        self.store = store
        self.media_factory = media_factory
        self._media = None

    @property
    def media(self):
        if self._media is None:
            self._media = self.media_factory()
        return self._media

    def generate(self, post_type, draft_id, schedule_id=None, upload_id=None, description=None, caption_style="default",
                 targets=None, source_id=None, post_type_id=None):
        if post_type not in POST_TYPES:
            raise ValueError("Unknown post type.")
        if targets is not None:
            targets = validate_targets(targets)
            check_targets({"type": post_type, "targets": targets, "text": ""})
        state, _ = self.store.read()
        existing = next((d for d in state["drafts"] if d["id"] == draft_id), None)
        if existing:
            return existing["id"]
        if sum(d["status"] in ("draft", "scheduled", "failed") for d in state["drafts"]) >= 30:
            raise ValueError("You have 30 unfinished drafts. Publish or delete some before creating more.")
        used = state["posted"].get(post_type, []) + [d["source"]["key"] for d in state["drafts"]
               if d["type"] == post_type and d["status"] != "deleted"]
        # The post type: the schedule's (or composer's) choice; old schedules use the first of this format.
        schedule = next((s for s in state.get("schedules", []) if s.get("id") == schedule_id), None) if schedule_id else None
        chosen = schedule.get("post_type_id") if schedule else post_type_id
        kind = resolve_post_type(post_type_list(state), post_type, chosen)
        # Where it goes: the request's choice, else the post type's default (none means Facebook).
        if targets is None and (kind or {}).get("targets"):
            targets = validate_targets(kind["targets"])
            check_targets({"type": post_type, "targets": targets, "text": ""})
        ig_caption = (kind or {}).get("instagram_caption") or {}
        # Prompt layers, in order: the post type's prompt, the schedule's own
        # instructions, then this post's caption style.
        prompt = post_type_prompt(state, post_type, chosen)
        if schedule:
            prompt = schedule_prompt(post_type, prompt, schedule.get("instructions"))
        prompt = caption_prompt(post_type, prompt, caption_style)
        if targets == ["instagram"]:
            # Instagram only: the one caption follows the Instagram lines.
            prompt = instagram_lines_prompt(prompt, post_type, ig_caption.get("lines"))
        if upload_id:
            validate_id(upload_id)
            description = validate_description(description)
            if post_type not in ("image", "video"):
                raise ValueError("Choose a photo or video for your upload.")
            prepared = self.media.prepare_upload(post_type, upload_id, description, prompt=prompt)
        elif post_type == "news":
            prepared = self.media.prepare(post_type, used, prompt=prompt,
                                          selection_prompt=state.get("prompts", {}).get("news_selection"))
        else:
            # The Drive folder: the schedule's (or composer's) source, else the post type's, else the first of this type.
            chosen_source = (schedule.get("source_id") if schedule else source_id) or (kind or {}).get("source_id")
            folder = folder_for(state, post_type, chosen_source)
            extra = {"folder_id": folder} if folder else {}
            prepared = self.media.prepare(post_type, used, prompt=prompt, **extra)
        draft = {"id": draft_id, "type": post_type, "status": "draft", "revision": 1,
                 "created_at": now_iso(), "schedule_id": schedule_id, "post_type_id": (kind or {}).get("id"),
                 "caption_style": caption_style, **prepared}
        if targets is not None:
            draft["targets"] = targets
        if targets == ["facebook", "instagram"] and post_type != "news" and ig_caption.get("separate"):
            draft["instagram_text"] = self.media.instagram_caption(post_type, draft["text"], ig_caption.get("lines"))

        def save(state):
            if not any(d["id"] == draft_id for d in state["drafts"]):
                state["drafts"].insert(0, draft)
            return draft_id
        return self.store.change(save)

    def create_upload_draft(self, command):
        """Save a caption approved in the Telegram bot, then schedule or publish it."""
        post_type, draft_id = command.get("type"), command["id"]
        if post_type not in ("image", "video"):
            raise ValueError("Choose a photo or video for your upload.")
        upload_id = validate_id(command.get("upload_id"))
        text = str(command.get("text", "")).strip()
        if not text or len(text) > 12000:
            raise ValueError("The caption must contain 1–12,000 characters.")
        if command.get("publish") and command.get("scheduled_at"):
            raise ValueError("Choose either to publish now or a publication time.")
        date = parse_future(command["scheduled_at"]) if command.get("scheduled_at") else None
        targets = validate_targets(command["targets"]) if command.get("targets") is not None else None
        if targets:
            check_targets({"type": post_type, "targets": targets, "text": text})
        state, _ = self.store.read()
        if not any(d["id"] == draft_id for d in state["drafts"]):
            if sum(d["status"] in ("draft", "scheduled", "failed") for d in state["drafts"]) >= 30:
                raise ValueError("You have 30 unfinished drafts. Publish or delete some before creating more.")
            prepared = self.media.prepare_upload_text(post_type, upload_id, text, command.get("description"))
            draft = {"id": draft_id, "type": post_type, "status": "scheduled" if date else "draft", "revision": 1,
                     "created_at": now_iso(), "schedule_id": None, "caption_style": "default",
                     "scheduled_at": date, **prepared}
            if targets:
                draft["targets"] = targets

            def save(state):
                if not any(d["id"] == draft_id for d in state["drafts"]):
                    state["drafts"].insert(0, draft)
            self.store.change(save)
        if command.get("publish"):
            self.publish({"id": f"publish-{draft_id}", "draft_id": draft_id, "revision": 1})
        return draft_id

    def replace_media(self, command):
        """Swap a draft's photo or video for an upload, saving the caption sent with it."""
        post_type = command.get("type")
        if post_type not in ("image", "video"):
            raise ValueError("Choose a photo or video for your upload.")
        upload_id = validate_id(command.get("upload_id"))
        state, _ = self.store.read()
        if find_draft(state, command["draft_id"])["type"] == "news":
            raise ValueError("News posts share the original link, so their media cannot be replaced.")
        source, preview = self.media.check_upload(post_type, upload_id)

        def save(state):
            draft = edit_draft(state, command)
            if draft["type"] == "news":
                raise ValueError("News posts share the original link, so their media cannot be replaced.")
            draft.update(type=post_type, source=source, preview=preview)
            if draft["status"] == "failed":
                draft["status"] = "draft"
            return draft["id"]
        return self.store.change(save)

    def publish(self, command):
        def reserve(state):
            draft = edit_draft(state, command)
            draft.update(status="preparing", scheduled_at=None, attempt_id=command["id"])
            return copy.deepcopy(draft)
        draft = self.store.change(reserve)
        # Download and verify before entering the potentially ambiguous API phase.
        try:
            data = self.media.download(draft)
        except Exception:
            self.store.change(lambda s: find_draft(s, draft["id"]).update(
                status="failed", error="Could not verify the source media. Check the original file and generate a fresh draft if it changed."))
            raise
        self.store.change(lambda s: find_draft(s, draft["id"]).update(status="publishing"))
        targets = draft_targets(draft)
        if "facebook" in targets:
            self._publish_facebook(draft, data, "instagram" in targets)
        if "instagram" in targets:
            # Facebook's result is already saved; an Instagram problem never undoes it.
            self._publish_instagram(draft, data, alone="facebook" not in targets)
        if draft["type"] == "video":
            self.refresh_videos()
            self.refresh_instagram()
        return draft["id"]

    def _publish_facebook(self, draft, data, instagram_next):
        try:
            result = self.media.publish(draft, data)
            if not result.get("id"):
                raise RuntimeError("Facebook did not return a post ID.")
        except Exception:
            extra = {"instagram": {"status": "skipped", "reason": "facebook_uncertain"}} if instagram_next else {}
            self.store.change(lambda s: find_draft(s, draft["id"]).update(
                status="uncertain", error="Facebook did not return a confirmed result. Check the Facebook page before taking any further action. This post will not be retried automatically.",
                **extra))
            raise
        # Include the receipt in the Actions log even if the state API later fails.
        print(f"Facebook receipt for draft {draft['id']}: {result}", flush=True)
        fb_id = str(result.get("post_id") or result["id"])
        url = f"https://www.facebook.com/{fb_id}"

        def finish(state):
            item = find_draft(state, draft["id"])
            item.update(status="processing" if item["type"] == "video" else "published",
                        published_at=now_iso(), facebook_id=str(result["id"]), facebook_url=url)
            mark_posted(state, item)
        self.store.change(finish)

    def _publish_instagram(self, draft, data, alone):
        failure = None
        if draft["type"] == "news":
            result = {"status": "skipped", "reason": "link"}
        else:
            try:
                result = self.media.publish_instagram(draft, data)
            except Exception as error:
                failure = error
                uncertain = getattr(error, "uncertain", False)
                message = safe_error(error) + (IG_UNCERTAIN if uncertain else "")
                result = {"status": "uncertain" if uncertain else "failed", "error": message}
        print(f"Instagram result for draft {draft['id']}: {result.get('status')} {result.get('id') or ''}", flush=True)
        record = {key: result.get(key) for key in ("status", "container_id", "id", "url", "error", "reason")}
        if result.get("media_token"):
            record["media_token"] = result["media_token"]

        def finish(state):
            item = find_draft(state, draft["id"])
            item["instagram"] = record
            if not alone:
                return  # Facebook already set the post's status; this is only a warning.
            if record["status"] in ("published", "processing"):
                item.update(status=record["status"], published_at=now_iso())
                mark_posted(state, item)
            else:
                item.update(status=record["status"], error=record["error"])
        self.store.change(finish)
        if alone and failure is not None:
            raise failure

    def refresh_instagram(self):
        """Publish Reels Instagram has finished processing. Checked on every run."""
        state, _ = self.store.read()
        for draft in [d for d in state["drafts"] if (d.get("instagram") or {}).get("status") == "processing"]:
            record = draft["instagram"]
            try:
                status = self.media.instagram_status(record["container_id"])
            except Exception:
                continue  # A later run checks again.
            if status == "IN_PROGRESS":
                continue
            if status == "FINISHED":
                def claim(state):
                    item = find_draft(state, draft["id"])
                    if (item.get("instagram") or {}).get("status") != "processing":
                        return False
                    item["instagram"]["status"] = "publishing"  # Stays so if the result is lost: never retried.
                    return True
                if not self.store.change(claim):
                    continue
                try:
                    update = {"status": "published", "error": None, **self.media.finish_instagram(record["container_id"])}
                except Exception as error:
                    update = {"status": "uncertain", "error": safe_error(error) + IG_UNCERTAIN}
            else:
                update = {"status": "uncertain", "error": f"Instagram reported the Reel as {status.lower()} instead of ready to publish." + IG_UNCERTAIN}
            if record.get("media_token"):
                self.media.remove_media(record["media_token"])

            def save(state, update=update):
                item = find_draft(state, draft["id"])
                item["instagram"].update(update)
                item["instagram"].pop("media_token", None)
                if "facebook" not in draft_targets(item):
                    item["status"] = update["status"]
                    if update["status"] == "uncertain":
                        item["error"] = update["error"]
            self.store.change(save)

    def refresh_instagram_stats(self, force=False, now=None):
        """Save likes, comments and insights for Instagram posts of the last 30 days.
        Never raises: a stats problem must not stop publishing or the schedule check."""
        try:
            now = now or datetime.now(timezone.utc)
            state, _ = self.store.read()
            for draft in state["drafts"]:
                record = draft.get("instagram") or {}
                if record.get("status") != "published" or not record.get("id"):
                    continue
                try:
                    published = datetime.fromisoformat(draft.get("published_at") or "")
                    if published.tzinfo is None:
                        published = published.replace(tzinfo=timezone.utc)
                except ValueError:
                    continue
                if now - published > STATS_WINDOW:
                    continue
                old = record.get("stats") or {}
                try:
                    if not force and old.get("fetched_at") and now - datetime.fromisoformat(old["fetched_at"]) < STATS_EVERY:
                        continue
                except ValueError:
                    pass
                try:
                    stats = {**self.media.instagram_stats(record["id"])}
                except Exception as error:
                    partial = getattr(error, "partial", None)
                    if partial is None:
                        print(f"Instagram stats for draft {draft['id']} failed ({type(error).__name__}).", flush=True)
                        continue
                    stats = {**partial, "missing_permission": True}
                stats["fetched_at"] = now.isoformat()
                def save(state, draft_id=draft["id"], stats=stats):
                    item = find_draft(state, draft_id)
                    if item and item.get("instagram"):
                        item["instagram"]["stats"] = stats
                self.store.change(save)
        except Exception as error:
            print(f"Instagram stats skipped ({type(error).__name__}).", flush=True)

    def refresh_videos(self):
        state, _ = self.store.read()
        for draft in [d for d in state["drafts"] if d["status"] == "processing" and d.get("facebook_id")]:
            try:
                result = self.media.video_status(draft["facebook_id"])
                status = result.get("status", {})
                published = status.get("publishing_phase", {}).get("publish_status") == "published"
                failed = status.get("video_status") == "error"
                def update(state):
                    item = find_draft(state, draft["id"])
                    if published:
                        item["status"] = "published"
                    elif failed:
                        item.update(status="uncertain", error="Facebook reported a video processing error. Inspect the Facebook video before retrying.")
                    if result.get("permalink_url"):
                        link = result["permalink_url"]
                        item["facebook_url"] = link if link.startswith("https://www.facebook.com/") else "https://www.facebook.com/" + link.lstrip("/")
                self.store.change(update)
            except Exception:
                # The upload receipt is already saved. A later tick checks again.
                continue

    def execute(self, command):
        action = command.get("action")
        if action == "refresh_models":
            catalog = fetch_models()
            return self.store.change(lambda state: state.update(model_catalog=catalog))
        if action == "test_openai":
            result = run_openai_test()
            return self.store.change(lambda state: state.update(openai_test=result))
        if action == "save_model":
            return save_model(self.store, command)
        if action == "run_due":
            # Use the same eligibility checks and reservations as the cron worker.
            # The request receipt tracks completion; posting results stay on drafts.
            self.tick()
            return None
        if action == "recover_missed":
            self.store.change(capture_missed)
            state, _ = self.store.read()
            missed = find_missed(state, command.get("missed_id")) if command.get("missed_id") else next(
                (r for r in state.get("missed_runs", []) if r["schedule_id"] == command.get("schedule_id")
                 and r["slot"] == command.get("slot")), None)
            if not missed:
                raise ValueError("This missed run is not available. Refresh Activity and try again.")
            draft_id = missed.get("draft_id") or missed["id"]
            draft = next((d for d in state["drafts"] if d["id"] == draft_id), None)
            if draft and draft["status"] in ("preparing", "publishing", "uncertain", "deleted"):
                raise ValueError("Review the existing post in Activity before recovering this run.")
            if not draft:
                self.generate(missed["type"], draft_id, missed["schedule_id"])
            def recovered(state):
                item = find_missed(state, missed["id"])
                draft = find_draft(state, draft_id)
                item.update(status=draft["status"], draft_id=draft_id)
                draft["missed_run_id"] = missed["id"]
            self.store.change(recovered)
            return draft_id
        if action == "save_prompt":
            kind, prompt = command.get("type"), command.get("prompt")
            if kind not in PROMPT_TYPES:
                raise ValueError("Unknown post type.")
            if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 8000:
                raise ValueError("The prompt must contain 1–8,000 characters.")
            def save_prompt(state):
                revisions = state.setdefault("prompt_revisions", {})
                if type(command.get("revision")) is not int or command["revision"] != revisions.get(kind, 0):
                    raise ValueError("This prompt changed in another session. Discard your changes to load the saved prompt before editing again.")
                state.setdefault("prompts", {})[kind] = prompt.strip()
                revisions[kind] = revisions.get(kind, 0) + 1
                if kind in POST_TYPES:
                    sync_format_prompt(state, kind, prompt.strip())
            return self.store.change(save_prompt)
        if action == "generate":
            return self.generate(command.get("type"), command["id"], command.get("schedule_id"),
                                 caption_style=command.get("caption_style", "default"), targets=command.get("targets"),
                                 source_id=command.get("source_id"), post_type_id=command.get("post_type_id"))
        if action == "generate_upload":
            validate_id(command.get("upload_id"))
            return self.generate(command.get("type"), command["id"], upload_id=command["upload_id"],
                                 description=command.get("description"), caption_style=command.get("caption_style", "default"),
                                 targets=command.get("targets"), post_type_id=command.get("post_type_id"))
        if action == "create_upload_draft":
            return self.create_upload_draft(command)
        if action == "replace_media":
            return self.replace_media(command)
        if action == "publish":
            return self.publish(command)
        if action in ("save_draft", "schedule_draft", "cancel_draft"):
            date = parse_future(command.get("scheduled_at")) if action == "schedule_draft" else None
            def update(state):
                draft = edit_draft(state, command, check=action != "cancel_draft")
                if action == "schedule_draft":
                    draft.update(status="scheduled", scheduled_at=date)
                elif action == "cancel_draft" or draft["status"] == "failed":
                    draft.update(status="draft", scheduled_at=None)
                return draft["id"]
            return self.store.change(update)
        if action == "delete_draft":
            def delete(state):
                draft = edit_draft(state, command, check=False)
                draft.update(status="deleted", preview=None, scheduled_at=None)
            return self.store.change(delete)
        if action == "save_schedule":
            value = validate_schedule(command.get("schedule", {}))
            def save(state):
                schedule_id = command.get("schedule_id") or command["id"]
                existing = next((s for s in state["schedules"] if s["id"] == schedule_id), None)
                if value.get("source_id") and (resolve_source(source_list(state), value["type"], value["source_id"])
                                               or {}).get("id") != value["source_id"]:
                    raise ValueError(SOURCE_ERROR)
                # The chosen post type must exist and make posts of the schedule's format.
                if value.get("post_type_id") and (next((t for t in post_type_list(state) if t.get("id") == value["post_type_id"]),
                                                        None) or {}).get("format") != value["type"]:
                    raise ValueError(POST_TYPE_ERROR)
                if existing:
                    capture_missed(state, only_schedule=existing, retiring=True)
                    # An edit that changes the format without choosing a post type (the Telegram bot)
                    # goes back to the first post type of the new format.
                    if "post_type_id" not in value and value["type"] != existing.get("type"):
                        existing.pop("post_type_id", None)
                    # Edits that do not send the field (e.g. from the Telegram bot) keep the saved instructions.
                    keep = {} if "instructions" in (command.get("schedule") or {}) else \
                        {"instructions": existing.get("instructions", "")}
                    existing.update(value, starts_at=now_iso(), **keep)
                else:
                    if len(state["schedules"]) >= 12:
                        raise ValueError("A maximum of 12 recurring schedules is supported.")
                    state["schedules"].append({"id": schedule_id, "created_at": now_iso(), "starts_at": now_iso(), **value})
                return schedule_id
            return self.store.change(save)
        if action == "save_source":
            return self.store.change(lambda state: save_source(state, command))
        if action == "save_post_type":
            return self.store.change(lambda state: save_post_type(state, command))
        if action == "delete_post_type":
            return self.store.change(lambda state: delete_post_type(state, command))
        if action == "delete_source":
            return self.store.change(lambda state: delete_source(state, command))
        if action in ("toggle_schedule", "delete_schedule"):
            def change(state):
                item = next((s for s in state["schedules"] if s["id"] == command.get("schedule_id")), None)
                if not item:
                    raise ValueError("This schedule no longer exists.")
                capture_missed(state, only_schedule=item, retiring=True)
                if action == "delete_schedule":
                    state["schedules"].remove(item)
                else:
                    item["enabled"] = bool(command["enabled"])
                    item["starts_at"] = now_iso()
            return self.store.change(change)
        if action == "check_connection":
            try:
                config = self.media.config
            except Exception:
                raise ValueError(CONNECTION_SETTINGS_ERROR) from None
            result = check_connection(config)
            self.store.change(lambda state: state.update(connection_check=result))
            return None
        if action == "refresh":
            self.store.change(capture_missed)
            self.refresh_videos()
            self.refresh_instagram()
            return None
        if action == "refresh_stats":
            self.refresh_instagram_stats(force=True)
            return None
        raise ValueError("Unknown command.")

    def command(self, command):
        request_id = command.get("id", "")
        if not isinstance(request_id, str) or not 8 <= len(request_id) <= 150:
            raise ValueError("A unique request ID is required.")
        def claim(state):
            if any(op["id"] == request_id for op in state["operations"]):
                return False
            state["operations"].insert(0, {"id": request_id, "action": command.get("action"),
                                         "status": "running", "created_at": now_iso()})
            state["operations"] = state["operations"][:150]
            return True
        if not self.store.change(claim):
            return
        def finish(state, status, **extra):
            operation = next(op for op in state["operations"] if op["id"] == request_id)
            operation.update(status=status, finished_at=now_iso(), **extra)
        try:
            result = self.execute(command)
            self.store.change(lambda s: finish(s, "complete", result=result))
            return result
        except Exception as error:
            # Avoid persisting raw provider responses or URLs containing credentials.
            message = safe_error(error)
            self.store.change(lambda s: finish(s, "failed", error=message))
            print(f"Operation failed ({type(error).__name__}). Provider response omitted to protect credentials.", flush=True)
            raise RuntimeError(message) from None

    def tick(self, now=None):
        now = now or datetime.now(timezone.utc)
        self.store.change(lambda s: s.setdefault("scheduler", {}).update(last_started_at=now.isoformat()))
        self.store.change(lambda s: capture_missed(s, now))
        self.refresh_videos()
        self.refresh_instagram()
        self.refresh_instagram_stats(now=now)
        state, _ = self.store.read()
        for item in state["drafts"]:
            if item["status"] == "scheduled" and datetime.fromisoformat(item["scheduled_at"]) <= now:
                try:
                    self.command({"id": f"scheduled-{item['id']}-{item['revision']}", "action": "publish",
                                  "draft_id": item["id"], "revision": item["revision"]})
                except RuntimeError:
                    continue
        for schedule in state["schedules"]:
            slot = due_slot(schedule, now)
            if not slot:
                continue
            def reserve(state):
                latest = next((s for s in state["schedules"] if s["id"] == schedule["id"]), None)
                if not latest or due_slot(latest, now) != slot:
                    return False
                latest.update(last_slot=slot, last_run=now.isoformat(),
                              last_draft_id=hashlib.sha256(f"{schedule['id']}:{slot}".encode()).hexdigest()[:32],
                              last_status="running", last_error=None)
                return copy.deepcopy(latest)
            reserved_schedule = self.store.change(reserve)
            if not reserved_schedule:
                continue
            schedule = reserved_schedule
            draft_id = hashlib.sha256(f"{schedule['id']}:{slot}".encode()).hexdigest()[:32]
            def finish_run(state, error=None):
                draft = next((d for d in state["drafts"] if d["id"] == draft_id), None)
                if error and not draft:
                    failed = remember(state, schedule, slot, now)
                    failed.update(status="failed", error=error)
                latest = next((s for s in state["schedules"] if s["id"] == schedule["id"]), None)
                if not latest or latest.get("last_slot") != slot:
                    return
                latest.update(last_status=draft["status"] if draft else "failed", last_error=error)
            try:
                generate = {"id": draft_id, "action": "generate", "type": schedule["type"], "schedule_id": schedule["id"]}
                if schedule.get("targets"):
                    generate["targets"] = schedule["targets"]
                self.command(generate)
                if schedule["mode"] == "publish":
                    self.command({"id": f"publish-{draft_id}", "action": "publish", "draft_id": draft_id, "revision": 1})
            except RuntimeError as error:
                self.store.change(lambda s: finish_run(s, str(error)))
                continue
            self.store.change(finish_run)
        self.store.change(lambda s: s.setdefault("scheduler", {}).update(last_finished_at=now_iso()))
