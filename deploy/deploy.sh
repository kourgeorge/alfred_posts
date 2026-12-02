#!/usr/bin/env bash
# Update the server to the latest code. Run as your normal user (george).
# Needs Node 22 and the Python venv (default venv/ in the code folder, made with uv).
# It never calls sudo; it prints the one command to run at the end.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${ALFRED_APP_DIR:-$(dirname "$SCRIPT_DIR")}"
VENV_DIR="${ALFRED_VENV_DIR:-$APP_DIR/venv}"

cd "$APP_DIR"

node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$node_major" != "22" ]; then
  echo "Node 22 is needed, found $(node -v)" >&2
  exit 1
fi

if [ ! -x "$VENV_DIR/bin/python" ]; then
  echo "No Python venv at $VENV_DIR. Make it first, for example: uv venv --python 3.13 $VENV_DIR" >&2
  exit 1
fi

git pull --ff-only
npm ci
npm run build
node web/use-local-config.mjs
"$VENV_DIR/bin/python" -m pip install -r requirements.txt

echo "Deployed $(git rev-parse --short HEAD)"
echo "Now restart the web service with:"
echo "  sudo systemctl restart alfred-web.service && sudo systemctl reload nginx"
