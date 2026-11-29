"""Check the saved Facebook / Instagram token: is it valid, does it reach the Page,
does it have the needed permissions, and is the Instagram account linked.

The result is a list of plain checks the dashboard shows as a pass/fail list.
The token is only sent to Facebook; it is never put in the result or printed.
server/connection.js does the same for the Cloudflare installation.
"""
from datetime import datetime, timezone

import requests

FACEBOOK_PERMISSIONS = ("pages_manage_posts", "pages_read_engagement", "pages_show_list")
INSTAGRAM_PERMISSIONS = ("instagram_basic", "instagram_content_publish")
# Not needed to post; needed later to read post stats.
OPTIONAL_PERMISSIONS = ("instagram_manage_insights",)


class GraphError(Exception):
    """A Graph request failed. Holds only the status and Facebook's error code, never the reply text."""

    def __init__(self, status, code=None):
        super().__init__(f"Facebook request failed ({status}, code {code})")
        self.status, self.code = status, code


def _get(config, path, **params):
    try:
        response = requests.get(f"https://graph.facebook.com/{config.fb_graph_version}/{path}",
                                params={**params, "access_token": config.fb_page_access_token}, timeout=30)
    except requests.RequestException:
        raise GraphError(0) from None
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not response.ok or not isinstance(body, dict):
        code = (body.get("error") or {}).get("code") if isinstance(body, dict) else None
        raise GraphError(response.status_code, code)
    return body


def _iso(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat().replace("+00:00", "Z")


def _check(network, check_id, ok, **extra):
    return {"network": network, "id": check_id, "ok": ok, **extra}


def check_connection(config, now=None, instagram=True):
    """Return {"checked_at", "ok", "checks": [...]}. Each check has network, id, ok (True, False,
    or None when it was skipped) and sometimes a permission name, date or account ID."""
    now = now or datetime.now(timezone.utc)
    page_id = str(getattr(config, "fb_page_id", "") or "").strip()
    ig_user_id = str(getattr(config, "ig_user_id", "") or "").strip()
    checks = []
    scopes = None
    page = None

    if not getattr(config, "fb_page_access_token", ""):
        checks.append(_check("facebook", "token_missing", False))
    else:
        try:
            info = _get(config, "debug_token", input_token=config.fb_page_access_token).get("data") or {}
        except GraphError:
            info = {}
        expires = info.get("expires_at") or 0
        expired = bool(expires) and expires <= now.timestamp()
        if info.get("is_valid") and not expired:
            checks.append(_check("facebook", "token_valid", True, expires_at=_iso(expires) if expires else None))
            scopes = set(info.get("scopes") or [])
        elif expired:
            checks.append(_check("facebook", "token_expired", False, expires_at=_iso(expires)))
        else:
            checks.append(_check("facebook", "token_invalid", False))

    if scopes is not None:
        if not page_id:
            checks.append(_check("facebook", "page_id_missing", False))
        else:
            kind = str(info.get("type") or "").upper()
            fields = "id,name" + (",instagram_business_account" if instagram else "")
            if kind == "USER":
                fields += ",access_token"
            try:
                page = _get(config, page_id, fields=fields)
            except GraphError:
                page = None
            if kind == "PAGE":
                ok = str(info.get("profile_id") or "") == page_id and page is not None
            else:
                # A user token works only when Facebook gives it a token for this Page.
                ok = page is not None and bool(page.get("access_token"))
            if page:
                page.pop("access_token", None)  # Never keep the Page token around.
            checks.append(_check("facebook", "page_access" if ok else "page_no_access", ok,
                                 page_id=page_id, page_name=(page or {}).get("name") if ok else None,
                                 token_type=kind.lower() or None))
            if not ok:
                page = None

    wanted = [("facebook", name, False) for name in FACEBOOK_PERMISSIONS]
    if instagram:
        wanted += [("instagram", name, False) for name in INSTAGRAM_PERMISSIONS]
        wanted += [("instagram", name, True) for name in OPTIONAL_PERMISSIONS]
    for network, name, optional in wanted:
        ok = None if scopes is None else name in scopes
        checks.append(_check(network, "permission", ok, permission=name, optional=optional))

    if instagram:
        if not ig_user_id:
            checks.append(_check("instagram", "ig_id_missing", False))
        elif page is None:
            checks.append(_check("instagram", "ig_skipped", None, ig_user_id=ig_user_id))
        else:
            linked = str((page.get("instagram_business_account") or {}).get("id") or "")
            if not linked:
                checks.append(_check("instagram", "ig_not_linked", False, ig_user_id=ig_user_id))
            elif linked != ig_user_id:
                checks.append(_check("instagram", "ig_mismatch", False, ig_user_id=ig_user_id, linked_id=linked))
            else:
                checks.append(_check("instagram", "ig_linked", True, ig_user_id=ig_user_id))
    else:
        checks.append(_check("instagram", "ig_unsupported", None))

    ok = all(c["ok"] is not False for c in checks if not c.get("optional"))
    return {"checked_at": now.isoformat().replace("+00:00", "Z"), "ok": ok, "checks": checks}
