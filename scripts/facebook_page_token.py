"""Turn a short-lived Facebook user token into a non-expiring Page token and save it to .env.

Usage: .venv/bin/python scripts/facebook_page_token.py
Asks for the app ID, app secret and a short-lived user token from the Graph API
Explorer (with pages_show_list, pages_read_engagement, pages_manage_posts,
instagram_basic and instagram_content_publish).
Nothing secret is printed; the Page token is written to .env as FB_PAGE_ACCESS_TOKEN.
If the Page has a linked Instagram Business or Creator account, its ID is saved as IG_USER_ID.
"""
from getpass import getpass
import os
from pathlib import Path

from dotenv import load_dotenv, set_key
import requests

ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = ROOT / ".env"
PERMISSIONS = ("pages_show_list", "pages_read_engagement", "pages_manage_posts",
               "instagram_basic", "instagram_content_publish")


def graph(version, path, **params):
    response = requests.get(f"https://graph.facebook.com/{version}/{path}", params=params, timeout=60)
    body = response.json()
    if not response.ok:
        raise SystemExit(f"Facebook error on /{path}: {body.get('error', {}).get('message', response.text)}")
    return body


def page_by_id(version, page_id, user_token):
    """Fetch a Page and its token straight from /{page_id}; exit with a clear message if that fails."""
    help_text = ("Your account needs full control of the Page (in Meta Business Suite), and the Page "
                 "must be ticked in the Graph API Explorer pop-up together with pages_show_list.")
    if not page_id:
        raise SystemExit(f"No Pages found and no Page ID given. {help_text}")
    try:
        page = graph(version, page_id, access_token=user_token, fields="id,name,access_token")
    except SystemExit as error:
        raise SystemExit(f"Could not get Page {page_id}. {error} {help_text}") from None
    if not page.get("access_token"):
        raise SystemExit(f"Facebook gave no Page token for Page {page_id}. {help_text}")
    page.setdefault("name", page_id)
    page.setdefault("id", page_id)
    return page


def main():
    load_dotenv(ENV_FILE)
    version = os.environ.get("FB_GRAPH_VERSION", "v23.0")
    page_id = os.environ.get("FB_PAGE_ID", "")
    app_id = input("App ID: ").strip()
    app_secret = getpass("App secret (hidden): ").strip()
    print(f"In the Graph API Explorer, tick these permissions: {', '.join(PERMISSIONS)}")
    short_token = getpass("Short-lived user token (hidden): ").strip()

    long_token = graph(version, "oauth/access_token", grant_type="fb_exchange_token", client_id=app_id,
                       client_secret=app_secret, fb_exchange_token=short_token)["access_token"]
    pages = graph(version, "me/accounts", access_token=long_token, fields="id,name,access_token", limit=100)["data"]
    page = next((p for p in pages if p["id"] == page_id), None)
    if page is None and (not pages or page_id):
        # me/accounts does not list Pages reached through a Business portfolio role,
        # so ask for the Page directly. A Page token from a long-lived user token does not expire.
        if not page_id:
            page_id = input("Page ID (FB_PAGE_ID): ").strip()
        page = page_by_id(version, page_id, long_token)
    if page is None:
        for number, p in enumerate(pages, 1):
            print(f"{number}. {p['name']} ({p['id']})")
        page = pages[int(input("Which Page? Enter its number: ")) - 1]

    info = graph(version, "debug_token", input_token=page["access_token"],
                 access_token=f"{app_id}|{app_secret}")["data"]
    expires = "never" if not info.get("expires_at") else f"at unix time {info['expires_at']}"
    print(f"Page: {page['name']} ({page['id']})")
    print(f"Token expires: {expires}")
    print(f"Permissions: {', '.join(info.get('scopes', []))}")

    set_key(ENV_FILE, "FB_PAGE_ID", page["id"])
    set_key(ENV_FILE, "FB_PAGE_ACCESS_TOKEN", page["access_token"])
    print(f"Saved FB_PAGE_ID and FB_PAGE_ACCESS_TOKEN to {ENV_FILE.name}.")

    missing = [name for name in ("instagram_basic", "instagram_content_publish") if name not in info.get("scopes", [])]
    if missing:
        print(f"Instagram not set up: the token is missing {', '.join(missing)}. "
              "Tick them in the Explorer and run this script again.")
        return
    linked = graph(version, page["id"], access_token=page["access_token"],
                   fields="instagram_business_account").get("instagram_business_account")
    if not linked:
        print("Instagram not set up: this Page has no linked Instagram Business or Creator account. "
              "Link one in the Page settings (or Meta Business Suite), then run this script again.")
        return
    set_key(ENV_FILE, "IG_USER_ID", linked["id"])
    print(f"Instagram account: {linked['id']}")
    print(f"Saved IG_USER_ID to {ENV_FILE.name}.")


if __name__ == "__main__":
    main()
