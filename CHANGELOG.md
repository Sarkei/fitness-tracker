# Änderungen Fitness Tracker (VRTX)

Alle nennenswerten Änderungen an diesem Projekt. Format nach
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach
[SemVer](https://semver.org/lang/de/).

## [Unreleased]

## [1.1.0] — 09.12.2026

### Gestaltung (UI/UX-Neubau)
- Eigene Gestaltungsschicht `src/styles/tokens-2026.css`: Farben, Typografie, Abstandsraster,
  Radien, drei Schattenstufen und Bewegung als Tokens, hell und dunkel gleichwertig.
  Die erzeugte Palette (`design/farben.css`) bleibt unangetastet.
- Neuer Rahmen: ab 1024 px feste Seitenleiste mit Gruppen und Kontomenü, darunter schlanke
  Kopfzeile plus Navigationsleiste unten. „Mehr" liegt als Sheet von unten über der Leiste.
- Befehlssuche mit Strg K / ⌘K: Sprung zu jeder Seite, Pfeiltasten und Enter.
- Anmeldung und Registrierung neu aufgebaut (Bühne mit Nutzenpunkten, Vorschaukarte,
  48-px-Felder, Passwortstärke, Sprach- und Darstellungswahl).
- Onboarding: Fortschritt als Segmentleiste, Schrittnummer, ruhigere Auswahlflächen,
  Fusszeile mit klarer Hauptaktion.
- Grundbausteine der Seiten (`src/simple/ui.tsx`) neu: flache Karten, Zahlen in tabellarischen
  Ziffern, größere Kennzahlen, neue Leerzustände. Serifenschrift aus der Oberfläche entfernt.
- Alle festen Farbwerte in Diagrammen, Zonen und Kartenansicht auf Tokens umgestellt;
  Kartenroute liest die Farben zur Laufzeit aus dem Theme.
- Manifest- und Statusleistenfarbe an die neue Palette angeglichen.

## [1.0.3] — 09.12.2026

### Sicherheit
- Pflicht-Geheimnisse: `JWT_SECRET`, `ADMIN_PASSWORD` und `POSTGRES_PASSWORD` haben
  keine Code-Defaults mehr. In Produktion bricht der Start mit klarer Meldung ab,
  statt still mit `admin/admin` oder einem Repo-Secret zu laufen.
- Rate-Limit auf Anmeldung, Registrierung, Passwort-vergessen und Passwort-zurücksetzen.
- Sicherheits-Header: Content-Security-Policy, `X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options`.
- Sitzungstoken gilt 7 statt 30 Tage.
- `docker-compose.yaml`: Secrets als Pflichtfelder (`${VAR:?}`), damit ein fehlendes
  `.env` nicht mehr unbemerkt einen schwachen Default startet.

### Hinzugefügt
- `/api/ping` — leichtes Postgres-Lebenszeichen für Docker-Healthcheck und Deploy.
- `/api/version` — Version und Git-Sha der laufenden Instanz.
- Update-Hinweis im Client: weicht die Build-Version von der Server-Version ab,
  erscheint ein Streifen „Neue Version verfügbar" mit Cache-löschendem Reload.
- `npm test` führt 29 Selbsttests aus (vorher liefen in der CI keine).
- `scripts/backup-postgres.sh` plus systemd-Timer für tägliche Dumps (03:30).
- `scripts/deploy.sh` — Image bauen, mit Datum-und-Sha taggen, Compose neu starten,
  Healthcheck prüfen, Rollback-Tag behalten.

### Geändert
- Dockerfile: Healthcheck gegen `/api/ping`, `GIT_SHA`/`APP_VERSION` als Build-Args.
- Vite-Define für `GEMINI_API_KEY` entfernt (schrieb den Key ungenutzt ins Bundle).
- Ollama-Images auf `0.12.6` gepinnt statt `latest`.

### Bekannt
- Vier Selbsttests sind rot und waren es vor dieser Änderung schon:
  `test:coach-warmup`, `test:nutrition-log-golden`, `test:nutrition-v3-off`,
  `test:heute-serien` (Serien-Logik ohne Plan). Sie laufen über `npm run test:known-red`.

### Geändert
- Dokumentation auf den gemeinsamen Standard umgestellt (STAND.md, CHANGELOG.md,
  CONTRIBUTING.md).

## [0.1.0] — 03.12.2026

### Hinzugefügt
- Stand dokumentiert: was läuft, bekannte Fehler, nächste Schritte, Deploy-Weg.
