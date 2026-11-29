"""Environment-driven configuration shared by every post type."""

import os
import re
from dataclasses import dataclass
from urllib.parse import urlsplit

from dotenv import load_dotenv


class WorkflowError(Exception):
    """Raised for expected failures (bad config, API errors) — reported cleanly, no traceback."""


OPENAI_DEFAULT_BASE = "https://api.openai.com/v1"
BAD_BASE_URL = "The API base URL is not valid. Use an https:// address (http:// only for localhost)."


def openai_base_url(value) -> str:
    """The cleaned OpenAI-compatible base URL (no trailing slash); OpenAI's when empty. Mirrors server/openai_base.js."""
    text = str(value or "").strip()
    if not text:
        return OPENAI_DEFAULT_BASE
    try:
        url = urlsplit(text)
        host = url.hostname
        url.port  # Raises on an invalid port.
    except ValueError:
        raise WorkflowError(BAD_BASE_URL) from None
    secure = url.scheme == "https" or (url.scheme == "http" and host in ("localhost", "127.0.0.1", "::1"))
    if not secure or not host or url.username or url.password or url.query or url.fragment or re.search(r"\s", text):
        raise WorkflowError(BAD_BASE_URL)
    return f"{url.scheme}://{url.netloc}{url.path.rstrip('/')}"


@dataclass
class Config:
    openai_api_key: str
    openai_model_image: str
    openai_model_video: str
    openai_model_question: str
    google_api_key: str | None
    google_service_account_file: str | None
    # The old fixed folders. The studio picks from named sources (studio/sources.py) and
    # uses these only until a source list is saved; they also seed that list.
    drive_folder_id_image: str
    drive_folder_id_video: str
    drive_folder_id_questions: str
    fb_page_id: str
    fb_page_access_token: str
    fb_graph_version: str
    timezone: str
    tavily_api_key: str | None = None
    openai_base_url: str = ""  # Optional: LiteLLM or another OpenAI-compatible server; empty means OpenAI.
    ig_user_id: str = ""  # Optional: the linked Instagram account; empty means Facebook only.

    @classmethod
    def from_env(cls, *, require_google=True) -> "Config":
        load_dotenv()

        def require(name: str) -> str:
            value = os.environ.get(name)
            if not value:
                raise WorkflowError(f"Missing required env var: {name} (see .env.example)")
            return value

        google_api_key = os.environ.get("GOOGLE_API_KEY") or None
        google_service_account_file = os.environ.get("GOOGLE_SERVICE_ACCOUNT_FILE") or None
        if require_google and not google_api_key and not google_service_account_file:
            raise WorkflowError(
                "Set either GOOGLE_API_KEY (for a public Drive folder) or "
                "GOOGLE_SERVICE_ACCOUNT_FILE (see .env.example)"
            )

        return cls(
            openai_api_key=require("OPENAI_API_KEY"),
            openai_base_url=os.environ.get("OPENAI_BASE_URL", "").strip(),
            openai_model_image=os.environ.get("OPENAI_MODEL", "gpt-4.1-mini"),
            openai_model_video=os.environ.get("OPENAI_MODEL_VIDEO", "gpt-4.1-mini"),
            openai_model_question=os.environ.get("OPENAI_MODEL_QUESTION", "gpt-4.1-mini"),
            google_api_key=google_api_key,
            google_service_account_file=google_service_account_file,
            drive_folder_id_image=os.environ.get(
                "DRIVE_FOLDER_ID", ""
            ),
            drive_folder_id_video=os.environ.get(
                "DRIVE_FOLDER_ID_VIDEO", ""
            ),
            drive_folder_id_questions=os.environ.get(
                "DRIVE_FOLDER_ID_QUESTIONS", ""
            ),
            fb_page_id=require("FB_PAGE_ID"),
            fb_page_access_token=require("FB_PAGE_ACCESS_TOKEN"),
            fb_graph_version=os.environ.get("FB_GRAPH_VERSION", "v23.0"),
            timezone=os.environ.get("TIMEZONE", "Asia/Jerusalem"),
            tavily_api_key=os.environ.get("TAVILY_API_KEY") or None,
            ig_user_id=os.environ.get("IG_USER_ID", "").strip(),
        )
