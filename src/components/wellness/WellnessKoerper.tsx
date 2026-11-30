/**
 * Wellness: Herz & Körper. Nur physiologische Tageswerte: HRV, Ruhepuls, Gewicht.
 * Trainingsbelastung steht bewusst woanders (eigener Form-Bereich).
 */

import { useState } from 'react';
import { Heart } from 'lucide-react';
import { Card, Sparkline } from '@/src/simple/ui';
import { WellnessToolbar, useWellness } from './WellnessProvider';
import { KennzahlSheet, KlickKachel } from './KennzahlSheet';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { berechneBand, regelnFuer } from '@/src/lib/wellnessBewertung';
import { Tagesdetail, TagesZeile } from './Tagesdetail';
import { letzter, mittel, zeitraumWert } from '@/src/lib/wellness';

export default function WellnessKoerper() {
  const { daten, zeitraum } = useWellness();
  const tage = daten.tage;
  /*
   * Diagramme rechnen mit `trendTage` (immer >= 7 Tage), nicht mit `tage`.
   * Bei "Heute" enthaelt `tage` nur einen Tag — die Kurven waeren leer.
   */
  const trendTage = daten.trendTage ?? tage;
  const nurHeute = zeitraum === 1;

  // Garmin-Werte, die Intervals nicht liefert.
  const spo2Reihe = tage.filter((t) => t.spo2 != null).map((t) => t.spo2 as number);
  const spo2Jetzt = [...tage].reverse().find((t) => t.spo2 != null)?.spo2 ?? null;
  const spo2Schnitt = spo2Reihe.length ? mittel(spo2Reihe) : null;
  const vo2Jetzt = [...tage].reverse().find((t) => t.vo2max != null)?.vo2max ?? null;
  const alterJetzt = [...tage].reverse().find((t) => t.fitnessAge != null)?.fitnessAge ?? null;
  const hrvStatus = [...tage].reverse().find((t) => t.hrvStatus)?.hrvStatus ?? null;
  const [detail, setDetail] = useState<'hrv' | 'puls' | 'gewicht' | 'spo2' | 'vo2max' | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);

  /*
   * Nur echte Messwerte in die Kurve, nicht `?? 0`: jeder Tag ohne HRV/Puls
   * wurde als 0 eingetragen, die Linie sackte auf null und sah aus wie ein
   * Einbruch, der nie gemessen wurde.
   */
  const hrv = trendTage.map((t) => t.hrv).filter((v): v is number => v != null);
  const puls = trendTage.map((t) => t.restingHr).filter((v): v is number => v != null);
  const gewichtWerte = trendTage.map((t) => t.weight ?? 0).filter((g) => g > 0);
  const gewichtSchnitt = gewichtWerte.length ? mittel(gewichtWerte) : null;

  const hrvSchnitt = mittel(tage.map((t) => t.hrv));
  const pulsSchnitt = mittel(tage.map((t) => t.restingHr));
  const hrvJetzt = letzter(tage, 'hrv');
  const pulsJetzt = letzter(tage, 'restingHr');
  const gewichtJetzt = [...tage].reverse().find((t) => t.weight != null && t.weight > 0)?.weight ?? null;

  /*
   * Kachelwert je Zeitraum: bei „Heute" der Tageswert, bei 7/14/30/90 nur der
   * Durchschnitt — kein Tageswert daneben (Tims Vorgabe).
   */
  const hrvKachel = zeitraumWert(zeitraum, hrvJetzt, hrvSchnitt);
  const pulsKachel = zeitraumWert(zeitraum, pulsJetzt, pulsSchnitt);
  const spo2Kachel = zeitraumWert(zeitraum, spo2Jetzt, spo2Schnitt);
  const gewichtKachel = zeitraumWert(zeitraum, gewichtJetzt, gewichtSchnitt);
  const messtage = tage.filter(
    (t) => t.hrv != null || t.restingHr != null || t.spo2 != null || (t.weight != null && t.weight > 0),
  ).length;

  // Trend: letzte 7 Tage gegen die 7 davor — aus dem Verlauf, nicht aus dem Filter.
  const hrvTrend = (() => {
    const mitHrv = trendTage.filter((t) => t.hrv != null);
    const a = mittel(mitHrv.slice(-7).map((t) => t.hrv));
    const b = mittel(mitHrv.slice(-14, -7).map((t) => t.hrv));
    if (a == null || b == null) return null;
    return a - b;
  })();

  return (
    <div className="space-y-4">
      <WellnessToolbar />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KlickKachel
          label={nurHeute ? 'HRV' : 'Ø HRV'}
          value={hrvKachel != null ? Math.round(hrvKachel) : '—'}
          unit="ms"
          hint={
            !nurHeute
              ? `${messtage} Tage`
              : hrvTrend != null
                ? `${hrvTrend >= 0 ? '+' : ''}${hrvTrend.toFixed(1)} zu Vorwoche`
                : 'kein Trend'
          }
          onClick={() => setDetail('hrv')}
        />
        <KlickKachel
          label={nurHeute ? 'Ruhepuls' : 'Ø Ruhepuls'}
          value={pulsKachel != null ? Math.round(pulsKachel) : '—'}
          unit="bpm"
          hint={nurHeute ? (pulsSchnitt != null ? `Ø ${Math.round(pulsSchnitt)}` : 'keine Daten') : `${messtage} Tage`}
          onClick={() => setDetail('puls')}
        />
        <KlickKachel
          label={nurHeute ? 'Gewicht' : 'Ø Gewicht'}
          value={gewichtKachel != null ? gewichtKachel.toFixed(1) : '—'}
          unit="kg"
          hint={gewichtWerte.length ? `${gewichtWerte.length} Messungen` : 'keine Daten'}
          onClick={() => setDetail('gewicht')}
        />
        {spo2Jetzt != null && (
          <KlickKachel
            label={nurHeute ? 'Sauerstoff' : 'Ø Sauerstoff'}
            value={spo2Kachel != null ? Math.round(spo2Kachel) : '—'}
            unit="%"
            hint={nurHeute && spo2Schnitt != null ? `Ø ${Math.round(spo2Schnitt)}` : undefined}
            /* Eigener Verlauf — vorher landete die Kachel beim HRV-Diagramm. */
            onClick={() => setDetail('spo2')}
          />
        )}
        {vo2Jetzt != null && (
          <KlickKachel
            label="VO₂max"
            value={Math.round(vo2Jetzt)}
            hint={alterJetzt != null ? `Alter ${Math.round(alterJetzt)}` : undefined}
            onClick={() => setDetail('vo2max')}
          />
        )}
        {hrvStatus && (
          <KlickKachel
            label="HRV-Status"
            value={hrvStatus === 'BALANCED' ? 'Balance' : hrvStatus === 'LOW' ? 'Tief' : hrvStatus === 'HIGH' ? 'Hoch' : hrvStatus}
            
            onClick={() => setDetail('hrv')}
          />
        )}
      </div>

      {/*
        Verlaufs-Karten wie im Tagesform-Bereich: Soll-Band, farbige Punkte,
        Achse und Hover. Vorher standen hier nur nackte Linien ohne Skala, und
        bei „Heute" war die Seite bis auf die Kacheln leer — der „lieblos"-
        Eindruck, den Tim gemeldet hat.
      */}
      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <Heart className="h-3.5 w-3.5 text-[var(--simple-accent)]" />
          <p className="text-[12.5px] font-semibold text-[var(--foreground)]">HRV</p>
        </div>
        <VerlaufsDiagramm
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.hrv ?? null }))}
          sollBand={berechneBand(trendTage.map((t) => t.hrv), 10) ?? null}
          bewerten={(w) => regelnFuer('hrv', hrvSchnitt).bewerten(w, hrvSchnitt)}
          formatieren={(v) => String(Math.round(v))}
          gleitendesBand={{ fenster: regelnFuer('hrv', null).gleitend ?? 7 }}
          hoehe={130}
          einheit="ms"
          titel="HRV"
        />
        <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">
          Sinkt die HRV über mehrere Tage, ist das oft ein Zeichen für zu wenig Erholung.
        </p>
      </Card>

      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <Heart className="h-3.5 w-3.5 text-[var(--simple-accent)]" />
          <p className="text-[12.5px] font-semibold text-[var(--foreground)]">Ruhepuls</p>
        </div>
        <VerlaufsDiagramm
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.restingHr ?? null }))}
          sollBand={berechneBand(trendTage.map((t) => t.restingHr), 10) ?? null}
          bewerten={(w) => regelnFuer('ruhepuls', pulsSchnitt).bewerten(w, pulsSchnitt)}
          formatieren={(v) => String(Math.round(v))}
          gleitendesBand={{ fenster: regelnFuer('ruhepuls', null).gleitend ?? 10 }}
          hoehe={110}
          einheit="bpm"
          titel="Ruhepuls"
        />
        <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">
          Ein steigender Ruhepuls bei gleicher Belastung spricht für Ermüdung oder beginnende Krankheit.
        </p>
      </Card>

      {gewichtWerte.length > 1 && (
        <Card className="space-y-3 p-5">
          <div className="flex items-center gap-2">
            <Heart className="h-3.5 w-3.5 text-[var(--simple-accent)]" />
            <p className="text-[12.5px] font-semibold text-[var(--foreground)]">Gewicht</p>
          </div>
          <VerlaufsDiagramm
            punkte={trendTage.map((t) => ({ datum: t.date, wert: t.weight ?? null }))}
            sollBand={null}
            formatieren={(v) => v.toFixed(1)}
            /* Beim Gewicht die Punkte verbinden: dazwischen hat sich etwas getan. */
            verbinden
            hoehe={110}
            einheit="kg"
            titel="Gewicht"
          />
          <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">
            Nur Tage mit Wiegedaten in der Liste — die Linie verbindet die Messungen.
          </p>
        </Card>
      )}

      {!nurHeute && (
      <Card className="p-5">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
          Tag für Tag
        </p>
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-[var(--card-bg)] text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
              <tr>
                <th className="py-1.5 text-left font-semibold">Datum</th>
                <th className="py-1.5 text-right font-semibold">HRV</th>
                <th className="py-1.5 text-right font-semibold">Puls</th>
                <th className="py-1.5 text-right font-semibold">SpO₂</th>
                <th className="py-1.5 text-right font-semibold">Gewicht</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-muted)]">
              {[...tage].reverse().map((t) => (
                <TagesZeile key={t.date} onClick={() => setTagOffen(t.date)}>
                  <td className="py-1.5 text-[var(--text-muted)]">{t.date}</td>
                  <td className="py-1.5 text-right tabular-nums">{t.hrv != null ? Math.round(t.hrv) : '—'}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {t.restingHr != null ? Math.round(t.restingHr) : '—'}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{t.spo2 != null ? Math.round(t.spo2) : '—'}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {t.weight != null && t.weight > 0 ? t.weight.toFixed(1) : '—'}
                  </td>
                </TagesZeile>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      )}

      {tagOffen && (() => {
        const t = tage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail tag={t} aktivitaeten={daten.aktivitaeten} fokus="koerper" onClose={() => setTagOffen(null)} />
        ) : null;
      })()}

      {detail === 'hrv' && (
        <KennzahlSheet
          def={{ key: 'hrv', titel: 'HRV', einheit: 'ms', hoeherBesser: true, art: 'hrv',
            hinweis: 'Herzfrequenzvariabilität. Sinkt sie über Tage, fehlt Erholung.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.hrv ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'puls' && (
        <KennzahlSheet
          def={{ key: 'puls', titel: 'Ruhepuls', einheit: 'bpm', hoeherBesser: false, art: 'ruhepuls',
            hinweis: 'Steigt er bei gleicher Belastung, ist das ein Ermüdungszeichen.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.restingHr ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'gewicht' && (
        <KennzahlSheet
          def={{ key: 'gewicht', titel: 'Gewicht', einheit: 'kg', format: (v) => v.toFixed(1),
            hinweis: 'Nur an Tagen mit Wiegedaten.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.weight ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'spo2' && (
        <KennzahlSheet
          def={{ key: 'spo2', titel: 'Blutsauerstoff', einheit: '%', format: (v) => String(Math.round(v)),
            hoeherBesser: true, art: 'spo2',
            hinweis: 'Nachtwert der Uhr. Unter 95 % ist auffällig.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.spo2 ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
      {detail === 'vo2max' && (
        <KennzahlSheet
          def={{ key: 'vo2max', titel: 'VO₂max', einheit: 'ml/kg/min',
            format: (v) => v.toFixed(1), hoeherBesser: true, art: 'vo2max',
            hinweis: 'Maximale Sauerstoffaufnahme — ein Maß für die Ausdauerleistung.' }}
          punkte={trendTage.map((t) => ({ datum: t.date, wert: t.vo2max ?? null }))}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}

function MapCard({
  titel,
  werte,
  schnitt,
  einheit,
  hinweis,
}: {
  titel: string;
  werte: number[];
  schnitt: number | null;
  einheit: string;
  hinweis: string;
}) {
  /*
   * Eine Linie braucht mindestens zwei Messungen. Bei nur einem Wert blieb der
   * Diagrammbereich leer — das sah wie ein kaputtes Diagramm aus. Jetzt steht
   * dort, warum nichts zu sehen ist, und der Wert selbst.
   */
  const zuWenig = werte.length < 2;
  return (
    <Card className="space-y-2 p-5">
      <div className="flex items-center gap-2">
        <Heart className="h-3.5 w-3.5 text-[var(--simple-accent)]" />
        <p className="text-[12.5px] font-semibold text-[var(--foreground)]">{titel}</p>
        <span className="ml-auto text-[11px] text-[var(--text-muted)]">
          Ø {schnitt != null ? Math.round(schnitt) : '—'} {einheit}
        </span>
      </div>
      {zuWenig ? (
        <div className="flex h-[80px] items-center justify-center rounded-lg bg-[var(--border-muted)]/25 px-3 text-center">
          <p className="text-[11.5px] leading-relaxed text-[var(--text-muted)]">
            {werte.length === 1
              ? `Nur ein Messwert im Zeitraum (${Math.round(werte[0])} ${einheit}) — für eine Kurve wähle oben einen längeren Zeitraum.`
              : 'Keine Messwerte im Zeitraum.'}
          </p>
        </div>
      ) : (
        <Sparkline values={werte} height={80} einheit={einheit} />
      )}
      <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">{hinweis}</p>
    </Card>
  );
}
