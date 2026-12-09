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
 *
 * Gestaltung: Schicht „Puls". Daten, Ableitungen und Handler unverändert.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, AlertCircle, BatteryCharging, Brain, Wind } from 'lucide-react';
import { useWellness, WellnessToolbar } from './WellnessProvider';
import { Tagesdetail } from './Tagesdetail';
import VerlaufsDiagramm from './VerlaufsDiagramm';
import { regelnFuer, berechneBand } from '@/src/lib/wellnessBewertung';
import { mittel } from '@/src/lib/wellness';
import {
  Abschnitt,
  Badge,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';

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

/** Stresswort als Badge-Tönung — das Wort steht immer daneben, nie nur die Farbe. */
function stressTon(wert: number | null): 'gut' | 'warn' | 'schlecht' | 'neutral' {
  if (wert == null) return 'neutral';
  if (wert <= 50) return 'gut';
  if (wert <= 75) return 'warn';
  return 'schlecht';
}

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

export default function WellnessTagesform() {
  const { daten, zeitraum, laedt, neuLaden } = useWellness();
  const navigate = useNavigate();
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
  const batteryTag = letzter.find((t) => t.bodyBatteryMax != null)?.date ?? null;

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

  const quelleText = daten.quelle === 'garmin' ? 'Uhr (Garmin)' : 'Intervals.icu';

  /* Ladeform in der Gestalt der Seite. */
  if (laedt && nichts) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Skelett hoehe={20} breite="30%" />
        <Skelett hoehe={146} radius={26} />
        <div className="p-raster p-raster--2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skelett key={i} hoehe={78} />
          ))}
        </div>
        <Skelett hoehe={150} />
      </div>
    );
  }

  if (nichts) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />
        <Karte variante="gross">
          {daten.lastError ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={17} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 620 }}>Tagesform nicht erreichbar</p>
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
              symbol={<BatteryCharging size={20} />}
              titel="Noch keine Tagesform-Werte"
              text="Body Battery, Stress, Readiness und Atemfrequenz kommen aus der Garmin-App — verbinde sie unter „Daten & Sync“."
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Abschnitt titel="Heute" aktion={<WellnessToolbar />} />

      {/* 1 — Heute: Body Battery als Held-Kennzahl */}
      <Karte variante="gross">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <Kennzahl
            held
            label="Body Battery · letzter Wert"
            wert={batteryJetzt != null ? String(Math.round(batteryJetzt)) : '—'}
            einheit="von 100"
            fuss={
              stressJetzt != null
                ? `Stress ${Math.round(stressJetzt)}${batteryMin != null ? ` · Tief ${Math.round(batteryMin)}` : ''}`
                : 'Noch keine Werte für heute'
            }
            farbe={batteryJetzt != null && batteryJetzt < 30 ? 'var(--warn)' : undefined}
          />
          <Badge ton={stressTon(stressJetzt)}>
            <Brain size={11} aria-hidden />
            {stressJetzt != null ? `Stress ${stressWort(Number(stressJetzt))}` : 'kein Stresswert'}
          </Badge>
        </div>
        <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted)' }}>
          {quelleText} · Datenstand {kurzDatum(batteryTag) ?? 'unbekannt'} · {reiheTage.length} Tage im Verlauf
        </p>
      </Karte>

      {/* Die ganze Tagesform auf einen Blick, nicht nur die Battery */}
      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl
            label="Battery-Tief"
            wert={batteryMin != null ? String(Math.round(batteryMin)) : '—'}
            fuss={batteryMin != null && batteryMin < 20 ? 'sehr niedrig' : 'niedrigster Stand'}
            farbe={batteryMin != null && batteryMin < 20 ? 'var(--warn)' : undefined}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Stress"
            wert={stressJetzt != null ? String(Math.round(stressJetzt)) : '—'}
            fuss={stressJetzt != null ? stressWort(Number(stressJetzt)) : 'kein Tageswert'}
            farbe={stressJetzt != null && stressJetzt > 50 ? 'var(--warn)' : undefined}
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Stress-Spitze"
            wert={stressMax != null ? String(Math.round(stressMax)) : '—'}
            fuss="höchster Wert"
          />
        </Karte>
        <Karte>
          <Kennzahl
            label="Bereitschaft"
            wert={readinessJetzt != null ? String(Math.round(readinessJetzt)) : '—'}
            fuss={readinessText(readinessLevel)}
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
      </div>

      {/* 2 — Letzte 7 Tage: die vier Karten mit Verlauf */}
      <Abschnitt
        titel="Letzte 7 Tage"
        aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Tag antippen für Details</span>}
      />

      <div className="p-raster p-raster--2">
        {hat(batteryReihe) && (
          <TagesformKarte
            icon={<BatteryCharging size={14} />}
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
          <TagesformKarte
            icon={<Brain size={14} />}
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
          <TagesformKarte
            icon={<Activity size={14} />}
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
          <TagesformKarte
            icon={<Wind size={14} />}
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
      <Karte>
        {[...letzte7].reverse().map((t) => (
          <Zeile
            key={t.date}
            titel={tagKurz(t.date)}
            neben={[
              `Battery ${t.bodyBatteryMax != null ? Math.round(Number(t.bodyBatteryMax)) : '—'}`,
              `Stress ${t.stress != null ? Math.round(Number(t.stress)) : '—'}`,
              `Bereit ${t.readiness != null ? Math.round(Number(t.readiness)) : '—'}`,
            ].join(' · ')}
            wert={
              <Badge ton={stressTon(t.stress != null ? Number(t.stress) : null)}>
                {t.stress != null ? stressWort(Number(t.stress)) : '—'}
              </Badge>
            }
            onClick={() => setTagOffen(t.date)}
          />
        ))}
      </Karte>

      {/* 3 — Letzte 30 Tage */}
      <Abschnitt titel="Letzte 30 Tage" />

      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>Body Battery</p>
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Tageshoch</span>
        </div>
        <VerlaufsDiagramm
          punkte={reiheTage.map((t) => ({ datum: t.date, wert: t.bodyBatteryMax ?? null }))}
          grenzen={{ von: 0, bis: 100 }}
          gleitendesBand={{ fenster: regelnFuer('bodyBattery', null).gleitend ?? 7 }}
          bewerten={(w) => regelnFuer('bodyBattery', null).bewerten(w, null)}
          formatieren={(v) => String(Math.round(v))}
          hoehe={120}
          titel="Body Battery"
        />
      </Karte>

      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl label="Ø Battery" wert={oBattery != null ? String(Math.round(oBattery)) : '—'} fuss="von 100" />
        </Karte>
        <Karte>
          <Kennzahl label="Ø Stress" wert={oStress != null ? String(Math.round(oStress)) : '—'} fuss="von 100" />
        </Karte>
        <Karte>
          <Kennzahl label="Ø Bereit" wert={oReadiness != null ? String(Math.round(oReadiness)) : '—'} fuss="von 100" />
        </Karte>
        <Karte>
          <Kennzahl
            label="Ø Atmung"
            wert={oAtmung != null ? String(Math.round(oAtmung * 10) / 10) : '—'}
            einheit="/min"
            fuss="im Schlaf"
          />
        </Karte>
      </div>

      {/* Kennzahlwahl als Pillen — dieselbe Auswahl wie über die Karten */}
      <Abschnitt titel="Verlauf im Detail" />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {([
          { id: 'battery', label: 'Body Battery' },
          { id: 'stress', label: 'Stress' },
          { id: 'readiness', label: 'Bereitschaft' },
          { id: 'atmung', label: 'Atmung' },
        ] as const).map((z) => (
          <Pille
            key={z.id}
            aktiv={detail === z.id}
            onClick={() => setDetail(detail === z.id ? null : z.id)}
            style={{ minHeight: 44 }}
          >
            {z.label}
          </Pille>
        ))}
      </div>

      {gewaehlt && (
        <Karte variante="gross">
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 620 }}>{gewaehlt.titel} · Verlauf</p>
            <Knopf variante="still" onClick={() => setDetail(null)} style={{ minHeight: 44, padding: '0 12px', fontSize: 12.5 }}>
              Schließen
            </Knopf>
          </div>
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
          <p style={{ margin: '10px 0 0', fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)' }}>
            Antippen oder mit dem Finger über das Diagramm fahren zeigt Datum und Wert. Der graue
            Streifen ist der empfohlene Bereich.
          </p>
        </Karte>
      )}

      {/* Tagesübersicht der Zeitraumwerte */}
      <Abschnitt titel="Durchschnitt im Zeitraum" />
      <Karte>
        <div className="p-raster p-raster--2">
          <Kennzahl label="Body Battery" wert={oBattery != null ? String(Math.round(oBattery)) : '—'} einheit="max" fuss="Tageshoch" />
          <Kennzahl label="Stress" wert={oStress != null ? String(Math.round(oStress)) : '—'} einheit="Ø" fuss="Tagesmittel" />
          <Kennzahl label="Readiness" wert={oReadiness != null ? String(Math.round(oReadiness)) : '—'} einheit="Ø" fuss="morgens" />
          <Kennzahl
            label="Atmung"
            wert={oAtmung != null ? String(Math.round(oAtmung * 10) / 10) : '—'}
            einheit="/min"
            fuss="nachts"
          />
        </div>
        <p style={{ margin: '14px 0 0', fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)' }}>
          {quelleText} · {zeitraum === 1 ? 'heute' : `${zeitraum} Tage`} · Datenstand{' '}
          {kurzDatum(reiheTage[reiheTage.length - 1]?.date) ?? 'unbekannt'}
        </p>
      </Karte>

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
 * Antippen des Knopfes öffnet den großen Verlauf darunter — dieselbe Bedienung
 * wie in der Garmin-App, wo man auf eine Kachel tippt und den Detailverlauf
 * bekommt.
 */
function TagesformKarte({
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
    <Karte variante={aktiv ? 'zwei' : 'flach'}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <span style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} aria-hidden>
          {icon}
        </span>
        <Kennzahl label={titel} wert={wert} einheit={einheit} fuss={zusatz} />
      </div>

      {/*
        Mini-Verlauf mit Achse und Hover.
        Tims Vorgabe: auch in den Karten soll man drüberfahren können und
        ungefähr sehen, wie hoch die Werte liegen.
      */}
      <div style={{ marginTop: 10 }}>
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

      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, marginTop: 10 }}>
        <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)', flex: 1 }}>
          {hinweis}
        </p>
        <Knopf
          variante="still"
          onClick={onOeffnen}
          aria-pressed={aktiv}
          aria-label={`${titel}: Verlauf ${aktiv ? 'schließen' : 'öffnen'}`}
          style={{ minHeight: 44, padding: '0 10px', fontSize: 12, flexShrink: 0 }}
        >
          {aktiv ? 'Schließen' : 'Verlauf'}
        </Knopf>
      </div>
    </Karte>
  );
}
