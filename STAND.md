# Stand Fitness Tracker (VRTX) — 03.12.2026

## Läuft

- Konto, Onboarding in fünf Schritten, Profil mit Zielfunktionen.
- Training: Vorlagen, Wochenplan, Session-Player mit RPE, Supersätzen, Struktur-Blöcken (EMOM, AMRAP, Zirkel, Tabata), Cardio mit GPS-Route.
- Pausen-Timer, Hantelscheiben-Rechner.
- Session-Entwurf offline-gesichert (localStorage + POST) mit Recovery.
- KI-Coach mit zwei Plantypen, Periodisierung, Reparatur/Retry der Generierung.
- Ernährung per Text, Foto oder Barcode.

## Zuletzt geändert

- 03.12.2026 — Kontrastkorrektur und Doku auf den neuen Standard umgestellt

## Bekannte Fehler

- Keine bekannt (Stand 03.12.2026).

## Nächste Schritte

- [ ] Analyse-Seite für Übungsfortschritt über Zeit
- [ ] Garmin-Import stabilisieren
- [ ] Trainingsplan-Assistent als Chat statt Formular

## Deploy

| Was | Wert |
|---|---|
| Container | `fitness-tracker` |
| Domain | `fitness.nas-timgreen.com` |
| Datenbank | PostgreSQL im Container `fitness-tracker-db` |
| Build | `npm run build` (Vite) + esbuild für `server.ts` |
| Deploy | `docker cp dist/. fitness-tracker:/app/dist/` + `docker cp server.js` + Restart |
| Rollback | vorheriger Container-Build |

## Fallstricke

- **`server.ts` hat ~5.500 Zeilen** — Änderungen dort nur an einer Stelle und mit Build-Pflicht.
- **ExerciseDB braucht `EXERCISEDB_RAPIDAPI_KEY`**, sonst antwortet `/api/exercises/search` mit 503.
- **`ALLOW_DEV_RESET_LINK=1`** gibt ohne SMTP einen Link in der API-Antwort aus — nie in Produktion.
- **Offline-Queue** fängt fehlgeschlagene Workout-Speicherungen ab.
