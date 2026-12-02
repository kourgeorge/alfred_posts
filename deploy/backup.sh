#!/usr/bin/env bash
# Nightly backup of the state folder. Keeps the newest 14 backups.
set -euo pipefail

STATE_DIR="${STUDIO_STATE_DIR:-/var/lib/alfred/state}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/alfred}"
KEEP="${KEEP:-14}"

mkdir -p "$BACKUP_DIR"
umask 077
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
tar -czf "$BACKUP_DIR/state-$stamp.tar.gz" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")"

# Remove the oldest backups beyond the newest $KEEP.
ls -1t "$BACKUP_DIR"/state-*.tar.gz | tail -n +"$((KEEP + 1))" | xargs -r rm -f
echo "Backup written: state-$stamp.tar.gz"
