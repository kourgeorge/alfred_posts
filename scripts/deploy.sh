#!/usr/bin/env bash
# One command for the whole server update. Run it on george-ubuntu from anywhere:
#   ~/repositories/alfred_posts/scripts/deploy.sh
# It may ask for the sudo password.
# All the work is inside main(), called on the last line, so a git pull that replaces
# this file cannot break the run.
set -euo pipefail

main() {
  local repo service_src service_dst major short url i
  repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  cd "$repo"
  service_src="deploy/alfred-web.service"
  service_dst="/etc/systemd/system/alfred-web.service"
  url="http://127.0.0.1:9470/"

  if ! command -v node >/dev/null 2>&1; then
    echo "Node is not installed. Alfred needs Node 22 or newer." >&2
    return 1
  fi
  major="$(node -p 'process.versions.node.split(".")[0]')"
  if [ "$major" -lt 22 ]; then
    echo "Node $(node -v) is too old. Alfred needs Node 22 or newer." >&2
    return 1
  fi

  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "There are local changes in $repo. Commit or undo them, then run this again." >&2
    return 1
  fi
  git pull --ff-only

  npm ci
  npm run build

  if [ ! -f "$service_dst" ] || ! cmp -s "$service_src" "$service_dst"; then
    echo "Installing the service file"
    sudo cp "$service_src" "$service_dst"
    sudo systemctl daemon-reload
    sudo systemctl enable alfred-web
  fi

  sudo systemctl restart alfred-web

  short="$(git rev-parse --short HEAD)"
  for i in $(seq 1 15); do
    if curl -fsS -o /dev/null --max-time 2 "$url" 2>/dev/null; then
      echo "Deployed $short, running"
      return 0
    fi
    sleep 1
  done

  echo "alfred-web did not answer at $url within 15 seconds. Last log lines:" >&2
  journalctl -u alfred-web -n 20 --no-pager >&2 || true
  return 1
}

main "$@"; exit
