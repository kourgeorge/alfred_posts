# Plan: rewrite Alfred Studio in TypeScript (server only)

**Short answer.** The rewrite fits in 9 steps. Most of the logic already exists in JavaScript: `server/*.js` is a line-by-line copy of the Python worker, made for Cloudflare and checked against it by `tests/parity/cases.json`. What it does not have is Instagram publishing, the on-disk store and Pillow's image work. So the job is mostly: turn `server/*.js`, `gateway/*.js` and `local/*.js` into TypeScript, port the Instagram parts and `studio/service.py` from Python, and rebuild `web/` in React. The old system keeps running until step 8 switches `deploy/alfred-web.service` over, and step 9 deletes the old code.

How production runs today (from `local/server.js`, `local/backend.js`, `local/scheduler.js`, `docs/SERVER.md`): nginx serves `dist/` and sends `/api/`, `/media/` and `/telegram/webhook` to `node local/server.js` on 127.0.0.1:8787. That program uses the shared gateway (`gateway/core.js`) with the `localBackend`. Each dashboard command, and the timer at :07 and :37 past every hour, starts `python -m studio.runner` as a separate process, which does the real work (`studio/*.py`, plus `config.py content.py drive.py facebook.py instagram.py` in the repo root).

---

## 1. Feature map (what the system does, and where it lives now)

### 1a. Login, sessions, request rules — `gateway/core.js`
- Password login, `POST /api/login`: compared with HMAC against `STUDIO_PASSWORD`. It returns a signed token (`base64(json{exp,nonce}).base64(HMAC)`), keyed with `SESSION_SECRET\0STUDIO_PASSWORD`, and lasts 8 hours (`SESSION_SECONDS`). The browser keeps it in memory only (`web/api.js`).
- Login throttle: 10 tries per IP per 10 minutes, at most 2048 IPs held. The IP comes from `X-Real-IP` or the last `X-Forwarded-For` entry (`throttle`).
- Origin check plus CORS headers (`origins` = the request's own origin + `ALLOWED_ORIGINS`), a 64 KB JSON body limit, a 4 MB whole-request limit (`local/server.js`), and safe error replies (never upstream text).
- `slimState`: drafts that still hold an inline `data:image/jpeg` preview are sent with `preview=null, has_preview=true`.

### 1b. Every HTTP route today (`gateway/core.js` `createGateway`, `local/server.js`)
| Route | What it does |
| --- | --- |
| `GET /` | `{service, login}` info (no auth) |
| `OPTIONS *` | CORS preflight |
| `POST /api/login` | password → session token, `backend: "local"` |
| `GET /api/state` | the whole state.json (slimmed) |
| `GET /api/previews/:id` | a draft's JPEG from `previews/<id>.jpg`, or from an old inline preview |
| `POST /api/uploads/:uuid` | save the upload manifest (`uploadManifest`: jpg/png/webp ≤10 MB, mp4/mov ≤50 MB, 2 MiB parts, sha256) |
| `PUT /api/uploads/:uuid/parts/:n` | save one base64 part (n < 25), written once only (`link()`; 409 if a different file is sent) |
| `GET /api/uploads/:uuid/parts/:n` | read a part back (the page checks resumable uploads) |
| `POST /api/commands` | check the command (`validateCommand`), then run it in the background; replies 204 |
| `GET /api/secrets` | names of the credentials that are set (from the env file + `secrets.enc`) |
| `PUT /api/secrets/:name` | save one credential, encrypted, in `data/secrets.enc` (`local/secrets.js`) |
| `GET /api/secrets/public-key` | GitHub only (libsodium sealed box); **drop** |
| `GET /api/telegram`, `PUT /api/telegram`, `POST /api/telegram/connect` | bot settings, status and webhook connect (`gateway/telegram-settings.js`) |
| `GET/HEAD /media/<32 hex>.(jpg\|mp4)` | public, temporary media links for Instagram; checks the manifest's type, size, parts and expiry (≤2 days) |
| `POST /telegram/webhook` | the Telegram bot; checks `X-Telegram-Bot-Api-Secret-Token` (`gateway/telegram.js`) |

### 1c. Dashboard commands (`POST /api/commands`; checked in `gateway/core.js`, run in `studio/service.py` `Studio.execute`)
Every command has an `id` (8–150 characters). `Studio.command` writes it to `operations` first, so the same id never runs twice. Errors are saved as safe text (`safe_error`, with Instagram and Facebook code tables). Optional `notify_chat_id`/`notify_language` make the runner send the result to Telegram (`studio/telegram.py`).
- `generate` (a Drive photo/video/question or news; post type, source, caption style, targets), `generate_upload` (an uploaded file + description), `create_upload_draft` (a caption approved in Telegram; can also schedule or publish), `replace_media`
- `save_draft`, `schedule_draft`, `cancel_draft`, `delete_draft`, `publish` (reserve → download and check the sha256 → Facebook → Instagram; ends `uncertain` when the result is unclear and is never retried)
- `save_schedule`, `toggle_schedule`, `delete_schedule`, `run_due` (= `tick`), `recover_missed`
- `save_prompt` (image/video/question/news/news_selection, with a revision check), `save_source`, `delete_source` (`studio/sources.py`), `save_post_type`, `delete_post_type` (`studio/post_types.py`)
- `refresh_models`, `save_model`, `test_openai` (`studio/models.py` → `scripts/openai-models.mjs`)
- `check_connection` (`studio/connection.py`: token valid, page access, permissions, Instagram account), `refresh` (missed runs + video/Reel status), `refresh_stats` (Instagram stats, forced)
- Limits: 30 open drafts, 12 schedules, 30 sources, 30 post types, 150 operations kept, captions 1–12,000 characters, prompts ≤8,000.

### 1d. Schedules, "is it due", missed runs — `studio/scheduler.py`, `studio/missed.py` (JS copies: `server/scheduler.js`, `server/missed.js`)
- A schedule has a name, a type (image/video/question), a mode (draft/publish), a timezone (default Asia/Jerusalem), a time HH:MM, days 0–6 (Mon=0), enabled, instructions (≤2,000), and optional source_id, post_type_id and targets.
- `recent_slots`: local times on the chosen days, newest first. Times that do not exist when clocks spring forward are skipped (`fold=0`), and so are times before `starts_at`. A slot is written `YYYY-MM-DD@HH:MM`.
- **Due** (`due_slot`): the newest slot is at most 24 h old (`LATE_LIMIT`) and comes after both `last_slot` and `last_missed_slot`. The draft id is `sha256("<schedule id>:<slot>")[:32]`.
- **Missed** (`capture_missed`): older slots, or any slot when a schedule is edited, paused or deleted (`retiring`), become `missed_runs` records plus a `missed_schedule` operation. Old missed receipts kept in `operations` are imported. A failed run with no draft becomes a failed missed record. `recover_missed` makes the draft later.
- `tick` (`studio/service.py`): writes `scheduler.last_started_at`, captures missed runs, refreshes video, Reel and stats status, publishes scheduled drafts that are due (`scheduled-<id>-<rev>`), and runs due schedules (reserve, then `generate`, then `publish` if mode=publish).
- The timer is `local/scheduler.js`, at minutes 7 and 37. It skips a run while the last one is still going, and `STUDIO_RUNNER=off` turns it off.

### 1e. Drafts, previews, uploads
- Draft statuses: draft, scheduled, failed, preparing, publishing, processing, published, uncertain, deleted.
- Previews: JPEG thumbnails at most 720×480, quality 65 (`studio/media.py thumbnail`, Pillow). `split_previews` (`studio/store.py`) moves inline previews to `previews/<draft id>.jpg` on every write.
- Uploads: `studio/uploads.py` puts the parts back together and checks the sha256. `validate_media` checks a still image with Pillow, and a video by its `ftyp` brand. Telegram photos and videos go through the same upload format (`gateway/telegram.js saveUpload`).

### 1f. Post making — `content.py`, `prompts.json`, `caption_styles.json`, `studio/post_types.py` (JS: `server/content.js`, `server/post_types.js`)
- One OpenAI chat completion per caption, through `OPENAI_BASE_URL` (LiteLLM allowed, `openai_base_url`). A fixed Hebrew accuracy note is added to every system prompt.
- Prompt layers, in this order: the post type's prompt → the schedule's instructions (`schedule_prompt`) → the caption style (`caption_prompt`) → Instagram lines when posting to Instagram only (`instagram_lines_prompt`). A separate Instagram caption is made when the post type has `instagram_caption.separate` (`generate_instagram_caption`).
- Models: `OPENAI_MODEL`, `OPENAI_MODEL_VIDEO` and `OPENAI_MODEL_QUESTION` (default gpt-4.1-mini). `ai_settings.model` replaces all three (`apply_model`).
- Question forms: `drive.py pick_question` reads Google Forms (service account only), takes questions that have an image, and gets the image only from Google hosts (`google_image`).
- Post types: built-in `type-image/video/question/news` are seeded from the prompts and sources until the owner saves a list.

### 1g. Google Drive sources — `drive.py`, `studio/sources.py` (JS: `server/drive.js` already uses plain fetch with a JWT for the service account)
- Named sources `{id, name, kind, folder_id, link}`, seeded from `DRIVE_FOLDER_ID*`. It picks a random file not yet in `posted[type]`, and the download is checked again by sha256 before publishing. Auth is `GOOGLE_SERVICE_ACCOUNT_JSON` (or `_FILE`), or `GOOGLE_API_KEY` for public folders.

### 1h. Facebook and Instagram — `facebook.py`, `instagram.py`, `studio/media.py`, `studio/service.py`
- Facebook (Graph `FB_GRAPH_VERSION`, default v23.0): link posts for news, photo by bytes, video by bytes, then `video_status` until it is published.
- Instagram (`IG_USER_ID`): a photo needs a public JPEG link. `prepare_jpeg` pads the photo to between 4:5 and 1.91:1 and keeps it under 8 MB (Pillow); it is staged under `media/<token>/`. Reels go by resumable byte upload, or fall back to a link that lasts 6 h. The container stays `processing` until `refresh_instagram` publishes it. Results go in `draft.instagram`. Stats (likes, comments, reach, views, saved, shares) are read at most every 3 h for 30 days. Media link addresses come from `STUDIO_GATEWAY_URL` (the default is the old workers.dev address).

### 1i. Tavily news — `studio/news.py` (JS: `server/news.js`)
- 4 parallel Tavily searches on chosen domains → candidates (≤8 days old, not posted) → the AI ranks them (`news_selection` prompt) → it finds a preview image (Open Graph first, at least 300×150, Pillow) → the AI writes the caption, and the source line is added after it. `fetch_public` checks DNS for private addresses and connects to the checked IP.

### 1j. Telegram bot — `gateway/telegram.js`, `gateway/telegram-settings.js`, `studio/telegram.py`
- Private chats with allowed user IDs only. The owner sends a photo or video and chats with the AI (OpenAI tools). The tools are `list_posts`, `get_post`, `propose_post`, `propose_edit`, `propose_delete`, `propose_generate`, `list_schedules`, `propose_schedule`, `propose_schedule_switch`, `propose_delete_schedule`, `propose_missed` and `propose_run_due`. Each proposal shows **Approve/Cancel** buttons (`ok:<id>` / `no:<id>`) and lasts 24 h; an approved proposal becomes a normal command with `notify_chat_id`. `/start` replies with the sender's user ID.
- The chat is kept in `telegram/chat-<id>.json` and written with a sha compare-and-swap. Settings are in `telegram/settings.json` (enabled, users, model, openai_base, revision, AES-GCM `secrets`). The result message comes from `studio/telegram.py` in English or Hebrew.

### 1k. Settings page and secrets store — `web/app.js settingsPage`, `local/secrets.js`, `studio/settings.py`
- Settings has four tabs: Connections (save the keys, connection check, OpenAI test), AI prompts (post types, sources, news prompts), AI model (refresh, choose, save), and Telegram bot.
- The keys that can be saved are the list `secrets` in `gateway/core.js` = `SECRET_NAMES` in `studio/settings.py`. They are stored in `data/secrets.enc` as JSON `{v,salt,nonce,ct,mac}`: an HMAC-SHA256 keystream XOR plus an HMAC tag, with the key in `STUDIO_SETTINGS_KEY`. Saved values win over the env file (`apply_local_secrets`). `capture_settings` copies the non-secret ones (`VISIBLE_SETTINGS`) into `connection_settings`.

### 1l. Activity log, operations, dashboard
- `operations` (newest first, 150 kept) shows the progress of each command; the page polls `/api/state` (`web/app.js sync`, `pendingBanner`). The Activity page (`web/activity.js`) puts posts, missed runs and failed operations together under "Needs attention".
- Dashboard pages: overview, create, schedule (weekly calendar), activity and settings. Languages are en/he/ar with RTL (`web/i18n.js`, `web/translations.js`, `web/rtl.css`). The Create page has an Instagram preview card, phone layout (`web/mobile.css`), camera capture, and a demo mode with no server (`web/demo.js`).

### 1m. Other files (outside the studio)
- `scripts/telegram_setup.mjs` (webhook setup) and `scripts/facebook_page_token.py` (makes a Page token): keep, ported to TS.
- `scripts/import_state.py`: one-time import, already done (T-38); drop.
- `scripts/restore_published_previews.py`, `configure_automation.py`, `package_gateway.py`, `push_gateway.py`, `cloudflare-config.mjs`: GitHub, Cloudflare or Sites only; drop.
- Separate tools: `post_to_facebook.py` + `history.py` (the old command line), and `ads_image_pilot.py`, `create_ad.py`, `create_ad_product.py` (`requirements-ads.txt`, python-bidi). These are not part of the studio; **the owner should decide** whether to drop them (my guess: drop).

## 2. state.json and the files under data/

From the code (`studio/store.py empty_state`, `studio/service.py`, `studio/missed.py`, `studio/models.py`, `studio/settings.py`, `studio/sources.py`, `studio/post_types.py`), not from real data:

| Key | Holds |
| --- | --- |
| `version` | 1 |
| `updated_at` | ISO time of the last write |
| `drafts[]` | `id, type, status, revision, created_at, schedule_id, post_type_id, caption_style, source{key,…}, text, instagram_text?, preview\|null, has_preview?, targets?, scheduled_at, attempt_id, error, published_at, facebook_id, facebook_url, missed_run_id?, instagram{status, container_id, id, url, error, reason, media_token?, stats{like_count, comments_count, reach, views, saved, shares, fetched_at, missing_permission?}}`. `source` depends on the kind: Drive `{id,name,url,sha256}`, question `{form_id,question_id,name,question,answers,url,sha256}`, upload `{upload_id,name,sha256,size,mime,parts,description?,origin?}`, news `{name,url,sha256,publisher,region,source_date,retrieved_at,image_url,image_description,media_kind}` |
| `schedules[]` | `id, created_at, starts_at, name, type, mode, timezone, time, days, enabled, instructions, source_id?, post_type_id?, targets?, last_slot, last_run, last_draft_id, last_status, last_error, last_missed_slot, last_missed_at` |
| `operations[]` | `id, action, status (running/complete/failed), created_at, finished_at, result, error`; `missed_schedule` records also have `schedule_id, slot` |
| `missed_runs[]` | `id, schedule_id, slot, name, type, mode, timezone, scheduled_at, created_at, status, error?, draft_id?, resolved_at?` |
| `posted` | `{image:[], video:[], question:[], news:[]}`: source keys already used |
| `prompts`, `prompt_revisions` | text and revision number per type (image/video/question/news/news_selection) |
| `sources[]` | `{id, name, kind, folder_id, link}` (missing = seeded) |
| `post_types[]` | `{id, name, format, prompt, source_id, targets, instagram_caption{separate,lines}\|null, revision}` (missing = seeded) |
| `ai_settings` | `{model, revision}` |
| `model_catalog` | `{ids[], refreshed_at, …}` from `scripts/openai-models.mjs` |
| `openai_test` | `{ok, reason?, status?, models?, checked_at}` |
| `connection_check` | `{checked_at, ok, checks[{network, id, ok, permission?, optional?, …}]}` |
| `connection_settings` | `{values{VISIBLE_SETTINGS}, updated_at, run_number}` |
| `scheduler` | `{last_started_at, last_finished_at}` |

Times written by Python look like `2026-10-06T10:22:01.123456+00:00`; `server/util.js isoUtc/parseIso` already read and write that shape. Keys must stay snake_case.

Files under `data/` (`STUDIO_STATE_DIR`): `state.json`, `.lock` (Python's flock), `previews/<draft id>.jpg`, `uploads/<uuid>/{manifest.json, part-NN.bin}`, `media/<32 hex>/{manifest.json {type,size,parts,sha256,expires_at}, part-NN.bin}`, `telegram/settings.json`, `telegram/chat-<chat id>.json` (`{version, updates, messages, upload, pending}`), `secrets.enc`, `backups/` (`deploy/backup.sh`). The env file is `secrets/studio.env` (the names are in `deploy/studio.env.example`).

## 3. Target layout

```
src/
  shared/    state.ts (types for section 2), commands.ts (command types + checks), i18n strings
  server/    index.ts (Fastify start), app.ts (routes), auth.ts, store.ts, secrets.ts,
             studio/ (service, scheduler, missed, sources, post-types, prompts),
             providers/ (openai, google, facebook, instagram, tavily-news, images, connection),
             telegram/ (bot, settings, notify), runner.ts (queue + :07/:37 timer)
  web/       main.tsx, api.ts, pages/ (Overview, Create, Schedule, Activity, Settings/*),
             components/, demo.ts, styles/ (today's CSS moved over)
test/        server/*.test.ts, web/*.test.tsx, browser/*.spec.ts, fixtures/
prompts.json, caption_styles.json   (kept at the root, read by both sides)
```
Main packages: `fastify`, `@fastify/static`, `sharp` (in place of Pillow), `react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `typescript`, `tsx` (for running TS while developing), `vitest`, `@playwright/test`. No `openai` or `googleapis` SDK: plain `fetch`, as in `server/*.js`. `undici` (comes with Node 22) is used for the pinned-IP news fetch.

Commands at the end (step 9): `npm run build` = `tsc -p src/server` + `vite build` → `dist/server`, `dist/web`. `npm start` = `node dist/server/index.js`. `npm test` = `tsc --noEmit && vitest run` (Playwright stays as `npm run test:browser`). Until step 9 the new scripts are named `build:ts`, `test:ts`, `start:ts`, so `npm run build`, `test:gateway` and `test:server` keep working for the old system.

## 4. Steps (in order; steps marked ∥ can run side by side)

1. **Skeleton + shared types.** Add `tsconfig`, vitest, the `*:ts` scripts and empty `src/`. Write `src/shared/state.ts` and `commands.ts` (the checks from `gateway/core.js validateCommand`). Test: the types and checks load the fixtures in `tests/` and the cases in `tests/parity/cases.json`. Replaces nothing yet.
2. **Pure studio rules (∥ with 3, 4).** Port `server/{util,scheduler,missed,sources,post_types,uploads,content,openai_base}.js` to `src/server/studio/` and add types. Test: port `tests/server/{scheduler,sources,post_types,parity,openai_base}.test.js` and run all of `cases.json`. This replaces the Python files `studio/{scheduler,missed,sources,post_types}.py` and the prompt parts of `content.py`.
3. **Disk store + secrets (∥).** `store.ts` reads and changes state.json the way `FileStore` does (atomic temp file + rename, an in-process lock around each change, `split_previews`, `emptyState`), plus uploads, `media/` staging, removal and clean-up, telegram files with sha compare-and-swap, and `secrets.enc` (same format as `local/secrets.js`). Test: port `tests/test_file_store.py`, `test_media_link.py`, `test_local_secrets.py` and `tests/server/local_secrets.test.js`. Add a check that a `secrets.enc` written by today's code opens, and a state.json made by Python comes back unchanged.
4. **Providers (∥; can be split into 4a and 4b).** 4a: OpenAI (+ `scripts/openai-models.mjs` model list and test), Google Drive and Forms (from `server/drive.js`), Tavily news (from `server/news.js`, plus the DNS and pinned-IP check from `studio/news.py`), and images with sharp (thumbnail, `validate_media`, news preview). 4b: Facebook (`facebook.py`), Instagram (`instagram.py`: containers, resumable Reel, status, publish, permalink, stats, `prepare_jpeg`), and the connection check (`studio/connection.py`, which includes Instagram, unlike `server/connection.js`). Test: a fake `fetch` (or undici `MockAgent`), ported from `test_instagram.py`, `test_instagram_stats.py`, `test_connection_check.py`, `test_news.py`, `test_uploads.py` and `tests/server/news_uploads.test.js`.
5. **Studio service + runner.** Port `studio/service.py` (the Python version, because it has Instagram), `studio/media.py`, `studio/models.py`, `studio/settings.py` (`capture_settings`, saved keys win) and `studio/telegram.py` (result messages) to `src/server/studio/service.ts`. `runner.ts` runs commands in the same Node process: each command is started without waiting for it, and the timer at :07 and :37 never overlaps itself. Test: port `tests/test_studio.py`, `test_instagram_publish.py`, `test_telegram.py`, `test_models.py` and `test_settings.py`, using a store in memory and fake providers.
6. **Fastify server.** `app.ts` has every route in 1b except `/api/secrets/public-key`, with the same session, throttle, origin and size rules, the `/media` stream, static `dist/web` with an `index.html` fallback, and listens on 127.0.0.1:`STUDIO_PORT`. The Telegram part ports `gateway/telegram.js` + `telegram-settings.js` (it can be a separate worker, ∥). Test: `fastify.inject` versions of `tests/gateway.test.js`, `tests/server/local.test.js`, `tests/telegram.test.js`, `tests/gateway-upload-cpu.test.js`, `tests/server/telegram_draft.test.js` and `tests/models.test.js`. Also run it by hand on a **copy** of `data/` on port 8788.
7. **React frontend (∥ with 3–6 once step 1 is done; split into 7a and 7b).** 7a: the API client (same-origin only, no libsodium or GitHub/Cloudflare branches), i18n (move `translations.js` over with the same English keys), login, layout, Overview, Create (uploads, camera, Instagram preview) and Activity. 7b: Schedule, the Settings tabs, the Telegram page and demo mode. Keep today's CSS files. Test: vitest + Testing Library for the helpers (`activity`, `utils`, `uploads`), and port `tests/browser/*.spec.js` (but not `cloudflare.spec.js`) against `vite preview` of the new build.
8. **Switch over.** Change `deploy/alfred-web.service` to `ExecStart=/usr/bin/node dist/server/index.js` (no `STUDIO_PYTHON`). `deploy/deploy.sh` then runs `npm ci && npm run build:ts` with no venv step. `deploy/nginx-alfred.conf` sends everything to 8787. Update `deploy/install.sh`, `docs/SERVER.md` and `tests/test_deploy_files.py` → `test/server/deploy.test.ts`. Rehearse on a copy of `data/`; to roll back, run the old unit file again (the data format is the same).
9. **Delete the old code.** Remove `studio/`, the root `*.py`, `requirements*.txt`, `local/`, `gateway/`, `server/`, `cloudflare/`, `wrangler.jsonc`, `deployment/`, `web/`, `.openai/hosting.json`, the dropped scripts, `.github/workflows/pages.yml`, the Python and old JS tests, and the `libsodium-wrappers`/`wrangler` packages. Change `checks.yml` to `npm ci && npm test && npm run build`, rename the `*:ts` scripts to `build/test/start`, and update `README.md` and `STUDIO.md`. **The owner must also change symcc's test commands** (`npm run test:gateway`, `test:server` and `pytest` will be gone).

## 5. Risks and how they are handled

- **Pillow** (thumbnails, `validate_media`, `prepare_jpeg`, news previews) → `sharp` in step 4. `metadata()` gives `format` and `pages` (frames), which is enough for the "one still JPG/PNG/WebP" check ([sharp docs](https://sharp.pixelplumbing.com/api-input/)). `.rotate()` applies EXIF turning and `.flatten({background:'#fff'})` gives a white background. Thumbnail bytes will differ from Pillow's; that is harmless, because the sha256 is taken on the original file, not on the preview. sharp ships prebuilt binaries for Linux x64 (I did not check the server's CPU type).
- **google-api-python-client** → plain fetch + RS256 JWT, as `server/drive.js` already does. Big video downloads need a byte limit (50 MB).
- **urllib3 pinned IP** (blocks news links to private addresses, so a news page cannot be used to reach machines on the owner's own network). `server/news.js` has no such check (Cloudflare did not need one). Step 4 adds an undici `Agent` whose `connect.lookup` refuses non-public addresses.
- **Python vs JS details** (str.strip, len on emoji, isoformat, `fold`, `dict.get`): `server/util.js` and the parity cases already cover them. Keep `cases.json` as a fixture until step 9.
- **One process instead of many.** Python serialised writes with `flock` on `data/.lock` across processes. The new server uses one in-process lock per `change()`. Old and new must **never** run on the same `data/` at once: step 6 tests on a copy, and step 8 stops the old service first. A crash in the middle of a publish leaves `preparing`/`publishing`/`uncertain`, as a killed Python run does today; never retry it on its own.
- **Telegram settings key.** `gateway/telegram-settings.js` seals with `SETTINGS_KEY`, but `deploy/studio.env.example` only lists `STUDIO_SETTINGS_KEY`. So on the server today, saving bot keys from the dashboard probably fails unless `SETTINGS_KEY` is set (I did not check the live server). The new code should use `STUDIO_SETTINGS_KEY` and also try `SETTINGS_KEY`, so it can open an existing `telegram/settings.json`.
- **Media link address.** `studio/media.py` falls back to the old workers.dev address. The new code must require `STUDIO_GATEWAY_URL` (https) and never fall back.
- **Frontend size** (`web/app.js` 1,299 lines + 2,115 lines of translations, built from HTML strings). Splitting the work into 7a/7b, keeping the CSS and the translation keys, and porting the Playwright specs keeps the behaviour the same.
- **Sessions.** The browser keeps the token in memory only, so the switch at most asks the owner to sign in again. No session data needs to be carried over.

**Recommended next step:** ask the owner about the separate Python ad tools (1m), then start steps 1, then 2/3/4 and 7a side by side.
