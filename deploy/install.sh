#!/usr/bin/env bash
# Writes the systemd units and the nginx file with your user and paths filled in.
# It does NOT run sudo. It prints the sudo commands for you to run.
#
# Run it as the user who will run Alfred (george). Everything has a default;
# set any of these in the environment to change it:
#   ALFRED_USER  ALFRED_APP_DIR  ALFRED_VENV_DIR  ALFRED_STATE_DIR
#   ALFRED_ENV_FILE  ALFRED_BACKUP_DIR  ALFRED_LOCK_FILE  ALFRED_OUT_DIR
#
# Required (no default): ALFRED_GATEWAY_IP, the LAN IP of the gateway machine
# that runs Caddy. nginx trusts only this address for the visitor's real IP.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -z "${ALFRED_GATEWAY_IP:-}" ]; then
  echo "ALFRED_GATEWAY_IP is not set. Set it to the IP of the gateway machine (the one running Caddy)," >&2
  echo "for example: ALFRED_GATEWAY_IP=192.168.1.50 $0" >&2
  exit 1
fi

ALFRED_USER="${ALFRED_USER:-$(id -un)}"
ALFRED_HOME="${ALFRED_HOME:-$HOME}"
ALFRED_APP_DIR="${ALFRED_APP_DIR:-$(dirname "$SCRIPT_DIR")}"
ALFRED_VENV_DIR="${ALFRED_VENV_DIR:-$ALFRED_HOME/alfred-venv}"
ALFRED_STATE_DIR="${ALFRED_STATE_DIR:-$ALFRED_HOME/alfred-state}"
ALFRED_ENV_FILE="${ALFRED_ENV_FILE:-$ALFRED_HOME/alfred-config/studio.env}"
ALFRED_BACKUP_DIR="${ALFRED_BACKUP_DIR:-$ALFRED_HOME/alfred-backups}"
ALFRED_LOCK_FILE="${ALFRED_LOCK_FILE:-$ALFRED_HOME/alfred-runner.lock}"
ALFRED_OUT_DIR="${ALFRED_OUT_DIR:-$ALFRED_HOME/alfred-config/generated}"

render() {
  local text
  text="$(cat "$1"; printf x)"
  text="${text%x}"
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
echo "  sudo chmod o+x $ALFRED_HOME"
