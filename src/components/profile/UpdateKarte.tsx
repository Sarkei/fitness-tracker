/**
 * Karte „App & Updates" im Profil.
 *
 * APK und Web-Bundle sind zwei Dinge. Der Streifen „Neue Version verfügbar"
 * lädt nur das Bundle neu — Widgets, Benachrichtigungen und der Erfassungsweg
 * stecken in der APK und bleiben auf dem alten Stand, bis die APK installiert
 * wird. Damit niemand raten muss: hier stehen beide Fassungen.
 *
 * Welche installiert ist, weiß die App selbst und gibt sie beim Start als
 * `?apk=4.4.6` an die Seite weiter; ohne APK (Browser) fehlt sie.
 *
 * Der Update-Weg läuft nativ: `fitness://update` öffnet das Fenster, das die
 * neueste APK von GitHub holt und an den Installer übergibt. Ein Tipp zum
 * Bestätigen bleibt — Android erlaubt keiner App, sich selbst zu ersetzen.
 */

import { useEffect, useState } from 'react';
import { Badge, Knopf } from '@/src/components/kit/kit';
import { ArrowUpRight, RefreshCw, Smartphone } from 'lucide-react';

const SCHLUESSEL = 'fitness_apk_version';
const RELEASES = 'https://github.com/Sarkei/fitness-tracker/releases/latest';
/** Fassung dieses Bundles; beim Build gesetzt (siehe vite.config.ts). */
const BUNDLE = typeof __APP_VERSION__ === 'undefined' ? '' : __APP_VERSION__;

/** "4.4.6" → [4, 4, 6]; fehlende Stellen zählen als 0. */
function stufen(version: string): number[] {
  return version
    .split('.')
    .map((teil) => Number.parseInt(teil.replace(/\D/g, ''), 10))
    .map((zahl) => (Number.isFinite(zahl) ? zahl : 0));
}

/** Ist `rechts` neuer als `links`? */
function neuer(rechts: string, links: string): boolean {
  const a = stufen(links);
  const b = stufen(rechts);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (y !== x) return y > x;
  }
  return false;
}

function gespeichert(): string | null {
  try {
    return localStorage.getItem(SCHLUESSEL);
  } catch {
    return null;
  }
}

export default function UpdateKarte() {
  const [apk, setApk] = useState<string | null>(gespeichert);
  /* In der installierten App (auch als Custom Tab) gibt es keine Adresszeile. */
  const [imApp, setImApp] = useState(false);

  useEffect(() => {
    try {
      setImApp(window.matchMedia('(display-mode: standalone)').matches);
      const ausAdresse = new URLSearchParams(window.location.search).get('apk');
      if (ausAdresse) {
        localStorage.setItem(SCHLUESSEL, ausAdresse);
        setApk(ausAdresse);
      }
    } catch {
      /* ohne localStorage bleibt es beim Zustand von vorher */
    }
  }, []);

  const installiert = apk?.trim() || null;
  const updateDa = Boolean(installiert && BUNDLE && neuer(BUNDLE, installiert));
  const gleich = Boolean(installiert && BUNDLE && stufen(installiert).join('.') === stufen(BUNDLE).join('.'));

  const oeffnen = (): void => {
    /* Ohne registrierten Handler passiert im Browser nichts — dafür steht
       darunter der Weg über die Release-Seite. */
    window.location.href = 'fitness://update';
  };

  return (
    <section className="p-karte" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 620 }}>
          <Smartphone size={14} aria-hidden style={{ color: 'var(--accent)' }} /> App &amp; Updates
        </span>
        {updateDa ? (
          <Badge ton="warn">Update da</Badge>
        ) : !installiert && imApp ? (
          <Badge ton="warn">APK zu alt</Badge>
        ) : gleich ? (
          <Badge ton="gut">aktuell</Badge>
        ) : null}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <div
          style={{
            flex: 1,
            borderRadius: 'var(--radius-sm)',
            padding: '10px 12px',
            background: 'var(--surface-2)',
            border: '1px solid var(--line)',
          }}
        >
          <p style={{ margin: 0, fontSize: 10.5, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            Installiert
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 19, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--ink)' }}>
            {installiert ?? '—'}
          </p>
          <p style={{ margin: 0, fontSize: 11, color: 'var(--muted)' }}>APK</p>
        </div>
        <div
          style={{
            flex: 1,
            borderRadius: 'var(--radius-sm)',
            padding: '10px 12px',
            background: 'var(--surface-2)',
            border: '1px solid var(--line)',
          }}
        >
          <p style={{ margin: 0, fontSize: 10.5, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            Unterwegs
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 19, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--ink)' }}>
            {BUNDLE || '—'}
          </p>
          <p style={{ margin: 0, fontSize: 11, color: 'var(--muted)' }}>Web</p>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: 'var(--muted)' }}>
        {!installiert
          ? imApp
            ? 'Diese APK ist älter als 4.4.6 und meldet ihre Fassung noch nicht. Einmal über den Browser aktualisieren — danach übernimmt die App das selbst.'
            : 'Im Browser geöffnet: hier lässt sich nur das Web-Bundle wechseln. In der installierten App steht an dieser Stelle die Fassung, die auf dem Handy läuft.'
          : updateDa
            ? `Auf dem Handy läuft ${installiert}, im Netz liegt ${BUNDLE}. Der Streifen „Neue Version" holt nur das Web — für Widgets und Benachrichtigungen braucht es die APK.`
            : gleich
              ? `App und Web stehen beide auf ${BUNDLE}. Beim nächsten Release meldet sich die App von selbst.`
              : `Auf dem Handy läuft ${installiert} — die App ist der Web-Fassung voraus. Das Bundle zieht beim nächsten Start nach.`}
      </p>

      {installiert ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Knopf variante="voll" onClick={oeffnen}>
            <RefreshCw size={14} aria-hidden />
            {updateDa ? 'Jetzt aktualisieren' : 'Nach Update suchen'}
          </Knopf>
          <a
            href={RELEASES}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--muted)',
              textDecoration: 'none',
            }}
          >
            APK im Browser <ArrowUpRight size={12} aria-hidden />
          </a>
        </div>
      ) : imApp ? (
        <a
          href={RELEASES}
          target="_blank"
          rel="noreferrer"
          className="p-knopf p-knopf--voll"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
        >
          <ArrowUpRight size={14} aria-hidden />
          APK im Browser laden
        </a>
      ) : null}

      <p style={{ margin: 0, fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>
        Der Knopf lädt die neue APK und übergibt sie dem Installer — ein Tipp zum Bestätigen
        bleibt, deine Daten bleiben. Dieselbe Signatur, deshalb installiert Android drüber statt
        daneben.
      </p>
    </section>
  );
}
