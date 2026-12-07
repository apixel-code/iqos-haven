#!/bin/sh
# Daily encrypted backup and off-server copy (step 122b, ADR 0098/0100). Run by the
# ih-backup@<env> systemd timer. Sets are AES-256-GCM encrypted before they leave the ops
# container; rclone only copies sealed files. Local and remote retention: 30 days (BI-08).
set -eu
cd "$(dirname "$0")"
envname="$(basename "$(pwd)")"
remote="${IH_BACKUP_REMOTE:-gdrive:iqos-haven-backups}/$envname"
C="docker compose --env-file release.current.env"
$C --profile ops run --rm ops node dist/cli/backup.main.js
latest="$(ls -1d backups/ih-backup-* | sort | tail -1)"
# Google Drive allows few requests a minute (the shared rclone client even fewer): stay under it.
R="rclone --tpslimit 4 --tpslimit-burst 4"
$R copy "$latest" "$remote/$(basename "$latest")" --immutable
# Retention per set, by the UTC time in its name: one listing of the top level and one purge per
# expired set. Walking every file (delete --min-age + rmdirs) touched ~25k media objects a day and
# ran into the Drive rate limit.
cutoff="ih-backup-$(date -u -d '31 days ago' +%Y%m%dT%H%M%SZ)"
sets="$($R lsf --dirs-only "$remote")"
for set in $(printf '%s\n' "$sets" | sed -n 's|^\(ih-backup-[0-9]\{8\}T[0-9]\{6\}Z\)/$|\1|p'); do
  if [ "$set" \< "$cutoff" ]; then
    $R purge "$remote/$set"
    echo "Removed old remote set $set"
  fi
done
echo "Backed up $(basename "$latest") to $remote"
