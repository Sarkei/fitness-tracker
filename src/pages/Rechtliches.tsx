import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

/**
 * Oeffentliche Rechtsseiten: /impressum und /datenschutz (DSGVO-Paket, Phase 1).
 * Ausserhalb der App-Shell erreichbar, auch ohne Konto. Deutsch als Rechtssprache.
 *
 * TODO vor der veroeffentlichten Version: Anschrift im Impressum ergaenzen
 * (Platzhalter sind markiert).
 */

type Seite = 'impressum' | 'datenschutz';

const INHABER = 'Tim Nagraszus';
const EMAIL = 'nagraszust@gmail.com';
const STAND = 'Stand: Dezember 2026';

function Kopf({ titel, untertitel }: { titel: string; untertitel: string }) {
  return (
    <header style={{ marginBottom: 8 }}>
      <Link
        to="/"
        style={{ fontSize: 12.5, color: 'var(--muted)', textDecoration: 'none', display: 'inline-block', marginBottom: 18 }}
      >
        ← Zurück
      </Link>
      <h1 style={{ fontSize: 22, margin: 0, letterSpacing: '-0.01em' }}>{titel}</h1>
      <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted)' }}>{untertitel}</p>
    </header>
  );
}

function Absatz({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: 26 }}>
      <h2 style={{ fontSize: 14.5, margin: '0 0 8px', fontWeight: 650 }}>{titel}</h2>
      <div style={{ fontSize: 13.5, lineHeight: 1.65 }}>{children}</div>
    </section>
  );
}

function Impressum() {
  return (
    <>
      <Kopf titel="Impressum" untertitel="Angaben gemäß § 5 DDG" />
      <Absatz titel="Anbieter">
        {INHABER}
        <br />
        [Straße und Hausnummer — bitte ergänzen]
        <br />
        [PLZ und Ort — bitte ergänzen]
        <br />
        Deutschland
      </Absatz>
      <Absatz titel="Kontakt">
        E-Mail: {EMAIL}
      </Absatz>
      <Absatz titel="Verantwortlich für den Inhalt">
        {INHABER}, Anschrift wie oben (§ 18 Abs. 2 MStV).
      </Absatz>
      <Absatz titel="Hinweis">
        Dieses Angebot ist privat und nicht kommerziell. Es werden keine Waren oder
        Dienstleistungen angeboten.
      </Absatz>
      <p style={{ marginTop: 28, fontSize: 11.5, color: 'var(--muted)' }}>{STAND}</p>
    </>
  );
}

function Datenschutz() {
  return (
    <>
      <Kopf titel="Datenschutzerklärung" untertitel="Informationen zur Verarbeitung personenbezogener Daten" />
      <Absatz titel="1. Verantwortlicher">
        {INHABER}, [Straße und Hausnummer — bitte ergänzen], [PLZ und Ort — bitte ergänzen],
        Deutschland. E-Mail: {EMAIL}.
      </Absatz>
      <Absatz titel="2. Welche Daten werden verarbeitet?">
        <strong>Konto:</strong> E-Mail-Adresse, Name, Passwort (nur als bcrypt-Hash, niemals im
        Klartext).<br />
        <strong>Profil und Messdaten:</strong> Alter, Geschlecht, Größe, Gewicht, Ziele,
        Aktivitätsniveau.<br />
        <strong>Fitness- und Gesundheitsdaten:</strong> Trainingseinheiten, Ernährungsprotokoll,
        Schritte, Schlaf, Puls und ähnliche Werte aus verbundenen Quellen (z. B. Garmin).
        Hierbei handelt es sich um Gesundheitsdaten im Sinne von Art. 9 DSGVO.<br />
        <strong>Social-Inhalte:</strong> Beiträge, Kommentare und Direct Messages, die du selbst
        eingibst.<br />
        <strong>Verbindung zu Garmin:</strong> Garmin-E-Mail und Passwort werden ausschließlich
        AES-256-GCM-verschlüsselt gespeichert; Klartext existiert nur kurzzeitig im Arbeitsspeicher
        während einer Synchronisation.
      </Absatz>
      <Absatz titel="3. Rechtsgrundlagen">
        Vertragserfüllung gemäß Art. 6 Abs. 1 lit. a und b DSGVO (Kontoführung, Bereitstellung der
        App). Die Verarbeitung von Gesundheitsdaten erfolgt auf Grundlage deiner ausdrücklichen
        Einwilligung gemäß Art. 9 Abs. 2 lit. a DSGVO, die du bei der Registrierung erteilst und
        jederzeit widerrufen kannst. Sicherheit und Missbrauchsschutz beruhen auf Art. 6 Abs. 1
        lit. f DSGVO (berechtigtes Interesse).
      </Absatz>
      <Absatz titel="4. KI-Funktionen">
        Trainings- und Ernährungsanalysen werden über konfigurierbare KI-Anbieter (z. B. Mistral,
        Gemini, DeepSeek) erstellt. Dafür werden die zu analysierenden Daten (z. B. Mahlzeiten,
        Trainingspläne) an den jeweiligen Anbieter übertragen. Es findet kein Tracking und keine
        Profilbildung für Werbung statt.
      </Absatz>
      <Absatz titel="5. Hosting und Infrastruktur">
        Die Anwendung läuft auf eigener Infrastruktur (Serverstandort Deutschland). Als
        Reverse-Proxy und Absicherung vor Angriffen wird Cloudflare eingesetzt; dabei kann
        Cloudflare technische Verbindungsdaten (IP-Adresse, Zeitstempel) verarbeiten
        (Auftragsverarbeitung auf Grundlage von Art. 28 DSGVO). Zur Abwehr von Missbrauch werden
        Anfragezahlen kurzzeitig pro IP-Adresse im Arbeitsspeicher gehalten und nach spätestens
        einer Stunde verworfen; eine dauerhafte Speicherung erfolgt nicht.
      </Absatz>
      <Absatz titel="6. Cookies">
        Die App setzt ausschließlich ein technisch notwendiges Session-Cookie (httpOnly,
        SameSite=Lax, 7 Tage) zur Anmeldung. Es ist für JavaScript unlesbar und wird beim
        Abmelden gelöscht. Es gibt keine Analyse-, Marketing- oder Drittanbieter-Cookies.
      </Absatz>
      <Absatz titel="7. Push-Benachrichtigungen">
        Wenn du Push-Benachrichtigungen aktivierst, werden die vom Browser bereitgestellten
        Push-Endpunkt- und Schlüsseldaten gespeichert, um Nachrichten zustellen zu können. Die
        Deaktivierung entfernt diese Daten.
      </Absatz>
      <Absatz titel="8. Speicherdauer und Löschung">
        Daten werden gespeichert, solange dein Konto besteht. Du kannst dein Konto mit allen
        Daten in der App selbst löschen (Profil → Konto löschen); die Löschung erfolgt sofort
        und endgültig. Ein vollständiger Datenexport steht ebenfalls in der App bereit.
      </Absatz>
      <Absatz titel="9. Deine Rechte">
        Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der
        Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20), Widerruf von Einwilligungen
        (Art. 7 Abs. 3) sowie Widerspruch (Art. 21). Auskunft und Export kannst du direkt in
        der App nutzen; für alles Weitere wende dich an {EMAIL}. Zudem besteht ein
        Beschwerderecht bei einer Datenschutz-Aufsichtsbehörde (Art. 77).
      </Absatz>
      <Absatz titel="10. Datensicherheit">
        Übertragung ausschließlich über TLS; Passwörter als bcrypt-Hash; Drittzugänge (Garmin)
        AES-256-GCM-verschlüsselt; Zugriff auf Verwaltungsfunktionen nur mit separater
        Administrator-Anmeldung, Anmeldeversuche werden begrenzt.
      </Absatz>
      <p style={{ marginTop: 28, fontSize: 11.5, color: 'var(--muted)' }}>{STAND}</p>
    </>
  );
}

export default function Rechtliches({ seite }: { seite: Seite }) {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <main style={{ maxWidth: 720, margin: '0 auto', padding: '28px 20px 64px', color: 'var(--ink)' }}>
        {seite === 'impressum' ? <Impressum /> : <Datenschutz />}
      </main>
    </div>
  );
}
