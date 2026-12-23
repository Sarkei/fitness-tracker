# Änderungen Fitness Tracker (VRTX)

Alle nennenswerten Änderungen an diesem Projekt. Format nach
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach
[SemVer](https://semver.org/lang/de/).

## [5.4.0] — 23.12.2026

### Geändert
- **VRTX-Design auf die native Schicht umgesetzt (Android):** Statusleiste, Navigationsleiste und Splash-Hintergrund stehen auf #F3F4F6 (dunkel #0D1210) statt Solar-Beige; die Hintergrundfläche des Adaptive Icons ist die flache Akzentfläche #1E7A4D statt des Solar-Gradienten. Alle Launcher-, Adaptive-, Monochrome-, Benachrichtigungs- und Splash-Grafiken sowie das Store-Icon neu aus scripts/icons-bauen.py generiert (Marke im Skript auf VRTX umgestellt, Web-Push-Badge vollflächig). Widget-Farben komplett auf die VRTX-Paletten umgestellt, hell und dunkel (je 23 Ressourcen): Flächen, Tinte, Linien, Akzent (#1E7A4D hell, #57B887 dunkel), Lagune, Knöpfe und Konfigurationshintergrund. Eingebettetes Web-Manifest der APK auf #F3F4F6 und Icon-Version 5 korrigiert, Shortcut-Hintergrund angeglichen.
- **Windows-EXE:** Fenster-Hintergrund auf #0D1210 (Boot-Farbe des Dunkel-Themas), EXE-Symbol im VRTX-Icon neu generiert.
- **Web-Reste beseitigt:** farben.css (Legacy-:root-Fallback aus dem App-Baukasten) auf VRTX-Werte ausgerichtet, damit kein Fallbackpfad mehr Moosgrün zeigt; tote schlafFarben-Funktion mit Alt-Farben aus wellness.ts entfernt; Passwort-Reset-Mail nutzt die Markenfarbe #1E7A4D; Service-Worker-Shell-Cache auf v5 gebumpt, damit die neuen Icons auch bei installierten Nutzern ankommen.

## [5.3.0] — 23.12.2026

### Geändert
- **Icon-Set auf VRTX umgestellt:** App-Icon, Favicon, Maskable-, Apple-Touch- und Badge-Grafiken zeigen jetzt die weiße Hantel auf der flachen Akzentfläche #1E7A4D (vorher Solar-Gradient in Orange); alle PNG-Größen von 16 bis 512 Pixel frisch gerastert und visionell geprüft. Das PWA-Manifest trägt VRTX-Farben (#F3F4F6 statt Solar-Beige), Icon-Referenzen in Manifest und index.html auf ?v=5 gebumpt.
- **README auf Ist-Stand gebracht:** Screenshots durch aktuelle Aufnahmen des VRTX-Designs ersetzt (Heute mobil hell, Ernährung mobil hell, Training desktop hell, Heute desktop dunkel); Beschreibungen zu Cookie-Sitzung, Admin-TOTP, VRTX-Design und Release-Paketen korrigiert.

## [5.2.4] — 23.12.2026

### Behoben
- **Kaskaden-Fehler im Dunkelmodus, vierte Stufe (P1):** Die Prüfung der berechneten Stile zeigte für die body-Fläche im Dunkelmodus weiterhin #0c0a10 statt #0D1210. Quelle ist der Inline-Boot-Style in index.html: `html.dark body { background: #0c0a10; … }` trägt als einziger Regel-Satz Solar-Literale und gewinnt mit Spezifität (0,1,2) gegen die body-Regel der Styleschichten. Session A hatte die theme-color-Metas auf Maskenwerte umgestellt, diesen Block aber übersehen. Boot-Flächen und -Tinten stehen jetzt auf den Maskenwerten (#F3F4F6/#171A20 hell, #0D1210/#ECF1EE dunkel, kühle Boot-Flächen-Tints); damit springt auch das Ladebild vor dem CSS-Mount nicht mehr in die Solar-Palette.

## [5.2.3] — 23.12.2026

### Behoben
- **Kaskaden-Fehler im Hellmodus, dritte Stufe (P1):** Die Prüfung der berechneten Stile im gerenderten Audit-Build deckte nach 5.2.2 zwei weitere Solar-Reste auf: Die body-Fläche kommt direkt aus `var(--a-bg)` (#fbf7f2), und der volle Knopf füllt über `var(--a-verlauf-held)` mit einem orange Verlauf. Beides läuft innerhalb des --a-…-Namespace von solar.css, den die Tokenschicht bisher nicht überbrückte. vrtx-tokens.css definiert jetzt eine vollständige --a-Brücke in beiden Themen: Flächen, Tinten, Linien, Glut/Sonne/Iris/Lagune/Beere/Rot samt Weich-Varianten, Schlafphasen, Glas, Schatten, Wolken, Radien und Verlauf-Held.
- `--a-verlauf-held` füllt Aktionsknöpfe jetzt flach mit der Masken-Akzentfläche (#1E7A4D, weißer Text, AA 5,32:1) statt des Solar-Verlaufs; der zuvor nirgends definierte, aber konsumierte Token `--a-on-accent` wird explizit auf Weiß gesetzt. Der Dunkelblock spiegelt zusätzlich die html-präfixierten Selektoren.
- design-cascade-selftest überwacht jetzt auch `--a-glut` und `--a-verlauf-held`; die Audit-Prüfung der berechneten Stile prüft zusätzlich die body-Fläche.

## [5.2.2] — 23.12.2026

### Behoben
- **Kaskaden-Fehler im Hellmodus, zweite Stufe (P1):** Der erste Fix (5.2.1) spiegelte nur `[data-theme='light']:not(.dark)` mit Spezifität (0,2,0). solar.css gewinnt im Hellmodus aber über `html[data-theme='light']:not(.dark)` mit (0,2,1), wie die berechnete Stilprüfung im gerenderten Audit-Build zeigte (weiterhin #fbf7f2/#d93f12 statt der Masken-01-Werte). vrtx-tokens.css spiegelt jetzt die vollständige Selektorliste des Solar-Hell-Blocks. Der Dunkelmodus war zu jedem Zeitpunkt korrekt.
- **design-cascade-selftest korrigiert:** Der Zustand galt fälschlich für html und body gemeinsam, sodass `[data-theme=…]` auch auf body passte und die html-Prüfung umgangen wurde — der Test war vakuum grün. Der Zustand ist jetzt je Element modelliert (html trägt data-theme und die .dark-Klasse, body keines von beidem); der Test reproduziert den Browserbefund exakt.

## [5.2.1] — 23.12.2026

### Behoben
- **Kaskaden-Fehler im Hellmodus (P1, gefunden in der Stufe-B-Verifikation):** solar.css überschrieb die VRTX-Design-Tokens im Hellmodus. Dessen Hell-Block definiert die Brücken-Variablen unter `[data-theme='light']:not(.dark)` (Spezifität 0,2,0); der Hell-Block von vrtx-tokens.css lag mit `:root` und `[data-theme='light']` nur bei 0,1,0. Importreihenfolge schützt nicht vor höherer Spezifität: Seit 5.1.0 zeigte die App im Hellmodus die Solar-Palette (warmer Papiergrund, oranger Akzent) statt der Masken-01-Werte. Fix: vrtx-tokens.css spiegelt jetzt auch `[data-theme='light']:not(.dark)`. Der Dunkelmodus war nicht betroffen.

### Hinzugefügt
- Selbsttest `scripts/design-cascade-selftest.ts` (in der Suite verkettet): simuliert die CSS-Kaskade über alle Stil-Dateien in Importreihenfolge und verlangt, dass vrtx-tokens.css hell und dunkel für die Kernvariablen (--bg, --surface, --ink, --muted, --accent, --accent-soft) gewinnt. Der Test hätte den Fehler vor dem 5.1.0-Deploy aufgedeckt.

## [5.2.0] — 23.12.2026

### Geändert
- **Startseite „Heute“ als Kommandozentrale (Session B des VRTX-Redesigns, Masken 02/03).** Vier priorisierte Karten statt Bento-Raster: Tagesform mit Ring (Score, Urteil, HRV gegen den 14-Tage-Schnitt, Schlafqualität, Empfehlung), nächste Einheit mit primärem Vollknopf (Jetzt starten), drei Tageswerte (Schlaf, Energie, Wasser) mit Balken und die Woche als sieben Chips (heute in Akzent, erledigt mit Check). Kopfzeile mit Begrüßung, Wochentag, Datum und ISO-Woche sowie zwei 36-px-Ikonknöpfen (Coach, Profil-Initial). Ohne Daten genau eine Karte mit einer Hauptaktion (Erste Einheit starten) und einer Nebenaktion (Uhr verbinden).
- **Update-Hinweis als dezente Pille im Seitenfluss** statt Overlay-Banner über den Inhalten (P1-Befund des UX-Audits). Die Logik liegt jetzt abonnierbar in src/lib/updateHinweis.ts.
- Ring des Baukastens ohne Solar-Gradient: der Standardstrich folgt jetzt var(--accent).

### Entfernt
- Layout-Editor der Startseite („Ansicht bearbeiten“) samt src/lib/heuteLayout.ts und heute-layout-Selbsttest: die Startseite ist fix priorisiert; das Profilfeld dashboardLayout bleibt aus Kompatibilität liegen. Die Mahlzeit- und Barcode-Schnellerfassung wandert mit Session D in die Ernährung.
## [5.1.0] — 23.12.2026

### Hinzugefügt
- **Design-Token-Schicht „VRTX Cockpit elegant” (vrtx-tokens.css).** Die Werte des abgenommenen Design-Sets v9 (Maske 01 · Tokens) liegen jetzt als kanonische Token-Schicht über der bestehenden Gestaltung: kühles Grau #F3F4F6 als Hintergrund, weiße Karten, Border #E3E5E9, tiefes Grün #1E7A4D als einziger Akzent (Füllung mit weißer Schrift), Radien 8/12/14, kühle Schatten, neue Tokens für Info (#1D6FE0), Warnung (#B45309), Akzent-Tiefe (#0F5C38) und Schlafphasen (leicht #C4E6D2, REM #5CA87E) sowie die v9-Schriftskala als eigene Namen. Hell exakt 1:1 aus der Maske; Dunkel aus derselben Logik hergeleitet (das Design-Set enthält keine dunklen Masken — als offener Punkt für eine spätere Design-Runde vermerkt).
- **Selbsttest für die Design-Tokens** (scripts/design-tokens-selftest.ts): prüft alle Maskenwerte, die Importreihenfolge in main.tsx und rechnet die WCAG-AA-Kontraste nach (gleiche Formel wie der Design-Generator). In die Selbsttest-Kette (npm test) aufgenommen.

### Geändert
- Die ganze App trägt die neue Palette automatisch: Alle Komponenten lesen dieselben Variablennamen, die Schicht wird zuletzt importiert und gewinnt die Kaskade — auch gegen design/farben.css, dessen Dunkel-Block bisher teilweise über puls.css lag und damit erstmals konsolidiert ist.
- Knöpfe jetzt rechteckig mit Radius 12 statt Pille, der primäre Knopf 52 px hoch; Karten mit 20/24 px Innenabstand; Labels ohne Laufweite; Statusleiste der installierten App und theme-color-Metas auf die neuen Werte (#F3F4F6/#0D1210) angeglichen.

### Entfernt
- Tote Datei src/styles/tokens-2026.css (seit der Puls-Schicht nicht mehr importiert); veraltete Kommentare auf vrtx-tokens.css umgebogen.

## [5.0.0] — 22.12.2026

### Hinzugefügt
- **Öffentliche Landingpage.** Ausgeloggte Besucher sehen eine Produktseite mit Funktionen, Datenschutz-Versprechen und Installationswegen (Marke VRTX); Anmeldung über /login, Deep-Links landen direkt im Login.
- **Live-Rekord-Erkennung im Satz-Player.** Jeder abgeschlossene Satz wird gegen die Historie geprüft (geschätztes 1RM nach Epley, in zweiter Linie schwerster Satz); neue Rekorde werden mit Konfetti und Banner gefeiert. Warm-up-, Cardio- und abgebrochene Sätze zählen nie.
- **Progressive-Overload-Assistent im Player.** Vorschlag aus den letzten Werten plus Deload-Erkennung, mit Übernehmen-Knopf.
- **e1RM-Verlauf je Übung.** In der Statistik sind PR-Zeilen antippbar und zeigen die Kurve des besten geschätzten 1RM je Session.
- **Erfolgsregister und Wochenaufgabe.** 15 Meilensteine (Einheiten, Serien, Volumen, Übungs-Vielfalt) und eine rotierende Wochenaufgabe (Einheiten, Volumen-Steigerung, aktive Tage), rein aus der Historie berechnet.
- **Vorlagen-Suche** im Trainingsplan über Titel, Beschreibung und Übungen.
- **Satz-Player-Politur:** Haptik-Dreifachimpuls am Pausenende mit automatischem Weiter, Auto-Fokus auf das Gewichtsfeld des nächsten Satzes, Wischen zwischen Übungen.
- **Bewegungsreduktion:** prefers-reduced-motion schaltet jetzt auch JS-Animationen ab (MotionConfig).
- **Self-Hosting-Guide** (SELFHOSTING.md) und zwei neue Selbsttests (PR-Erkennung, Erfolge) in Suite und CI.

### Sicherheit
- **Sitzungstoken im httpOnly-Cookie.** Das JWT lag im localStorage (fuer JavaScript und damit XSS lesbar); es liegt jetzt als httpOnly-SameSite-Lax-Cookie (7 Tage). Bearer-Header bleibt als Rueckfallebene (Migration alter Sitzungen, Nicht-Browser-Clients), eine Swap-Route tauscht alte Tokens beim Start gegen den Cookie. Schreibende Cookie-Anfragen muessen vom eigenen Host stammen (CSRF-Ursprungspruefung); Logout loescht den Cookie serverseitig.
- **Admin-Sitzung mit Zeitlimit und optionaler Zwei-Faktor-Anmeldung.** Dauerhafte Basic-Zugangsdaten in sessionStorage entfallen; die Sitzung ist ein 2-Stunden-Cookie, Basic bleibt Uebergangsebene. Wird ADMIN_TOTP_SECRET (Base32) gesetzt, verlangt der Admin-Login zusaetzlich einen Authenticator-Code (RFC 6238, ohne Zusatzpaket).
- **Rate-Limits auf exponierten Routen.** KI-Routen 20 je 5 Minuten, Garmin-Login 5 je 15 Minuten (Scraping-Schutz), Garmin-Sync 10 je 5 Minuten, Health- und Mealplanner-Webhook 60 je 5 Minuten, Admin-Login 10 je 15 Minuten, Demo-Login 10 je Stunde, Datenexport 5 je Stunde. trust proxy stellt die echte Client-IP hinter dem Proxy bereit.
- **84 async-Handler abgesichert.** Express 4 reicht abgelehnte Promises nicht weiter; betroffene Anfragen blieben endlos haengen. Ein AST-Codemod rahmt alle ungeschuetzten Handler mit einem asyncRoute-Fehlerbild (Log + 500).

### DSGVO
- **Impressum und Datenschutzerklaerung** als oeffentliche Seiten (/impressum, /datenschutz), verlinkt von Anmelde- und Profilseite. Anschrift im Impressum noch als Platzhalter markiert.
- **Einwilligung fuer Gesundheitsdaten (Art. 9).** Die Registrierung verlangt ausdrueckliche Einwilligung in die Verarbeitung von Gesundheits- und Fitnessdaten; Zeitpunkt und Version werden protokolliert.
- **Vollstaendiger Datenexport (Art. 20).** GET /api/auth/export liefert alle Tabellen mit user_id-Spalte als JSON-Download (automatisch ermittelt, Schema-aenderungen wandern mit); Passwort-Hashes und verschluesselte Garmin-Zugangsdaten werden redigiert. In der App als dritter Export-Knopf neben JSON/CSV-Teilexport.

### Behoben
- **Server-Bundle-Build scheiterte unbemerkt.** Vier Seiteneffekt-Importe mit falscher Relativtiefe nach der envBootstrap-Umstrukturierung; tsc uebersieht Seiteneffekt-Importe auf nicht existierende Module (blind nachgewiesen), deshalb laeuft build:server jetzt in der lokalen Suite und in der CI.
- **Vier Create-Routen ohne Fehlerbehandlung** (POST /api/posts, /api/workouts, /api/workout-templates, /api/meal-templates) liessen Anfragen bei ungueltigem Body endlos haengen.

### Technik
- **Lebendiger Route-Smoke-Test.** scripts/route-smoke-selftest.ts startet den echten Server gegen eine frische Test-Postgres und treibt alle Routen der Goldliste in drei Phasen (ohne Token, mit Session-Cookie, Admin/Basic); npm-Skript test:route-smoke und eigener CI-Job mit Postgres-Service. Verifiziert Cookie-Ausstellung, Bearer-Rueckfallebene, CSRF-Abweisung und Cookie-Loeschung beim Logout.

- **Riesendateien geteilt.** mealAiShared.ts (2.510 Zeilen, 124 Deklarationen) liegt als neun Domaenendateien unter src/lib/mealAi/ (Types, Text, Json, Ranking, Off, Ingredients, Decompose, Queries, Proposals); die Importeure nutzen weiterhin den Barrel. CoachOnboarding.tsx, AdminPage.tsx und ProfilePage.tsx um Typen-, Logik-, UI- und Panel-Module entlastet. Partition je Datei per AST-Abhaengigkeitsanalyse, azyklisch verifiziert; Suite, Frontend- und Server-Build gruen.
### Technik
- **API-Server in Module geteilt.** Die ehemals 11.372 Zeilen umfassende server.ts ist auf 443 Zeilen Bootstrap geschrumpft: 17 Routenmodule unter src/lib/server/routes/, gemeinsame Helfer in serverIntervals.ts, serverGarminSettings.ts und serverGarmin.ts, Hintergrund-Timer in serverTimers.ts. Keine Verhaltensänderung: Route-Gardist (175 Routen), Selbsttest-Suite, Frontend- und Server-Build bleiben grün.

## [4.9.0] — 21.12.2026

Erster Bauabschnitt des Redesign-Programms (Phase 0: Fundament). Kein neues Bedienelement, aber vier echte Fehlerkorrekturen und eine technische Basis, auf der die folgenden Phasen sicher aufbauen.

### Behoben
- **Der Coach erkennt Körpergewichts-Übungen im Warm-up-Zuschlag.** Übungen mit dem Etikett „Körpergewicht" wurden als gerätepflichtig behandelt.
- **„Huhn" findet jetzt Hähnchen.** Das Synonym bildete versehentlich auf sich selbst ab.
- **Kettengerichte greifen nicht mehr daneben.** Generische Begriffe ohne Kettenkontext („Cola", eigene Zubereitung eines Roesti) lieferten teilweise McDonald's-Nährwerte; das Kettenprodukt-Tor ist jetzt an Markenmuster oder Kette gebunden.
- **Serien zählen mit dem Referenztag.** Die Heute-Ansicht nutzte für den Streak immer das Kalenderheute, nicht den dargestellten Tag.

### Technik
- **TypeScript strict aktiviert.** 20 Fehler behoben, null offene Meldungen. Regressionsschutz über die CI.
- **i18n-Nachrichten geteilt.** Die 1.977 Textschlüssel lagen in einer 181-KB-Datei; sie liegen jetzt in 21 Domänendateien unter src/lib/i18nMessages/, Key-Anzahl verifiziert unverändert.
- **server.ts verkleinert.** Konfiguration, DB-Pool, Mapper und Auth-Middleware sind in src/lib/server/serverFoundation.ts (1.263 Zeilen); server.ts selbst geht von 11.372 auf 10.329 Zeilen zurück. Verhalten unverändert, Suite grün.
- **Route-Gardist.** Neuer Selbsttest vergleicht alle 175 API-Routen gegen eine Goldliste und läuft in der Suite und damit in der CI; kein Refactoring kann still eine Route verlieren.
- **Aufräumen.** Toter __dirname-Code aus server.ts entfernt, Git-Remote ohne eingebettetes Token.

### Sicherheit
- **Kein dangerouslySetInnerHTML mehr.** Der Karten-Urheberhinweis (Esri/OpenStreetMap) ist jetzt ein echter JSX-Link statt injiziertem HTML.

## [4.8.0] — 21.12.2026

### Pflege
- **Paketname korrigiert.** Das Projekt hieß im Manifest noch react-example aus der Vorlage; jetzt fitness-tracker.
- **STAND.md auf den aktuellen Stand gebracht.** Die Datei beschrieb noch Version 2.1.0 vom 10.12.; die Einträge für 4.0.0 bis 4.7.0 (Solar-Farbkonzept, Widgets, Kaltstart-Optimierung, Rechner-Raster) sind ergänzt.

## [4.7.0] — 13.12.2026

### Geändert
- **Die Rechner-Ansicht ist neu aufgebaut.** Bis 4.6.0 stand die Schiene fest am
  Fensterrand und der Inhalt zentrierte sich am Fenster — bei 1440 px lagen 162 px
  Leerraum dazwischen, rechts blieb eine leere Fläche, und der Inhalt wuchs über
  848 px nicht hinaus. Jetzt ist die Bühne ein Raster aus Schiene und Inhalt: die
  Schiene klebt am Rand, der Inhalt beginnt direkt daneben und reicht bis 1360 px.
- **„Heute" hat ein eigenes Raster.** Zwölf Spalten mit eigenen Breiten je Zeile
  (Timer 7, Tagesform 5, Training 5, Ernährung 7, die drei kleinen Kacheln je 4),
  Karten einer Zeile gleich hoch. Vorher war jede Zeile halb so breit wie das
  Raster, deshalb blieb unten rechts eine leere Ecke.
- **Die Fasten-Karte richtet sich nach ihrer Breite, nicht nach dem Fenster.**
  Die frühere Fenster-Abfrage ab 768 px quetschte in einem 460-px-Feld den Ring auf
  40 px: Uhr und Plan lagen übereinander („FASTE 20:00" mitten im Zifferblatt).
  Jetzt entscheidet eine Container-Abfrage am Rasterfeld.
- **Training zweispaltig:** Woche und Tageskarte links, Kennzahlen und Verlauf
  rechts. Leere Zustände stehen am Rechner als flaches Band (Symbol, Text, Knöpfe
  rechts) statt als 250 px hohe Fläche; dasselbe für die älteren Seiten.
- **Ernährung:** Makros nebeneinander, Mahlzeiten zweispaltig.
- **Knöpfe, Segmente und Eingabefelder** wachsen am Rechner nicht mehr über die
  ganze Spalte mit; der Coach-Dialog bleibt bei 880 px lesbar.

### Unverändert
- Am Handy greift keine dieser Regeln: Raster, Leisten und Karten folgen dort
  weiter der bisherigen Gestaltung.

## [4.6.0] — 12.12.2026

### Geändert
- **Kaltstart auf dem Handy deutlich kürzer.** Startpaket von 675 auf ~500 KB gepackt
  (gemessen bei 4× CPU und 4G): Der Barcode-Decoder (ZXing, 411 KB) und die
  Diagramm-Kette von recharts (390 KB, inkl. redux/d3) lagen im Startpaket, obwohl
  sie nur der Scanner bzw. die Statistik-Seite brauchen. Beide hängen jetzt an
  `React.lazy`, ebenso der Onboarding-Assistent (~140 KB Quellcode), den nur neue
  Konten sehen.
- **Gerüst steht sofort.** `index.html` bringt Kopfzeile und Platzhalterflächen für
  Held und zwei Zeilen mit; der Ladezustand beim Token-Refresh zeigt dieselbe Form
  statt eines Spinners. Vorher war bis zum ersten React-Render eine leere Fläche da.
- **Vorladen der Seiten begrenzt.** Im Hintergrund kommen nur noch Training, Essen,
  Fortschritt und Verlauf — Statistik und Gesundheit erst beim Öffnen. Sie hatten
  den Startdaten die Bandbreite genommen.

## [4.5.1] — 11.12.2026

### Behoben
- **Leerer Punkt neben „FASTEN".** Der Serien-Chip stand auch ohne Serie im Layout und blieb als
  leerer Kreis stehen (im Emulator gesehen). Er wird jetzt ausgeblendet, solange es keine Serie und
  keinen Plan gibt.

## [4.5.0] — 11.12.2026

### Geändert
- **Alle Widgets im Stil der Eishockey-Widgets.** Tim hat den Stil dort als Vorbild benannt:
  Hintergrund im Farbton der App, links nur ein schmaler vertikaler Strich, minimalistisch und
  ruhig. Umgesetzt für Heute, Essen, Wasser, Erholung und Fasten, dazu für die Vorschauen im
  Widget-Katalog.
- Umlaufender Farbrahmen (6 dp Glut bzw. Lagune um die ganze Karte) entfernt. Die Karte ist jetzt
  eine Fläche mit 1-dp-Haarlinie, die Farbe steckt allein im 4-dp-Streifen links
  (`widget_rail.xml`, 2 dp Radius).
- **Eine Akzentfarbe für alle Widgets.** Vorher wechselten Fasten-Karte und Balken zwischen Glut und
  Lagune und Wasser/Erholung waren durchgehend lagunefarben. Jetzt ist Glut überall die
  Handlungsfarbe; Etiketten tragen Akzenttext.
- **Fasten im Essensfenster ohne Farbwechsel:** die Karte bleibt gleich, einzig eine kleine Plakette
  „ERLAUBT" in Lagune (`widget_patch.xml`) zeigt an, dass jetzt gegessen werden darf — Tim wollte
  den Hinweis minimalistischer als den bisherigen blauen Zustand.
- **Dunkle Fläche ohne Violettstich.** Das Widget lag auf einem lila Graphit (#231E2C) über
  #16131C. Neu: neutrales warmes Graphit (#221D19 über #1A1614), damit die Karte nach App aussieht
  und nicht nach einer zweiten Farbwelt.
- Nicht mehr benötigt und entfernt: `widget_flaeche_glut`, `widget_flaeche_lagune`,
  `widget_rail_glut`, `widget_rail_lagune`, `widget_balken_lagune`, `widget_chip_lagune`.

## [4.4.8] — 11.12.2026

### Behoben
- **Das Widget nennt jetzt Garmins Verbrauch, nicht das Profilziel.** In der App rechnete „Heute"
  schon immer mit Garmins Tagesverbrauch (`garminGesamt ?? zielKcal`), die Widgets nahmen dagegen
  immer `goals.dailyCalories`. Deshalb stand in der Kachel eine ausgerechnete Zahl, während die App
  die gemessene zeigte. `/api/widget/status` liefert jetzt zusätzlich `kcalBudget` und
  `budgetQuelle` (`garmin` oder `ziel`); die Kacheln rechnen Zahl und Balken damit. Fehlt Garmins
  Wert für den Tag, steht das Profilziel mit dem Zusatz „Ziel" da — eine ausgerechnete Zahl ist so
  nicht mehr als Messung zu lesen.
- Gemeinsame Regel in `src/lib/widgetBudget.ts` mit eigenem Selbsttest, damit App und Widget nicht
  wieder auseinanderlaufen.

## [4.4.7] — 10.12.2026

### Geändert
- **Widgets auf den Homescreen abgestimmt.** Karte eine Stufe über dem Grund statt fast schwarz,
  Farbkante als Teil der Karte (folgt dem Radius), zwei Textzeilen als Block mittig, Zahl bei 28 sp,
  Etiketten bei 10 sp, Balken unten bündig. Leere Zustände zeigen „–" mit Hinweis statt eines Satzes
  in der großen Zeile.
- Vorschau-Layouts für den Widget-Katalog werden aus den echten Layouts erzeugt
  (`scripts/widget-vorschau-layouts.py`), die Katalogbilder von `scripts/widget-vorschau.py`.

## [4.4.6] — 10.12.2026

### Neu
- **Die App aktualisiert sich selbst.** Bisher war jede neue Fassung ein Handarbeits-Schritt: der
  Streifen „Neue Version verfügbar" lädt nur das Web-Bundle neu, Widgets, Benachrichtigungen und
  das Erfassungs-Fenster hängen aber in der APK und blieben auf dem Stand der Installation. Jetzt
  sieht die App beim Start (höchstens einmal pro Stunde) in den GitHub-Releases nach und meldet
  sich mit einer Benachrichtigung, wenn eine neue Fassung bereitliegt. Ein Tipp lädt die APK und
  übergibt sie dem System-Installer. Ein Bestätigungstipp bleibt — Android erlaubt keiner App, sich
  selbst zu ersetzen. Gleiche Signatur, deshalb installiert Android drüber und alle Daten bleiben.
- **Profil → App zeigt beide Fassungen:** „Installiert 4.2.0" (APK) neben „Unterwegs 4.4.6" (Web)
  mit Etikett „Update da" oder „aktuell". Die APK gibt ihre Fassung beim Start als `?apk=` an die
  Seite weiter — damit ist ohne Suchen in den Android-Einstellungen klar, was auf dem Handy läuft.
- **Ein Knopf für den ganzen Weg:** „Auf 4.4.6 aktualisieren" öffnet über `fitness://update` ein
  natives Fenster, das die neueste APK holt, den Fortschritt zeigt und den Installer startet. Fehlt
  noch „Unbekannte Apps installieren", führt derselbe Knopf in die Einstellung dafür.

## [4.4.5] — 10.12.2026

### Geändert
- **Widgets neu gezeichnet.** Die Karten haben jetzt denselben Aufbau wie die Karten in der App:
  Farbkante links über die volle Höhe (Glut oder Lagune, mit weichem 1-dp-Saum), warme Fläche mit
  kaum sichtbarem Verlauf statt reinem Weiß, drei saubere Textstufen (Etikett in Kapitälchen,
  große Zahl mit Einheit und Ziel, Nebenwert) und ein Balken am unteren Rand, dessen Füllung im
  Verlauf steht. Die Zahl führt, alles andere ordnet sich unter.
- **Heute** zeigt Kalorien mit Ziel („von 2.400"), oben die drei Makros (bisher nur Protein) und
  rechts die Schritte.
- **Essen** rückt die drei Erfassungswege in runde Knöpfe: Barcode gefüllt als Hauptweg, Foto und
  Beschreibung leise daneben. Die Makros sitzen über der Zahl statt über den Knöpfen.
- **Fasten** trägt die Serie („Tag 4") als eigenes Etikett neben der Phase, die Restzeit steht
  größer, der Umschalter ist eine gefüllte Pille. Farbkante und Balken wechseln weiter mit der
  Phase.
- **Wasser** zeigt den Tagesstand groß mit Ziel und Prozent, die beiden Nachträge als Pillen.
- **Erholung** setzt die Trainingsbereitschaft als Etikett oben rechts, der Schlafscore steht
  neben der Schlafdauer.
- **Vorschau im Launcher** zeigt jetzt Beispielwerte statt leerer Felder: eigene
  `*_vorschau.xml` mit denselben Bausteinen, auf 0,62 verkleinert, damit der Katalog die Karte
  ungeschnitten und mit Daten zeigt (Android 12+ nutzt `previewLayout`).
- Der Zustand „nicht gekoppelt" nutzt dieselbe Zeile wie echte Werte („Nicht gekoppelt", daneben
  „Tippen zum Verbinden") statt einer abgeschnittenen Kleinschrift.

## [4.4.4] — 10.12.2026

### Behoben
- **Barcode-Erfassung schrieb leere Einträge — und riss den Server mit.** Die Maske las
  `name`, `kcal`, `protein` direkt aus der Antwort von `/api/foods/barcode/:code`. Die liefert
  aber `{ food, source }`, also war jedes Feld `undefined`; gespeichert wurde ein Eintrag ohne
  Namen und ohne Kalorien. Die Datenbank lehnte ihn ab (NOT NULL auf `meal`), die Ablehnung fing
  niemand auf, und der Node-Prozess beendete sich — die App war für alle weg. Zusätzlich prüft
  der Endpunkt jetzt selbst: Name, Vorzeichen, Höchstwerte, Datum; Fehler werden mit 400 und
  Klartext beantwortet. Ein `unhandledRejection`-Zähler protokolliert, statt zu sterben.
- **Barcode-Scanner brauchte die Play-Dienste.** Ohne `BarcodeDetector` (Chromium ohne
  Play-Dienste, TWA im Emulator, Firefox) war der Weg tot. Jetzt dekodiert ZXing in JavaScript
  dieselben Kamera-Bilder; `BarcodeDetector` wird weiter genutzt, wenn vorhanden. Zusätzlich:
  Barcode eintippen und Barcode vom Foto lesen — beides ohne Kamera-Stream.
- **Unbekannte Produkte waren eine Sackgasse.** Jetzt lässt sich die Nährwerttabelle
  fotografieren (`/api/nutrition/scan-nutrition-label`); daraus wird ein eigenes Lebensmittel
  mit Barcode, das sofort erfasst werden kann. Plausibilitätsprüfung verhindert, dass ein
  falsch gelesenes Etikett (0 kcal, 4000 kcal/100 g) als Katalogeintrag landet.
- **Unsinnige Mengen und Nährwerte wurden gespeichert.** Ein leeres Grammfeld wurde zu 0 g, ein
  Tippfehler zu 40 000 g, negative Kalorien und 12 000-kcal-Zeilen gingen ungeprüft durch.
  Gemeinsame Prüfung (`src/lib/nutrition/quality.ts`) begrenzt Mengen auf 1–3000 g, lehnt
  fehlende/negative/absurde Werte ab und meldet Makro-Abweichungen als Hinweis statt als Fehler.
  Gilt im Formular, beim Finalisieren, beim Mengen-Nachtrag und am Server.
- **0-kcal-Produkte aus Open Food Facts.** Produkte mit gepflegtem Namen, aber ohne Etikett
  ergaben 0-kcal-Einträge. Die API liefert jetzt `issues`/`usable`; die Maske sperrt das
  Speichern und bietet das Etikett an.
- **Lebensmittel-Suche antwortete mit 404.** `GET /api/foods/:foodId` wurde vor
  `/api/foods/catalog-search` registriert und schluckte den Pfad als Lebensmittel-ID
  („food-not-found"). In der Erfassung stand deshalb „Suche fehlgeschlagen. Eigenes eintragen geht
  trotzdem". Die Detail-Route reicht reservierte Namen jetzt weiter (`search`,
  `catalog-search`, `barcode`, `app-custom`).
- **Treffer ohne Nährwerte wurden angeboten.** Open-Food-Facts-Produkte mit Namen, aber ohne
  gepflegtes Etikett, erschienen als „0 kcal / 100 g" in der Suche. Suche und Katalog filtern
  jetzt auf brauchbare Nährwerte; eigene und generische Lebensmittel bleiben.
- **Cache-Schlüssel „[object Object]".** Beim Speichern einer geschätzten Mahlzeit ging
  `{ text: '' }` statt des Textes mit, der Server legte das Ergebnis unter diesem Schlüssel ab.

## [4.4.3] — 10.12.2026

### Behoben
- **Gestrichelte Schnittlinie lief quer durch die Karte.** In der Wochenansicht (Schlaf, Bewegung,
  Fortschritt, Essen) wird die Ø-Linie der Kapsel-Reihe absolut positioniert, aber `.p-kapseln` war
  nicht `position: relative`. Sie bezog sich damit auf die umgebende Karte und zog waagerecht durch
  Überschrift und Stundenwert. Jetzt sitzt sie in der Kapsel-Reihe, knapp über den Tageskürzeln und
  genau auf Höhe des Durchschnittsbalkens — hell und dunkel geprüft.

## [4.4.2] — 10.12.2026

### Behoben
- **Widgets luden auf dem Homescreen gar nicht.** Die Farbkante links war ein `android.view.View`,
  und `View` steht nicht auf der Liste der in RemoteViews erlaubten Klassen. Der Launcher warf beim
  Aufblasen `InflateException: Class not allowed to be inflated android.view.View` — im
  Widget-Picker stand „Widget kann nicht geladen werden", auf dem Homescreen blieb das Widget leer.
  Betraf alle fünf Widgets (Fasten, Heute, Wasser, Essen, Erholung). Die Kante ist jetzt ein
  `ImageView`, das dieselbe Fläche zeichnet.
- **Widget-Größe im Picker war 3 × 1 statt 4 × 1.** `minWidth` von 250 auf 300 dp und
  `maxResizeWidth` auf 460 dp gehoben; der Launcher leitet die Spaltenzahl daraus ab.
- **Schnell-Erfassung lag über der App statt über dem Homescreen.** Die Aktivität hing in der
  App-Task und zog das letzte App-Fenster mit nach vorn. `taskAffinity=""` gibt ihr eine eigene
  Task, damit hinter der Karte der Launcher stehen bleibt.

Geprüft auf einem Pixel-10-Pro-Emulator (Android 16, 1280 × 2856, 495 dpi) statt nur im Build:
Widget platziert, Kopplung mit Sechs-Zeichen-Code durchgespielt, Phasenwechsel im Widget ohne
geöffnete App, Erfassungskarte über dem Homescreen.

## [4.4.1] — 10.12.2026

### Geändert
- **Schlafphasen-Balken in drei Glut-Tönen.** Leichtschlaf war grau (`--line-strong`), REM und
  Tiefschlaf trugen denselben Orange-Ton (`--akzent-flaeche` = `--accent`), damit war der Balken
  nicht lesbar. Neu in `solar.css`: `--a-schlaf-tief` (sattes Rot-Orange), `--a-schlaf-rem`
  (Orange), `--a-schlaf-leicht` (helles Amber), je Theme eigene Werte. Die drei Töne liegen
  ΔE00 ≈ 16–23 auseinander (Tief→REM 20, REM→Leicht 16, Tief→Leicht 34) und zusätzlich 13–14
  L*-Stufen, sind also auch auf schmalen Segmenten und für farbschwache Augen unterscheidbar.
  Legende und Tooltips der Phasen nutzen dieselben Variablen.

## [4.4.0] — 10.12.2026

### Neu
- **Ansicht bearbeiten auf „Heute".** Unten auf der Startseite ein Knopf, der ein Fenster mit
  allen Zeilen öffnet: am Griff ziehen oder Pfeile für die Reihenfolge, Schalter zum Ausblenden,
  „Standard" stellt den Ausgangszustand wieder her. Die Anordnung liegt im Profil
  (`profile_extras.dashboardLayout`) und gilt damit auf jedem Gerät; neue Zeilen einer späteren
  Version landen an ihrer Standardstelle, statt unsichtbar zu bleiben (`src/lib/heuteLayout.ts`,
  23 Prüfungen in `scripts/heute-layout-selftest.ts`).
- **Trainingsplan anlegen als Assistent.** Art → Eckdaten → Übungen → Tage, ein Schritt pro
  Frage, unten immer „Weiter". Alle zehn Arten stehen zur Wahl (vorher nur EMOM, HIIT, Zirkel,
  Frei — Gym, Laufen, Rad und Schwimmen fehlten im Dialog). Übungen kommen aus dem Katalog oder
  getippt, Sätze über Zähler (3 × 10 in zwei Tipps) mit „Sätze einzeln" für Aufwärm- und
  Top-Sätze. Die Tage stehen am Ende, dadurch ist ein neues Workout sofort eingeplant, statt
  danach in der Liste gesucht zu werden (`src/simple/TrainingsWizard.tsx`, `planModel.ts`).

### Geändert
- **Profil neu geordnet.** Sprungmarken oben (Konto · Ziele · Körper · Geräte · App · Daten),
  darüber eine Überblickskarte mit Kalorienziel, Zielgewicht und Wochenpensum. Danach in dieser
  Reihenfolge: Konto (Name, Passwort im eigenen Fenster), Ziele (Bearbeitung im Fenster statt
  aufgeklappt in der Karte) mit Intervallfasten, Körper (Gewicht, Check-in, Rückblick), Geräte
  (Garmin, Sync, Mealplanner), App (Erscheinungsbild, Sprache, Benachrichtigungen, Widgets),
  Daten (Export, Datenschutz, Berichte), Gefahrenzone. Einspaltig mit 880 px, damit auf dem
  Rechner nicht zwei ungleiche Spalten konkurrieren.
- Sprache ist jetzt im Profil umschaltbar (Deutsch/Englisch) — die Übersetzungen lagen längst
  im Projekt, der Schalter fehlte.

## [4.3.0] — 10.12.2026

### Geändert
- **Bereichswechsel ohne Wartezeit.** Drei Ursachen, alle behoben: die Routen-Vorladung
  zeigte noch auf die 2026 gelöschten Seiten aus `simple/` und lud damit ins Leere (jetzt die
  echten Module aus `v3/`, zusätzlich beim Überfahren eines Nav-Ziels); der Seitenrahmen wartete
  je Wechsel 260 ms auf die Ausblend-Animation, bevor die neue Seite überhaupt montiert wurde
  (jetzt blendet nur die neue Seite kurz ein); und die Seiten warfen ihre Daten weg — Heute,
  Essen, Training, Fortschritt und Verlauf zeigen jetzt sofort, was im Datenvorrat liegt, und
  frischen im Hintergrund auf. Der Ladeplatzhalter sitzt jetzt im Rahmen, statt die ganze App
  samt Leiste durch einen Spinner zu ersetzen.
- **KI-Tagesbilanz** auf „Essen" läuft erst, wenn die Seite steht und der Browser Luft hat —
  vorher startete der mehsekündige LLM-Aufruf direkt beim Öffnen.
- **Widgets überarbeitet.** Alle fünf (Fasten, Heute, Wasser, Essen, Erholung) haben jetzt
  dieselbe Handschrift wie die App: Farbkante links (Glut oder Lagune), leises Etikett in
  Kapitälchen, große Zahl, Balken mit runden Enden. Im Fasten-Widget wechselt die Kante mit der
  Phase, das Etikett zeigt zusätzlich den Plan („FASTEN · 16:8").
- **Kopplungsfenster lesbar.** Ab Android 15 zeichnet die App bis unter Status- und
  Navigationsleiste; die Activity hält die Ränder jetzt frei, statt Überschrift und unteren Knopf
  halb zu verdecken. Der Code-Hinweis stand im Eingabefeld und wurde abgeschnitten — jetzt steht
  „KOPPLUNGSCODE" als Etikett darüber, im Feld nur noch „6 Ziffern".

### Neu
- **Fasten-Timer beim Start oben**, sobald ein Plan gesetzt ist: die Karte steht über der
  Tagesform, nicht mehr darunter. Ohne Plan bleibt sie unten als Einladung.

## [4.2.0] — 10.12.2026

### Neu
- **Essen-Widget (4x1):** Kalorien und alle drei Makros des Tages, daneben drei Knöpfe für
  Barcode, Foto und Beschreibung. Gespeichert wird über den Server, die App sieht denselben Stand.
- **Erholungs-Widget (4x1):** Schlafdauer, Schlafscore und Trainingsbereitschaft aus den
  Garmin-Tageswerten, Balken für Garmins Readiness. Fehlt die Quelle, sagt das Widget das offen.
- **Schnell-Erfassung als Fenster statt App-Start:** Barcode (Google Code Scanner), Foto
  (Kamera-App, danach KI-Schätzung) und Beschreibung (Textfeld) laufen in einem kleinen
  Fenster über dem Homescreen. Kein WebView, keine Wartezeit beim App-Start.
- **`/api/widget/essen`** (speichern), **`/api/widget/essen/barcode`** (Open Food Facts oder
  eigene Lebensmittel), **`/api/widget/essen/schaetzen`** (Text oder Foto über die bestehende
  KI-Kette). Nichts landet ungesehen im Protokoll: die Schätzung wird erst bestätigt.

### Geändert
- `/api/widget/status` liefert zusätzlich Kohlenhydrate, Fett und einen Erholungsblock
  (Schlaf, Score, Readiness) — Heute-Widget und Wasser bleiben unverändert.

## [4.1.0] — 10.12.2026

### Neu
- **Drei Widgets für den Homescreen, jeweils 4x1** (eine Zelle hoch, vier bis fünf breit,
  Breite frei ziehbar): Fasten mit Restzeit und Phasenknopf, Heute mit Kalorien/Protein/
  Schritten, Wasser mit +250/+500. Sie laufen ohne geöffnete App.
- **Dauerhafte Fasten-Anzeige** in der Benachrichtigungsleiste (Vordergrunddienst): laufende
  Restzeit als Chronometer, Phasenfortschritt, Serie und ein Knopf zum Umschalten. Auf dem
  Sperrbildschirm sichtbar, überlebt Neustart und App-Update.
- **Geräte-Kopplung ohne Passwort:** sechsstelliger Code in Profil → Widgets & Sperrbildschirm,
  im Widget eintippen, fertig. Das Token steckt nur als SHA-256 in der Datenbank und ist in der
  App widerrufbar.
- **`/api/widget`** als eigener Datenweg: `kopplung`, `paar`, `status`, `fasten`, `wasser`,
  `geraete` (`server/widget-route.ts`, Tabellen `widget_geraete`, `widget_kodes`).

### Geändert
- Die App ist nicht mehr nur Trusted Web Activity: unter `twa/app/src/main/java/…/widget` liegt
  eigener Android-Code für Widgets, Dienst, Kopplung. Gleiches Paket, gleiche Signatur, Version
  weiter aus dem Tag.
- Fastenstand wird serverseitig in Berliner Wandzeit gerechnet (Server läuft in UTC), damit
  Widget und App dieselbe Phase zeigen.

## [Unreleased]

## [4.0.3] — 10.12.2026

### Behoben
- **App-Symbol war noch minzgrün.** Launcher, Splash, Benachrichtigung und das
  Windows-Symbol stammten aus der Zeit vor „Solar" — das Web-Favicon ebenfalls. Alle Symbole
  entstehen jetzt aus einer Quelle, `scripts/icons-bauen.py`, und zwar mit dem Glut-Sonne-Verlauf
  und der Hantel in Tinte. Das Skript schreibt zusätzlich die Android-Dichten
  (`mipmap-*`, `drawable-*`), `twa/store_icon.png` und `desktop/icon.png` — vorher lagen dort
  handgemachte Altbestände, die niemand nachzog.

### Geändert
- **Adaptive Icon neu aufgebaut:** Verlauf als Hintergrund (`drawable/icon_background.xml`),
  Hantel als Vordergrund, dazu eine einfarbige Fassung für Themen-Symbole ab Android 13. Vorher
  lag der Verlauf als Bild auf weißem Grund mit 8,5 dp Rand.
- **Systemfarben der Android-App auf Solar:** Statusleiste hell `#fbf7f2` / dunkel `#0c0a10`,
  Navigationsleiste ebenso, Splash-Hintergrund warmes Papier statt Graphit.
- Icon-Adressen im Web auf `?v=4` gehoben, damit kein alter Cache das grüne Symbol zeigt.

## [4.0.2] — 10.12.2026

### Hinzugefügt
- **Intervallfasten ist wieder auf „Heute"** — als `src/v3/FastenKarte.tsx` in der Solar-Sprache.
  Ring für den Phasenfortschritt, große Uhr mit Sekunden, Glut beim Fasten, Lagune im
  Essensfenster, Serie in Tagen, Umschalten per Knopf. Die Karte war beim Auflösen der alten
  Seiten in 2.2.0 (`components/dashboard/FastingCard.tsx`) mit gelöscht worden; Rechenlogik
  (`src/lib/fasting.ts`) und Plan-Einstellungen im Profil waren unverändert vorhanden.

## [4.0.1] — 10.12.2026

### Entfernt
- **Herunterziehen zum Aktualisieren ist ausgebaut.** Die Geste `PullToRefresh` löste im
  mobilen Browser beim Scrollen am Seitenanfang unbeabsichtigt einen Garmin-Abgleich aus.
  Entfernt: `src/components/layout/PullToRefresh.tsx` und der Wrapper in `Shell.tsx`.
  Abgleich startet weiterhin über den Aktualisieren-Knopf der Profil-Karte (`SyncKarte`);
  Fortschrittsanzeige, `syncStatus` und das Ereignis `fitness:aktualisiert` bleiben.

## [4.0.0] — 10.12.2026

### Gestaltungsschicht „Solar" — neues Farbkonzept, alle Oberflächen angeglichen
- **Farbwelt komplett neu.** Kein Minzgrün mehr als Leitfarbe: warmes Graphit als Grund,
  Glut (Orange-Rot) als einziger Handlungsakzent, Sonne (Amber) als Begleiter, Iris und
  Lagune für Daten. Hell ist warmes Papier statt kühlem Grau. `aurora.css` heißt jetzt
  `solar.css` und färbt beide Modi vollständig.
- **Signatur statt Gestrüpp.** Verlaufsziffern in allen Ringen und Held-Kennzahlen,
  „Glutkante" als feiner Farbverlauf-Rahmen der Held-Karten, Verlaufsmarke in der
  Segmentleiste, Verlaufsstücke in den Fortschrittsbalken des Satz-Players.
- **Bestandsschicht angeglichen.** Die älteren Seiten (Satz-Player, Einheit, Trainingsplan,
  Erfassen-Sheet, Statistik, Körper, Coach, Profil, Community, Anmeldung, Onboarding) laufen
  unverändert in ihrer Struktur, bekommen aber über die `p-…`-Klassen dieselben Flächen,
  Radien, Felder, Zeilen und Knöpfe wie die neuen Seiten.
- **Dunkelmodus-Bug behoben.** `design/farben.css` gewann mit höherer Spezifität und lieferte
  im Dunkeln weiterhin grüne Flächen (`#15201a`) — daher wirkten alle Bestandsseiten dunkel
  grünstichig. Die neue Schicht überschreibt die Grundflächen jetzt nachweislich.
- **Kontrast:** `--on-accent` ist in beiden Modi dunkle Schrift auf Glut, damit helle Schrift
  auf dem Amber-Ende des Verlaufs nicht ausbleicht.
- **Satz-Player:** Glas-Kopfzeile, Glut/Sonne im Satzfortschritt, Verlaufs-Hauptknopf,
  Pause-Karte im neuen Radius; zwei Stepper stehen auf schmalen Geräten untereinander
  (vorher überlappten sie sich bei 390 px).
- **Segmentleisten** passen bei 390 px ohne abgeschnittene Beschriftung.

## [2.2.1] — 10.12.2026

### Behoben
- **Körper-Bereich**: „Form" und „Kalorien" leiteten auf die Übersicht um, obwohl die Übersicht
  genau dorthin verlinkt (Verbrauch, Bereitschaft, VO₂max, Fitnessalter). Beide Seiten sind wieder
  erreichbar und behalten ihren Platz außerhalb der Segmentleiste.
- **Segmentleiste**: zeigt „Bewegung" statt „Aktiv". Die Leiste hatte einen Eintrag für die
  Aktivitäten, während Bewegung nur über die Übersicht erreichbar war.

## [2.1.0] — 10.12.2026

### Oberflaeche vollstaendig auf „Puls"
- **Trainingsplan (`/plan`)** neu: Wochenwechsel im Kopf (KW, Zeitraum, Heute-Pille), Wochenkennzahlen
  als Kennzahlen, Tagesliste statt Sieben-Spalten-Raster, Workout-Bibliothek mit Ziehen und
  Antippen, Vorlagen und Art-Auswahl als Sheet, Editor mit Feldern und Saetzen im Kit.
- **Workouts (`/workouts`)** neu: Seitenkopf, Segmentleiste fuer Woche/Verlauf/Vorlagen/Coach,
  Wochenzeilen und Vorlagen als Karten und Zeilen; die drei Dialoge behalten ihre Bedienung.
- **Statistik (`/stats`)** neu: Zeitraum-Pillen, 2x2-Kennzahlen, Diagramme in Karten mit
  Token-Farben, Listen als Zeilen, vier Zustaende.
- **Verlauf (`/verlauf`)** neu: Suche und Filter als Pillen, Monatsabschnitte, Zeilen zu Einheit
  oder Training, Kennzahlenzeile.
- **Community (`/social`)** neu: Feed als Karten, Beitraege/Leute/Chats als Zeilen, alle Overlays
  als Sheet, Desktop zweispaltig.
- **Verwaltung (`/admin`)** neu: eigener schlanker Rahmen, Segmentleiste ueber fuenf Bereiche,
  Nutzer als Karten, KI-Modelle und Schluessel als Karten, destruktive Aktionen abgesetzt.
- **Profil (`/profil`)** neu: eine Scrollseite statt Reiter, Abschnitte als Karten, Darstellung als
  Hell/Dunkel-Pillen (weiter im Profil gespeichert), Dialoge als Sheet, Gefahrenzone unten.
- **Koerper (`/health`)** neu: pro Seite eine Held-Kennzahl, Kapseln fuer Wochenverlaeufe,
  Listen als Zeilen, Quelle und Datenstand an jeder Kachel, fehlende Werte mit Grund statt 0.
- **Einheit (`/einheit/:id`)** neu: Seitenkopf, Kennzahlen mit Held-Wert, Zonen als Balken,
  Runden als Zeilen, Diagramme in Karten.
- **Coach-Chat**: Seitenkopf, Skelett-Ladezustand, Fehlerzeile mit Wiederholen.

### Daten und Betrieb
- `garmin_days` wird jetzt per Migration angelegt. Bisher existierte die Tabelle nur in der
  Produktionsdatenbank; eine frische Installation scheiterte an den ALTER-Zeilen darunter.
- Statistik und Kopf-Suche verweisen fuer Ernaehrung auf `/foods`; `/nutrition` bleibt als alte
  Seite erreichbar, ist aber nicht mehr verlinkt.

## [2.0.0] — 09.12.2026

### Gestaltung (Remake)
- Neue Gestaltungsschicht `src/styles/puls.css` (Farben, Typografie, Raster, Radien, Schatten,
  Glas) mit Hell als Standard und gleichwertigem Dunkel; Inter selbst gehostet.
- Schwebende Glas-Leiste mit fuenf beschrifteten Zielen am Handy, Glas-Schiene ab 1100 px,
  Konto-Sheet, Befehlssuche (Strg/⌘ K).
- Heute mit Tagesform-Ring und Aufschluesselung, Glas-Pillen, Trainingskarte, Essenskarte.
- Training mit Wochenstreifen, Satz-Player als Vollbild (Ring, Stepper, Pausen-Sheet, RPE),
  Ernaehrung mit Ring, Makros und Wasser, Fortschritt mit Kapseln und Bestwerten.
- Anmeldung, Onboarding und Profil im neuen Stil; Icons aus einer Quelle neu gebaut.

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
