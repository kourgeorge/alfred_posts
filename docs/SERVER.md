# Running Alfred Studio on the Ubuntu server

Everything lives in one folder: the code folder (`~/repositories/alfred_posts`). Nothing is put anywhere else in your home folder. Inside it:

| What | Where |
| --- | --- |
| Secrets file | `secrets/studio.env` |
| Generated service files | `secrets/generated/` |
| State (drafts, media) | `data/` |

`secrets/` and `data/` are ignored by git.

The server runs one service, `alfred-web`: a Node program (`node dist/server/index.js`, built from the TypeScript in `backend/` and `shared/`; the website in `dist/web` is built from `frontend/`) on 127.0.0.1:8787. The default prompts and caption styles are read from `config/` in the code folder. It serves the website, the API, the media files and the Telegram webhook, and it runs the poster itself. nginx only passes every request on to it.

## Setup (one time)

1. Install the software: `sudo apt install nginx git curl`, Node must be 22 (Ubuntu has 20): install it from NodeSource (`curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -`, then `sudo apt install -y nodejs`).
2. Get the code: `git clone <repo url> ~/repositories/alfred_posts`, then `cd ~/repositories/alfred_posts`.
3. Make the secrets file: `mkdir secrets && cp deploy/studio.env.example secrets/studio.env && chmod 600 secrets/studio.env`. Fill in the values you use (leave `STUDIO_STATE_DIR` out: the services already use `data/`; an empty value would break them). `STUDIO_SETTINGS_KEY` should be a random string of 32 or more characters.
4. Build: `deploy/deploy.sh`.
5. Write the service files: `deploy/install.sh`. It uses the paths above, makes `data/`, writes the files to `secrets/generated/`, and prints the `sudo` commands to run. It never runs sudo itself. If a gateway machine sits in front of nginx, set `ALFRED_GATEWAY_IP=<its IP>` before running it; otherwise nginx does not look at forwarded addresses.
6. Run the printed commands (copy the files to systemd and nginx, `daemon-reload`, enable `alfred-web.service`, reload nginx).

On a server that still has the old timer, turn it off: `sudo systemctl disable --now alfred-runner.timer`.

## Updating

Run `deploy/deploy.sh`. It pulls the code and runs `npm ci && npm run build`. At the end it prints the one command to restart the web service.

## Day to day

- Logs (website and poster runs): `journalctl -u alfred-web.service`.
- Optional: `deploy/backup.sh` copies `data/` to `data/backups/` (the install step also writes a nightly timer for it, `alfred-backup.timer`).

## Switching from the old Python setup, and rolling back

Stop the old service first (`sudo systemctl stop alfred-web.service`): the old and the new server must never run on the same `data/` at once. Then run `deploy/deploy.sh`, `deploy/install.sh`, copy the new unit file and nginx file, `daemon-reload`, and start the service.

To roll back, stop the service, put the old unit file and nginx file back, `daemon-reload` and start it again. The data format is the same, so `data/` needs no change.
