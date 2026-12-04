#!/usr/bin/env bash
# One command for the whole server update. Run it on george-ubuntu from anywhere:
#   ~/repositories/alfred_studio/scripts/deploy.sh
# The service file in deploy/ is a template; this script fills in the repo folder and node path.
# "deploy.sh --render" only prints the filled-in service file.
# It may ask for the sudo password.
# All the work is inside main(), called on the last line, so a git pull that replaces
# this file cannot break the run.
set -euo pipefail

main() {
  local repo service_src service_dst service_new env_file node_bin major short url i bad_line data_dir fresh=0
  if [ "${1:-}" = "--fresh" ]; then fresh=1; fi
  repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  cd "$repo"
  service_src="deploy/alfred-web.service"
  service_dst="/etc/systemd/system/alfred-web.service"
  env_file="$repo/secrets/studio.env"
  url="http://127.0.0.1:9470/"

  if ! node_bin="$(command -v node)"; then
    echo "Node is not installed. Alfred needs Node 22 or newer." >&2
    return 1
  fi

  if [ "${1:-}" = "--render" ]; then
    sed -e "s|@REPO@|$repo|g" -e "s|@NODE@|$node_bin|g" "$service_src"
    return 0
  fi

  if [ ! -f "$env_file" ]; then
    echo "Missing $env_file. The service reads its settings from there." >&2
    echo "If the folder was renamed or moved, move secrets/ and data/ from the old folder" >&2
    echo "(for example ~/repositories/alfred_posts) into $repo first, then run this again." >&2
    return 1
  fi
  # studio.env overrides the service file's Environment= lines, so a stale path there
  # (for example the old alfred_posts folder) makes the studio start with empty data.
  bad_line="$(grep -nE '^[[:space:]]*(export[[:space:]]+)?STUDIO_(STATE|CODE|SECRETS)_DIR[[:space:]]*=' "$env_file" | head -n 1 || true)"
  if [ -n "$bad_line" ]; then
    echo "$env_file sets a folder path (line $bad_line)." >&2
    echo "The service file already sets STUDIO_STATE_DIR, STUDIO_CODE_DIR and STUDIO_SECRETS_DIR from the repo folder," >&2
    echo "and studio.env would override them. Delete that line from studio.env, then run this again." >&2
    return 1
  fi
  data_dir="$repo/data"
  if [ "$fresh" != 1 ] && [ ! -f "$data_dir/state.json" ]; then
    echo "Missing $data_dir/state.json. Starting now would give you an empty studio." >&2
    echo "Move your data folder (for example from ~/repositories/alfred_posts) into $repo first." >&2
    echo "If this really is a new install, run this again with --fresh." >&2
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

  service_new="$(mktemp)"
  sed -e "s|@REPO@|$repo|g" -e "s|@NODE@|$node_bin|g" "$service_src" > "$service_new"
  if [ ! -f "$service_dst" ] || ! cmp -s "$service_new" "$service_dst"; then
    echo "Installing the service file"
    sudo cp "$service_new" "$service_dst"
    sudo systemctl daemon-reload
    sudo systemctl enable alfred-web
  fi
  rm -f "$service_new"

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
