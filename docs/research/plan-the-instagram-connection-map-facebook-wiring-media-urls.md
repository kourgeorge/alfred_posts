# Plan the Instagram connection (map Facebook wiring, media URLs)

Research note. It keeps the answer of task T-1. No project files were changed by that research.

## The question

How can the studio also post to Instagram? Where is Facebook wired in today, and how can Instagram get public links to our photos and videos?

## Short answer

- Instagram can reuse the existing Facebook Page token. The token has to be made again with two more permissions: `instagram_basic` and `instagram_content_publish`.
- The only new setting is the Instagram account ID (`IG_USER_ID`).
- The hard part is media. Instagram fetches photos from a public web address. Videos can probably be sent as bytes.
- Suggestion: serve photos through a short-lived, hard-to-guess link on the gateway we already run, and send videos as bytes. No new hosting service or account is needed.

## 1. Every place Facebook is wired today

**Both servers are live and must stay the same.**
- `studio/` (Python) runs in GitHub Actions. This is the live install behind alfstudio.kour.me.
- `server/` (JavaScript) runs the separate Cloudflare install (`cloudflare/worker.js`, `cloudflare/backend.js`).
- STUDIO.md:476 says "When changing server behaviour, change both `studio/` and `server/`."
- It was not checked whether the Cloudflare install is deployed, but it has full code and tests.
- The Telegram bot exists only in the GitHub install (STUDIO.md:283). Its code is `gateway/telegram.js` (JS) and `studio/telegram.py` (Python result messages).

**Sending to Facebook**
- `facebook.py`: `post_link_to_page`, `post_photo_to_page`, `post_photo_url_to_page` (only the command-line tool uses this one), `post_video_to_page`.
- `server/facebook.js`: `postLink`, `postPhoto`, `postVideo`, `videoStatus`.
- `studio/media.py:120-133` and `server/media.js:104-110`: `publish()` picks link, video or photo by draft type, and `video_status()` checks a video.
- `download()` (studio/media.py:97, server/media.js:81) gets the exact bytes and checks the sha256 before sending.

**Publishing flow and saved fields**
- `studio/service.py:149-209` and `server/service.js:181-252`: reserve, download, `status='publishing'`, send.
- If Facebook does not confirm, the post becomes `uncertain` and is never retried.
- If it works, the draft gets `facebook_id`, `facebook_url` and `published_at`, and status `published` (or `processing` for a video).
- `refresh_videos` / `refreshVideos` checks processing videos on every scheduled check.
- `safe_error` (service.py:21, service.js:24) only reads codes from messages that contain "Facebook". Code 190 means "token invalid".

**Settings**
- `config.py:24-26,64-66`: `fb_page_id`, `fb_page_access_token` and `fb_graph_version` (default v23.0) are required.
- `server/settings.js:6-10` has `SECRET_NAMES` and `VISIBLE_SETTINGS`. `providerConfig` at :84-86 maps the same values.
- `studio/settings.py:7` has `VISIBLE_SETTINGS`.
- `gateway/core.js:13` has the `secrets` allowlist.
- `cloudflare/backend.js:60` (`requireSettings`) requires the page ID and token.
- `deployment/studio.yml` passes `FB_*` values to the job.
- `scripts/configure_automation.py:43-45` uploads them.
- `scripts/facebook_page_token.py` makes the Page token. Today it asks only for pages_show_list, pages_read_engagement and pages_manage_posts.

**Web app**
- `web/app.js:371`: the Settings Facebook panel (`FB_PAGE_ACCESS_TOKEN`, `FB_PAGE_ID`). Page ID check at :698.
- `web/app.js:202`: the post editor's Facebook preview card and "View on Facebook".
- `web/app.js:271`: the Activity card link.
- `web/app.js:826-828`: the publish dialog and "Publish to Facebook".
- `web/app.js:839`: the "run due" dialog.
- `web/app.js:636,748`: schedule form text. The form only offers image, video and question.
- `web/app.js:60`: the "Check Facebook" badge.
- `web/app.js:620`: `draftCommand` builds edit, save, schedule and publish commands.
- `web/utils.js:89`: the list of allowed link hosts includes facebook.com but not instagram.com.
- `web/translations.js`: 13 Facebook strings (he, ar).
- `web/demo.js`, and `web/index.html:7` (page description).

**Gateway**
- `gateway/core.js`: `validateCommand`, which allows only known command fields.
- There is already one route that needs no login: `/telegram/webhook` (core.js:153). This shows a public route is possible.

**Telegram bot**
- `gateway/telegram.js`: welcome text :32, run-due text :57, tool list :113-146, AI instructions :266-288, `facebook_url` in `get_post` :383, and command building in `propose_post`, `propose_edit` and `propose_schedule` (:385-466).
- `studio/telegram.py:10,17,55`: "Published on Facebook: {url}" messages.

**Saved state** (in `state.json`)
- Each draft has `id, type, status, revision, source{key, sha256, upload_id…}, text, preview, scheduled_at, attempt_id, error, published_at, facebook_id, facebook_url`.
- There is also `posted[type]`, the list of used source keys.
- `history.py` is only for the command-line tool and is not affected.

**Tests that touch Facebook**
- `tests/parity/cases.json`: the `safe_error` and `validate_schedule` cases, checked by `tests/test_parity.py` and `tests/server/parity.test.js`.
- `tests/test_studio.py:155-177` and `tests/server/studio.test.js:115-165`: publish and video processing.
- `tests/test_uploads.py:85-166` and `tests/server/news_uploads.test.js:25-270`: fake Graph addresses.
- `tests/test_settings.py`, `tests/gateway.test.js:41-87` (secret allowlist).
- `tests/telegram.test.js`, `tests/test_telegram.py`, `tests/server/telegram_draft.test.js`.
- Browser tests: `settings.spec.js`, `studio.spec.js`, `i18n.spec.js`, `uploads.spec.js`, `mobile.spec.js`, `live.spec.js`, `caption-styles.spec.js`.

## 2. Instagram API (with Facebook Login and a Page token)

From Meta's docs:
- **Token:** a Page access token works. It needs `instagram_basic`, `instagram_content_publish` and `pages_read_engagement` (plus `ads_management`/`ads_read` if the Page role came through Business Manager). It uses the same `graph.facebook.com` address. So the current token can be reused once it is regenerated with the extra permissions.
- **Account ID:** `GET /{page-id}?fields=instagram_business_account` returns `instagram_business_account.id`, which is the IG user ID. The Instagram account must be a Business or Creator account linked to the Page. Pages that need "Page Publishing Authorization" can't publish until it is done.
- **Photo:** `POST /{ig-id}/media` with `image_url` and `caption` gives a container ID. Then `POST /{ig-id}/media_publish` with `creation_id` gives the media ID.
  - JPEG only, at most 8 MB.
  - Shape must be between 4:5 and 1.91:1. A 9:16 phone photo fails with error 36003.
- **Video (Reel):** the same, with `media_type=REELS` and `video_url`. Optional `share_to_feed`.
  - MP4/MOV, H.264 or HEVC video, AAC audio, 3 s to 15 min, at most 300 MB.
  - Bytes instead of a link: create the container with `upload_type=resumable`, then `POST https://rupload.facebook.com/ig-api-upload/<ver>/<container>` with headers `Authorization: OAuth <token>`, `offset: 0`, `file_size`, and the file bytes as the body.
  - The docs say resumable upload is "only for apps that have implemented Facebook Login for Business". It is not confirmed that our app qualifies. Photos cannot use this route.
- **Status checks:** `GET /{container}?fields=status_code` returns IN_PROGRESS, FINISHED, ERROR, EXPIRED or PUBLISHED.
  - Meta suggests checking once a minute for no more than 5 minutes.
  - Containers expire after 24 h.
  - Publishing too early gives error 9007/2207027.
  - The post link comes from `GET /{media-id}?fields=permalink`. This field was taken from Meta's IG Media reference, but that page was not fetched.
- **Limits:**
  - Caption: at most 2,200 characters, 30 hashtags and 20 @ tags. Facebook allows 12,000, which is what the editor checks today.
  - 100 posts per 24 h (one part of the page says 50).
  - 400 containers per 24 h.
- **Errors worth their own messages** (all come back as HTTP 400):
  - 9004/2207052: the media link could not be fetched.
  - 36003/2207009: wrong photo shape.
  - 36001: wrong photo format.
  - 352/2207026: wrong video format.
  - 36004/2207010: caption too long.
  - 9/2207042: daily limit reached.
  - 2207050: account restricted.
  - 190: token expired.

## 3. The public media link problem

Where media lives today:
- **Drive photos and videos** are private. The service account only has `drive.readonly` (drive.py:19, server/drive.js:5), so it cannot make files public.
- **Uploads** (website and Telegram) are stored as 2 MiB parts. In the GitHub install they sit on the private `studio-state` branch, read through the GitHub API by the gateway. In the Cloudflare install they are in the private R2 bucket `alfred-studio`.
- **Question images** are on Google's forms CDN. That is already a public link, but it may not be JPEG.
- **News** is a link only, so Instagram is skipped for news.

Options:
- **A (recommended for photos): a temporary link on the gateway.** At publish time:
  1. The server makes an Instagram-ready JPEG: padded to the allowed shape and kept under 8 MB. Python can use Pillow. JS can use the Cloudflare Images binding; whether its "pad" option works is not checked.
  2. It saves the file under a random, hard-to-guess name such as `media/<128-bit token>/part-NN.bin`, plus a small manifest with an expiry time. This goes on the studio-state branch (GitHub) or in R2 (Cloudflare).
  3. A new public route `GET /media/<token>.jpg` in `gateway/core.js` streams the file until it expires. Each backend gets a `readMedia` function.
  4. The file is deleted or expired after publishing.
  - Good: no new account, secret or service; the same code serves both installs; the random name itself is the key.
  - Bad: for a short time the photo is public to anyone who has the link. Meta's fetch also goes through the GitHub API on the GitHub install, which is slower. It is not checked how the free-plan Worker limits hold up with up to 4 parts per photo.
- **Videos: send the bytes to rupload.** No hosting at all for videos, but it depends on the "Facebook Login for Business" question above. Fallback: serve the video through the same gateway route. That is up to 25 parts for 50 MB, which is heavier for the Worker.
- **B: R2 with a public or signed link.** Easiest for the Cloudflare install. The GitHub install would need new S3-style R2 keys in Actions secrets and signing code. Cleaner hosting, but more secrets and work.
- **C: public Drive links.** Needs a Drive scope that can write, uploads are not in Drive, and Drive download links can return a warning page for big files. Not recommended.
- **D (idea only, not confirmed):** upload the photo to the Page as unpublished and hand Instagram its Facebook image link. No hosting needed, but it leaves hidden photos on the Page and relies on undocumented behaviour.

## 4. Recording a separate result for each network

Old drafts keep working with these additions:
- `targets: ["facebook","instagram"]` on drafts and recurring schedules. If missing, it means `["facebook"]`, so old drafts and schedules behave as today.
- Keep `facebook_id` and `facebook_url` exactly as they are. Add `instagram: {status, container_id, id, url, error}`.
  - `status` is one of `published`, `processing`, `skipped`, `failed` or `uncertain`.
  - For news it is `{status:'skipped', reason:'link'}`.
- The overall `status` still describes the post:
  - Facebook goes first. Its result is saved before Instagram starts.
  - If Facebook is uncertain, Instagram is not tried.
  - If Facebook works but Instagram fails or is uncertain, the post is `published` with a visible Instagram warning, and Activity lists it under "Needs attention". It is never retried automatically.
  - If only Instagram is chosen, Instagram's result drives the overall status.
- The `posted[type]` list is updated once any network has published.
- An Instagram video still processing is checked on each scheduled run, next to `refresh_videos`. It is published once FINISHED and becomes `uncertain` on ERROR or EXPIRED.
- The backends refuse an Instagram target when the caption is over 2,200 characters, and refuse Instagram-only for news.

## 5. Task split

1. **T-A Settings and token (start here).** Add `IG_USER_ID` as a visible setting.
   - Files: `server/settings.js` (both lists and `providerConfig` to `ig_user_id`), `studio/settings.py`, `config.py` (optional field), `gateway/core.js` secret list, `deployment/studio.yml`, `scripts/configure_automation.py`.
   - `scripts/facebook_page_token.py`: ask for the IG permissions, read `instagram_business_account` and save `IG_USER_ID`.
   - Tests: `tests/test_settings.py`, `tests/gateway.test.js`.
2. **T-B Instagram client, Python.** New `instagram.py`: create container, check status, publish, get permalink, resumable video upload, and an Instagram JPEG helper.
   - `safe_error` messages for Instagram.
   - Files: `instagram.py`, `studio/service.py` (safe_error), new parity cases in `tests/parity/cases.json`, a new `tests/test_instagram.py`.
3. **T-C Instagram client, JS.** Same as T-B in a new `server/instagram.js` and `server/service.js` safeError, plus `server/images.js` JPEG/pad.
   - Must match T-B's parity cases. Tests: `tests/server/parity.test.js`, a new `tests/server/instagram.test.js`.
   - Waits on T-B for the expected answers.
4. **T-D Temporary media link.**
   - `gateway/core.js` gets the public `/media/<token>` route with an expiry check.
   - `gateway/worker.js` and `cloudflare/backend.js` each get `readMedia`.
   - Staging and clean-up helpers go in `studio/store.py` and `server/store.js`.
   - Tests: `tests/gateway.test.js`, `tests/server/cloudflare.test.js`.
   - Can run alongside T-B and T-C.
5. **T-E Publish flow with targets, Python.**
   - `studio/service.py`: targets on drafts, schedules and the edit command; Facebook then Instagram with separate saved results; news skipped; Instagram processing check.
   - `studio/media.py`: publish per network.
   - `studio/scheduler.py`: `validate_schedule` accepts `targets`.
   - Tests: `tests/test_studio.py`, `tests/test_uploads.py`, `tests/test_news.py`, and the parity cases for `validate_schedule`.
   - Waits on T-A, T-B and T-D.
6. **T-F Publish flow with targets, JS.** Same as T-E in `server/service.js`, `server/media.js`, `server/scheduler.js`.
   - Tests: `tests/server/studio.test.js`, `tests/server/news_uploads.test.js`.
   - Waits on T-C, T-D and T-E.
7. **T-G Gateway command checks.** `gateway/core.js` `validateCommand`: an optional `targets` list (values facebook and instagram, at least one) on save, schedule, publish and `create_upload_draft` commands, and on `schedule.targets`.
   - Tests: `tests/gateway.test.js`.
   - Small; must land before or with T-H.
8. **T-H Website.**
   - `web/app.js`: Instagram fields in Settings; target checkboxes in the editor and the schedule form (Instagram turned off for news with an "Instagram skipped" note); a 2,200-character counter when Instagram is chosen; publish dialog, toasts and badges per network; "View on Instagram" and "Skipped on Instagram" in the editor and Activity.
   - Also `web/activity.js` (Instagram problems count as needing attention), `web/utils.js` (allow instagram.com), `web/translations.js` (he and ar for every new string), `web/demo.js`.
   - Tests: `tests/browser/settings.spec.js`, `studio.spec.js`, `i18n.spec.js`.
   - Waits on T-G. The backend side can arrive in parallel.
9. **T-I Telegram bot.**
   - `gateway/telegram.js`: a `targets` field in `propose_post`, `propose_edit` and `propose_schedule`; Instagram link, result and skipped note in `get_post`; welcome and AI instruction text.
   - `studio/telegram.py`: result messages for each network.
   - Tests: `tests/telegram.test.js`, `tests/test_telegram.py`, `tests/server/telegram_draft.test.js`, `tests/browser/telegram.spec.js`.
   - Waits on T-E and T-G.
10. **T-J Docs.** STUDIO.md: setup (regenerate the token with the IG permissions, link the IG account, complete Page Publishing Authorization), and "seven" to "eight" visible settings. Last.

## Not checked or unsure

- Whether our Meta app counts as "Facebook Login for Business", which decides whether videos can be sent as bytes. Test one small Reel by hand first.
- Whether the current token's app can be given `instagram_content_publish`; it may need app review.
- Whether the Cloudflare Images binding can pad a photo to a new shape.
- How the free-plan Worker limits hold up while Meta fetches a file.
- Whether Meta's fetcher sends Range requests.
- Whether the Cloudflare install is deployed today.

**Next step:** First run a quick manual test: regenerate the Page token with the IG permissions, read `instagram_business_account`, then publish one photo by link and one Reel by bytes with curl. That settles the open questions above. Then add T-A, T-B and T-D to the board, followed by the rest in the order listed.

## How it was found

By reading the project code (Python `studio/`, JavaScript `server/`, `gateway/`, `web/`, scripts and tests) and Meta's public docs. Nothing was run against Meta's API, and no project files were changed. Line numbers are from when T-1 was done and may have moved.

Sources:
- [Instagram content publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/)
- [IG User media reference (limits and specs)](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media)
- [Instagram error codes](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/error-codes)
- [Get started with Facebook Login (instagram_business_account)](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/get-started)
- [Page reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/page)
- [Stack Overflow 50709794 (missing instagram_business_account)](https://stackoverflow.com/questions/50709794/cant-get-instagram-business-account-id-through-facebook-graph-api)
