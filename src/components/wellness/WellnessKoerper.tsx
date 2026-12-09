/**
 * Health: Herz & Körper.
 *
 * Aufbau wie im Schlaf-Bereich: heute groß, dann 7 Tage (Diagramme +
 * anklickbare Liste), dann 30 Tage mit Verlauf und Durchschnitten.
 * Kein Zeitraum-Filter.
 *
 * Gestaltung: Schicht „Puls". Daten, Ableitungen und Handler unverändert.
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, AlertCircle, Heart, Wind } from 'lucide-react';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet } from './KennzahlSheet';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer } from '@/src/lib/wellnessBewertung';
import { Tagesdetail } from './Tagesdetail';
import { letzter, mittel } from '@/src/lib/wellness';
import {
  Abschnitt,
  Badge,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';

type Detail = 'hrv' | 'puls' | 'gewicht' | 'spo2' | 'vo2max';

/** „12.02." — kurzes Datum als Datenstand. */
function kurzDatum(ymd?: string | null): string | null {
  const [, m, d] = String(ymd ?? '').slice(0, 10).split('-');
  return m && d ? `${d}.${m}.` : null;
}

function tagKurz(ymd: string): string {
  const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(ymd).slice(8, 10);
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

export default function WellnessKoerper() {
  const { daten, laedt, neuLaden } = useWellness();
  const navigate = useNavigate();
  const tage = daten.trendTage ?? daten.tage;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);

  const letzte7 = useMemo(() => tage.slice(-7), [tage]);

  const hrvJetzt = letzter(tage, 'hrv');
  const pulsJetzt = letzter(tage, 'restingHr');
  const spo2Jetzt = letzter(tage, 'spo2');
  const vo2Jetzt = letzter(tage, 'vo2max');
  const gewichtJetzt = useMemo(
    () => [...tage].reverse().find((t) => t.weight != null && t.weight > 0)?.weight ?? null,
    [tage],
  );

  const hrvSchnitt = mittel(tage.map((t) => t.hrv));
  const pulsSchnitt = mittel(tage.map((t) => t.restingHr));
  const spo2Schnitt = mittel(tage.map((t) => t.spo2));
  const gewichtSchnitt = mittel(tage.map((t) => t.weight));
  const atmungJetzt = letzter(tage, 'respiration');
  const heuteTag = [...tage].reverse().find((t) => t.hrv != null || t.restingHr != null) ?? null;
  const messtage = tage.filter(
    (t) => t.hrv != null || t.restingHr != null || t.spo2 != null || (t.weight != null && t.weight > 0),
  ).length;

  /** HRV-Trend: letzte 7 gegen die 7 davor. */
  const hrvTrend = useMemo(() => {
    const mit = tage.filter((t) => t.hrv != null);
    const a = mittel(mit.slice(-7).map((t) => t.hrv));
    const b = mittel(mit.slice(-14, -7).map((t) => t.hrv));
    return a != null && b != null ? a - b : null;
  }, [tage]);

  const quelleText = daten.quelle === 'garmin' ? 'Uhr (Garmin)' : 'Intervals.icu';

  /* Ladeform in der Gestalt der Seite. */
  if (laedt && hrvJetzt == null && pulsJetzt == null) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Skelett hoehe={20} breite="30%" />
        <Skelett hoehe={140} radius={26} />
        <div className="p-raster p-raster--2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skelett key={i} hoehe={78} />
          ))}
        </div>
        <Skelett hoehe={150} />
      </div>
    );
  }

  if (!daten.verfuegbar.hrv && hrvJetzt == null && pulsJetzt == null) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />
        <Karte variante="gross">
          {daten.lastError ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={17} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 620 }}>Körperwerte nicht erreichbar</p>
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
              symbol={<Heart size={20} />}
              titel="Noch keine Körperwerte"
              text="HRV, Ruhepuls und Sauerstoff misst die Uhr in der Nacht. Verbinde sie, damit die Werte hier ankommen."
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />

      {/* 1 — Heute: HRV als wichtigster Wert */}
      <Karte variante="gross">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <Kennzahl
            held
            label="HRV · letzter Wert"
            wert={hrvJetzt != null ? String(Math.round(hrvJetzt)) : '—'}
            einheit={hrvJetzt != null ? 'ms' : undefined}
            fuss={
              pulsJetzt != null
                ? `Ruhepuls ${Math.round(pulsJetzt)} bpm${
                    hrvTrend != null ? ` · ${hrvTrend >= 0 ? '+' : ''}${hrvTrend.toFixed(1)} ms zur Vorwoche` : ''
                  }`
                : 'Noch keine Werte für heute'
            }
            farbe={
              hrvSchnitt != null && hrvJetzt != null && hrvJetzt < hrvSchnitt * 0.85
                ? 'var(--warn)'
                : undefined
            }
          />
          <Badge
            ton={
              hrvTrend == null ? 'neutral' : hrvTrend >= 0 ? 'gut' : 'warn'
            }
          >
            <Heart size={11} aria-hidden />
            {hrvTrend == null ? 'kein Trend' : hrvTrend >= 0 ? 'steigend' : 'sinkend'}
          </Badge>
        </div>
        <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted)' }}>
          {quelleText} · Datenstand {kurzDatum(heuteTag?.date) ?? 'unbekannt'} · {messtage} Tage mit Werten
        </p>
      </Karte>

      {/* Alle Körperwerte des Tages auf einen Blick */}
      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl
            label="Ruhepuls"
            wert={pulsJetzt != null ? String(Math.round(pulsJetzt)) : '—'}
            einheit="bpm"
            fuss={
              pulsSchnitt == null
                ? 'kein Vergleichswert'
                : `Ø ${Math.round(pulsSchnitt)} bpm${
                    pulsJetzt != null && pulsJetzt > pulsSchnitt + 5 ? ' · erhöht' : ''
                  }`
            }
            farbe={
              pulsSchnitt != null && pulsJetzt != null && pulsJetzt > pulsSchnitt + 5
                ? 'var(--warn)'
                : undefined
            }
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="SpO₂"
            wert={spo2Jetzt != null ? String(Math.round(spo2Jetzt)) : '—'}
            einheit="%"
            fuss={
              spo2Jetzt == null
                ? 'Uhr misst keinen Sauerstoff'
                : spo2Jetzt < 95
                  ? 'unter Richtwert'
                  : 'im Normbereich'
            }
            farbe={spo2Jetzt != null && spo2Jetzt < 95 ? 'var(--warn)' : undefined}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="VO₂max"
            wert={vo2Jetzt != null ? vo2Jetzt.toFixed(1) : '—'}
            einheit={vo2Jetzt != null ? 'ml/kg/min' : undefined}
            fuss="Ausdauerwert"
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Gewicht"
            wert={gewichtJetzt != null ? gewichtJetzt.toFixed(1) : '—'}
            einheit="kg"
            fuss={gewichtSchnitt != null ? `Ø ${gewichtSchnitt.toFixed(1)} kg` : 'keine Wiegung'}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Atmung"
            wert={atmungJetzt != null ? atmungJetzt.toFixed(1) : '—'}
            einheit="/min"
            fuss="im Schlaf"
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Puls min–max"
            wert={
              heuteTag?.minHr != null && heuteTag?.maxHr != null
                ? `${Math.round(Number(heuteTag.minHr))}–${Math.round(Number(heuteTag.maxHr))}`
                : '—'
            }
            einheit="bpm"
            fuss={heuteTag?.minHr != null ? 'gestern bis heute' : 'keine Tageswerte'}
          />
        </Karte>
      </div>

      {/* 2 — Letzte 7 Tage */}
      <Abschnitt
        titel="Letzte 7 Tage"
        aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Tag antippen für Details</span>}
      />

      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>HRV</p>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>ms</span>
        </div>
        <VerlaufsDiagramm
          punkte={letzte7.map((t) => ({ datum: t.date, wert: t.hrv ?? null }))}
          sollBand={null}
          gleitendesBand={{ fenster: regelnFuer('hrv', null).gleitend ?? 7 }}
          bewerten={(w) => regelnFuer('hrv', hrvSchnitt).bewerten(w, hrvSchnitt)}
          formatieren={(v) => String(Math.round(v))}
          hoehe={110}
          einheit="ms"
          titel="HRV"
        />
      </Karte>

      <Karte>
        {[...letzte7].reverse().map((t) => {
          const hrv = t.hrv ?? null;
          const puls = t.restingHr ?? null;
          const sauerstoff = t.spo2 ?? null;
          return (
            <Zeile
              key={t.date}
              titel={tagKurz(t.date)}
              neben={[
                `HRV ${hrv != null ? Math.round(Number(hrv)) : '—'} ms`,
                `Puls ${puls != null ? Math.round(Number(puls)) : '—'} bpm`,
                `SpO₂ ${sauerstoff != null ? Math.round(Number(sauerstoff)) : '—'} %`,
              ].join(' · ')}
              wert={hrv != null ? String(Math.round(Number(hrv))) : '—'}
              onClick={() => setTagOffen(t.date)}
            />
          );
        })}
      </Karte>

      {/* 3 — Letzte 30 Tage */}
      <Abschnitt
        titel="Letzte 30 Tage"
        aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{messtage} Tage mit Werten</span>}
      />

      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>HRV</p>
          <Knopf variante="still" onClick={() => setDetail('hrv')} style={{ minHeight: 44, padding: '0 12px', fontSize: 12.5 }}>
            Details
          </Knopf>
        </div>
        <VerlaufsDiagramm
          punkte={tage.map((t) => ({ datum: t.date, wert: t.hrv ?? null }))}
          sollBand={null}
          gleitendesBand={{ fenster: regelnFuer('hrv', null).gleitend ?? 7 }}
          bewerten={(w) => regelnFuer('hrv', hrvSchnitt).bewerten(w, hrvSchnitt)}
          formatieren={(v) => String(Math.round(v))}
          hoehe={120}
          einheit="ms"
          titel="HRV"
        />
      </Karte>

      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>Ruhepuls</p>
          <Knopf variante="still" onClick={() => setDetail('puls')} style={{ minHeight: 44, padding: '0 12px', fontSize: 12.5 }}>
            Details
          </Knopf>
        </div>
        <VerlaufsDiagramm
          punkte={tage.map((t) => ({ datum: t.date, wert: t.restingHr ?? null }))}
          sollBand={null}
          gleitendesBand={{ fenster: regelnFuer('ruhepuls', null).gleitend ?? 10 }}
          bewerten={(w) => regelnFuer('ruhepuls', pulsSchnitt).bewerten(w, pulsSchnitt)}
          formatieren={(v) => String(Math.round(v))}
          hoehe={100}
          einheit="bpm"
          titel="Ruhepuls"
        />
      </Karte>

      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl label="Ø HRV" wert={hrvSchnitt != null ? String(Math.round(hrvSchnitt)) : '—'} einheit="ms" fuss="Zeitraum" />
        </Karte>
        <Karte>
          <Kennzahl label="Ø Puls" wert={pulsSchnitt != null ? String(Math.round(pulsSchnitt)) : '—'} einheit="bpm" fuss="Zeitraum" />
        </Karte>
        <Karte>
          <Kennzahl label="Ø SpO₂" wert={spo2Schnitt != null ? String(Math.round(spo2Schnitt)) : '—'} einheit="%" fuss="Zeitraum" />
        </Karte>
        <Karte>
          <Kennzahl
            label="Ø Gewicht"
            wert={gewichtSchnitt != null ? gewichtSchnitt.toFixed(1) : '—'}
            einheit="kg"
            fuss="Zeitraum"
          />
        </Karte>
      </div>

      {/* Gewicht separat: eigene Messungen, verbundene Linie */}
      {gewichtJetzt != null && (
        <>
          <Abschnitt
            titel="Gewicht"
            aktion={
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                {tage.filter((t) => t.weight != null && t.weight > 0).length} Messungen
              </span>
            }
          />
          <Karte>
            <VerlaufsDiagramm
              punkte={tage.map((t) => ({ datum: t.date, wert: t.weight ?? null }))}
              sollBand={null}
              formatieren={(v) => v.toFixed(1)}
              verbinden
              hoehe={110}
              einheit="kg"
              titel="Gewicht"
            />
            <p style={{ margin: '10px 0 0', fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)' }}>
              Die Linie verbindet die Wiegungen — dazwischen wurde nur nicht gewogen.
            </p>
            <Knopf
              variante="rand"
              onClick={() => setDetail('gewicht')}
              style={{ marginTop: 12 }}
            >
              Gewichtsverlauf öffnen
            </Knopf>
          </Karte>
        </>
      )}

      {/* Weitere Werte */}
      {(spo2Jetzt != null || vo2Jetzt != null) && (
        <>
          <Abschnitt titel="Weitere Werte" />
          <Karte>
            {spo2Jetzt != null && (
              <Zeile
                titel="Sauerstoff"
                icon={<Wind size={15} />}
                neben="Nachtwert der Uhr"
                wert={`${Math.round(spo2Jetzt)} %`}
                onClick={() => setDetail('spo2')}
              />
            )}
            {vo2Jetzt != null && (
              <Zeile
                titel="VO₂max"
                icon={<Activity size={15} />}
                neben="Ausdauerwert"
                wert={String(Math.round(vo2Jetzt))}
                onClick={() => setDetail('vo2max')}
              />
            )}
          </Karte>
        </>
      )}

      {detail === 'hrv' && (
        <KennzahlSheet
          def={{ key: 'hrv', titel: 'HRV', einheit: 'ms', hoeherBesser: true, art: 'hrv',
            hinweis: 'Herzfrequenzvariabilität. Sinkt sie über Tage, fehlt Erholung.' }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.hrv ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'puls' && (
        <KennzahlSheet
          def={{ key: 'puls', titel: 'Ruhepuls', einheit: 'bpm', hoeherBesser: false, art: 'ruhepuls',
            hinweis: 'Steigt er bei gleicher Belastung, ist das ein Ermüdungszeichen.' }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.restingHr ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'gewicht' && (
        <KennzahlSheet
          def={{ key: 'gewicht', titel: 'Gewicht', einheit: 'kg', format: (v) => v.toFixed(1),
            hinweis: 'Nur an Tagen mit Wiegedaten.' }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.weight ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'spo2' && (
        <KennzahlSheet
          def={{ key: 'spo2', titel: 'Blutsauerstoff', einheit: '%', format: (v) => String(Math.round(v)),
            hoeherBesser: true, art: 'spo2',
            hinweis: 'Nachtwert der Uhr. Unter 95 % ist auffällig.' }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.spo2 ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'vo2max' && (
        <KennzahlSheet
          def={{ key: 'vo2max', titel: 'VO₂max', einheit: 'ml/kg/min',
            format: (v) => v.toFixed(1), hoeherBesser: true, art: 'vo2max',
            hinweis: 'Maximale Sauerstoffaufnahme — ein Maß für die Ausdauerleistung.' }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.vo2max ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {tagOffen && (() => {
        const t = tage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail
            tag={t}
            aktivitaeten={daten.aktivitaeten}
            fokus="koerper"
            onClose={() => setTagOffen(null)}
          />
        ) : null;
      })()}
    </div>
  );
}
