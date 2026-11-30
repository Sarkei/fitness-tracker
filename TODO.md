# TODO — Fitness-Tracker Umbau 23.11.2026

## Ziel
Sieben offene Punkte von Tim, alle live und geprüft abliefern.

## Pakete — alle erledigt und live

- [x] 1. Übungs-Korrektur mit Relevanzprüfung
      Ersetzt unbekannte Übungen statt abzulehnen: exakter Name → deutsche
      Übersetzung → Einzelwörter → Körperteil. Treffer muss ein bedeutungstragendes
      Wort teilen, sonst Auslassen.
      Verifiziert: „Bankdrücken schräg mit Kurzhanteln" → Bench Press,
      „Erfundene Mega-Übung" → entfernt.
      Fallstrick: ohne Relevanzprüfung wurde daraus „Step-up on Chair".

- [x] 2. Ernährung: 30 Tage scrollbar + Woche-Button weg
      Gemessen: 1134 px Scrollbreite auf 356 px, 30 Tages-Buttons, gewählter Tag
      scrollt automatisch in den Blick.
      Achtung: `/foods` ist die Seite (FoodPage), NICHT `/nutrition` (NutritionPage).

- [x] 3. Heute: nur heutige Einheiten; Klick öffnet Vollbild
      Vollbild-Overlay 1280×577 mit Pace, Distanz, Dauer, Puls Ø/max/min,
      Kalorien, Aufstieg, Gesamtzeit.

- [x] 4. Training: Uhr-Einheiten in 5er-Seiten
      „Seite 1 von 2 · 1–5 von 8" mit Zurück/Weiter.

- [x] 5. Essen-Tab: Grundumsatz + Garmin-Aktivkalorien
      Live: 2.300 + 378 = 2.678 kcal offen.

- [x] 6. KI-Coach-Lag behoben
      `tryCoachAutoAdvancePlan` blockierte bei jedem Öffnen. Jetzt 800 ms verzögert.
      Ladezeit 9 s → 4,1 s.

- [x] 7. DEL2 über RapidAPI beantwortet
      RapidAPI hat DEL2 NICHT. SportStatsAPI deckt es ab (Liga-Code `l4au`,
      Live-Scores mit <2 Min Verzögerung, Tabelle, 14 Teams). Spielerstatistiken
      erst ab Stufe 3 gegen Aufpreis. Offene Entscheidung bei Tim: Key kaufen
      oder Ergebnisse nach Spielende scrapen.

## Lehre aus dieser Runde
Textersetzungen per Skript können Code zerschneiden. Ein `useEffect` landete
mitten in einer `useMemo`-Schleife und legte den Essen-Tab lahm
(„Cannot read properties of undefined"). Nach jedem größeren Patch: Typecheck
**und** die betroffene Seite im Browser laden — `tsc` allein findet das nicht.

## Arbeitsweise
Deploy: dist + server.js + sw.js in den Container, restart. Danach Hash
vergleichen (`md5sum server.js` gegen `docker exec … md5sum /app/server.js`),
sonst sieht ein Bundle-Mismatch wie ein Code-Fehler aus. Bei installierter PWA
zusätzlich Service Worker abmelden und Caches löschen.

## Endstand
0 Workouts, 0 Pläne, 31 Garmin-Tage, 40 Aktivitäten. Beide Container healthy,
Git sauber und gepusht.

## 29.11.2026 — Health-Navigation, Zeiträume, Fasten, Onboarding

Alles live und geprüft (Details: `/opt/data/knowledge/fitness-tracker-health-2026-11-29.md`).

- [x] Tagesform-Karte führt nach `/health/schlaf`, plus vier Kurzwege je Wert
- [x] Health-Bereich startet auf „Heute"; Unterseiten-Wechsel setzt den Zeitraum zurück
- [x] 7/14/30/90 zeigen nur Durchschnitte (`zeitraumWert`), inkl. Schlafphasen und
      „Aktiv verbrannt" (war immer der Tageswert)
- [x] Fasten-Box und Fasten-Serie nur bei aktivem Fasten (Plan vorhanden)
- [x] Fasten im Onboarding (Schalter + Verhältnis + Startzeit), Standard aus
- [x] Onboarding mobil: scrollbar, kein Überlauf bei 390×844 und 375×667

## 30.11.2026 — Mobile-Navigation, Tagesform-Schlaf

- [x] Handy: keine Navigation mehr oben; „Mehr" klappt die restlichen Ziele über der
      Leiste unten auf (Sheet endet bündig an der Leistenoberkante, gemessen 0 px Lücke).
      Am Rechner unverändert (Pillen + Klappe). Umschaltung per `useIsMobile` (768 px),
      damit das Menü nicht doppelt im DOM steht.
- [x] Tagesform morgens leer: Server holt fehlenden Schlaf live nach (2-Minuten-Drossel,
      8-s-Obergrenze), Startseite lädt alle 5 Min, nach Abgleich und bei Rückkehr aus dem
      Hintergrund neu; Karte fällt auf die letzte Nacht mit Wert zurück und schreibt das
      Datum dazu. Live geprüft: Schlaf auf NULL gesetzt → Endpunkt liefert in 1,7 s 8,3 h.
- Details: `/opt/data/knowledge/fitness-tracker-mobile-nav-schlaf-2026-11-30.md`
- Fallstrick: `github-sync/repos/` wird alle 15 Min per `reset --hard` überschrieben —
  dort nur lesen, im eigenen Klon `/opt/data/workspace/fitness-tracker-work` arbeiten.

## 30.11.2026 (2) — Workout, Ernährung, Coach-Plan im Designsystem

- [x] `Reiterleiste` ersetzt `PageTabGrid` (2×2-Kacheln) auf allen drei Seiten.
      Eine Zeile, aktiver Reiter als gefüllte Pille; mobil ohne Symbole und mit
      Umbruch, damit „Mahlzeit-Vorlagen" nicht abgeschnitten wird (390 px geprüft).
- [x] Seitenkopf überall `PageHeader` mit Serif-Titel, Datum als Badge, einem Satz.
      Ernährung hatte vorher „FITNESS." als h1 — App-Name statt Seitentitel.
- [x] Coach-Plan: Plankopf serif, leerer Zustand als ruhige Karte, „Neuer Plan" nur
      bei vorhandenem Plan (vorher doppelt zur Aktion in der leeren Karte).
- [x] Inhalt: „So funktioniert's" nannte Mistral/Gemini, läuft aber mit DeepSeek -
      Provider-Namen entfernt.
- [x] `PageTabGrid.tsx` gelöscht (keine Verwendung mehr).
- Details: `/opt/data/knowledge/fitness-tracker-designsystem-seiten-2026-11-30.md`

## 30.11.2026 (3) — Garmin-Aktivitäten kamen nicht an

- [x] Ursache: `aktivitaeten()` liefert Garmins Rohfelder (`startTimeLocal`,
      `duration`), `speichereGarminAktivitaeten` erwartet `date`/`durationSecs`.
      Aktualisieren-Knopf und Erstverbinden übergaben die Rohliste direkt →
      `date=undefined` → Insert scheitert am NOT-NULL-Feld → stummes `catch`
      verschluckte es. Nur der 30-Minuten-Takt übersetzte von Hand.
- [x] `mappeGarminAktivitaeten()` als einzige Übersetzungsstelle für alle drei Wege;
      die catches protokollieren jetzt.
- [x] Verifiziert: Eintrag aus der DB gelöscht, Aktualisieren gedrückt → nach 14 s
      wieder da (41 → 42); Startseite/Verlauf/Training/Health zeigen die Fahrt.
- [x] Nebenbefund: Radtour zeigte „Ø Pace 1:51 min/km" → neu `src/lib/tempo.ts`
      (Rad km/h, Schwimmen min/100 m, Laufen Pace). Live: 32.4 km/h.

## 30.11.2026 (4) — Sync wirkte folgenlos

- [x] Verlauf + Health luden nur beim Öffnen; jetzt `aufSyncFertig`.
- [x] `fitness:aktualisiert` wurde gefeuert, aber niemand hörte zu → kommt jetzt
      aus `syncStatus` (Übergang läuft→fertig), mit Drossel gegen Doppelläufe.
- [x] Aktivitäten: eigener 10-Minuten-Takt statt nur im 30-Minuten-Vollauf.
- [x] Verifiziert: Eintrag gelöscht → Pull → Verlauf 2→3, Health 41→42 (207,5 km),
      ohne Neuladen.

## 30.11.2026 (5) — Essen erkennen mit echten Daten, Popups sperren Hintergrund

- [x] Popup-Sperre: `useMobileOverlaySheet` in 7 Sheets (PhotoMeal, Barcode, Session,
      Workout, Rezept, Kennzahl, Tagesdetail). `lockMobileOverlayScroll` existierte,
      rief nur niemand auf.
- [x] OFF-Suche war kaputt: Parameter `size` → 422, jeder Suchlauf scheiterte, Pipeline
      schätzte immer. Jetzt `page_size`.
- [x] Prompt: Kettenprodukte und Rezepte bleiben EIN Item; KI gibt Quelle an
      (chain/recipe/product/raw).
- [x] Neu: USDA FoodData Central (amtlich, kennt Kettenprodukte) und Chefkoch
      (Rezept-Nährwerte je Portion + je 100 g). Reihenfolge Rezept → OFF → USDA → generisch.
- [x] Fehler dabei: Portionswert als 100-g-Wert gebucht (2.020 kcal/75 g Flammkuchen),
      und Ergebnis-Cache 90 Tage alt → Cache-Version auf v4 erhöht.
- [ ] OFFEN: USDA ohne eigenen Key nur 30 Anfragen/Stunde (DEMO_KEY) → im Alltag
      schnell 429. Braucht kostenlosen Schlüssel von fdc.nal.usda.gov in .env als
      USDA_API_KEY. Bis dahin fällt USDA oft aus (Semmel, Cola Zero, Pflaume-Tasche
      landen in der Schätzung).

## 30.11.2026 (6) — Health-Bereiche neu aufbauen

Ziel (Tim): Zeitraum-Filter (Heute/7/14/30/90) bei allen vier Bereichen raus.
Stattdessen je Bereich: **Heute groß im Vordergrund**, darunter **letzte 7 Tage**
als Diagramme UND Liste, jeder Tag anklickbar (wie beim Schlaf), darunter
**letzte 30 Tage** mit Verlauf und Durchschnitten.
Diagramme immer mit Hover und beschrifteter y-Achse; x-Achse nur, wenn sinnvoll
(1 Punkt = 1 Tag braucht keine).

Pakete:
- [x] 1. VerlaufsDiagramm: x-Achsen-Beschriftung (Wochentag/Datum), abschaltbar
- [x] 2. Gemeinsame Bausteine: TagesHero, WochenListe (7 Tage anklickbar), MonatsBlock
- [x] 3. WellnessProvider: Toolbar ohne Zeitraum-Knöpfe; 30 Tage laden
- [x] 4. Schlaf umbauen (mehr Diagramme: Dauer, Score, Phasen)
- [x] 5. Bewegung umbauen (Schritte, Etagen, Distanz)
- [x] 6. Herz & Körper umbauen (HRV, Puls, SpO2, Gewicht, VO2max)
- [x] 7. Tagesform umbauen (Body Battery, Stress, Readiness, Atmung)
- [x] 8. Prüfen (390x844, alle vier Bereiche), Deploy, Commit f1860df3. Desktop 1280 noch offen 390x844 + 1280x577, Deploy, Commit

Risiken: `zeitraumWert()` verliert seinen Zweck (prüfen statt löschen);
Achsenlabels dürfen auf 390 px nicht überlappen (max. 4).
