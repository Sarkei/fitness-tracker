/**
 * Health: Herz & Körper.
 *
 * Aufbau wie im Schlaf-Bereich: heute groß, dann 7 Tage (Diagramme +
 * anklickbare Liste), dann 30 Tage mit Verlauf und Durchschnitten.
 * Kein Zeitraum-Filter.
 */

import { useMemo, useState } from 'react';
import { Activity, Heart, Wind } from 'lucide-react';
import { Card } from '@/src/simple/ui';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet } from './KennzahlSheet';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer } from '@/src/lib/wellnessBewertung';
import { Tagesdetail } from './Tagesdetail';
import { Abschnitt, TagesHero, WerteGitter, WochenListe } from './HealthBausteine';
import { letzter, mittel } from '@/src/lib/wellness';

type Detail = 'hrv' | 'puls' | 'gewicht' | 'spo2' | 'vo2max';

export default function WellnessKoerper() {
  const { daten } = useWellness();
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

  if (!daten.verfuegbar.hrv && hrvJetzt == null && pulsJetzt == null) {
    return (
      <div className="space-y-4">
        <WellnessToolbar />
        <Card className="p-5">
          <p className="text-sm text-[var(--muted)]">
            Für diesen Zeitraum liegen keine Körperwerte vor. Die Uhr muss HRV, Ruhepuls
            oder Sauerstoff aufgezeichnet haben.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <WellnessToolbar />

      {/* 1 — Heute: HRV als wichtigster Wert */}
      <TagesHero
        titel="HRV"
        icon={<Heart className="h-3.5 w-3.5" />}
        wert={hrvJetzt != null ? String(Math.round(hrvJetzt)) : '—'}
        einheit={hrvJetzt != null ? 'ms' : undefined}
        zusatz={
          pulsJetzt != null
            ? `Ruhepuls ${Math.round(pulsJetzt)} bpm${hrvTrend != null ? ` · HRV ${hrvTrend >= 0 ? '+' : ''}${hrvTrend.toFixed(1)} zur Vorwoche` : ''}`
            : 'Noch keine Werte für heute'
        }
        farbe={
          hrvSchnitt != null && hrvJetzt != null && hrvJetzt < hrvSchnitt * 0.85
            ? 'var(--warn)'
            : 'var(--accent)'
        }
      />

      {/* Alle Koerperwerte des Tages auf einen Blick */}
      <WerteGitter
        werte={[
          {
            label: 'Ruhepuls',
            wert: pulsJetzt != null ? String(Math.round(pulsJetzt)) : '—',
            einheit: 'bpm',
            hinweis: pulsSchnitt != null ? `Ø ${Math.round(pulsSchnitt)}` : undefined,
            farbe:
              pulsSchnitt != null && pulsJetzt != null && pulsJetzt > pulsSchnitt + 5
                ? 'var(--warn)'
                : undefined,
          },
          {
            label: 'SpO₂',
            wert: spo2Jetzt != null ? String(Math.round(spo2Jetzt)) : '—',
            einheit: '%',
            hinweis: spo2Jetzt != null && spo2Jetzt < 95 ? 'unter Richtwert' : 'im Normbereich',
            farbe: spo2Jetzt != null && spo2Jetzt < 95 ? 'var(--warn)' : undefined,
          },
          {
            label: 'VO₂max',
            wert: vo2Jetzt != null ? vo2Jetzt.toFixed(1) : '—',
            hinweis: 'Ausdauerwert',
          },
          {
            label: 'Gewicht',
            wert: gewichtJetzt != null ? gewichtJetzt.toFixed(1) : '—',
            einheit: 'kg',
            hinweis: gewichtSchnitt != null ? `Ø ${gewichtSchnitt.toFixed(1)}` : undefined,
          },
          {
            label: 'Atmung',
            wert: atmungJetzt != null ? atmungJetzt.toFixed(1) : '—',
            einheit: '/min',
            hinweis: 'im Schlaf',
          },
          {
            label: 'Puls min–max',
            wert:
              heuteTag?.minHr != null && heuteTag?.maxHr != null
                ? `${Math.round(Number(heuteTag.minHr))}–${Math.round(Number(heuteTag.maxHr))}`
                : '—',
            hinweis: 'gestern bis heute',
          },
        ]}
      />

      {/* 2 — Letzte 7 Tage */}
      <Abschnitt titel="Letzte 7 Tage" hinweis="Tag antippen für Details">
        <Card className="space-y-2 p-4">
          <p className="text-[12px] font-semibold text-[var(--ink)]">HRV</p>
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
        </Card>

        <WochenListe
          zeilen={[...letzte7].reverse().map((t) => ({ datum: t.date }))}
          spalten={[
            {
              titel: 'HRV',
              wert: (d) => {
                const v = letzte7.find((x) => x.date === d)?.hrv;
                return v != null ? String(Math.round(Number(v))) : '—';
              },
            },
            {
              titel: 'Puls',
              wert: (d) => {
                const v = letzte7.find((x) => x.date === d)?.restingHr;
                return v != null ? String(Math.round(Number(v))) : '—';
              },
            },
            {
              titel: 'SpO₂',
              wert: (d) => {
                const v = letzte7.find((x) => x.date === d)?.spo2;
                return v != null ? String(Math.round(Number(v))) : '—';
              },
            },
          ]}
          onTag={setTagOffen}
        />
      </Abschnitt>

      {/* 3 — Letzte 30 Tage */}
      <Abschnitt titel="Letzte 30 Tage" hinweis={`${messtage} Tage mit Werten`}>
        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold text-[var(--ink)]">HRV</p>
            <button
              type="button"
              onClick={() => setDetail('hrv')}
              className="text-[11px] font-semibold text-[var(--accent)]"
            >
              Details
            </button>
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
        </Card>

        <Card className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold text-[var(--ink)]">Ruhepuls</p>
            <button
              type="button"
              onClick={() => setDetail('puls')}
              className="text-[11px] font-semibold text-[var(--accent)]"
            >
              Details
            </button>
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
        </Card>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Ø HRV', wert: hrvSchnitt != null ? `${Math.round(hrvSchnitt)} ms` : '—' },
            { label: 'Ø Puls', wert: pulsSchnitt != null ? `${Math.round(pulsSchnitt)} bpm` : '—' },
            { label: 'Ø SpO₂', wert: spo2Schnitt != null ? `${Math.round(spo2Schnitt)} %` : '—' },
            { label: 'Ø Gewicht', wert: gewichtSchnitt != null ? `${gewichtSchnitt.toFixed(1)} kg` : '—' },
          ].map((k) => (
            <Card key={k.label} className="p-3">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                {k.label}
              </p>
              <p className="mt-0.5 text-[15px] font-semibold tabular-nums text-[var(--ink)]">{k.wert}</p>
            </Card>
          ))}
        </div>
      </Abschnitt>

      {/* Gewicht separat: eigene Messungen, verbundene Linie */}
      {gewichtJetzt != null && (
        <Abschnitt
          titel="Gewicht"
          hinweis={`${tage.filter((t) => t.weight != null && t.weight > 0).length} Messungen`}
        >
          <Card className="space-y-2 p-4">
            <VerlaufsDiagramm
              punkte={tage.map((t) => ({ datum: t.date, wert: t.weight ?? null }))}
              sollBand={null}
              formatieren={(v) => v.toFixed(1)}
              verbinden
              hoehe={110}
              einheit="kg"
              titel="Gewicht"
            />
            <p className="text-[10.5px] leading-relaxed text-[var(--muted)]">
              Die Linie verbindet die Wiegungen — dazwischen wurde nur nicht gewogen.
            </p>
          </Card>
        </Abschnitt>
      )}

      {/* Weitere Werte */}
      {(spo2Jetzt != null || vo2Jetzt != null) && (
        <Abschnitt titel="Weitere Werte">
          <div className="grid grid-cols-2 gap-2">
            {spo2Jetzt != null && (
              <button
                type="button"
                onClick={() => setDetail('spo2')}
                className="rounded-2xl border border-[var(--line)] p-3 text-left transition hover:border-[var(--accent)]"
              >
                <div className="flex items-center gap-1.5">
                  <Wind className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                  <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                    Sauerstoff
                  </p>
                </div>
                <p className="mt-0.5 text-[17px] font-semibold tabular-nums text-[var(--ink)]">
                  {Math.round(spo2Jetzt)} <span className="text-[11px] font-normal">%</span>
                </p>
              </button>
            )}
            {vo2Jetzt != null && (
              <button
                type="button"
                onClick={() => setDetail('vo2max')}
                className="rounded-2xl border border-[var(--line)] p-3 text-left transition hover:border-[var(--accent)]"
              >
                <div className="flex items-center gap-1.5">
                  <Activity className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                  <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                    VO₂max
                  </p>
                </div>
                <p className="mt-0.5 text-[17px] font-semibold tabular-nums text-[var(--ink)]">
                  {Math.round(vo2Jetzt)}
                </p>
              </button>
            )}
          </div>
        </Abschnitt>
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
