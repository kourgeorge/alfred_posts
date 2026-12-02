#!/usr/bin/env bash
# Update the server to the latest code. Run as your normal user (george).
# Needs Node 22.
# It never calls sudo; it prints the one command to run at the end.
set -euo pipefail

# Everything is inside main(), which is called on the last line. Bash reads the
# whole function before running it, so the git pull below can replace this file
# without bash reading the new text at the old position.
main() {
  local SCRIPT_DIR APP_DIR node_major
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  APP_DIR="${ALFRED_APP_DIR:-$(dirname "$SCRIPT_DIR")}"

  cd "$APP_DIR"

  node_major="$(node -p 'process.versions.node.split(".")[0]')"
  if [ "$node_major" != "22" ]; then
    echo "Node 22 is needed, found $(node -v)" >&2
    exit 1
  fi

  git pull --ff-only
  npm ci && npm run build

  echo "Deployed $(git rev-parse --short HEAD)"
  echo "Now restart the web service with:"
  echo "  sudo systemctl restart alfred-web.service && sudo systemctl reload nginx"
}

main "$@"; exit
