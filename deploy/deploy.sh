#!/usr/bin/env bash
# Update the server to the latest code. Run as your normal user (george).
# Needs Node 22.
# It never calls sudo; it prints the one command to run at the end.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${ALFRED_APP_DIR:-$(dirname "$SCRIPT_DIR")}"

cd "$APP_DIR"

node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$node_major" != "22" ]; then
  echo "Node 22 is needed, found $(node -v)" >&2
  exit 1
fi

git pull --ff-only
npm ci && npm run build:ts -- --lib ES2023,DOM
# The dashboard (dist/web) is served by the same server.
npx vite build --config src/web/vite.config.ts

echo "Deployed $(git rev-parse --short HEAD)"
echo "Now restart the web service with:"
echo "  sudo systemctl restart alfred-web.service && sudo systemctl reload nginx"
