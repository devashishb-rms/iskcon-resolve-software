#!/usr/bin/env bash
# Copy the newest local database backup to a private S3 bucket. Run on the server by the systemd timer (deploy/offsite-backup.timer).
# Needs: BACKUP_BUCKET (e.g. s3://iskcon-resolve-backups) in /etc/iskcon-resolve.env, and an instance role that may only PutObject to it.
# The email encryption key is NEVER copied: keep it separately (docs/LAUNCH-CHECKLIST.md).
set -euo pipefail
: "${BACKUP_BUCKET:?set BACKUP_BUCKET in /etc/iskcon-resolve.env}"
DIR=/var/lib/iskcon-resolve/backups
NEWEST="$(ls -t "$DIR"/*.db | head -1)"
[ -n "$NEWEST" ] || { echo "no backup found" >&2; exit 1; }
aws s3 cp "$NEWEST" "$BACKUP_BUCKET/$(basename "$NEWEST")" --sse AES256 --only-show-errors
echo "uploaded $(basename "$NEWEST")"
