/**
 * Detailansicht einer Einheit — im Vollbild.
 *
 * Zeigt alles, was die Quelle zu dieser Einheit hat: Distanz, Dauer, Tempo bzw.
 * Schnitt, Puls (Ø, max, min), Kalorien, Aufstieg, Startzeit und Typ. Öffnet sich
 * als Vollbild-Overlay, weil Tim bei einer Einheit alle Werte auf einen Blick
 * sehen will und nicht in einem kleinen Sheet scrollen möchte.
 *
 * Gestaltung: Schicht „Puls" — Kennzahlen und Karten aus dem Kit, Farben nur
 * über CSS-Variablen. Das Vollbild bleibt bewusst ein Vollbild (kein Sheet).
 */

import { Activity, Clock, Heart, MapPin, Mountain, X, Zap } from 'lucide-react';
import { overlayPortal, useMobileOverlaySheet } from '@/src/lib/mobileViewport';
import { Abschnitt, Badge, Karte, Kennzahl, Leer } from '@/src/components/kit/kit';

export type EinheitDaten = {
  id?: string;
  name?: string | null;
  type?: string | null;
  datum?: string | null;
  start_date_local?: string | null;
  date?: string | null;
  distance?: number | null;
  moving_time?: number | null;
  elapsed_time?: number | null;
  duration?: number | null;
  average_hr?: number | null;
  averageHr?: number | null;
  max_hr?: number | null;
  maxHr?: number | null;
  min_hr?: number | null;
  calories?: number | null;
  elevation?: number | null;
  total_elevation_gain?: number | null;
  average_speed?: number | null;
  source?: string | null;
};

/** Deutsche Bezeichnung für Garmins Aktivitätstypen. */
function typLabel(typ?: string | null): string {
  const t = String(typ ?? '').toLowerCase();
  const tabelle: Record<string, string> = {
    running: 'Laufen',
    trail_running: 'Trailrunning',
    treadmill_running: 'Laufband',
    walking: 'Gehen',
    hiking: 'Wandern',
    cycling: 'Radfahren',
    indoor_cycling: 'Indoor-Rad',
    swimming: 'Schwimmen',
    strength_training: 'Krafttraining',
    cardio_training: 'Cardio',
    yoga: 'Yoga',
    rowing: 'Rudern',
    elliptical: 'Crosstrainer',
    other: 'Sonstige',
    run: 'Laufen',
    ride: 'Radfahren',
    swim: 'Schwimmen',
    weighttraining: 'Krafttraining',
    workout: 'Training',
  };
  return tabelle[t] ?? (typ ? String(typ) : 'Einheit');
}

function km(meter?: number | null): string | null {
  if (meter == null || !Number.isFinite(meter)) return null;
  return `${(meter / 1000).toFixed(2)} km`;
}

function dauer(sekunden?: number | null): string | null {
  if (sekunden == null || !Number.isFinite(sekunden) || sekunden <= 0) return null;
  const h = Math.floor(sekunden / 3600);
  const m = Math.round((sekunden % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function tempo(meter?: number | null, sekunden?: number | null): string | null {
  if (!meter || !sekunden || meter <= 0 || sekunden <= 0) return null;
  const sekProKm = sekunden / (meter / 1000);
  const m = Math.floor(sekProKm / 60);
  const s = Math.round(sekProKm % 60);
  return `${m}:${String(s).padStart(2, '0')} min/km`;
}

function geschwindigkeit(meter?: number | null, sekunden?: number | null): string | null {
  if (!meter || !sekunden || meter <= 0 || sekunden <= 0) return null;
  return `${((meter / 1000) / (sekunden / 3600)).toFixed(1)} km/h`;
}

function zeitpunkt(e: EinheitDaten): string | null {
  const roh = e.start_date_local ?? e.date ?? e.datum ?? null;
  if (!roh) return null;
  const d = new Date(String(roh).length <= 10 ? `${roh}T12:00:00` : String(roh));
  if (Number.isNaN(d.getTime())) return String(roh).slice(0, 10);
  return d.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export default function EinheitDetailModal({
  einheit,
  onClose,
}: {
  einheit: EinheitDaten | null;
  onClose: () => void;
}) {
  useMobileOverlaySheet(Boolean(einheit));
  if (!einheit) return null;

  const e = einheit;
  const distanz = km(e.distance);
  const dauerWert = dauer(e.moving_time ?? e.duration ?? e.elapsed_time);
  const pulsAvg = e.average_hr ?? e.averageHr ?? null;
  const pulsMax = e.max_hr ?? e.maxHr ?? null;
  const aufstieg = e.elevation ?? e.total_elevation_gain ?? null;
  const istLauf = /run|lauf|hiking|wandern|walk|geh/i.test(String(e.type ?? ''));
  const istRad = /cycl|rad|ride|bike/i.test(String(e.type ?? ''));

  const kacheln: Array<{ icon: typeof Clock; label: string; wert: string }> = [];
  if (distanz) kacheln.push({ icon: MapPin, label: 'Distanz', wert: distanz });
  if (dauerWert) kacheln.push({ icon: Clock, label: 'Dauer', wert: dauerWert });
  if (pulsAvg) kacheln.push({ icon: Heart, label: 'Puls Ø', wert: `${Math.round(pulsAvg)} bpm` });
  if (pulsMax) kacheln.push({ icon: Heart, label: 'Puls max.', wert: `${Math.round(pulsMax)} bpm` });
  if (e.calories) kacheln.push({ icon: Zap, label: 'Kalorien', wert: `${Math.round(e.calories)} kcal` });
  if (aufstieg) kacheln.push({ icon: Mountain, label: 'Aufstieg', wert: `${Math.round(aufstieg)} m` });
  const pulsMin = e.min_hr ?? null;
  if (pulsMin) kacheln.push({ icon: Heart, label: 'Puls min.', wert: `${Math.round(pulsMin)} bpm` });
  const netto = e.elapsed_time ?? null;
  if (netto && netto !== (e.moving_time ?? e.duration)) {
    kacheln.push({ icon: Clock, label: 'Gesamtzeit', wert: dauer(netto) ?? '—' });
  }

  const tempoWert = istLauf
    ? tempo(e.distance, e.moving_time ?? e.duration)
    : istRad
      ? geschwindigkeit(e.distance, e.moving_time ?? e.duration)
      : null;

  return overlayPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg)',
        color: 'var(--ink)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={e.name || typLabel(e.type)}
    >
      {/* Kopf: Name, Typ, Datum — schließt oben rechts */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
          borderBottom: '1px solid var(--line)',
          padding: '16px 20px',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Activity size={12} style={{ color: 'var(--muted)' }} aria-hidden />
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 650,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: 'var(--muted)',
              }}
            >
              {typLabel(e.type)}
            </span>
            {e.source === 'garmin' && <Badge ton="akzent">von der Uhr</Badge>}
          </div>
          <h2 style={{ margin: '4px 0 0', fontSize: 19, fontWeight: 620, letterSpacing: '-0.02em' }}>
            {e.name || typLabel(e.type)}
          </h2>
          {zeitpunkt(e) && (
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted)' }}>{zeitpunkt(e)}</p>
          )}
        </div>
        <button type="button" onClick={onClose} className="p-sheet__schliessen" aria-label="Schließen">
          <X size={17} />
        </button>
      </div>

      {/* Inhalt: scrollbar, alle Werte als gleich gebaute Kennzahlen */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px 32px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 900, margin: '0 auto' }}>
          {tempoWert && (
            <Karte variante="gross">
              <Kennzahl
                held
                label={istLauf ? 'Pace' : 'Schnitt'}
                wert={tempoWert}
                fuss={istLauf ? 'Minuten pro Kilometer' : 'Kilometer pro Stunde'}
                farbe="var(--accent)"
              />
            </Karte>
          )}

          <div className="p-raster p-raster--2">
            {kacheln.map(({ icon: Icon, label, wert }) => (
              <Karte key={label}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--muted)' }}>
                  <Icon size={12} aria-hidden />
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 650,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {label}
                  </span>
                </span>
                <p
                  style={{
                    margin: '4px 0 0',
                    fontSize: 20,
                    fontWeight: 560,
                    letterSpacing: '-0.03em',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {wert}
                </p>
              </Karte>
            ))}
          </div>

          {kacheln.length === 0 && (
            <>
              <Abschnitt titel="Messwerte" />
              <Karte>
                <Leer
                  symbol={<Activity size={20} />}
                  titel="Keine Messwerte"
                  text="Für diese Einheit liegen nur Zeitpunkt und Typ vor — die Uhr hat nichts weiter aufgezeichnet."
                />
              </Karte>
            </>
          )}
        </div>
      </div>
    </div>,
  );
}
