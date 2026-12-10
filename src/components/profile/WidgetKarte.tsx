/**
 * Karte „Widgets & Sperrbildschirm" für die Einstellungen.
 *
 * Die APK ist eine Trusted Web Activity: Widgets und die dauerhafte
 * Fasten-Benachrichtigung laufen als eigener Android-Code daneben und können
 * nicht auf die Sitzung im Browser zugreifen. Verbunden wird über einen
 * sechsstelligen Code: hier erzeugen, im Widget eintippen, fertig.
 *
 * Das Geräte-Token bleibt dauerhaft gültig, bis es hier entfernt wird — ein
 * Widget, das nach sieben Tagen stillschweigend aufhört, wäre wertlos.
 */

import { useEffect, useState } from 'react';
import { Check, Loader2, Smartphone, Trash2 } from 'lucide-react';
import { Badge, Knopf } from '@/src/components/kit/kit';

type Geraet = { id: number; name: string; angelegt: string | null; zuletzt: string | null };

/** Auth-Header der App (Token liegt unter wechselnden Schlüsseln). */
function authHeader(): Record<string, string> {
  const kandidaten = ['vrtx_jwt', 'token', 'mealplanner.token', 'darts-token', 'auth_token'];
  try {
    for (const k of kandidaten) {
      const v = localStorage.getItem(k);
      if (v) return { Authorization: `Bearer ${v}` };
    }
  } catch {
    /* kein localStorage */
  }
  return {};
}

function zeitpunkt(wert: string | null): string {
  if (!wert) return 'noch nie';
  const d = new Date(wert);
  if (Number.isNaN(d.getTime())) return 'unbekannt';
  return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function WidgetKarte() {
  const [geraete, setGeraete] = useState<Geraet[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [restSekunden, setRestSekunden] = useState(0);
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null);

  const laden = async () => {
    try {
      const r = await fetch('/api/widget/geraete', { headers: authHeader() });
      if (!r.ok) return;
      const d = (await r.json()) as { geraete?: Geraet[] };
      setGeraete(d.geraete ?? []);
    } catch {
      /* Server nicht erreichbar — Liste bleibt, wie sie war */
    }
  };

  useEffect(() => {
    void laden();
  }, []);

  /* Code läuft nach zehn Minuten ab — der Rest zählt sichtbar herunter. */
  useEffect(() => {
    if (restSekunden <= 0) return;
    const id = window.setInterval(() => setRestSekunden((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(id);
  }, [restSekunden > 0]);

  const koppeln = async () => {
    setLaeuft(true);
    setMeldung(null);
    try {
      const r = await fetch('/api/widget/kopplung', { method: 'POST', headers: authHeader() });
      const d = (await r.json()) as { code?: string; gueltigMinuten?: number; error?: string };
      if (!r.ok || !d.code) throw new Error(d.error ?? 'Code konnte nicht erzeugt werden.');
      setCode(d.code);
      setRestSekunden((d.gueltigMinuten ?? 10) * 60);
    } catch (e) {
      setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Kopplung fehlgeschlagen.' });
    } finally {
      setLaeuft(false);
    }
  };

  const entfernen = async (id: number) => {
    setLaeuft(true);
    try {
      const r = await fetch(`/api/widget/geraete/${id}`, { method: 'DELETE', headers: authHeader() });
      if (!r.ok) throw new Error('ablehnen');
      await laden();
      setMeldung({ art: 'ok', text: 'Gerät entfernt — es bekommt keine Daten mehr.' });
    } catch {
      setMeldung({ art: 'fehler', text: 'Gerät konnte nicht entfernt werden.' });
    } finally {
      setLaeuft(false);
    }
  };

  const minuten = Math.floor(restSekunden / 60);
  const sekunden = String(restSekunden % 60).padStart(2, '0');

  return (
    <section className="p-karte" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 620 }}>
          <Smartphone size={14} aria-hidden style={{ color: 'var(--accent)' }} /> Widgets &amp; Sperrbildschirm
        </span>
        {geraete.length > 0 && (
          <Badge ton="gut">
            <Check size={10} aria-hidden /> {geraete.length === 1 ? '1 Gerät' : `${geraete.length} Geräte`}
          </Badge>
        )}
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: 'var(--muted)' }}>
        Fünf Widgets, jeweils eine Zeile hoch: Fasten, Heute, Wasser, Essen und Erholung. Das
        Essen-Widget erfasst direkt vom Homescreen (Barcode, Foto, Beschreibung) in einem kleinen
        Fenster, ohne die App zu laden. Dazu die dauerhafte Fasten-Anzeige in der
        Benachrichtigungsleiste. Sie laufen ohne geöffnete App und brauchen deshalb diesen Code.
      </p>

      {code ? (
        <div
          style={{
            borderRadius: 'var(--radius-sm)',
            padding: '12px 14px',
            background: 'var(--surface-2)',
            border: '1px solid var(--line)',
          }}
        >
          <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            Kopplungscode
          </p>
          <p
            style={{
              margin: '4px 0 0',
              fontSize: 30,
              fontWeight: 700,
              letterSpacing: '.12em',
              fontVariantNumeric: 'tabular-nums',
              color: 'var(--ink)',
            }}
          >
            {code}
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 11.5, color: restSekunden > 0 ? 'var(--muted)' : 'var(--danger)' }}>
            {restSekunden > 0 ? `gültig noch ${minuten}:${sekunden}` : 'abgelaufen — neu erzeugen'}
          </p>
          <p style={{ margin: '8px 0 0', fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)' }}>
            Homescreen lange drücken → Widgets → Fitness → Größe wählen → Code eintippen.
          </p>
        </div>
      ) : (
        <Knopf variante="voll" disabled={laeuft} onClick={() => void koppeln()}>
          {laeuft ? <Loader2 size={14} aria-hidden /> : <Smartphone size={14} aria-hidden />}
          Kopplungscode erzeugen
        </Knopf>
      )}

      {geraete.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {geraete.map((g) => (
            <div
              key={g.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 0',
                borderTop: '1px solid var(--line)',
              }}
            >
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--ink)' }}>{g.name}</span>
                <span style={{ display: 'block', fontSize: 11, color: 'var(--muted)' }}>
                  zuletzt gesehen: {zeitpunkt(g.zuletzt)}
                </span>
              </span>
              <Knopf variante="still" disabled={laeuft} onClick={() => void entfernen(g.id)}>
                <Trash2 size={14} aria-hidden />
                <span className="sr-only">Gerät entfernen</span>
              </Knopf>
            </div>
          ))}
        </div>
      )}

      {meldung && (
        <p
          role="status"
          style={{
            margin: 0,
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            fontSize: 12,
            lineHeight: 1.5,
            background: meldung.art === 'ok' ? 'var(--success-soft)' : 'var(--danger-soft)',
            color: meldung.art === 'ok' ? 'var(--success)' : 'var(--danger)',
          }}
        >
          {meldung.text}
        </p>
      )}
    </section>
  );
}
