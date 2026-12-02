# Running Alfred Studio on the Ubuntu server

This guide moves the whole system from GitHub and Cloudflare to your own Ubuntu 24.04 server. Every file mentioned lives in `deploy/`. Nothing here has been run on the real server yet.

The server runs three things:

- **The runner**: a timer that starts `python -m studio.runner` at 07 and 37 minutes past each hour (`alfred-runner.timer`).
- **The web service**: a small Node program on 127.0.0.1:8787 (`alfred-web.service`) that handles login, commands, media links and the Telegram webhook.
- **nginx**: serves the website from `dist/` and passes `/api/`, `/media/` and `/telegram/webhook` to the web service. It trusts the gateway machine (and only it) to say who the visitor is, so the login lock-out counts each visitor separately. HTTPS is done by Caddy on a Windows gateway machine in front of the server; nginx only speaks plain HTTP on port 80.

## 1. Server setup (one time)

Everything runs as your normal user (`george`). There is no separate `alfred` user. The server is Ubuntu 24.04. Default places (all under your home folder):

| What | Where |
| --- | --- |
| Code (the git clone) | `~/repositories/alfred_posts` |
| Python venv | `~/alfred-venv` |
| State | `~/alfred-state` |
| Secrets file | `~/alfred-config/studio.env` |
| Backups | `~/alfred-backups` |
| Runner lock | `~/alfred-runner.lock` |

1. Install the software: `sudo apt install nginx git curl`. Also install `uv`. Get Python 3.13 through uv (the system Python is not used). Ubuntu has Node 20, but Node must be 22. Install it from NodeSource:
   - `curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -`
   - `sudo apt install -y nodejs`
   - `node --version` should print v22.x.
2. Get the code: `git clone <public repo url> ~/repositories/alfred_posts`.
3. Make the venv: `uv venv --python 3.13 ~/alfred-venv`. Then `uv pip install --python ~/alfred-venv/bin/python pip` so that `deploy.sh` can call pip.
4. Create the secrets file. `mkdir -p ~/alfred-config`, copy `deploy/studio.env.example` to `~/alfred-config/studio.env`, fill in every value you use, and lock it: `chmod 600 ~/alfred-config/studio.env`. Set `STUDIO_STATE_DIR=/home/george/alfred-state` and `STUDIO_GATEWAY_URL=https://alfstudio.kour.me`. GitHub does not show secret values, so copy them from your own records. `STUDIO_SETTINGS_KEY` encrypts the credentials saved on the Settings page; set it to a random string of 32 or more characters (the Cloudflare gateway has its own, separate `SETTINGS_KEY`). For a Google service account, set `GOOGLE_SERVICE_ACCOUNT_JSON` or `GOOGLE_SERVICE_ACCOUNT_FILE`.
5. Run the first build: `~/repositories/alfred_posts/deploy/deploy.sh`. It does not use sudo. At the end it prints the one `sudo` command to restart the web service (run it once the service files are installed in step 6).
6. Write the service files: `~/repositories/alfred_posts/deploy/install.sh`. It needs `ALFRED_GATEWAY_IP` (the LAN IP of the Windows gateway machine, no default; it stops with a message if it is missing), for example `ALFRED_GATEWAY_IP=192.168.1.50 ~/repositories/alfred_posts/deploy/install.sh`. It fills in your user, the gateway IP and the paths above, writes the files to `~/alfred-config/generated/`, makes the state and backup folders, and prints the `sudo` commands. It never runs sudo itself. To use other paths, set `ALFRED_USER`, `ALFRED_APP_DIR`, `ALFRED_VENV_DIR`, `ALFRED_STATE_DIR`, `ALFRED_ENV_FILE`, `ALFRED_BACKUP_DIR`, `ALFRED_LOCK_FILE` or `ALFRED_OUT_DIR` before running it. Then run the printed commands:
   - `sudo cp ~/alfred-config/generated/alfred-*.service ~/alfred-config/generated/alfred-*.timer /etc/systemd/system/`
   - `sudo systemctl daemon-reload`
   - `sudo systemctl enable --now alfred-web.service alfred-backup.timer`
   - Do NOT start `alfred-runner.timer` yet. That happens at cutover.
7. Install nginx: `sudo cp ~/alfred-config/generated/nginx-alfred.conf /etc/nginx/sites-available/alfred`, link it into `sites-enabled`, then `sudo nginx -t && sudo systemctl reload nginx`. nginx must be able to read `dist/` inside your home folder; if it cannot, run `sudo chmod o+x ~`.
8. Open the firewall for the gateway only: `sudo ufw allow from <gateway IP> to any port 80 proto tcp`. Do not open 443 here; nothing on this server speaks HTTPS.
9. HTTPS on the gateway (Windows, Caddy): add this block to the Caddyfile and reload Caddy. Caddy gets the certificate by itself.
   ```
   alfstudio.kour.me {
       reverse_proxy 192.168.1.110:80
   }
   ```
   In GoDaddy, point the `alfstudio.kour.me` A record at your public IP, which reaches the gateway machine. On the router, forward ports 80 and 443 to the gateway machine. Port 443 must be reachable from the internet because Instagram and Telegram call in.

## 2. Updating the code

Run `~/repositories/alfred_posts/deploy/deploy.sh` as george. It pulls the code (`git pull --ff-only`), runs `npm ci` and `npm run build`, and installs the Python packages into the venv. It does not use sudo. When it finishes it prints the one command to run yourself: `sudo systemctl restart alfred-web.service && sudo systemctl reload nginx`. It stops with a message if Node is not 22 or the venv is missing.

## 3. Cutover (moving from GitHub to the server)

Never let the old and the new system run on the same state at once. Follow the order.

1. Turn off the old schedulers first: disable the scheduled workflow in the private GitHub repo, and stop the Cloudflare Worker cron (`wrangler.jsonc`).
2. Wait until no job is running in GitHub.
3. Take a backup of the old `studio-state` branch (keep it untouched for rollback).
4. Copy `studio-state` (state.json, previews, uploads, media and the Telegram file) into `~/alfred-state`.
5. Start the runner: `sudo systemctl enable --now alfred-runner.timer`.
6. Point DNS: change the `alfstudio.kour.me` A record (and AAAA if used) in GoDaddy to point at the gateway machine (not the server), and remove the GitHub Pages custom domain. Check that the Caddy block and the router forwarding (step 9 above) are in place.
7. Register the Telegram webhook again with `npm run telegram:setup`.
8. Run one check by hand (`sudo systemctl start alfred-runner.service`) and read the activity log on the dashboard.
9. Watch for a few days with the old repo kept but disabled.

## Moving the old data

Do this once, as george, while the runner timer is still off (cutover step 4). The script copies everything on the `studio-state` branch (state.json, previews, uploads, media and the Telegram file) into the state folder, keeping the same names.

```
git clone --branch studio-state --single-branch <private repo url> /tmp/state-src
cd ~/repositories/alfred_posts
export STUDIO_STATE_DIR=~/alfred-state
~/alfred-venv/bin/python scripts/import_state.py --dry-run /tmp/state-src   # shows what would be copied
~/alfred-venv/bin/python scripts/import_state.py /tmp/state-src             # copies and checks
rm -rf /tmp/state-src
```

- If the target already has a `state.json`, the script stops. Add `--force` only if you mean to replace it; a timestamped backup (`state.backup-<time>`) is made first.
- The check at the end compares every file, loads `state.json` and confirms each draft preview and upload part exists. It prints counts only, never contents.
- The branch stays on GitHub untouched, so you can run the import again.

## 4. Rollback

1. Stop the server: `sudo systemctl disable --now alfred-runner.timer alfred-web.service`.
2. Take a backup of the server state (`~/repositories/alfred_posts/deploy/backup.sh`).
3. Copy by hand any drafts or posts changed on the server since cutover back into the old `state.json`. Do this only while nothing is running.
4. Turn the GitHub schedule back on, restore the Pages custom domain, and point DNS back at GitHub Pages (the GoDaddy record that now points at the gateway). The gateway and Caddy can stay as they are.
5. Re-register the Telegram webhook for the old address.

## 5. Day to day

- Runner logs: `journalctl -u alfred-runner.service`. Web logs: `journalctl -u alfred-web.service`.
- Next runs: `systemctl list-timers alfred-*`.
- Backups: every night at 03:15 into `~/alfred-backups`, newest 14 kept.
- The runner uses `flock -n`, so a slow check never piles up with the next one. If a run was killed while publishing, check Facebook by hand before retrying a stuck draft.
