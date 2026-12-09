#!/usr/bin/env bash
#
# Postgres-Sicherung des Fitness Trackers.
#
# Auf dem NAS ausführen (Host), weil docker exec dort erlaubt ist — aus dem
# Agent-Container heraus ist der Docker-Zugriff bewusst gefiltert.
# Einplanung: systemd-Timer aus deploy/fitness-tracker-backup.timer (03:30 Uhr).
#
# Sichert als Custom-Format (-Fc), damit pg_restore selektiv einspielen kann.
# Aufbewahrung: 14 Tage, danach löscht das Skript die ältesten Dateien.

set -euo pipefail

TARGET="${BACKUP_DIR:-/volume1/docker/backups/fitness-tracker}"
CONTAINER="${DB_CONTAINER:-fitness-tracker-db}"
DB_USER="${DB_USER:-vrtx}"
DB_NAME="${DB_NAME:-fitness_tracker}"

mkdir -p "$TARGET"
STAMP="$(date +%Y-%m-%d_%H%M)"
DATEI="$TARGET/${DB_NAME}_${STAMP}.dump"

if ! docker inspect -f '{{.State.Running}}' "$CONTAINER" >/dev/null 2>&1; then
  echo "[backup] Container $CONTAINER läuft nicht — Abbruch." >&2
  exit 1
fi

docker exec "$CONTAINER" pg_dump -U "$DB_USER" -Fc "$DB_NAME" > "$DATEI"

# Leere oder abgebrochene Dumps nicht liegen lassen.
if [ ! -s "$DATEI" ]; then
  echo "[backup] Dump ist leer — Datei entfernt." >&2
  rm -f "$DATEI"
  exit 1
fi

find "$TARGET" -name "${DB_NAME}_*.dump" -type f -mtime +14 -delete

echo "[backup] $(du -h "$DATEI" | cut -f1) → $DATEI"
