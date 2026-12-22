/**
 * Landingpage: oeffentliche Produktseite fuer ausgeloggte Besucher (Phase 6).
 * Marke VRTX: Funktionen, Datenschutz-Versprechen, Installationswege.
 * Ohne Konto nutzbar, Gestaltung ausschliesslich mit Tokens.
 */
import { Link, useNavigate } from 'react-router-dom';
import { useState, type ReactNode } from 'react';

function Absatz({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: 34 }}>
      <h2 style={{ fontSize: 17, margin: '0 0 12px', fontWeight: 650, letterSpacing: '-0.01em' }}>{titel}</h2>
      <div style={{ fontSize: 14, lineHeight: 1.7 }}>{children}</div>
    </section>
  );
}

const FUNKTIONEN: Array<{ titel: string; text: string }> = [
  {
    titel: 'Training mit Rekord-Fieber',
    text: 'Satz-Player mit Pausen-Timer, Haptik und Live-Rekord-Erkennung. Progressive-Overload-Vorschlaege und e1RM-Verlauf je Uebung statt Zettelwirtschaft.',
  },
  {
    titel: 'Ernaehrung auf Deutsch',
    text: 'Erfassung per Text, Foto oder Barcode. Deutsche Synonyme, Kettenprodukte, OpenFoodFacts und KI-Nachsortierung der Treffer.',
  },
  {
    titel: 'Erholung im Blick',
    text: 'Tagesform aus Schlaf, Ruhepuls und Trainingsbelastung; woechentliche Ermuedung mit Deload-Empfehlung. Garmin- und Health-Connect-Daten willkommen.',
  },
  {
    titel: 'KI-Coach mit Periodisierung',
    text: 'Plant die Woche nach Ziel und Verfuegbarkeit, passt an, repariert sich selbst und berichtet woechentlich aus echten Daten.',
  },
  {
    titel: 'Community und Erfolge',
    text: 'Feed, Kommentare, Nachrichten, Serien, Wochenaufgaben und Erfolgsregister. Bindung durch Fortschritt, nicht durch Dunkelmuster.',
  },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const [offen, setOffen] = useState(false);

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '28px 20px 48px' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>VRTX</span>
        <nav style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Link to="/datenschutz" style={{ fontSize: 13, color: 'var(--muted)', textDecoration: 'none' }}>Datenschutz</Link>
          <Link to="/impressum" style={{ fontSize: 13, color: 'var(--muted)', textDecoration: 'none' }}>Impressum</Link>
          <button type="button" className="p-knopf p-knopf--voll" style={{ minHeight: 44, padding: '0 16px' }} onClick={() => navigate('/login')}>
            Anmelden
          </button>
        </nav>
      </header>

      <section style={{ marginTop: 44 }}>
        <p style={{ margin: 0, fontSize: 12.5, fontWeight: 650, letterSpacing: '.07em', textTransform: 'uppercase', color: 'var(--accent)' }}>Fitness-Hub, self-hosted</p>
        <h1 style={{ margin: '10px 0 0', fontSize: 34, lineHeight: 1.18, fontWeight: 700, letterSpacing: '-0.02em' }}>
          Training, Ernaehrung, Erholung und Community. Deine Daten bleiben deine.
        </h1>
        <p style={{ margin: '14px 0 0', fontSize: 15, lineHeight: 1.7, color: 'var(--muted)' }}>
          VRTX verbindet Kraft- und Cardiotraining, eine deutsche Ernaehrungsdatenbank,
          Erholungsdaten deiner Wearables und einen KI-Coach in einer App. Self-hosted
          auf deinem Server: kein Tracking, keine Werbung, voller Datenexport mit einem Klick.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 22 }}>
          <button type="button" className="p-knopf p-knopf--voll" style={{ minHeight: 48, padding: '0 22px', fontSize: 15 }} onClick={() => navigate('/login')}>
            Kostenlos ausprobieren
          </button>
          <button type="button" className="p-knopf p-knopf--rand" style={{ minHeight: 48, padding: '0 22px', fontSize: 15 }} onClick={() => setOffen((v) => !v)}>
            Installation
          </button>
        </div>
      </section>

      <Absatz titel="Was drin ist">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {FUNKTIONEN.map((f) => (
            <div key={f.titel} style={{ padding: '16px 18px', borderRadius: 'var(--radius)', background: 'var(--surface-2)', border: '1px solid var(--line)' }}>
              <p style={{ margin: 0, fontSize: 14.5, fontWeight: 620 }}>{f.titel}</p>
              <p style={{ margin: '4px 0 0', fontSize: 13.5, lineHeight: 1.65, color: 'var(--muted)' }}>{f.text}</p>
            </div>
          ))}
        </div>
      </Absatz>

      <Absatz titel="Datenschutz als Produktversprechen">
        <p style={{ margin: 0 }}>
          Gesundheitsdaten sind besonders geschuetzt (DSGVO Art. 9). VRTX fragt deine
          ausdrueckliche Einwilligung ab, speichert auf deinem eigenen Server und
          liefert jederzeit den kompletten Datenbestand als Export. Keine Dritte,
          keine Analyse-Pakete, kein Verkauf. Details in der
          <Link to="/datenschutz" style={{ color: 'var(--accent)' }}> Datenschutzerklaerung</Link>.
        </p>
      </Absatz>

      <Absatz titel="Installation">
        {offen ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={{ margin: 0 }}>
              <strong>Web und PWA:</strong> im Browser oeffnen und ueber das Teilen-Menue installieren. Sessions laufen offline weiter.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Android:</strong> signierte APK ueber die Releases dieser Instanz oder den Download-Hub des Servers.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Windows:</strong> Desktop-App ueber die Releases (Electron, gleiche Datenbasis).
            </p>
          </div>
        ) : (
          <p style={{ margin: 0, color: 'var(--muted)' }}>
            Web-App und PWA direkt im Browser, Android als APK, Windows als Desktop-App. Ein Konto, alle Geraete.
          </p>
        )}
      </Absatz>

      <footer style={{ marginTop: 44, paddingTop: 18, borderTop: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>(c) 2026 Tim Nagraszus</span>
        <span style={{ display: 'flex', gap: 14 }}>
          <Link to="/impressum" style={{ fontSize: 12.5, color: 'var(--muted)', textDecoration: 'none' }}>Impressum</Link>
          <Link to="/datenschutz" style={{ fontSize: 12.5, color: 'var(--muted)', textDecoration: 'none' }}>Datenschutz</Link>
        </span>
      </footer>
    </div>
  );
}
