#!/usr/bin/env bash
# Writes the systemd units and the nginx file with your user and paths filled in.
# It does NOT run sudo. It prints the sudo commands for you to run.
#
# Run it as the user who will run Alfred. Everything lives inside the code
# folder by default (venv/, secrets/, data/). Set any of these in the
# environment to change it:
#   ALFRED_USER  ALFRED_APP_DIR  ALFRED_VENV_DIR  ALFRED_STATE_DIR
#   ALFRED_ENV_FILE  ALFRED_BACKUP_DIR  ALFRED_LOCK_FILE  ALFRED_OUT_DIR
#
# Optional: ALFRED_GATEWAY_IP, the LAN IP of a gateway machine in front of
# nginx. If set, nginx trusts only that address for the visitor's real IP.
# If not set, those lines are left out.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

ALFRED_GATEWAY_IP="${ALFRED_GATEWAY_IP:-}"
ALFRED_USER="${ALFRED_USER:-$(id -un)}"
ALFRED_APP_DIR="${ALFRED_APP_DIR:-$(dirname "$SCRIPT_DIR")}"
ALFRED_VENV_DIR="${ALFRED_VENV_DIR:-$ALFRED_APP_DIR/venv}"
ALFRED_STATE_DIR="${ALFRED_STATE_DIR:-$ALFRED_APP_DIR/data}"
ALFRED_ENV_FILE="${ALFRED_ENV_FILE:-$ALFRED_APP_DIR/secrets/studio.env}"
ALFRED_BACKUP_DIR="${ALFRED_BACKUP_DIR:-$ALFRED_APP_DIR/data/backups}"
ALFRED_LOCK_FILE="${ALFRED_LOCK_FILE:-$ALFRED_APP_DIR/data/runner.lock}"
ALFRED_OUT_DIR="${ALFRED_OUT_DIR:-$ALFRED_APP_DIR/secrets/generated}"

render() {
  local text
  text="$(cat "$1"; printf x)"
  text="${text%x}"
  if [ -z "$ALFRED_GATEWAY_IP" ]; then
    # No gateway: drop every line that mentions it or sets the real IP.
    text="$(printf '%s' "$text" | grep -v -e '@GATEWAY_IP@' -e 'real_ip_'; printf x)"
    text="${text%x}"
  fi
  text="${text//@USER@/$ALFRED_USER}"
  text="${text//@GATEWAY_IP@/$ALFRED_GATEWAY_IP}"
  text="${text//@APP_DIR@/$ALFRED_APP_DIR}"
  text="${text//@VENV_DIR@/$ALFRED_VENV_DIR}"
  text="${text//@STATE_DIR@/$ALFRED_STATE_DIR}"
  text="${text//@ENV_FILE@/$ALFRED_ENV_FILE}"
  text="${text//@BACKUP_DIR@/$ALFRED_BACKUP_DIR}"
  text="${text//@LOCK_FILE@/$ALFRED_LOCK_FILE}"
  printf '%s' "$text" > "$2"
}

mkdir -p "$ALFRED_OUT_DIR"
for name in alfred-web.service alfred-runner.service alfred-backup.service nginx-alfred.conf; do
  render "$SCRIPT_DIR/$name" "$ALFRED_OUT_DIR/$name"
done
for name in alfred-runner.timer alfred-backup.timer; do
  cp "$SCRIPT_DIR/$name" "$ALFRED_OUT_DIR/$name"
done

# Folders that belong to you (no sudo needed).
mkdir -p "$ALFRED_STATE_DIR" "$ALFRED_BACKUP_DIR" "$(dirname "$ALFRED_ENV_FILE")"
chmod 700 "$ALFRED_STATE_DIR" "$ALFRED_BACKUP_DIR"

echo "Files written to $ALFRED_OUT_DIR"
echo
echo "Now run these commands yourself (they need sudo):"
echo
echo "  sudo cp $ALFRED_OUT_DIR/alfred-*.service $ALFRED_OUT_DIR/alfred-*.timer /etc/systemd/system/"
echo "  sudo systemctl daemon-reload"
echo "  sudo systemctl enable --now alfred-web.service alfred-backup.timer"
echo "  # Start alfred-runner.timer only at cutover:"
echo "  #   sudo systemctl enable --now alfred-runner.timer"
echo "  sudo cp $ALFRED_OUT_DIR/nginx-alfred.conf /etc/nginx/sites-available/alfred"
echo "  sudo ln -sf /etc/nginx/sites-available/alfred /etc/nginx/sites-enabled/alfred"
echo "  sudo nginx -t && sudo systemctl reload nginx"
echo
echo "If nginx cannot read $ALFRED_APP_DIR/dist, let it pass through your home folder:"
echo "  sudo chmod o+x $(dirname "$ALFRED_APP_DIR")  # and each folder above it"
