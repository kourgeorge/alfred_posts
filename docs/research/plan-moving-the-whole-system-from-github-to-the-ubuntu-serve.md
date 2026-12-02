# Plan moving the whole system from GitHub to the Ubuntu server

Research note. It keeps the answer of task T-30.

## Question

How can we move the whole system from GitHub to the Ubuntu server, and what must change, run once only, or be done by hand?

## Short answer

The move can be done without losing features. Keep the Python runner (`studio/`) and the shared website/gateway code. Replace only the GitHub parts: the state storage, the "start a job" step, the secrets store, and the hosting. Add a small local Node web service on the server that reuses `gateway/core.js` with a new "local" backend. It would start `python -m studio.runner` for each command. A systemd timer would run the 7/37 minute check.

Don't port the Cloudflare JavaScript server (`server/`). `STUDIO.md:289-295` says it has no Instagram and no Telegram bot.

## How it was found

Only by reading the repo. Nobody logged in to the server, called any API or printed any secret. Items marked "guess" are not verified.

Key files read: `deployment/studio.yml`, `.github/workflows/pages.yml`, `.github/workflows/checks.yml`, `studio/store.py`, `studio/runner.py`, `studio/settings.py`, `gateway/worker.js`, `gateway/core.js`, `cloudflare/backend.js`, `STUDIO.md`.

## 1) What GitHub does for us today

**Two repos.**
- The public repo `kourgeorge/alfred_posts` holds the code and the website (`STUDIO.md:15`).
- The private repo `kourgeorge/alfred_posts_automation` holds the state, the secrets and the workflow (`STUDIO.md:16`, `gateway/worker.js:7`).

**Workflows.**
- `.github/workflows/pages.yml` runs `npm ci && npm run build` and publishes `dist/` to GitHub Pages. It triggers on pushes to main that touch `web/**`, `prompts.json`, `caption_styles.json`, `package*.json`, `vite.config.js`, or by hand.
- `.github/workflows/checks.yml` runs on push and PR. It runs the Python unittests, the gateway tests, the server tests, the build, and a wrangler dry-run, on Python 3.13 and Node 22. It is CI only.
- `deployment/studio.yml` is the runner. It is installed in the private repo, not in `.github/`.
  - Two triggers: `schedule: '7,37 * * * *'` (UTC, twice an hour), and `workflow_dispatch` with a `command` input, which the dashboard fires.
  - 15-minute timeout, checks out the public repo's main, uses Python 3.13 and Node 22.
  - Runs `pip install -r requirements.txt`, then `python -m studio.runner`.
  - Deliberately has no concurrency group (`deployment/studio.yml:20-21`).
- The same cron is mirrored in `wrangler.jsonc` for the Cloudflare install.

**Dashboard hosting.**
- Pages serves `dist/` at https://alfstudio.kour.me. The old github.io address forwards to it.
- `web/public/config.json` points the site at a Cloudflare Worker "gateway": `https://alfred-studio-gateway.kourgeorge.workers.dev`.
- That gateway (`gateway/worker.js` plus `gateway/core.js`) does these jobs:
  - password login and 8-hour signed sessions;
  - reading state;
  - checking commands and uploads;
  - triggering the workflow through the GitHub API;
  - writing credentials into Actions secrets;
  - serving temporary `/media/<token>` links, which Instagram fetches;
  - receiving the Telegram webhook at `/telegram/webhook`.

**Where state lives.**
- State is `state.json` on an orphan branch `studio-state` of the private repo (`studio/store.py:14-15`).
- That branch also holds `previews/<id>.jpg`, `uploads/` (2 MiB parts), `media/<token>/` (temporary Instagram media) and the Telegram conversation file.
- Writes use GitHub compare-and-swap commits (`GitHubStore`, `studio/store.py:142+`).

**Secrets and environment variables (names only).**
- Runner env in `deployment/studio.yml`:
  - OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_MODEL, OPENAI_MODEL_VIDEO, OPENAI_MODEL_QUESTION
  - TAVILY_API_KEY
  - GOOGLE_SERVICE_ACCOUNT_JSON, GOOGLE_API_KEY
  - DRIVE_FOLDER_ID, DRIVE_FOLDER_ID_VIDEO, DRIVE_FOLDER_ID_QUESTIONS
  - FB_PAGE_ID, FB_PAGE_ACCESS_TOKEN, IG_USER_ID, FB_GRAPH_VERSION
  - TIMEZONE, INITIAL_POSTED_HISTORY
  - TELEGRAM_BOT_TOKEN
  - STUDIO_COMMAND (the dashboard command as JSON)
  - GITHUB_TOKEN (from Actions)
  - GITHUB_REPOSITORY and GITHUB_RUN_NUMBER (set by Actions)
- Gateway secrets: STUDIO_PASSWORD, SESSION_SECRET, GITHUB_TOKEN. Telegram also uses TELEGRAM_WEBHOOK_SECRET (see `scripts/telegram_setup.mjs`).
- Optional: STUDIO_GATEWAY_URL (`studio/media.py:163`).

## 2) What the server needs

- **Runner.** A systemd oneshot service plus a timer (`OnCalendar=*:07,37`, or cron). The service runs `python -m studio.runner` with `EnvironmentFile=/etc/alfred/studio.env` and `TimeoutStartSec=15min`.
- **Dashboard web server.** nginx (or Caddy) with Let's Encrypt HTTPS.
  - It serves `dist/` as static files.
  - It proxies `/api/`, `/media/` and `/telegram/webhook` to a small Node service on 127.0.0.1. That service wraps `gateway/core.js`, which only uses standard fetch and WebCrypto code (guess: it runs on Node 22 as is).
  - Run the Node service as a systemd service.
  - Same-origin hosting is already supported: `scripts/cloudflare-config.mjs` writes `{gateway:'same-origin'}`, and the page's security rule (CSP) already allows `'self'`.
- **State.**
  - A directory such as `/var/lib/alfred/state/` with `state.json`, `previews/`, `uploads/`, `media/` and the telegram file.
  - Owned by a service user, mode 0700.
  - A nightly backup (copy or `git init` snapshot).
- **Secrets.** A root-owned `/etc/alfred/studio.env` (0600) for the fixed values.
  - The dashboard Settings page can change credentials, which today go to the GitHub Actions secrets API. The server needs its own store for those, for example an encrypted file keyed like the Cloudflare `SecretStore` (`server/settings.js`) that the runner reads at start.
- **Software.**
  - Python 3.13 (CI uses 3.13). Ubuntu 24.04's default is 3.12; whether the code runs on it is untested (guess), so use uv or deadsnakes for 3.13.
  - Node 22 is needed twice: for the gateway and because `studio/models.py` runs `node scripts/openai-models.mjs`.
  - `pip install -r requirements.txt`; Pillow ships wheels.
  - No ffmpeg or other system tools are needed. A repo-wide search found no ffmpeg or ffprobe use.
  - Also needed: nginx, certbot, git.
- **Code on the server.** `git clone` of the public repo into `~/repositories`, plus a small `deploy.sh` that does `git pull`, `npm ci`, `npm run build`, `pip install`, and restarts the services. This replaces `pages.yml`, and the test run replaces `checks.yml`.
- **Outbound access.** The server must reach api.openai.com, graph.facebook.com, the Google APIs, Tavily and api.telegram.org.

## 3) What in the code assumes GitHub and must change

- `studio/store.py`
  - `GitHubStore` needs `GITHUB_REPOSITORY` and `GITHUB_TOKEN`.
  - Add a `FileStore` with the same methods (`initialize`, `read`, `change`, `read_file`, `_list`, `_save`), using a file lock (flock) plus an atomic rename.
  - `initialize()` refuses repos that are not private; that is irrelevant locally.
- `studio/runner.py` imports `GitHubStore` directly. It also turns `GOOGLE_SERVICE_ACCOUNT_JSON` into a temp file, which can stay.
- `studio/settings.py:20` uses `GITHUB_RUN_NUMBER`. After migration it would be 0, and the guard `run_number < previous.run_number` would then block the settings snapshot from ever updating. Fix: reset or ignore that field when importing the old state, or use a timestamp.
- `studio/media.py:22,163` hardcodes the workers.dev gateway as `DEFAULT_GATEWAY`. Instagram media links need the new public https URL, so set `STUDIO_GATEWAY_URL` and change the default.
- `studio/store.py` `MediaLinks` stores and serves staged media through the state branch; it will work on files but the Node side needs `readMedia`.
- `gateway/worker.js` is entirely GitHub-specific: the hardcoded repo, `ORIGINS` (alfstudio.kour.me, github.io), `dispatch`, `secretNames`, `putSecret` and `publicKey`.
  - Write a new `local` backend, modelled on `cloudflare/backend.js`, but with Instagram and Telegram support. It needs `readState`, `readPreview`, `readUpload`, `writeUpload`, `readMedia`, `readFile` and `writeFile` over the state folder.
  - The new `dispatch` would spawn `python -m studio.runner` with `STUDIO_COMMAND`.
- `gateway/core.js` `throttle()` keys on the `CF-Connecting-IP` header. Behind nginx every request would be "unknown", so 10 failed logins would lock out everyone. Use `X-Forwarded-For` or `X-Real-IP` set by nginx.
- `web/` has a "cloud" switch (`web/app.js:21`) that hides the Instagram and Telegram sections for the Cloudflare backend. It needs a third backend name. `web/api.js` also assumes either GitHub-sealed secrets or the Cloudflare `{value}` format.
- `web/public/config.json` and the CSP `connect-src` in `web/index.html:8` point at workers.dev. Use `same-origin`.
- `scripts/telegram_setup.mjs`: re-run it to move the Telegram webhook to the new URL. `scripts/configure_automation.py` (uses `gh`) and `scripts/push_gateway.py` and `package_gateway.py` become unused.
- Docs: STUDIO.md, README.md and the CI workflow.

## 4) Things that must not run twice

- **Two schedulers at the same time.** After the move, the GitHub cron, the Cloudflare cron (`wrangler.jsonc`) and the server timer must not all be on. STUDIO.md:680 already warns about this. Turn the old ones off first, and only start the server timer afterwards.
- **Same draft posted twice.**
  - The Python code already reserves a draft in state before calling Facebook (`studio/service.py` around 266-278), keeps command receipts, and marks unknown outcomes "uncertain" instead of retrying.
  - This depends on atomic read-change-write. `FileStore.change` must hold an exclusive lock (flock) across the whole read, mutate and write.
  - Use one state file and one lock.
- **Overlapping runner processes.** Dashboard commands run in separate processes at any time, as they do on GitHub, so keep the no-single-lock design. The flock plus reservations cover it. Also use `flock -n` on the timer service so a long tick doesn't pile up. systemd also won't start a oneshot service that is still running.
- **A killed run** (reboot or timeout) while "publishing" leaves a draft stuck. Check Facebook by hand before retrying, as `STUDIO.md:623-626` says.
- **Never run the old and new systems on the same state at once.** Don't copy the state until the old system is stopped.

## 5) Migration plan (small tasks, in order)

1. Add `FileStore` to `studio/store.py`, with tests (use the `MemoryStore` tests as a model).
2. Make `studio/runner.py` pick `FileStore` when an env var such as `STUDIO_STATE_DIR` is set. Make `capture_settings` safe without a run number.
3. Write the local gateway backend and the Node service (reusing `gateway/core.js`): state, previews, uploads, media, commands, secrets, Telegram files. Fix the throttle IP.
4. Add the secrets store: an encrypted file the runner reads, and a way for Settings changes to reach it. Add the "local" backend name to the web UI so Instagram and Telegram show.
5. Make the media link address configurable (`STUDIO_GATEWAY_URL`); update `config.json` and CSP.
6. Add the deployment folder: systemd units and timer, nginx config, `deploy.sh`, a backup script, and a doc replacing the GitHub sections.
7. Prepare the server (by hand): create the user, install Python 3.13, Node 22, nginx, certbot, git; clone the repo; create the env and secrets files.
8. Test on a staging name (for example a temporary subdomain). Use a dry-run or test post type and do not touch the real Facebook page. Check login, upload, preview, schedule and dashboard commands.
9. Cutover:
   - Disable the GitHub schedule and the Cloudflare cron.
   - Wait for any running job to finish.
   - Download `studio-state` (state.json, previews, uploads, media, the telegram file) and copy it into the state directory.
   - Start the timer and the web service, and point DNS at the server.
   - Re-register the Telegram webhook.
   - Run one manual check and read the activity log.
10. Watch for a few days with the old repo kept but disabled.
11. Clean up: delete or archive the GitHub workflows and Pages, remove GitHub secrets and the old token, and update the docs.

**Rollback.**
- Keep the old repo and its `studio-state` branch untouched.
- To roll back: stop the server timer and service, re-enable the GitHub schedule and the Pages custom domain, and point DNS back at GitHub Pages.
- Any posts or drafts changed on the server since the cutover must be copied back into `state.json` by hand (a one-way copy). Do this only while nothing is running.
- Take a backup of the server state before and after the cutover.

**What must be done by hand.**
- **DNS.** Point `alfstudio.kour.me` (an A record, plus AAAA if used) at the server's IP. It is currently a GitHub Pages custom domain, so remove that CNAME, and also remove the custom domain in the Pages settings. `avi.kour.me` is just the SSH hostname (its DNS was not checked).
- **Firewall.** Open ports 80 and 443 (SSH stays on 2277), for example `ufw allow 80,443/tcp`. Check the router or provider if the server is behind one. Port 443 must be reachable from the internet, because Instagram fetches media and Telegram calls the webhook.
- **Secrets.** Create the env file yourself (root-only, 0600). Copy the values from the GitHub secrets and the old gateway. GitHub won't show Actions secret values, so the originals are needed. Create a new STUDIO_PASSWORD, SESSION_SECRET and TELEGRAM_WEBHOOK_SECRET if preferred. Revoke the old GitHub token. Also rotate the SSH password that was pasted in the chat; key-only SSH login is suggested.
- **GitHub.** Disable the scheduled workflow in the private repo, turn off Pages, and stop the Cloudflare Worker's cron if used.
- **Meta and Telegram.** Check whether the Facebook app has any URL allowlist that names the old domain (not confirmed). The Telegram webhook is re-registered with `npm run telegram:setup`.

## Not checked

- `server/` and the Telegram code were not read in depth, and no tests were run.
- It is not confirmed that `gateway/core.js` runs on Node unchanged.
- Python 3.12 compatibility is not confirmed.
- DNS and the server were not checked.
- Disk and memory sizing are unknown (state is small, but uploads go up to 50 MB each).

## Recommended next step

Start with tasks 1 and 2: `FileStore` plus the runner switch. They are the core of the move, are easy to test offline and are risk-free. Then do the local gateway backend (task 3).
