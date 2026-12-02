# Running Alfred Studio on the Ubuntu server

This guide moves the whole system from GitHub and Cloudflare to your own Ubuntu server. Every file mentioned lives in `deploy/`. Nothing here has been run on the real server yet.

The server runs three things:

- **The runner**: a timer that starts `python -m studio.runner` at 07 and 37 minutes past each hour (`alfred-runner.timer`).
- **The web service**: a small Node program on 127.0.0.1:8787 (`alfred-web.service`) that handles login, commands, media links and the Telegram webhook.
- **nginx**: serves the website from `dist/` and passes `/api/`, `/media/` and `/telegram/webhook` to the web service. It also sets `X-Forwarded-For`, so the login lock-out counts each visitor separately.

## 1. Server setup (one time)

1. Install the software: `sudo apt install nginx certbot python3-certbot-nginx git`. Also install Python 3.13 (Ubuntu 24.04 has 3.12, so use the deadsnakes PPA or uv) and Node 22.
2. Create the user and folders:
   - `sudo useradd --system --create-home --home-dir /opt/alfred alfred`
   - `sudo install -d -o alfred -g alfred -m 0700 /var/lib/alfred /var/lib/alfred/state`
   - `sudo install -d -m 0755 /etc/alfred`
   - `sudo install -d -o alfred -g alfred -m 0700 /var/backups/alfred`
3. Get the code: `sudo -u alfred git clone <public repo url> /opt/alfred/app`.
4. Create the secrets file. Copy `deploy/studio.env.example` to `/etc/alfred/studio.env`, fill in every value you use, and lock it: `sudo chown root:alfred /etc/alfred/studio.env && sudo chmod 640 /etc/alfred/studio.env`. Set `STUDIO_STATE_DIR=/var/lib/alfred/state` and `STUDIO_GATEWAY_URL=https://alfstudio.kour.me`. GitHub does not show secret values, so copy them from your own records.
5. Run the first build as the alfred user: `/opt/alfred/app/deploy/deploy.sh` (it needs `sudo` rights to restart services, or run those two lines by hand the first time).
6. Install the service files:
   - `sudo cp /opt/alfred/app/deploy/alfred-*.service /opt/alfred/app/deploy/alfred-*.timer /etc/systemd/system/`
   - `sudo systemctl daemon-reload`
   - `sudo systemctl enable --now alfred-web.service alfred-backup.timer`
   - Do NOT start `alfred-runner.timer` yet. That happens at cutover.
7. Install nginx: `sudo cp /opt/alfred/app/deploy/nginx-alfred.conf /etc/nginx/sites-available/alfred`, link it into `sites-enabled`, then `sudo nginx -t && sudo systemctl reload nginx`.
8. Open the firewall: `sudo ufw allow 80,443/tcp`. Port 443 must be reachable from the internet because Instagram and Telegram call in.
9. HTTPS: after DNS points at the server, run `sudo certbot --nginx -d alfstudio.kour.me`.

## 2. Updating the code

Run `/opt/alfred/app/deploy/deploy.sh` as the alfred user. It pulls the code, installs packages, builds the site and restarts the web service. It stops with a message if Python is not 3.13 or Node is not 22.

## 3. Cutover (moving from GitHub to the server)

Never let the old and the new system run on the same state at once. Follow the order.

1. Turn off the old schedulers first: disable the scheduled workflow in the private GitHub repo, and stop the Cloudflare Worker cron (`wrangler.jsonc`).
2. Wait until no job is running in GitHub.
3. Take a backup of the old `studio-state` branch (keep it untouched for rollback).
4. Copy `studio-state` (state.json, previews, uploads, media and the Telegram file) into `/var/lib/alfred/state`, owned by `alfred`.
5. Start the runner: `sudo systemctl enable --now alfred-runner.timer`.
6. Point DNS: change the `alfstudio.kour.me` A record (and AAAA if used) to the server, and remove the GitHub Pages custom domain. Then run certbot (step 9 above) if not done.
7. Register the Telegram webhook again with `npm run telegram:setup`.
8. Run one check by hand (`sudo systemctl start alfred-runner.service`) and read the activity log on the dashboard.
9. Watch for a few days with the old repo kept but disabled.

## Moving the old data

Do this once, as the `alfred` user, while the runner timer is still off (cutover step 4). The script copies everything on the `studio-state` branch (state.json, previews, uploads, media and the Telegram file) into the state folder, keeping the same names.

```
git clone --branch studio-state --single-branch <private repo url> /tmp/state-src
cd /opt/alfred/app
export STUDIO_STATE_DIR=/var/lib/alfred/state
python3 scripts/import_state.py --dry-run /tmp/state-src   # shows what would be copied
python3 scripts/import_state.py /tmp/state-src             # copies and checks
rm -rf /tmp/state-src
```

- If the target already has a `state.json`, the script stops. Add `--force` only if you mean to replace it; a timestamped backup (`state.backup-<time>`) is made first.
- The check at the end compares every file, loads `state.json` and confirms each draft preview and upload part exists. It prints counts only, never contents.
- The branch stays on GitHub untouched, so you can run the import again.

## 4. Rollback

1. Stop the server: `sudo systemctl disable --now alfred-runner.timer alfred-web.service`.
2. Take a backup of the server state (`sudo -u alfred /opt/alfred/app/deploy/backup.sh`).
3. Copy by hand any drafts or posts changed on the server since cutover back into the old `state.json`. Do this only while nothing is running.
4. Turn the GitHub schedule back on, restore the Pages custom domain, and point DNS back at GitHub Pages.
5. Re-register the Telegram webhook for the old address.

## 5. Day to day

- Runner logs: `journalctl -u alfred-runner.service`. Web logs: `journalctl -u alfred-web.service`.
- Next runs: `systemctl list-timers alfred-*`.
- Backups: every night at 03:15 into `/var/backups/alfred`, newest 14 kept.
- The runner uses `flock -n`, so a slow check never piles up with the next one. If a run was killed while publishing, check Facebook by hand before retrying a stuck draft.
