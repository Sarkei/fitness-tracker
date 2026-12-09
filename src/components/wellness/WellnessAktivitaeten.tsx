/**
 * Wellness: Aktivitäten. Liste der Einheiten + Detailansicht mit den
 * Feldern, die Intervals durchreicht (HF-Zonen, Kadenz, Schrittlänge,
 * GAP, TRIMP, RPE). Ein Thema pro Karte.
 *
 * Gestaltung: Schicht „Puls". Daten, Ableitungen und Handler unverändert.
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, AlertCircle, ChevronRight, Clock, Flame, Heart, MapPin, Zap } from 'lucide-react';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import {
  Abschnitt,
  Badge,
  Balken,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';

const ZONEN_NAMEN = ['Z1 locker', 'Z2 ruhig', 'Z3 mittel', 'Z4 hart', 'Z5 maximal', 'Z6 anaerob', 'Z7 max'];

function dauer(sek?: number | null): string {
  if (!sek) return '—';
  const min = Math.floor(sek / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

function tempo(mps?: number | null): string {
  if (!mps || mps <= 0) return '—';
  const sekProKm = 1000 / mps;
  const min = Math.floor(sekProKm / 60);
  return `${min}:${String(Math.round(sekProKm % 60)).padStart(2, '0')} /km`;
}

export default function WellnessAktivitaeten() {
  const { daten, laedt, neuLaden } = useWellness();
  const navigate = useNavigate();
  const [offen, setOffen] = useState<string | null>(null);
  /** Rein optische Filterwahl: die Daten sind bereits geladen, es wird nichts nachgeladen. */
  const [art, setArt] = useState<string>('alle');
  const liste = daten.aktivitaeten;

  const arten = useMemo(
    () =>
      Array.from(
        new Set(liste.map((a) => a.type).filter((t): t is string => typeof t === 'string' && t.length > 0)),
      ).slice(0, 6),
    [liste],
  );
  const gefiltert = art === 'alle' ? liste : liste.filter((a) => a.type === art);

  /* Ladeform in der Gestalt der Seite. */
  if (laedt && liste.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Skelett hoehe={20} breite="30%" />
        <Skelett hoehe={140} radius={26} />
        <div className="p-raster p-raster--2">
          {[0, 1, 2, 3].map((i) => (
            <Skelett key={i} hoehe={78} />
          ))}
        </div>
        <Skelett hoehe={180} />
      </div>
    );
  }

  if (liste.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />
        <Karte variante="gross">
          {daten.lastError ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={17} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 620 }}>Aktivitäten nicht erreichbar</p>
                <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--muted)' }}>
                  {daten.lastError}
                </p>
                <Knopf variante="rand" onClick={neuLaden} style={{ marginTop: 12 }}>
                  Erneut versuchen
                </Knopf>
              </div>
            </div>
          ) : (
            <Leer
              symbol={<Activity size={20} />}
              titel="Keine Aktivitäten im Zeitraum"
              text="Aufgezeichnete Einheiten kommen von der Uhr. Verbinde Garmin, damit Läufe, Radtouren und Krafttraining hier auftauchen."
              aktion={
                <Knopf variante="voll" onClick={() => navigate('/profile')}>
                  Garmin verbinden
                </Knopf>
              }
            />
          )}
        </Karte>
      </div>
    );
  }

  if (offen) {
    const a = liste.find((x) => x.id === offen);
    if (a) return <Detail aktivitaet={a} zurueck={() => setOffen(null)} />;
  }

  const gesamtDistanz = gefiltert.reduce((s, a) => s + (a.distance ?? 0), 0);
  const gesamtZeit = gefiltert.reduce((s, a) => s + (a.moving_time ?? 0), 0);
  const gesamtLast = gefiltert.reduce((s, a) => s + (a.icu_training_load ?? 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />

      {/* Held: die Strecke des Zeitraums */}
      <Karte variante="gross">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <Kennzahl
            held
            label="Distanz gesamt"
            wert={(gesamtDistanz / 1000).toFixed(1)}
            einheit="km"
            fuss={`${gefiltert.length} ${gefiltert.length === 1 ? 'Einheit' : 'Einheiten'} · ${dauer(gesamtZeit)} in Bewegung`}
          />
          <Badge ton="akzent">
            <Activity size={11} aria-hidden />
            {art === 'alle' ? 'alle Arten' : art}
          </Badge>
        </div>
        <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted)' }}>
          Quelle {daten.quelle === 'garmin' ? 'Garmin' : 'Intervals.icu'} · Summe ohne Filter auf einzelne Tage
        </p>
      </Karte>

      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl label="Einheiten" wert={gefiltert.length} fuss={art === 'alle' ? 'im Zeitraum' : `Art: ${art}`} />
        </Karte>
        <Karte>
          <Kennzahl label="Zeit" wert={Math.round(gesamtZeit / 60)} einheit="min" fuss="in Bewegung" />
        </Karte>
        <Karte>
          <Kennzahl label="Trainingslast" wert={Math.round(gesamtLast)} fuss="Summe" />
        </Karte>
        <Karte>
          <Kennzahl
            label="Ø Distanz"
            wert={gefiltert.length ? (gesamtDistanz / 1000 / gefiltert.length).toFixed(1) : '—'}
            einheit="km"
            fuss="je Einheit"
          />
        </Karte>
      </div>

      {/* Filterwahl als Pillen */}
      {arten.length > 1 && (
        <>
          <Abschnitt titel="Art" />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Pille aktiv={art === 'alle'} onClick={() => setArt('alle')} style={{ minHeight: 44, padding: '0 14px' }}>
              alle
            </Pille>
            {arten.map((a) => (
              <Pille key={a} aktiv={art === a} onClick={() => setArt(a)} style={{ minHeight: 44, padding: '0 14px' }}>
                {a}
              </Pille>
            ))}
          </div>
        </>
      )}

      <Abschnitt titel="Einheiten" aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>antippen für Details</span>} />
      <Karte>
        {gefiltert.map((a) => (
          <Zeile
            key={a.id}
            titel={a.name ?? a.type ?? 'Einheit'}
            icon={<Activity size={15} />}
            neben={[
              String(a.start_date_local ?? '').slice(0, 10),
              dauer(a.moving_time),
              a.distance ? `${(a.distance / 1000).toFixed(1)} km` : '',
              a.icu_training_load ? `Last ${Math.round(a.icu_training_load)}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            wert={<ChevronRight size={16} style={{ color: 'var(--muted)' }} aria-hidden />}
            onClick={() => setOffen(a.id)}
          />
        ))}
        {gefiltert.length === 0 && (
          <p style={{ margin: 0, padding: '10px 2px', fontSize: 13, color: 'var(--muted)' }}>
            Für diese Art liegt keine Einheit vor.
          </p>
        )}
      </Karte>
    </div>
  );
}

function Detail({
  aktivitaet: a,
  zurueck,
}: {
  aktivitaet: NonNullable<ReturnType<typeof useWellness>['daten']['aktivitaeten'][number]>;
  zurueck: () => void;
}) {
  const zonen = a.icu_hr_zone_times ?? [];
  const zonenGrenzen = a.icu_hr_zones ?? [];
  const zonenSumme = zonen.reduce((s, v) => s + v, 0) || 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <Knopf variante="still" onClick={zurueck} style={{ padding: '0 12px', marginLeft: -12 }}>
          ← zurück zur Liste
        </Knopf>
      </div>

      {/* Kopf der Einheit: Name, Datum, Typ */}
      <Karte variante="gross">
        <p style={{ margin: 0, fontSize: 10.5, fontWeight: 650, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
          Einheit
        </p>
        <h2 style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 620, letterSpacing: '-0.02em' }}>
          {a.name ?? a.type ?? 'Einheit'}
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
          {String(a.start_date_local ?? '').slice(0, 10)}
          {a.type ? ` · ${a.type}` : ''}
        </p>
      </Karte>

      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl label="Distanz" wert={a.distance ? (a.distance / 1000).toFixed(2) : '—'} einheit="km" />
        </Karte>
        <Karte>
          <Kennzahl label="Zeit" wert={dauer(a.moving_time)} fuss="in Bewegung" />
        </Karte>
        <Karte>
          <Kennzahl label="Tempo" wert={tempo(a.average_speed)} fuss="Ø" />
        </Karte>
        <Karte>
          <Kennzahl label="Last" wert={a.icu_training_load ? Math.round(a.icu_training_load) : '—'} fuss="Trainingslast" />
        </Karte>
      </div>

      <div className="p-raster p-raster--2">
        <Karte>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Heart size={13} style={{ color: 'var(--muted)' }} aria-hidden />
            <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Herzfrequenz
            </p>
          </div>
          <Zeile titel="Schnitt" wert={a.avg_hr ? `${Math.round(a.avg_hr)} bpm` : '—'} />
          <Zeile titel="Maximum" wert={a.max_hr ? `${Math.round(a.max_hr)} bpm` : '—'} />
        </Karte>

        <Karte>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Zap size={13} style={{ color: 'var(--muted)' }} aria-hidden />
            <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Laufstil
            </p>
          </div>
          {[
            { label: 'Kadenz', wert: a.average_cadence ? `${Math.round(a.average_cadence * 2)} spm` : '—' },
            { label: 'Schrittlänge', wert: a.average_stride ? `${a.average_stride.toFixed(2)} m` : '—' },
            { label: 'Bodenkontakt', wert: a.average_stance_time_percent ? `${a.average_stance_time_percent.toFixed(0)} %` : '—' },
          ].map((z) => (
            <Zeile key={z.label} titel={z.label} wert={z.wert} />
          ))}
        </Karte>

        <Karte>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <MapPin size={13} style={{ color: 'var(--muted)' }} aria-hidden />
            <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Gelände
            </p>
          </div>
          {[
            { label: 'Anstieg', wert: a.total_elevation_gain ? `${Math.round(a.total_elevation_gain)} m` : '—' },
            { label: 'Tempo bergauf (GAP)', wert: tempo(a.gap) },
            { label: 'Temperatur', wert: a.average_temp ? `${a.average_temp.toFixed(0)} °C` : '—' },
          ].map((z) => (
            <Zeile key={z.label} titel={z.label} wert={z.wert} />
          ))}
        </Karte>

        <Karte>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Flame size={13} style={{ color: 'var(--muted)' }} aria-hidden />
            <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Belastung
            </p>
          </div>
          {[
            { label: 'Intensität', wert: a.icu_intensity ? `${Math.round(a.icu_intensity)} %` : '—' },
            { label: 'TRIMP', wert: a.trimp ? Math.round(a.trimp) : '—' },
            { label: 'Kalorien', wert: a.calories ? `${Math.round(a.calories)} kcal` : '—' },
          ].map((z) => (
            <Zeile key={z.label} titel={z.label} wert={z.wert} />
          ))}
        </Karte>
      </div>

      {zonen.length > 0 && (
        <>
          <Abschnitt titel="Zeit in Herzfrequenz-Zonen" aktion={<Clock size={14} style={{ color: 'var(--muted)' }} aria-hidden />} />
          <Karte>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {zonen.map((sek, i) => {
                const anteil = (sek / zonenSumme) * 100;
                if (sek <= 0) return null;
                return (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12 }}>
                      <span style={{ color: 'var(--muted)' }}>
                        {ZONEN_NAMEN[i] ?? `Zone ${i + 1}`}
                        {zonenGrenzen[i] ? ` (${zonenGrenzen[i]} bpm)` : ''}
                      </span>
                      <span style={{ fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>
                        {dauer(sek)} · {anteil.toFixed(0)} %
                      </span>
                    </div>
                    <Balken wert={anteil} max={100} hoehe={6} />
                  </div>
                );
              })}
            </div>
          </Karte>
        </>
      )}

      {(a.icu_rpe != null || a.feel != null) && (
        <Karte>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12.5 }}>
            {a.icu_rpe != null && <Badge ton="neutral">Anstrengung {a.icu_rpe}/10</Badge>}
            {a.feel != null && <Badge ton="neutral">Gefühl {a.feel}/5</Badge>}
          </div>
        </Karte>
      )}
    </div>
  );
}
