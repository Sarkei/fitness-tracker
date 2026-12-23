Stand Fitness Tracker (VRTX) — 23.12.2026 · 5.4.0

## Läuft

- Konto, Onboarding in fünf Schritten, Profil mit Zielfunktionen.
- Training: Vorlagen, Wochenplan, Session-Player mit RPE, Supersätzen, Struktur-Blöcken (EMOM, AMRAP, Zirkel, Tabata), Cardio mit GPS-Route.
- Pausen-Timer, Hantelscheiben-Rechner.
- Session-Entwurf offline-gesichert (localStorage + POST) mit Recovery.
- KI-Coach mit zwei Plantypen, Periodisierung, Reparatur/Retry der Generierung.
- Ernährung per Text, Foto oder Barcode.

## Zuletzt geändert
- 23.12.2026 — 5.4.0: VRTX-Design auf die native Schicht umgesetzt. APK: Status-/Navigationsleiste, Splash und eingebettetes Web-Manifest auf #F3F4F6 (dunkel #0D1210); Adaptive-Icon-Grundfläche flach auf #1E7A4D; alle Launcher-, Monochrome-, Benachrichtigungs- und Splash-Grafiken neu aus icons-bauen.py; Widget-Farben hell und dunkel komplett auf die Masken-Paletten; Shortcut-Hintergrund angeglichen. EXE: Fenstergrund #0D1210, Symbol neu. Web: farben.css-Fallback auf VRTX ausgerichtet, tote schlafFarben-Funktion entfernt, Passwort-Reset-Mail auf Markenfarbe #1E7A4D, Service-Worker-Cache v5.
- 23.12.2026 — 5.3.0: Icon-Set, PWA-Manifest und README auf VRTX umgestellt. App-Icon, Favicon, Maskable-, Apple-Touch- und Badge-PNGs zeigen die weiße Hantel auf der Akzentfläche #1E7A4D statt des Solar-Gradienten; Manifest-Farben auf #F3F4F6, Icon-Referenzen auf ?v=5 gebumpt. README-Screenshots durch aktuelle VRTX-Aufnahmen ersetzt, Textstellen zu Cookie-Sitzung, Admin-TOTP, VRTX-Design und Release-Paketen aktualisiert.
- 23.12.2026 — 5.2.4, Hotfix auf Session A, vierte Stufe: Die body-Fläche blieb im Dunkelmodus auf #0c0a10, weil der Inline-Boot-Style in index.html (html.dark body, Spezifität 0,1,2) als einziger noch Solar-Literale trug. Boot-Flächen und Tinten stehen jetzt auf Maskenwerten; auch das Ladebild vor dem CSS-Mount springt nicht mehr in die Solar-Palette.
- 23.12.2026 — 5.2.3, Hotfix auf Session A, dritte Stufe: Die berechneten Stile deckten zwei weitere Solar-Reste auf (body-Fläche und Verlaufsknöpfe laufen über den --a-…-Namespace von solar.css). vrtx-tokens.css überbrückt den Namespace jetzt vollständig in beiden Themen; Verlauf-Held füllt flach mit der Masken-Akzentfläche, --a-on-accent ist definiert (weiß). Der Kaskaden-Selbsttest überwacht --a-glut und --a-verlauf-held, die Audit-Prüfung zusätzlich die body-Fläche.
- 23.12.2026 — 5.2.2, Hotfix auf Session A, zweite Stufe: Der 5.2.1-Fix spiegelte nur einen der Solar-Selektoren; solar.css gewann im Hellmodus weiter über html[data-theme='light']:not(.dark) (Spezifität 0,2,1). vrtx-tokens.css spiegelt jetzt die vollständige Selektorliste. Der Kaskaden-Selbsttest modelliert html und body getrennt (vakuumäres Grün behoben) und reproduziert den Browserbefund; die berechneten Stile im Audit bestätigen beide Themes.
- 23.12.2026 — 5.2.1, Hotfix auf Session A: Kaskaden-Fehler im Hellmodus behoben. solar.css gewann mit [data-theme='light']:not(.dark) (Spezifität 0,2,0) gegen die Tokenschicht (0,1,0); die App lief im Hellmodus seit 5.1.0 in der Solar-Palette (warmer Papiergrund, oranger Akzent) statt der Masken-01-Werte. vrtx-tokens.css spiegelt jetzt den Solar-Selektor; der Dunkelmodus war nicht betroffen. Neuer Kaskaden-Selbsttest in der Suite sichert beide Themes dauerhaft ab.
- 23.12.2026 — 5.2.0, Session B des VRTX-Redesigns: Startseite „Heute“ nach Masken 02/03 als Kommandozentrale neu gebaut — Tagesform mit Ring (Score, HRV-Delta, Schlafqualität, Empfehlung), nächste Einheit mit Vollknopf, drei Tageswerte mit Balken, Woche als Chips, Leerzustand mit genau einer Hauptaktion. Update-Hinweis als Pille im Seitenfluss statt Overlay (P1 aus dem Audit, Logik in lib/updateHinweis.ts). Ring ohne Solar-Gradient (var(--accent)); Layout-Editor, heuteLayout.ts und heute-layout-Selbsttest entfernt (dashboardLayout bleibt aus Kompatibilität liegen). Sessions C bis F folgen.
- 23.12.2026 — 5.1.0, Session A des VRTX-Redesigns: Design-Token-Schicht „Cockpit elegant” (Design-Set v9, Maske 01) als letzte CSS-Schicht eingezogen. Palette systemweit auf kühles Grau, weiße Karten und tiefes Grün #1E7A4D umgestellt; Radien 8/12/14, kühle Schatten, Labels ohne Laufweite; Knöpfe rechteckig (Radius 12), primärer Knopf 52 px; neue Tokens für Info/Warnung/Akzent-Tiefe/Schlafphasen und die v9-Schriftskala; Dunkelmodus aus der Maske hergeleitet (das Set hat keine dunklen Masken, dokumentiert). Tote tokens-2026.css entfernt, Design-Tokens-Selbsttest (Maskenwerte, Kaskade, AA-Kontraste) in Suite aufgenommen. Der Masken-Umbau der Seiten folgt in den Sessions B bis F.
- 22.12.2026 — 5.0.0, Redesign-Programm abgeschlossen (Phasen 2 bis 6). UX: sechs Leichen entfernt (fuenf Altseiten aus src/simple plus AppHeader, per Erreichbarkeitsanalyse verifiziert), MotionConfig respektiert prefers-reduced-motion jetzt auch fuer JS-Animationen, Satz-Player mit Haptik am Pausenende, Auto-Fokus aufs Gewicht des naechsten Satzes und Wischen zwischen Uebungen; Startpaket rund 277 KB gepackt (Budget 450 KB). Trainings-Funktionen: Live-PR-Erkennung mit Konfetti (Epley-e1RM gegen die Historie, Warm-up und Cardio zaehlen nie), Progressive-Overload-Assistent im Player, e1RM-Verlaufskurve je Uebung in der Statistik, Vorlagen-Suche im Trainingsplan. Gamification: Erfolgsregister (15 Meilensteine) und rotierende Wochenaufgabe auf der Fortschrittseite, rein rechnerisch ohne neue Tabellen. Wachstum: oeffentliche Landingpage fuer ausgeloggte Besucher (Marke VRTX), SELFHOSTING.md. Erholung/Wearables lagen vor (Tagesform, Health-Connect- und Apple-Health-Webhook); Strava-Upload bewusst vertagt. Zwei neue Selbsttests (pr-detection, awards) in Suite und CI.
- 21.12.2026 — Phase 1 (Sicherheit/DSGVO) abgeschlossen: JWT-Sitzung von localStorage auf httpOnly-SameSite-Cookie (vrtx_session, 7 Tage, Lax, Secure; Bearer-Rueckfallebene fuer Migration und Nicht-Browser-Clients mit eigener Swap-Route; CSRF-Ursprungspruefung fuer schreibende Cookie-Anfragen; Logout-Route, da httpOnly vom Client nicht loeschbar). Admin von Dauer-Basic auf 2-Stunden-Sitzungscookie (Basic bleibt Rueckfallebene) mit optionaler TOTP-Zwei-Faktor-Pflicht (ADMIN_TOTP_SECRET, RFC 6238, ohne Zusatzpaket). Rate-Limits: KI 20/5min, Garmin-Login 5/15min (Scraping-Schutz), Garmin-Sync 10/5min, Health-/Mealplanner-Webhook 60/5min, Admin-Login 10/15min, Demo 10/h, Export 5/h; trust proxy fuer echte Client-IP. 84 ungeschuetzte async-Handler per AST-Codemod mit asyncRoute-Rahmen gegen Endlos-Haenger versehen. DSGVO-Paket: Impressum und Datenschutzerklaerung als oeffentliche Seiten (/impressum, /datenschutz), Art.-9-Einwilligung bei Registrierung (Pflicht, Zeitpunkt protokolliert), vollstaendiger Datenexport ueber /api/auth/export (alle user_id-Tabellen, Passwort-Hashes und verschluesselte Garmin-Zugangsdaten redigiert), Rechtslinks auf Anmelde- und Profilseite. Garmin-Entscheidung dokumentiert: Scraping-Login bleibt, offizielle API erst fuer die gehostete Variante.
- 21.12.2026 — Phase 0 abgeschlossen: lebendiger Route-Smoke-Test gegen Wegwerf-Postgres (alle Routen der Goldliste in drei Phasen: ohne Token, mit Session, Admin/Basic), als npm-Skript test:route-smoke und eigener CI-Job mit Postgres-Service. Gefunden und behoben: vier Seiteneffekt-Importe mit falscher Relativtiefe (Server-Bundle-Build scheiterte; tsc ist dafuer blind, deshalb laeuft build:server jetzt in der lokalen Suite), vier Create-Routen ohne Fehlerbehandlung (Anfragen blieben endlos haengen).
- 21.12.2026 — Phase 0 Teil 3: Riesendateien geteilt. mealAiShared.ts (2.510 Zeilen) in neun Domaenendateien unter src/lib/mealAi/ (Barrel haelt die Importeure stabil); CoachOnboarding.tsx in Typen, Plan-Vorlogik, UI-Bausteine und Hauptkomponente; AdminPage.tsx (2.502 Zeilen) in Konfig-Typen, UI-Bausteine und Panels; ProfilePage.tsx um TDEE-Rechenlogik und UI-Bausteine entlastet. Jeder Split mit AST-Abhaengigkeitsanalyse, tsc, Suite und Build gruen. Phase 0 damit bis auf den lebendigen Route-Smoke-Test abgeschlossen.
- 21.12.2026 — Phase 0 Teil 2: API-Serverschnitt abgeschlossen. 17 Routenmodule unter src/lib/server/routes/, Helfer in serverIntervals.ts, serverGarminSettings.ts und serverGarmin.ts, Hintergrund-Timer in serverTimers.ts; server.ts nur noch Bootstrap (443 Zeilen, zuvor 11.372). Route-Gardist 175 Routen gruen, Suite und Builds gruen. Offen aus Phase 0: Riesendateien (CoachOnboarding, mealAiShared, AdminPage, ProfilePage) und lebendiger Route-Smoke-Test.
- 21.12.2026 — Phase 0 Teil 1 (4.9.0): vier known-red-Selbsttests behoben (Körpergewichts-Erkennung, Huhn-Synonym, Ketten-Fehltreffer, Streak-Referenztag), TypeScript strict aktiviert, i18n-Schlüssel in 21 Domänendateien geteilt, server.ts um Konfiguration/Mapper/Auth (serverFoundation) erleichtert, Route-Guard-Selbsttest in Suite und CI, dangerouslySetInnerHTML entfernt. Redesign-Programm läuft; nächste Schritte sind der weitere Serverschnitt und Phase 1 (Token auf httpOnly-Cookie, DSGVO-Texte).
- 21.12.2026 — Pflege 4.8.0: Paketname korrigiert (react-example → fitness-tracker), STAND-Datei
  vom Stand 2.1.0 auf heute gebracht. Keine Logik- oder API-Änderung.
- 13.12.2026 — 4.7.0: Rechner-Ansicht als Raster aus Schiene und Inhalt, eigenes Heute-Raster
  (12 Spalten), Fasten-Karte richtet sich nach ihrer Breite. Kaltstart weiter gesenkt
  (Startpaket 675 → 568 KB, Gerüst sofort sichtbar).
- 12.12.2026 — 4.6.0: Kaltstart auf dem Handy deutlich kürzer (Startpaket auf ~500 KB gepackt).
- 11.12.2026 — 4.5.0/4.5.1: Alle Widgets im Stil der Eishockey-Widgets; Fix für den leeren
  Serien-Chip in der Fasten-Anzeige.
- 10.12.2026 — 4.0.0 bis 4.2.0: Gestaltungsschicht „Solar" (neues Farbkonzept, hell als
  Startzustand), drei Homescreen-Widgets 4x1 (Fasten, Heute, Wasser), danach Essen- und
  Erholungs-Widget mit Barcode-, Foto- und Textschnellerfassung im Fenster.



- 10.12.2026 — Gestaltung 2.1.0: alle restlichen Seiten auf „Puls" (Plan, Workouts, Statistik,
  Verlauf, Community, Verwaltung, Profil, Körper, Einheit, Coach-Chat). Keine Logik-, API- oder
  Datenänderung. `garmin_days` jetzt per Migration. Ernährung läuft sichtbar nur noch über `/foods`.

- 09.12.2026 — Gestaltung 1.1.0: Tokens (`src/styles/tokens-2026.css`), Seitenleiste ab 1024 px,
  mobile Tab-Leiste, „Mehr"-Sheet, Befehlssuche (Strg K), Anmeldung und Onboarding neu,
  Seiten-Grundbausteine neu. Keine Datenbank- oder API-Änderung.
- 09.12.2026 — Sicherheits-Härtung (Pflicht-Secrets, Rate-Limit, Header),
  `/api/ping` und `/api/version`, Update-Hinweis im Client, Backup- und Deploy-Skript,
  Selbsttests laufen in der CI
- 03.12.2026 — Kontrastkorrektur und Doku auf den neuen Standard umgestellt

## Bekannte Grenzen (die früheren Fehler sind behoben)

- ExerciseDB-Videos brauchen `EXERCISEDB_RAPIDAPI_KEY`, sonst antwortet die Übungssuche mit 503.
- Strava-Upload fehlt bewusst: Garmin-Nutzer erreichen Strava über Garmin Connect selbst; eine eigene OAuth-Anbindung erfordert Strava-API-Zugang und bleibt der gehosteten Variante vorbehalten.
- Gruppen-Challenges und Ranglisten sind vertagt: Wochenaufgabe und Erfolgsregister sind bewusst rein rechnerisch; Mehrbenutzer-Wettkämpfe folgen mit der gehosteten Variante.
- Garmin läuft über Login-Scraping (Entscheidung vom 22.12.2026, dokumentiert); die offizielle API wird vor einer gehosteten Variante beantragt.

## Nächste Schritte

- [ ] Gehostete Variante: Strava-OAuth, Gruppen-Challenges, Preisgestaltung (Entscheidungen bei Tim)
- [ ] Impressum: Anschrift ergänzen (Platzhalter sind markiert)
- [ ] Onboarding-Funnel messen (nur Ereigniszähler, keine Identitäten), sobald Dritte die App nutzen

## Deploy

| Was | Wert |
|---|---|
| Container | `fitness-tracker` |
| Domain | `fitness.nas-timgreen.com` |
| Datenbank | PostgreSQL im Container `fitness-tracker-db` |
| Build | `npm run build` (Vite) + esbuild für `server.ts` |
| Deploy | `scripts/deploy.sh` (Image bauen, Tag `<datum>-<sha>`, `compose up -d`, `/api/ping` prüfen) |
| Rollback | `fitness_tracker-fitness-tracker:rollback-<datum>-<sha>` auf `:latest` taggen, `compose up -d fitness-tracker` |
| Version | `/api/version` liefert Version und Git-Sha, Client zeigt bei Abweichung „Neue Version verfügbar" |
| Health | `/api/ping` (nur Postgres-Check) — `/api/health` rechnet Coach- und Nutrition-Kennzahlen |
| Backup | `scripts/backup-postgres.sh`, Timer `deploy/fitness-tracker-backup.timer` (03:30, 14 Tage) |
| Secrets | `.env` im Compose-Verzeichnis; `JWT_SECRET` ≥32, `ADMIN_PASSWORD` ≥12, `POSTGRES_PASSWORD` ≥16 Zeichen, sonst Startabbruch |

## Fallstricke

- **`server.ts` hat ~11.000 Zeilen** — Änderungen dort nur an einer Stelle und mit Build-Pflicht.
- **ExerciseDB braucht `EXERCISEDB_RAPIDAPI_KEY`**, sonst antwortet `/api/exercises/search` mit 503.
- **`ALLOW_DEV_RESET_LINK=1`** gibt ohne SMTP einen Link in der API-Antwort aus — nie in Produktion.
- **Offline-Queue** fängt fehlgeschlagene Workout-Speicherungen ab.
