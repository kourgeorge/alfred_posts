# Running Alfred Studio on the Ubuntu server

Everything lives in one folder: the code folder (`~/repositories/alfred_posts`). Nothing is put anywhere else in your home folder. Inside it:

| What | Where |
| --- | --- |
| Python venv | `venv/` |
| Secrets file | `secrets/studio.env` |
| Generated service files | `secrets/generated/` |
| State (drafts, media) | `data/` |

`venv/`, `secrets/` and `data/` are ignored by git.

The server runs two things:

- **The website**: `alfred-web.service` (a small Node program on 127.0.0.1:8787) plus nginx, which serves `dist/` and passes `/api/`, `/media/` and `/telegram/webhook` to it.
- **The poster**: `alfred-runner.timer`, which runs `python -m studio.runner` at 07 and 37 minutes past each hour.

## Setup (one time)

1. Install the software: `sudo apt install nginx git curl`, plus `uv`. Node must be 22 (Ubuntu has 20): install it from NodeSource (`curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -`, then `sudo apt install -y nodejs`).
2. Get the code: `git clone <repo url> ~/repositories/alfred_posts`, then `cd ~/repositories/alfred_posts`.
3. Make the venv: `uv venv --python 3.13 venv` and `uv pip install --python venv/bin/python pip`.
4. Make the secrets file: `mkdir secrets && cp deploy/studio.env.example secrets/studio.env && chmod 600 secrets/studio.env`. Fill in the values you use (leave `STUDIO_STATE_DIR` out: the services already use `data/`; an empty value would break them). `STUDIO_SETTINGS_KEY` should be a random string of 32 or more characters.
5. Build: `deploy/deploy.sh`.
6. Write the service files: `deploy/install.sh`. It uses the paths above, makes `data/`, writes the files to `secrets/generated/`, and prints the `sudo` commands to run. It never runs sudo itself. If a gateway machine sits in front of nginx, set `ALFRED_GATEWAY_IP=<its IP>` before running it; otherwise nginx does not look at forwarded addresses.
7. Run the printed commands (copy the files to systemd and nginx, `daemon-reload`, enable `alfred-web.service`, reload nginx). Then start the poster: `sudo systemctl enable --now alfred-runner.timer`.

## Updating

Run `deploy/deploy.sh`. It pulls the code, builds, and updates the Python packages. At the end it prints the one command to restart the web service.

## Day to day

- Logs: `journalctl -u alfred-runner.service` and `journalctl -u alfred-web.service`.
- Next runs: `systemctl list-timers alfred-*`.
- Optional: `deploy/backup.sh` copies `data/` to `data/backups/` (the install step also writes a nightly timer for it, `alfred-backup.timer`).
