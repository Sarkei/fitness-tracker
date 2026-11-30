/**
 * Health: Tagesform — Body Battery, Stress, Readiness und Atmung.
 *
 * Warum eine eigene Seite: Diese vier Werte stehen in Garmin Connect
 * nebeneinander, in dieser App tauchten sie bisher NIRGENDS auf — weder auf
 * einer Unterseite noch in einem Diagramm. Tims Ziel ist, dass niemand mehr zum
 * Ansehen in Garmin Connect muss; dafür müssen genau diese Werte sichtbar sein.
 *
 * Alle Zahlen kommen aus `/api/integrations/intervals/wellness` (Tabelle
 * `garmin_days`), also aus echten Uhr-Daten. Es wird nichts geschätzt: Fehlt ein
 * Wert, steht dort ein Strich.
 */

import { useState } from 'react';
import { Activity, BatteryCharging, Brain, Wind } from 'lucide-react';
import { Card, SectionTitle } from '@/src/simple/ui';
import { useWellness, WellnessToolbar } from './WellnessProvider';
import { Abschnitt, TagesHero, WerteGitter, WochenListe } from './HealthBausteine';
import { Tagesdetail } from './Tagesdetail';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer, berechneBand } from '@/src/lib/wellnessBewertung';
import { mittel } from '@/src/lib/wellness';

/** Stress in Worte fassen (Garmin: 0–25 Ruhe, 26–50 niedrig, 51–75 mittel, 76+ hoch). */
function stressWort(wert: number): string {
  if (wert <= 25) return 'Ruhe';
  if (wert <= 50) return 'niedrig';
  if (wert <= 75) return 'mittel';
  return 'hoch';
}

/** Readiness-Stufe in Worte fassen (Garmin liefert Schlüssel wie MODERATE). */
function readinessText(level: string | null | undefined): string {
  const l = String(level ?? '').toUpperCase();
  if (l.includes('PRIME') || l.includes('HIGH')) return 'Bereit für Belastung';
  if (l.includes('MODERATE')) return 'Normale Belastung möglich';
  if (l.includes('LOW')) return 'Erholung hat Vorrang';
  if (l.includes('POOR')) return 'Körper braucht Ruhe';
  return '—';
}

export default function WellnessTagesform() {
  const { daten, zeitraum } = useWellness();
  const tage = daten.tage;
  const trendTage = daten.trendTage ?? tage;

  const [detail, setDetail] = useState<'battery' | 'stress' | 'readiness' | 'atmung' | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);

  /* Letzte vorhandene Werte (auch wenn heute noch nichts hochgeladen ist). */
  const letzter = [...trendTage].reverse();
  const batteryJetzt = letzter.find((t) => t.bodyBatteryMax != null)?.bodyBatteryMax ?? null;
  const batteryMin = letzter.find((t) => t.bodyBatteryMin != null)?.bodyBatteryMin ?? null;
  const stressJetzt = letzter.find((t) => t.stress != null)?.stress ?? null;
  const stressMax = letzter.find((t) => t.stressMax != null)?.stressMax ?? null;
  const readinessJetzt = letzter.find((t) => t.readiness != null)?.readiness ?? null;
  const readinessLevel = letzter.find((t) => t.readinessLevel != null)?.readinessLevel ?? null;
  const readinessStufe = letzter.find((t) => t.readinessLevel)?.readinessLevel ?? null;
  const atmungJetzt = letzter.find((t) => t.respiration != null)?.respiration ?? null;

  /*
   * Für Diagramme immer die Trendreihe (mindestens 7 Tage), nie den Filter.
   *
   * Bei „Heute" enthält `daten.tage` nur einen Tag — das Diagramm zeigte dann
   * genau einen Punkt und sah kaputt aus. Der Filter bestimmt die Kennzahlen,
   * der Verlauf kommt aus `trendTage`.
   */
  const reiheTage = trendTage.length >= 2 ? trendTage : tage;
  /** Letzte 7 Tage für den Wochenblock. */
  const letzte7 = reiheTage.slice(-7);
  const batteryReihe = reiheTage.map((t) => t.bodyBatteryMax ?? null);
  const stressReihe = reiheTage.map((t) => t.stress ?? null);
  const readinessReihe = reiheTage.map((t) => t.readiness ?? null);
  const atmungReihe = reiheTage.map((t) => t.respiration ?? null);

  const oBattery = mittel(batteryReihe.filter((v): v is number => v != null));
  const oStress = mittel(stressReihe.filter((v): v is number => v != null));
  const oReadiness = mittel(readinessReihe.filter((v): v is number => v != null));
  const oAtmung = mittel(atmungReihe.filter((v): v is number => v != null));

  const hat = (reihe: Array<number | null>) => reihe.some((v) => v != null);
  const nichts = !hat(batteryReihe) && !hat(stressReihe) && !hat(readinessReihe) && !hat(atmungReihe);

  if (nichts) {
    return (
      <Card className="p-5">
        <p className="text-sm text-[var(--text-muted)]">
          Für diesen Zeitraum liegen keine Tagesform-Werte vor. Body Battery, Stress, Readiness und
          Atemfrequenz kommen aus der Garmin-App — verbinde sie unter „Daten & Sync“.
        </p>
      </Card>
    );
  }

  /* Diagramm-Daten für das gewählte Detail. */
  const detailKonfig = {
    battery: {
      titel: 'Body Battery',
      einheit: 'von 100',
      reihe: batteryReihe,
      art: 'bodyBattery' as const,
    },
    stress: {
      titel: 'Stress',
      einheit: 'von 100',
      reihe: stressReihe,
      art: 'stress' as const,
    },
    readiness: {
      titel: 'Trainingsbereitschaft',
      einheit: 'von 100',
      reihe: readinessReihe,
      art: null,
    },
    atmung: {
      titel: 'Atemfrequenz',
      einheit: 'Atemzüge/min',
      reihe: atmungReihe,
      art: 'atemfrequenz' as const,
    },
  } as const;

  const gewaehlt = detail ? detailKonfig[detail] : null;

  return (
    <div className="space-y-6">
      <WellnessToolbar />

      {/* 1 — Heute: Body Battery als wichtigster Wert */}
      <TagesHero
        titel="Body Battery"
        icon={<BatteryCharging className="h-3.5 w-3.5" />}
        wert={batteryJetzt != null ? String(Math.round(batteryJetzt)) : '—'}
        einheit="von 100"
        zusatz={
          stressJetzt != null
            ? `Stress ${Math.round(stressJetzt)}${batteryMin != null ? ` · Tief ${Math.round(batteryMin)}` : ''}`
            : 'Noch keine Werte für heute'
        }
        farbe={batteryJetzt != null && batteryJetzt < 30 ? 'var(--warn)' : 'var(--accent)'}
      />

      {/* Die ganze Tagesform auf einen Blick, nicht nur die Battery */}
      <WerteGitter
        werte={[
          {
            label: 'Battery-Tief',
            wert: batteryMin != null ? String(Math.round(batteryMin)) : '—',
            hinweis: 'niedrigster Stand',
            farbe: batteryMin != null && batteryMin < 20 ? 'var(--warn)' : undefined,
          },
          {
            label: 'Stress',
            wert: stressJetzt != null ? String(Math.round(stressJetzt)) : '—',
            hinweis: stressJetzt != null ? stressWort(Number(stressJetzt)) : undefined,
            farbe: stressJetzt != null && stressJetzt > 50 ? 'var(--warn)' : undefined,
          },
          {
            label: 'Stress-Spitze',
            wert: stressMax != null ? String(Math.round(stressMax)) : '—',
            hinweis: 'höchster Wert',
          },
          {
            label: 'Bereitschaft',
            wert: readinessJetzt != null ? String(Math.round(readinessJetzt)) : '—',
            hinweis: readinessText(readinessLevel),
          },
          {
            label: 'Atmung',
            wert: atmungJetzt != null ? atmungJetzt.toFixed(1) : '—',
            einheit: '/min',
            hinweis: 'im Schlaf',
          },
        ]}
      />

      {/* 2 — Letzte 7 Tage: die vier Karten mit Verlauf */}
      <Abschnitt titel="Letzte 7 Tage" hinweis="Tag antippen für Details">
      <div className="grid gap-3 sm:grid-cols-2">
        {hat(batteryReihe) && (
          <Karte
            icon={<BatteryCharging className="h-3.5 w-3.5" />}
            titel="Body Battery"
            wert={batteryJetzt != null ? String(Math.round(batteryJetzt)) : '—'}
            einheit="von 100"
            zusatz={batteryMin != null ? `Tief ${Math.round(batteryMin)}` : undefined}
            hinweis="Energiereserve über den Tag. Fällt sie tief, war der Tag fordernd."
            aktiv={detail === 'battery'}
            onOeffnen={() => setDetail(detail === 'battery' ? null : 'battery')}
            reihe={batteryReihe.slice(-7)}
            tage={letzte7}
            bewertungArt="bodyBattery"
            bewerten={(w) => regelnFuer('bodyBattery', null).bewerten(w, null)}
            sollBand={
              /* Garmin liefert für Body Battery kein Band — aus dem Verlauf ableiten. */
              regelnFuer('bodyBattery', null).band ??
              (() => { const b = berechneBand(batteryReihe, 10); return b ? { von: b.von, bis: b.bis } : null; })()
            }
            grenzen={{ von: 0, bis: 100 }}
          />
        )}

        {hat(stressReihe) && (
          <Karte
            icon={<Brain className="h-3.5 w-3.5" />}
            titel="Stress"
            wert={stressJetzt != null ? String(Math.round(stressJetzt)) : '—'}
            einheit="von 100"
            zusatz={stressMax != null ? `Hoch ${Math.round(stressMax)}` : undefined}
            hinweis="Tagesdurchschnitt. Unter 25 gilt als entspannt, über 50 als belastet."
            aktiv={detail === 'stress'}
            onOeffnen={() => setDetail(detail === 'stress' ? null : 'stress')}
            reihe={stressReihe.slice(-7)}
            tage={letzte7}
            bewertungArt="stress"
            bewerten={(w) => regelnFuer('stress', null).bewerten(w, null)}
            sollBand={regelnFuer('stress', null).band ?? null}
            grenzen={{ von: 0, bis: 100 }}
          />
        )}

        {hat(readinessReihe) && (
          <Karte
            icon={<Activity className="h-3.5 w-3.5" />}
            titel="Trainingsbereitschaft"
            wert={readinessJetzt != null ? String(Math.round(readinessJetzt)) : '—'}
            einheit="von 100"
            zusatz={readinessText(readinessStufe)}
            hinweis="Garmins Einschätzung, wie belastbar du heute bist."
            aktiv={detail === 'readiness'}
            onOeffnen={() => setDetail(detail === 'readiness' ? null : 'readiness')}
            reihe={readinessReihe.slice(-7)}
            tage={letzte7}
            /* Für Readiness gibt es keine belegten Grenzen — nur neutral einfärben. */
            bewerten={undefined}
            sollBand={null}
            grenzen={{ von: 0, bis: 100 }}
          />
        )}

        {hat(atmungReihe) && (
          <Karte
            icon={<Wind className="h-3.5 w-3.5" />}
            titel="Atemfrequenz"
            wert={atmungJetzt != null ? String(Math.round(atmungJetzt * 10) / 10) : '—'}
            einheit="Atemzüge/min"
            zusatz={oAtmung != null ? `Ø ${Math.round(oAtmung * 10) / 10}` : undefined}
            hinweis="Nachtatmung. 12–20 Atemzüge pro Minute gelten als normal."
            aktiv={detail === 'atmung'}
            onOeffnen={() => setDetail(detail === 'atmung' ? null : 'atmung')}
            reihe={atmungReihe.slice(-7)}
            tage={letzte7}
            bewertungArt="atemfrequenz"
            bewerten={(w) => regelnFuer('atemfrequenz', null).bewerten(w, null)}
            sollBand={regelnFuer('atemfrequenz', null).band ?? null}
            grenzen={{ von: 8, bis: 24 }}
          />
        )}
      </div>

        {/* 7 Tage als Liste — jede Zeile öffnet das Tagesdetail */}
        <WochenListe
          zeilen={[...letzte7].reverse().map((t) => ({ datum: t.date }))}
          spalten={[
            {
              titel: 'Battery',
              wert: (d) => {
                const v = letzte7.find((x) => x.date === d)?.bodyBatteryMax;
                return v != null ? String(Math.round(Number(v))) : '—';
              },
            },
            {
              titel: 'Stress',
              wert: (d) => {
                const v = letzte7.find((x) => x.date === d)?.stress;
                return v != null ? String(Math.round(Number(v))) : '—';
              },
            },
            {
              titel: 'Bereit',
              wert: (d) => {
                const v = letzte7.find((x) => x.date === d)?.readiness;
                return v != null ? String(Math.round(Number(v))) : '—';
              },
            },
          ]}
          onTag={setTagOffen}
        />
      </Abschnitt>

      {/* 3 — Letzte 30 Tage */}
      <Abschnitt titel="Letzte 30 Tage">
        <Card className="space-y-2 p-4">
          <p className="text-[12px] font-semibold text-[var(--ink)]">Body Battery</p>
          <VerlaufsDiagramm
            punkte={reiheTage.map((t) => ({ datum: t.date, wert: t.bodyBatteryMax ?? null }))}
            grenzen={{ von: 0, bis: 100 }}
            gleitendesBand={{ fenster: regelnFuer('bodyBattery', null).gleitend ?? 7 }}
            bewerten={(w) => regelnFuer('bodyBattery', null).bewerten(w, null)}
            formatieren={(v) => String(Math.round(v))}
            hoehe={120}
            titel="Body Battery"
          />
        </Card>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Ø Battery', wert: oBattery != null ? String(Math.round(oBattery)) : '—' },
            { label: 'Ø Stress', wert: oStress != null ? String(Math.round(oStress)) : '—' },
            { label: 'Ø Bereit', wert: oReadiness != null ? String(Math.round(oReadiness)) : '—' },
            { label: 'Ø Atmung', wert: oAtmung != null ? String(Math.round(oAtmung * 10) / 10) : '—' },
          ].map((k) => (
            <Card key={k.label} className="p-3">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
                {k.label}
              </p>
              <p className="mt-0.5 text-[16px] font-semibold tabular-nums text-[var(--ink)]">{k.wert}</p>
            </Card>
          ))}
        </div>
      </Abschnitt>

      {/* Großes Diagramm für die gewählte Kennzahl */}
      {gewaehlt && (
        <Card className="space-y-2 p-5">
          <SectionTitle
            action={
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--simple-accent)]"
              >
                Schließen
              </button>
            }
          >
            {gewaehlt.titel} · Verlauf
          </SectionTitle>
          <VerlaufsDiagramm
            punkte={gewaehlt.reihe.map((wert, i) => ({
              datum: String(reiheTage[i]?.date ?? i),
              wert,
            }))}
            /*
             * Feste Achse je Kennzahl: Body Battery, Stress und Readiness sind
             * Punktzahlen von 0 bis 100, Atmung liegt bei 8–24. Ohne das rechnet
             * das Diagramm aus den Tageswerten und zeigt dann Achsen wie „-4",
             * was bei Stress keinen Sinn ergibt.
             */
            grenzen={
              gewaehlt.art === 'atemfrequenz' ? { von: 8, bis: 24 } : { von: 0, bis: 100 }
            }
            sollBand={gewaehlt.art ? regelnFuer(gewaehlt.art, null).band ?? null : null}
            gleitendesBand={
              gewaehlt.art ? { fenster: regelnFuer(gewaehlt.art, null).gleitend ?? 7 } : null
            }
            bewerten={
              gewaehlt.art
                ? (wert) => regelnFuer(gewaehlt.art!, null).bewerten(wert, null)
                : undefined
            }
            formatieren={(v) => String(Math.round(v))}
            hoehe={150}
            einheit={gewaehlt.einheit}
            titel={gewaehlt.titel}
          />
          <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
            Antippen oder mit dem Finger über das Diagramm fahren zeigt Datum und Wert. Der graue
            Streifen ist der empfohlene Bereich.
          </p>
        </Card>
      )}

      {/* Tagesübersicht der Zeitraumwerte */}
      <Card className="p-5">
        <SectionTitle>Durchschnitt im Zeitraum</SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Body Battery', wert: oBattery != null ? Math.round(oBattery) : '—', einheit: 'max' },
            { label: 'Stress', wert: oStress != null ? Math.round(oStress) : '—', einheit: 'Ø' },
            { label: 'Readiness', wert: oReadiness != null ? Math.round(oReadiness) : '—', einheit: 'Ø' },
            { label: 'Atmung', wert: oAtmung != null ? Math.round(oAtmung * 10) / 10 : '—', einheit: '/min' },
          ].map((k) => (
            <div key={k.label} className="rounded-xl bg-[var(--surface-2)] px-3 py-2">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                {k.label}
              </p>
              <p className="text-[15px] font-semibold tabular-nums text-[var(--ink)]">
                {k.wert}
                <span className="ml-1 text-[10px] font-normal text-[var(--text-muted)]">{k.einheit}</span>
              </p>
            </div>
          ))}
        </div>
      </Card>

      {tagOffen && (() => {
        const t = reiheTage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail
            tag={t}
            aktivitaeten={daten.aktivitaeten}
            fokus="alle"
            onClose={() => setTagOffen(null)}
          />
        ) : null;
      })()}
    </div>
  );
}

/**
 * Kennzahlen-Karte mit Mini-Verlauf im Garmin-Stil.
 *
 * Antippen öffnet den großen Verlauf darunter — dieselbe Bedienung wie in der
 * Garmin-App, wo man auf eine Kachel tippt und den Detailverlauf bekommt.
 */
function Karte({
  icon,
  titel,
  wert,
  einheit,
  zusatz,
  hinweis,
  aktiv,
  onOeffnen,
  reihe,
  tage,
  bewertungArt,
  bewerten,
  sollBand,
  grenzen,
}: {
  icon: React.ReactNode;
  titel: string;
  wert: string;
  einheit: string;
  zusatz?: string;
  hinweis: string;
  aktiv: boolean;
  onOeffnen: () => void;
  reihe: Array<number | null>;
  /** Datum je Wert — für den Tooltip beim Überfahren. */
  tage: Array<{ date: string }>;
  /** Kennzahl-Art — steuert Fensterbreite und Farbe des gleitenden Bands. */
  bewertungArt?: 'bodyBattery' | 'stress' | 'atemfrequenz';
  bewerten?: (wert: number) => 'gut' | 'mittel' | 'schlecht';
  sollBand: { von: number; bis: number } | null;
  /** Feste Achsengrenzen (0–100 bei Punktwerten, sonst Datenbereich). */
  grenzen?: { von: number; bis: number };
}) {
  return (
    <Card className={`space-y-2 p-4 transition ${aktiv ? 'ring-1 ring-[var(--simple-accent)]' : ''}`}>
      <button type="button" onClick={onOeffnen} className="w-full text-left">
        <div className="flex items-center gap-2">
          <span className="text-[var(--simple-accent)]">{icon}</span>
          <p className="text-[12px] font-semibold text-[var(--ink)]">{titel}</p>
          {zusatz && (
            <span className="ml-auto text-[10.5px] tabular-nums text-[var(--text-muted)]">{zusatz}</span>
          )}
        </div>
        <p className="mt-1 text-[26px] font-semibold leading-none tabular-nums text-[var(--ink)]">
          {wert}
          <span className="ml-1.5 text-[11px] font-normal text-[var(--text-muted)]">{einheit}</span>
        </p>
      </button>

      {/*
        Mini-Verlauf mit Achse und Hover.
        Tims Vorgabe: auch in den Karten soll man drüberfahren können und
        ungefähr sehen, wie hoch die Werte liegen. Vorher war der Bereich
        `pointer-events-none` und ohne Achse.
      */}
      <div>
        <VerlaufsDiagramm
          punkte={reihe.map((w, i) => ({ datum: String(tage[i]?.date ?? i), wert: w }))}
          sollBand={sollBand}
          bewerten={bewerten ? (w) => bewerten(w) : undefined}
          formatieren={(v) => String(Math.round(v))}
          /* Höher als vorher, damit Achse und Tooltip-Zeile Platz haben. */
          hoehe={72}
          einheit={einheit}
          titel={titel}
          grenzen={grenzen}
          /* Auch in den Karten das gleitende Band (Tims Vorgabe: überall). */
          gleitendesBand={bewertungArt ? { fenster: regelnFuer(bewertungArt, null).gleitend ?? 7 } : null}
        />
      </div>

      <p className="text-[10.5px] leading-relaxed text-[var(--text-muted)]">{hinweis}</p>
    </Card>
  );
}
