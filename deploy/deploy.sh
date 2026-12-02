#!/usr/bin/env bash
# Update the server to the latest code. Run as the alfred user.
# Needs Python 3.13 (the venv) and Node 22.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/alfred/app}"
VENV_DIR="${VENV_DIR:-/opt/alfred/venv}"

cd "$APP_DIR"

node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$node_major" != "22" ]; then
  echo "Node 22 is needed, found $(node -v)" >&2
  exit 1
fi

if [ ! -x "$VENV_DIR/bin/python" ]; then
  python3.13 -m venv "$VENV_DIR"
fi
py_version="$("$VENV_DIR/bin/python" -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
if [ "$py_version" != "3.13" ]; then
  echo "Python 3.13 is needed, found $py_version" >&2
  exit 1
fi

git pull --ff-only
npm ci
npm run build
"$VENV_DIR/bin/pip" install -r requirements.txt

sudo systemctl restart alfred-web.service
sudo systemctl reload nginx
echo "Deployed $(git rev-parse --short HEAD)"
