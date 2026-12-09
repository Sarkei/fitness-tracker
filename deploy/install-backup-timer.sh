#!/usr/bin/env bash
#
# Installiert die tägliche Postgres-Sicherung des Fitness Trackers auf dem NAS.
# Muss auf dem Host als root laufen — aus dem Agent-Container gibt es kein systemctl.
#
#   sudo bash "/home/nasadmin/Google Drive/projekte/fitness_tracker/deploy/install-backup-timer.sh"
#
# Idempotent: mehrfach ausführbar, überschreibt Skript und Units, startet den Timer neu.

set -euo pipefail

HIER="$(cd "$(dirname "$0")" && pwd)"
QUELLE="$HIER/../scripts/backup-postgres.sh"
ZIEL_BIN=/usr/local/sbin/fitness-tracker-backup.sh
ZIEL_SERVICE=/etc/systemd/system/fitness-tracker-backup.service
ZIEL_TIMER=/etc/systemd/system/fitness-tracker-backup.timer
ABLAGE=/volume1/docker/backups/fitness-tracker

if [ "$(id -u)" != "0" ]; then
  echo "Bitte als root ausführen: sudo bash $0" >&2
  exit 1
fi

for datei in "$QUELLE" "$HIER/fitness-tracker-backup.service" "$HIER/fitness-tracker-backup.timer"; do
  [ -f "$datei" ] || { echo "Fehlt: $datei" >&2; exit 1; }
done

if ! docker inspect -f '{{.State.Running}}' fitness-tracker-db 2>/dev/null | grep -q true; then
  echo "[warn] fitness-tracker-db läuft nicht — der Testlauf wird scheitern." >&2
fi

install -d -m 0755 "$ABLAGE"
install -m 0755 "$QUELLE" "$ZIEL_BIN"
install -m 0644 "$HIER/fitness-tracker-backup.service" "$ZIEL_SERVICE"
install -m 0644 "$HIER/fitness-tracker-backup.timer" "$ZIEL_TIMER"

systemctl daemon-reload
systemctl enable --now fitness-tracker-backup.timer

echo "--- Testlauf ---"
if systemctl start fitness-tracker-backup.service && systemctl is-failed --quiet fitness-tracker-backup.service; then
  echo "[fehler] Testlauf fehlgeschlagen, siehe: journalctl -u fitness-tracker-backup.service -n 30"
  exit 1
fi
journalctl -u fitness-tracker-backup.service -n 5 --no-pager -o cat || true

echo "--- Nächste Läufe ---"
systemctl list-timers --no-pager fitness-tracker-backup.timer || true

echo "--- Vorhandene Sicherungen ---"
ls -lh "$ABLAGE" | tail -5
