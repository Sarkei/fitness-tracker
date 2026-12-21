/**
 * Health: Bewegung.
 *
 * Aufbau wie im Schlaf-Bereich: heute groß, dann 7 Tage (Kapseln, Diagramm +
 * Liste), dann 30 Tage. Kein Zeitraum-Filter.
 *
 * Gestaltung: Schicht „Puls". Daten, Ableitungen und Handler unverändert.
 */

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Footprints } from 'lucide-react';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer } from '@/src/lib/wellnessBewertung';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet } from './KennzahlSheet';
import { Tagesdetail } from './Tagesdetail';
import { mittel, summe } from '@/src/lib/wellness';
import {
  Abschnitt,
  Badge,
  Kapseln,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';

const zahl = (v: number) => Math.round(v).toLocaleString('de-DE');

/** „12.02." — kurzes Datum als Datenstand. */
function kurzDatum(ymd?: string | null): string | null {
  const [, m, d] = String(ymd ?? '').slice(0, 10).split('-');
  return m && d ? `${d}.${m}.` : null;
}

function tagKurz(ymd: string): string {
  const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(ymd).slice(8, 10);
  return d.toLocaleDateString('de-DE', { weekday: 'short' });
}

export default function WellnessBewegung() {
  const { daten, laedt, neuLaden } = useWellness();
  const navigate = useNavigate();
  const tage = daten.trendTage ?? daten.tage;
  const [detail, setDetail] = useState<'schritte' | 'etagen' | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);

  const letzte7 = useMemo(() => tage.slice(-7), [tage]);
  const heute = useMemo(() => [...tage].reverse().find((t) => t.steps != null) ?? null, [tage]);

  const schnittSchritte = mittel(tage.map((t) => t.steps));
  const schnittEtagen = mittel(tage.map((t) => t.floors));
  const summeSchritte = summe(tage.map((t) => t.steps));
  const summeEtagen = summe(tage.map((t) => t.floors));

  const besteTag = useMemo(
    () =>
      [...tage].filter((t) => t.steps != null).sort((a, b) => (b.steps ?? 0) - (a.steps ?? 0))[0] ??
      null,
    [tage],
  );

  const quelleText = daten.quelle === 'garmin' ? 'Uhr (Garmin)' : 'Intervals.icu';

  /* Ladeform in der Gestalt der Seite. */
  if (laedt && !heute) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Skelett hoehe={20} breite="30%" />
        <Skelett hoehe={140} radius={26} />
        <Skelett hoehe={132} radius={18} />
        <div className="p-raster p-raster--2">
          {[0, 1, 2, 3].map((i) => (
            <Skelett key={i} hoehe={78} />
          ))}
        </div>
      </div>
    );
  }

  if (!daten.verfuegbar.schritte && !heute) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />
        <Karte variante="gross">
          {daten.lastError ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={17} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 620 }}>Schrittdaten nicht erreichbar</p>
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
              symbol={<Footprints size={20} />}
              titel="Noch keine Schrittdaten"
              text="Die Uhr muss Schritte aufzeichnen und hochladen. Danach stehen Tageswert, Woche und Verlauf hier."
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

  const schritteHeute = heute?.steps != null ? Number(heute.steps) : null;
  const imZiel =
    schnittSchritte != null && schritteHeute != null ? schritteHeute >= schnittSchritte : null;

  /**
   * Reine Schrittstrecke. Garmins `distanceMeters` ist die Tagesdistanz inklusive
   * Aktivitaeten (Radfahren, Laufen) und deshalb kein Maß fuer die Schritte —
   * am 30.11. standen dort 18,8 km bei 1.609 Schritten. Wir rechnen die Strecke
   * aus der Schrittlaenge und nennen die Aktivitaetsdistanz getrennt.
   */
  const schrittdistanzKm =
    heute?.distanceMeters != null &&
    schritteHeute != null &&
    schritteHeute > 0 &&
    Number(heute.distanceMeters) / schritteHeute <= 1.2
      ? Number(heute.distanceMeters) / 1000
      : schritteHeute != null
        ? (schritteHeute * 0.75) / 1000
        : null;

  const wochenKapseln = letzte7.map((t) => ({
    ymd: t.date,
    label: tagKurz(t.date),
    wert: t.steps != null ? Number(t.steps) : null,
    istHeute: t.date === tage[tage.length - 1]?.date,
    titel: `${kurzDatum(t.date) ?? t.date}: ${t.steps != null ? `${zahl(Number(t.steps))} Schritte` : 'keine Daten'}`,
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />

      {/* 1 — Heute: Schritte als Held-Kennzahl */}
      <Karte variante="gross">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <Kennzahl
            held
            label="Schritte · heute"
            wert={schritteHeute != null ? zahl(schritteHeute) : '—'}
            fuss={
              schnittSchritte != null
                ? `${imZiel ? 'Über' : 'Unter'} deinem Schnitt von ${zahl(schnittSchritte)}`
                : 'Noch keine Daten für heute'
            }
            farbe={imZiel === false ? 'var(--warn)' : undefined}
          />
          <Badge ton={imZiel == null ? 'neutral' : imZiel ? 'gut' : 'warn'}>
            <Footprints size={11} aria-hidden />
            {imZiel == null ? 'kein Vergleich' : imZiel ? 'über Ø' : 'unter Ø'}
          </Badge>
        </div>
        <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted)' }}>
          {quelleText} · Datenstand {kurzDatum(heute?.date) ?? 'unbekannt'}
        </p>
      </Karte>

      {/* Woche als Kapseln */}
      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <Kennzahl
            label="Letzte 7 Tage"
            wert={schnittSchritte != null ? zahl(schnittSchritte) : '—'}
            einheit="/ Tag"
            fuss="Ø Schritte"
          />
          <Badge ton="neutral">{summeSchritte != null ? `${zahl(summeSchritte)} gesamt` : 'keine Summe'}</Badge>
        </div>
        <Kapseln tage={wochenKapseln} schnitt={schnittSchritte} onWaehlen={setTagOffen} />
      </Karte>

      {/* Alles, was den Tag ausmacht — nicht nur die Schrittzahl */}
      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl
            label="Etagen"
            wert={heute?.floors != null ? String(Math.round(Number(heute.floors))) : '—'}
            fuss={
              schnittEtagen != null && heute?.floors != null
                ? `Ø ${Math.round(schnittEtagen)}`
                : 'keine Etagen aufgezeichnet'
            }
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Strecke"
            wert={schrittdistanzKm != null ? schrittdistanzKm.toFixed(1) : '—'}
            einheit="km"
            fuss={
              heute?.distanceMeters != null && Number(heute.distanceMeters) / 1000 > (schrittdistanzKm ?? 0) * 1.3
                ? `${(Number(heute.distanceMeters) / 1000).toFixed(1)} km mit Sport`
                : 'aus Schritten'
            }
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Aktive kcal"
            wert={heute?.activeCalories != null ? zahl(Number(heute.activeCalories)) : '—'}
            fuss={
              heute?.totalCalories != null
                ? `${zahl(Number(heute.totalCalories))} gesamt`
                : 'kein Verbrauch geliefert'
            }
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Bester Tag"
            wert={besteTag?.steps != null ? zahl(Number(besteTag.steps)) : '—'}
            fuss={besteTag ? kurzDatum(besteTag.date) ?? undefined : 'noch kein Tag mit Wert'}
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
          <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>Schritte</p>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>pro Tag</span>
        </div>
        <VerlaufsDiagramm
          punkte={letzte7.map((t) => ({ datum: t.date, wert: t.steps ?? null }))}
          sollBand={null}
          gleitendesBand={{ fenster: regelnFuer('schritte', null).gleitend ?? 5 }}
          bewerten={(w) =>
            regelnFuer('schritte', mittel(letzte7.map((t) => t.steps))).bewerten(
              w,
              mittel(letzte7.map((t) => t.steps)),
            )
          }
          formatieren={(v) => zahl(v)}
          hoehe={120}
          titel="Schritte"
        />
      </Karte>

      <Karte>
        {[...letzte7].reverse().map((t) => (
          <Zeile
            key={t.date}
            titel={tagKurz(t.date)}
            neben={`${kurzDatum(t.date) ?? t.date} · Etagen ${
              t.floors != null ? Math.round(Number(t.floors)) : '—'
            }`}
            wert={t.steps != null ? zahl(Number(t.steps)) : '—'}
            onClick={() => setTagOffen(t.date)}
          />
        ))}
      </Karte>

      {/* 3 — Letzte 30 Tage */}
      <Abschnitt
        titel="Letzte 30 Tage"
        aktion={
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              {summeSchritte ? `${zahl(summeSchritte)} Schritte` : 'keine Summe'}
            </span>
            <Pille
              aktiv={detail === 'schritte'}
              onClick={() => setDetail(detail === 'schritte' ? null : 'schritte')}
              style={{ minHeight: 44, padding: '0 12px' }}
            >
              Schritte
            </Pille>
            <Pille
              aktiv={detail === 'etagen'}
              onClick={() => setDetail(detail === 'etagen' ? null : 'etagen')}
              style={{ minHeight: 44, padding: '0 12px' }}
            >
              Etagen
            </Pille>
          </div>
        }
      />

      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>Schritte</p>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>pro Tag</span>
        </div>
        <VerlaufsDiagramm
          punkte={tage.map((t) => ({ datum: t.date, wert: t.steps ?? null }))}
          sollBand={null}
          gleitendesBand={{ fenster: regelnFuer('schritte', null).gleitend ?? 5 }}
          bewerten={(w) => regelnFuer('schritte', schnittSchritte).bewerten(w, schnittSchritte)}
          formatieren={(v) => zahl(v)}
          hoehe={130}
          titel="Schritte"
        />
      </Karte>

      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl label="Ø Schritte" wert={schnittSchritte != null ? zahl(schnittSchritte) : '—'} fuss="pro Tag" />
        </Karte>
        <Karte>
          <Kennzahl label="Ø Etagen" wert={schnittEtagen != null ? zahl(schnittEtagen) : '—'} fuss="pro Tag" />
        </Karte>
        <Karte>
          <Kennzahl label="Bester Tag" wert={besteTag?.steps != null ? zahl(Number(besteTag.steps)) : '—'} fuss={kurzDatum(besteTag?.date) ?? undefined} />
        </Karte>
        <Karte>
          <Kennzahl
            label="Ø Distanz"
            wert={schnittSchritte != null ? ((schnittSchritte * 0.75) / 1000).toFixed(1) : '—'}
            einheit="km"
            fuss="aus Schritten"
          />
        </Karte>
      </div>

      {(summeEtagen ?? 0) > 0 && (
        <Karte variante="zwei">
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
            Insgesamt {zahl(summeSchritte ?? 0)} Schritte und {zahl(summeEtagen ?? 0)} Etagen im Zeitraum.
          </p>
        </Karte>
      )}

      {detail === 'schritte' && (
        <KennzahlSheet
          def={{
            key: 'schritte',
            titel: 'Schritte',
            format: (v) => zahl(v),
            hoeherBesser: true,
            art: 'schritte',
            hinweis: 'Alltagsbewegung pro Tag.',
          }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.steps ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'etagen' && (
        <KennzahlSheet
          def={{
            key: 'etagen',
            titel: 'Etagen',
            hoeherBesser: true,
            art: 'etagen',
            hinweis: 'Erstiegene Etagen pro Tag.',
          }}
          punkte={tage.map((t) => ({ datum: t.date, wert: t.floors ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {tagOffen && (() => {
        const t = tage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail
            tag={t}
            aktivitaeten={daten.aktivitaeten}
            fokus="bewegung"
            onClose={() => setTagOffen(null)}
          />
        ) : null;
      })()}
    </div>
  );
}
