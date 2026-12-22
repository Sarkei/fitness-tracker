# VRTX self-hosting

Der Fitness-Tracker läuft als Docker-Stack: Node-Server (Express) plus PostgreSQL.
Diese Anleitung bringt eine eigene Instanz zum Laufen, ohne Spezialwissen über
die Entwicklungsumgebung.

## Schnellstart

```bash
git clone https://github.com/Sarkei/fitness-tracker.git
cd fitness-tracker
cp .env.beispiel .env   # siehe unten; ohne .env startet der Stack nicht
docker compose up -d --build
```

Die App läuft danach auf `http://localhost:3000` (Container-Port 3000). Der
Health-Endpunkt ist `/api/ping`, die Version steht unter `/api/version`.

## Pflicht-Umgebungsvariablen (.env, Rechte 600)

| Variable | Regel | Bedeutung |
|---|---|---|
| `POSTGRES_PASSWORD` | mindestens 16 Zeichen | Datenbankpasswort (der Server bricht ohne gültige Werte beim Start ab) |
| `JWT_SECRET` | mindestens 32 Zeichen | Signatur der Sitzungs-Tokens (httpOnly-Cookie, 7 Tage) |
| `ADMIN_PASSWORD` | mindestens 12 Zeichen | Admin-Login unter `/admin` |

## Optional

| Variable | Wirkung |
|---|---|
| `ADMIN_TOTP_SECRET` | Base32; verlangt beim Admin-Login zusätzlich einen Authenticator-Code (RFC 6238) |
| `EXERCISEDB_RAPIDAPI_KEY` | Übungsvideos und -bilder; ohne Key antwortet die Übungssuche mit 503 |
| `ALLOW_DEV_RESET_LINK=1` | Passwort-Reset-Link in der API-Antwort ohne SMTP; niemals in Produktion |
| VAPID-Keys | Push-Benachrichtigungen für die PWA |
| KI-Anbieter-Keys | Google Gemini und andere; alternativ Ollama (siehe unten) |

## KI-Coach ohne Cloud

Der Coach braucht einen KI-Anbieter. Self-Hoster können vollständig lokal arbeiten:

```bash
docker compose --profile ollama up -d
```

Damit startet Ollama mit und lädt das Modell aus `LOCAL_LLM_MODEL` (Standard:
ein kleines Gemma-Modell). Im Admin-Panel unter `/admin` wird Ollama als
KI-Anbieter ausgewählt und getestet.

## Update

```bash
git pull
docker compose up -d --build
```

Datenbankmigrationen laufen beim Serverstart automatisch (`CREATE TABLE IF NOT EXISTS`-Schema und Versions-Migrationen); ein Downgrade über mehrere
Versionen ist nicht vorgesehen. Vor dem Update ein Backup ziehen (siehe unten).

## Backup und Wiederherstellung

```bash
# Sicherung (im Repo als Skript vorhanden)
docker compose exec postgres pg_dump -U vrtx fitness_tracker > backup_$(date +%F).sql

# Wiederherstellung
cat backup_2026-12-22.sql | docker compose exec -T postgres psql -U vrtx fitness_tracker
```

Für den Betrieb empfiehlt sich ein nächtlicher Timer (im Repo unter `deploy/`
liegt eine Timer-Vorlage für systemd).

## Reverse Proxy und HTTPS

PWA-Installation und Push brauchen HTTPS. Vor einen Proxy (Caddy, Nginx, Traefik)
stellen und WebSocket-freie, normale HTTP-Weiterleitung auf Port 3000 einrichten.
Hinter einem Proxy setzt der Server `trust proxy` bereits voraus, damit die
Rate-Limits die echte Client-Adresse sehen.

## Plattformen

- Web und PWA: im Browser installieren (Teilen-Menü), Sessions laufen offline weiter.
- Android: TWA-APK entsteht über die GitHub-Actions (Release-Assets).
- Windows: Electron-Build ebenfalls über die Actions.

## Rechtliches

Impressum und Datenschutzerklärung liegen unter `/impressum` und `/datenschutz`.
Die Anschrift im Impressum ist als Platzhalter markiert und muss vor der
Veroeffentlichung ergänzt werden. Die Registrierung fragt die Einwilligung zur
Verarbeitung von Gesundheitsdaten (DSGVO Art. 9) ab.

Stand: 22.12.2026, Version 5.0.0.