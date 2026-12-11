#!/usr/bin/env bash
#
# Deploy des Fitness Trackers: Image bauen, taggen, Compose neu starten, prüfen.
#
# Auf dem NAS ausführen. Pfade sind überschreibbar, weil das Compose-Verzeichnis
# (mit der echten .env) getrennt vom Git-Checkout liegt:
#   COMPOSE_DIR=/volume1/docker/compose_files/fitness_tracker
#   SOURCE_DIR="/volume1/…/projekte/fitness_tracker"
#
# Rollback: alten Tag zurückholen, z.B.
#   docker image tag fitness_tracker-fitness-tracker:rollback-20261209-abc1234 fitness_tracker-fitness-tracker:latest
#   docker compose up -d fitness-tracker

set -euo pipefail

COMPOSE_DIR="${COMPOSE_DIR:-/volume1/docker/compose_files/fitness_tracker}"
SOURCE_DIR="${SOURCE_DIR:-/volume1/docker/compose_files/fitness_tracker}"
IMAGE="${IMAGE:-fitness_tracker-fitness-tracker:latest}"
# 127.0.0.1 im Agent-Container ist nicht der NAS: der Standard zeigt deshalb
# auf die öffentliche Adresse. Vorher meldete der Lauf „healthcheck rot", obwohl
# die App längst healthy war (2026-12-11).
HEALTH_URL="${HEALTH_URL:-https://fitness.nas-timgreen.com/api/ping}"

cd "$SOURCE_DIR"
SHA="$(git rev-parse --short HEAD 2>/dev/null || echo nogit)"
VERSION="$(python3 -c 'import json;print(json.load(open("package.json"))["version"])' 2>/dev/null || echo 0.0.0)"
TAG="$(date +%Y%m%d)-$SHA"

# Vorherigen Stand als Rollback-Tag sichern.
if docker image inspect "$IMAGE" >/dev/null 2>&1; then
  docker image tag "$IMAGE" "fitness_tracker-fitness-tracker:rollback-$TAG"
  echo "[deploy] vorheriger Stand gesichert als rollback-$TAG"
fi

docker build \
  --build-arg "GIT_SHA=$SHA" \
  --build-arg "APP_VERSION=$VERSION" \
  -t "$IMAGE" \
  -t "fitness_tracker-fitness-tracker:$TAG" \
  .

# Compose liest die .env aus COMPOSE_DIR — dort liegen die Pflicht-Secrets.
cd "$COMPOSE_DIR"
GIT_SHA="$SHA" APP_VERSION="$VERSION" docker compose up -d --no-deps fitness-tracker

# Am 2026-12-10 blieb der neu erzeugte Container in "Created" stehen: Compose
# meldete "Recreated" und ging weiter, gestartet war nichts. Deshalb hier
# nachfassen, statt auf den Healthcheck zu warten.
if [ "$(docker inspect -f '{{.State.Running}}' fitness-tracker 2>/dev/null || echo false)" != "true" ]; then
  echo "[deploy] Container läuft nicht — starte nach"
  docker start fitness-tracker
fi

# 60 s waren am 2026-12-10 zu knapp: Healthcheck-Intervall 30 s, Startfrist 20 s
# und Node-Boot ergaben „rot", obwohl der Container kurz danach healthy war.
for i in $(seq 1 90); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    echo "[deploy] healthy nach $((i * 2))s — Version $VERSION ($SHA)"
    exit 0
  fi
  sleep 2
done

echo "[deploy] Healthcheck nach 180s rot. Rollback-Kandidat: fitness_tracker-fitness-tracker:rollback-$TAG" >&2
exit 1
