/**
 * Wellness: Übersicht: nur die Tageslage.
 * Schlaf der letzten Nacht, Schritte heute, Form — ein Bild, kein Detail.
 *
 * Gestaltung: Schicht „Puls". Kit-Bausteine und p-Klassen statt Tailwind,
 * Farben nur über CSS-Variablen. Daten, Ableitungen und Handler unverändert.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BatteryCharging,
  ChevronRight,
  Footprints,
  Heart,
  LayoutGrid,
  Moon,
} from 'lucide-react';
import { useWellness, WellnessAktualisieren } from './WellnessProvider';
import { KennzahlSheet, type KennzahlDef, type KennzahlPunkt } from './KennzahlSheet';
import { Tagesdetail } from './Tagesdetail';
import EinheitDetailModal, { type EinheitDaten } from './EinheitDetailModal';
import { alsHHMM, formLabel, heuteWert, juengsterTag, letzterWert, schlafBewertung, schlafStunden } from '@/src/lib/wellness';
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

type Kennzahl = { def: KennzahlDef; punkte: KennzahlPunkt[] };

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

export default function WellnessUebersicht() {
  const { daten, laedt, neuLaden } = useWellness();
  const navigate = useNavigate();
  const tage = daten.tage;
  /** Diagramme und Detail-Sheets: immer mind. 7 Tage, auch bei "Heute". */
  const trendTage = daten.trendTage ?? tage;
  const [offen, setOffen] = useState<string | null>(null);
  const [tagOffen, setTagOffen] = useState<string | null>(null);
  const [einheitOffen, setEinheitOffen] = useState<EinheitDaten | null>(null);

  // Bewusst nur der heutige Tag: fehlt ein Wert, steht „—" statt eines alten Stands.
  const schlafLetzte = schlafStunden(heuteWert(tage, 'sleepSecs'));
  /** Dauer zusaetzlich in hh:mm — Tim will keine Dezimalstunden sehen. */
  const schlafLetzteHHMM = alsHHMM(
    [...tage].reverse().find((t) => t.sleepSecs != null && t.sleepSecs > 0)?.sleepSecs,
  );
  const schlafScore = heuteWert(tage, 'sleepScore');
  const schritte = heuteWert(tage, 'steps');
  const hrv = heuteWert(tage, 'hrv');
  const puls = heuteWert(tage, 'restingHr');
  const tsb = heuteWert(tage, 'tsb');
  const form = formLabel(tsb);

  // Werte, die nur Garmin liefert — Intervals.icu gibt sie nicht her. Die Kacheln
  // erscheinen deshalb nur, wenn die Quelle sie wirklich hat.
  const stress = heuteWert(tage, 'stress');
  const bodyBattery = heuteWert(tage, 'bodyBatteryMax');
  const spo2 = heuteWert(tage, 'spo2');
  const atem = heuteWert(tage, 'respiration');
  /*
   * VO2max und Fitnessalter sind traege Werte: Garmin berechnet sie nur bei
   * Einheiten und schreibt sie fort. `heuteWert` gaebe an trainingsfreien Tagen
   * null — die Kachel bliebe leer, obwohl ein gueltiger Wert vorliegt. Deshalb
   * der letzte gemessene Wert samt Datum.
   */
  const vo2Letzte = letzterWert(tage, 'vo2max');
  const vo2 = vo2Letzte?.wert ?? null;
  const fitnessAlterLetzte = letzterWert(tage, 'fitnessAge');
  const fitnessAlter = fitnessAlterLetzte?.wert ?? null;

  /*
   * Trainingsform: Garmins Trainingsstatus ist die bessere Aussage als der
   * TSB-Wert von Intervals — TSB setzt eine lueckenlose Trainingshistorie
   * voraus, die hier fehlt. Der Status kommt von der Uhr und ist immer da.
   */
  const trainingsStatus =
    [...tage].reverse().find((t) => typeof t.trainingStatus === 'string' && t.trainingStatus)?.trainingStatus ?? null;

  /*
   * Readiness (Trainingsbereitschaft) — Garmins morgendlicher Score.
   * Wird seit dem Login-Abgleich geliefert, fehlte aber in der Oberfläche.
   * Der jüngste Tag mit Wert, nicht der von heute: früh am Morgen ist er oft
   * noch nicht berechnet.
   */
  const readinessLetzte = [...tage]
    .reverse()
    .find((t) => typeof t.readiness === 'number' && t.readiness != null);
  const readiness = readinessLetzte?.readiness ?? null;
  const readinessStufe = readinessLetzte?.readinessLevel ?? null;
  /** Garmins Stufen auf Deutsch. */
  const READINESS_STUFE: Record<string, string> = {
    PRIME: 'Top',
    HIGH: 'Hoch',
    MODERATE: 'Mittel',
    LOW: 'Niedrig',
    POOR: 'Schlecht',
  };
  const gewicht = heuteWert(tage, 'weight');
  const etagen = heuteWert(tage, 'floors');

  /*
   * Garmins Statuswerte auf Deutsch. Garmin liefert sie englisch und in
   * Grossbuchstaben ("STRAINED") — in der Kachel soll das lesbar stehen.
   * Unbekannte Werte werden lesbar gemacht statt verworfen.
   */
  const STATUS_TEXT: Record<string, { text: string; ton: 'gut' | 'warn' | 'schlecht' | 'neutral' }> = {
    PRODUCTIVE: { text: 'Produktiv', ton: 'gut' },
    MAINTAINING: { text: 'Konstant', ton: 'gut' },
    RECOVERY: { text: 'Erholung', ton: 'neutral' },
    STRAINED: { text: 'Belastet', ton: 'schlecht' },
    UNPRODUCTIVE: { text: 'Unproduktiv', ton: 'warn' },
    OVERREACHING: { text: 'Überlastet', ton: 'schlecht' },
    DETRAINING: { text: 'Abbau', ton: 'warn' },
    NO_STATUS: { text: 'Kein Status', ton: 'neutral' },
  };
  const statusAnzeige = trainingsStatus
    ? (STATUS_TEXT[trainingsStatus] ?? {
        text: trainingsStatus.charAt(0) + trainingsStatus.slice(1).toLowerCase(),
        ton: 'neutral' as const,
      })
    : null;

  const formTon = form.tone === 'gut' ? 'gut' : form.tone === 'mittel' ? 'warn' : form.tone === 'schlecht' ? 'schlecht' : 'neutral';

  const naechsteEinheit = daten.aktivitaeten[0];

  /**
   * Kommen die Werte wirklich von heute? Wenn die Quelle seit Tagen nichts liefert,
   * steht in den Kacheln „—". Dann muss hier stehen, warum — sonst wirkt es wie ein Fehler.
   */
  const letzterTag = juengsterTag(tage);
  const heuteIso = new Date().toISOString().slice(0, 10);
  // Entscheidend ist nicht, ob es einen heutigen Eintrag gibt (Schritte kommen oft
  // allein), sondern ob die Körperwerte von heute fehlen.
  const koerperWerteFehlen = hrv == null && schlafLetzte == null && puls == null;
  const werteVeraltet = Boolean(letzterTag);
  // Letzter Tag, an dem es wirklich Körperwerte gab.
  const letzterKoerperTag =
    [...tage].reverse().find((t) => t.hrv != null || t.sleepSecs != null || t.restingHr != null)?.date ?? null;

  // Jede Kachel ist anklickbar und oeffnet den Verlauf dazu.
  const kennzahlen: Record<string, Kennzahl> = {
    schlaf: {
      def: { key: 'schlaf', titel: 'Schlafdauer', einheit: 'h', format: (v) => v.toFixed(1), hoeherBesser: true, art: 'schlafStunden',
        hinweis: 'Nacht für Nacht. Unter 7 Stunden gilt als zu kurz.' },
      punkte: trendTage.map((t) => ({ datum: t.date, wert: schlafStunden(t.sleepSecs) })),
    },
    schritte: {
      def: { key: 'schritte', titel: 'Schritte', format: (v) => Math.round(v).toLocaleString('de-DE'), hoeherBesser: true, art: 'schritte',
        hinweis: 'Alltagsbewegung pro Tag.' },
      punkte: trendTage.map((t) => ({ datum: t.date, wert: t.steps ?? null })),
    },
    hrv: {
      def: { key: 'hrv', titel: 'HRV', einheit: 'ms', hoeherBesser: true, art: 'hrv',
        hinweis: 'Herzfrequenzvariabilität. Sinkt sie über Tage, fehlt Erholung.' },
      punkte: trendTage.map((t) => ({ datum: t.date, wert: t.hrv ?? null })),
    },
    puls: {
      def: { key: 'puls', titel: 'Ruhepuls', einheit: 'bpm', hoeherBesser: false, art: 'ruhepuls',
        hinweis: 'Steigt er bei gleicher Belastung, ist das ein Ermüdungszeichen.' },
      punkte: trendTage.map((t) => ({ datum: t.date, wert: t.restingHr ?? null })),
    },
    form: {
      def: { key: 'form', titel: 'Trainingsform (TSB)', format: (v) => String(Math.round(v)), hoeherBesser: true,
        hinweis: 'Fitness minus Ermüdung. Über 5 heißt frisch, unter -30 überlastet.' },
      punkte: trendTage.map((t) => ({ datum: t.date, wert: t.tsb ?? null })),
    },
  };

  /* Herkunft je Zeile: Quelle und Datenstand, sonst der Grund für „—". */
  const quelleText = daten.quelle === 'garmin' ? 'Garmin' : 'Intervals.icu';
  const stand = kurzDatum(letzterTag);
  const herkunft = (ymd?: string | null, grund = 'kein Wert für heute') =>
    ymd ? `${quelleText} · ${kurzDatum(ymd)}` : grund;

  /** Zahl mit Einheit — Ziffern stehen in Tabellenziffern. */
  const wertMit = (v: string, einheit?: string) => (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 3 }}>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{v}</span>
      {einheit ? <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--muted)' }}>{einheit}</span> : null}
    </span>
  );

  const wochenKapseln = trendTage.slice(-7).map((t) => ({
    ymd: t.date,
    label: tagKurz(t.date),
    wert: schlafStunden(t.sleepSecs),
    istHeute: t.date === letzterTag,
    titel: `${kurzDatum(t.date) ?? t.date}: ${alsHHMM(t.sleepSecs) ?? '—'} h Schlaf`,
  }));

  /* Ladeform in der Gestalt der Seite. */
  if (laedt && !letzterTag) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Skelett hoehe={20} breite="30%" />
        <Skelett hoehe={150} radius={26} />
        <Skelett hoehe={130} radius={18} />
        <div className="p-raster p-raster--2">
          {[0, 1, 2, 3].map((i) => (
            <Skelett key={i} hoehe={78} />
          ))}
        </div>
      </div>
    );
  }

  /* Nichts geladen: entweder Fehler mit Wiederholen oder leerer Bestand. */
  if (!letzterTag) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Abschnitt titel="Heute" aktion={<WellnessAktualisieren />} />
        <Karte variante="gross">
          {daten.lastError ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertCircle size={17} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 620 }}>Tageslage nicht erreichbar</p>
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
              symbol={<LayoutGrid size={20} />}
              titel="Noch keine Tageswerte"
              text="Sobald die Uhr synchronisiert, stehen Schlaf, Schritte und Form hier — verbinde sie unter „Daten & Sync“."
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
      {/* Tageslage: Kopf links, Aktualisieren rechts */}
      <Abschnitt titel="Heute" aktion={<WellnessAktualisieren />} />

      {/* Held: die Nacht in einer Kennzahl */}
      <Karte variante="gross">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <Kennzahl
            held
            label="Schlaf · letzte Nacht"
            wert={schlafLetzteHHMM ?? '—'}
            einheit={schlafLetzteHHMM ? 'h' : undefined}
            fuss={
              schlafScore != null
                ? `Score ${Math.round(schlafScore)} · ${schlafBewertung(schlafScore)}`
                : koerperWerteFehlen
                  ? 'keine Schlafdaten für heute'
                  : 'kein Score'
            }
          />
          <Badge ton={statusAnzeige?.ton ?? formTon}>
            <Moon size={11} aria-hidden />
            {statusAnzeige?.text ?? form.text}
          </Badge>
        </div>
        <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted)' }}>
          {quelleText} · Datenstand {stand ?? 'unbekannt'}
        </p>
      </Karte>

      {/* Schlafdauer der Woche als Kapseln */}
      <Karte>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <Kennzahl
            label="Schlafdauer · Woche"
            wert={schlafLetzteHHMM ?? '—'}
            einheit={schlafLetzteHHMM ? 'h' : undefined}
            fuss="letzte Nacht, 7 Nächte im Bild"
          />
          <Knopf variante="still" onClick={() => navigate('/health/schlaf')} style={{ minHeight: 44, padding: '0 10px', fontSize: 12 }}>
            Schlaf öffnen
          </Knopf>
        </div>
        <Kapseln tage={wochenKapseln} onWaehlen={setTagOffen} />
      </Karte>

      {/* Kacheln nach Themen gruppiert statt in einem Block aus 14 Feldern.
          Reihenfolge folgt dem Tagesablauf: erst die Nacht, dann was der Tag
          verbraucht hat, dann Herz und Kreislauf, zuletzt der Körper. */}
      <Abschnitt titel="Schlaf" aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>die letzte Nacht</span>} />
      <Karte>
        <Zeile
          titel="Schlafdauer"
          icon={<Moon size={15} />}
          neben={herkunft(letzterKoerperTag, 'keine Nacht aufgezeichnet')}
          wert={wertMit(schlafLetzteHHMM ?? '—', schlafLetzteHHMM ? 'h' : undefined)}
          onClick={() => navigate('/health/schlaf')}
        />
        <Zeile
          titel="Schlafscore"
          neben={schlafScore != null ? schlafBewertung(schlafScore) : 'kein Score geliefert'}
          wert={wertMit(schlafScore != null ? String(Math.round(schlafScore)) : '—')}
          onClick={() => navigate('/health/schlaf')}
        />
        <Zeile
          titel="HRV"
          icon={<Heart size={15} />}
          neben={herkunft(letzterKoerperTag, 'kein HRV-Wert für heute')}
          wert={wertMit(hrv != null ? String(Math.round(hrv)) : '—', hrv != null ? 'ms' : undefined)}
          onClick={() => navigate('/health/koerper')}
        />
        <Zeile
          titel="Ruhepuls"
          neben={herkunft(letzterKoerperTag, 'kein Ruhepuls für heute')}
          wert={wertMit(puls != null ? String(Math.round(puls)) : '—', puls != null ? 'bpm' : undefined)}
          onClick={() => navigate('/health/koerper')}
        />
      </Karte>

      <Abschnitt titel="Bewegung & Energie" aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>was der Tag verbraucht hat</span>} />
      <Karte>
        <Zeile
          titel="Schritte"
          icon={<Footprints size={15} />}
          neben={herkunft(letzterTag, 'keine Schritte für heute')}
          wert={wertMit(schritte != null ? Math.round(schritte).toLocaleString('de-DE') : '—')}
          onClick={() => navigate('/health/bewegung')}
        />
        <Zeile
          titel="Etagen"
          neben={herkunft(letzterTag, 'keine Etagen für heute')}
          wert={wertMit(etagen != null ? String(Math.round(etagen)) : '—')}
          onClick={() => navigate('/health/bewegung')}
        />
        <Zeile
          titel="Verbrauch"
          neben={(() => {
            const t = [...tage].reverse().find((x) => x.totalCalories != null && x.totalCalories > 0);
            const aktiv = t?.activeCalories != null ? Math.round(t.activeCalories) : null;
            return aktiv != null ? `${aktiv} kcal aktiv` : 'kein Verbrauch geliefert';
          })()}
          wert={(() => {
            const t = [...tage].reverse().find((x) => x.totalCalories != null && x.totalCalories > 0);
            return wertMit(t?.totalCalories != null ? Math.round(t.totalCalories).toLocaleString('de-DE') : '—', 'kcal');
          })()}
          onClick={() => navigate('/health/kalorien')}
        />
        <Zeile
          titel="Body Battery"
          icon={<BatteryCharging size={15} />}
          neben={herkunft(letzterTag, 'keine Battery für heute')}
          wert={wertMit(bodyBattery != null ? String(Math.round(bodyBattery)) : '—')}
          onClick={() => navigate('/health/koerper')}
        />
      </Karte>

      <Abschnitt titel="Herz & Kreislauf" aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Belastung und Erholung</span>} />
      <Karte>
        <Zeile
          titel="Stress"
          neben={herkunft(letzterTag, 'kein Stresswert für heute')}
          wert={wertMit(stress != null ? String(Math.round(stress)) : '—')}
          onClick={() => navigate('/health/koerper')}
        />
        <Zeile
          titel="Sauerstoff"
          neben={herkunft(letzterTag, 'Uhr misst keinen Sauerstoff')}
          wert={wertMit(spo2 != null ? String(Math.round(spo2)) : '—', spo2 != null ? '%' : undefined)}
          onClick={() => navigate('/health/koerper')}
        />
        <Zeile
          titel="Atemfrequenz"
          neben={herkunft(letzterTag, 'keine Atmung für heute')}
          wert={wertMit(atem != null ? String(Math.round(atem)) : '—', atem != null ? '/min' : undefined)}
          onClick={() => navigate('/health/koerper')}
        />
        <Zeile
          titel="Bereitschaft"
          neben={readiness != null ? 'Garmins Score am Morgen' : 'noch nicht berechnet'}
          wert={
            readiness != null
              ? wertMit(String(Math.round(readiness)), readinessStufe ? (READINESS_STUFE[readinessStufe] ?? undefined) : undefined)
              : '—'
          }
          onClick={() => navigate('/health/form')}
        />
      </Karte>

      <Abschnitt titel="Körper & Leistung" aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>langfristige Entwicklung</span>} />
      <Karte>
        <Zeile
          titel="VO₂max"
          icon={<Activity size={15} />}
          neben={herkunft(vo2Letzte?.datum, 'kein VO₂max-Wert')}
          wert={wertMit(vo2 != null ? String(Math.round(vo2)) : '—')}
          onClick={() => navigate('/health/form')}
        />
        <Zeile
          titel="Fitnessalter"
          neben={herkunft(fitnessAlterLetzte?.datum, 'kein Fitnessalter')}
          wert={wertMit(fitnessAlter != null ? String(Math.round(fitnessAlter)) : '—', fitnessAlter != null ? 'Jahre' : undefined)}
          onClick={() => navigate('/health/form')}
        />
        <Zeile
          titel="Gewicht"
          neben={herkunft(letzterTag, 'keine Wiegung')}
          wert={wertMit(gewicht != null ? String(gewicht) : '—', gewicht != null ? 'kg' : undefined)}
          onClick={() => navigate('/health/koerper')}
        />
      </Karte>

      {/* Trainingsform: Status von der Uhr, sonst TSB */}
      <Abschnitt titel="Trainingsform" aktion={<span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{statusAnzeige ? 'von der Uhr' : tsb != null ? `TSB ${Math.round(tsb)}` : 'keine Daten'}</span>} />
      <Karte>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Kennzahl
            label="Status"
            wert={<span style={{ color: 'var(--ink)' }}>{statusAnzeige?.text ?? form.text}</span>}
            fuss={statusAnzeige ? 'Garmin Trainingsstatus' : 'aus der Belastungsbilanz'}
          />
          <Badge ton={statusAnzeige?.ton ?? formTon}>{statusAnzeige ? 'Uhr' : 'TSB'}</Badge>
        </div>
        <Zeile
          titel="Belastung im Detail"
          neben="Fitness, Ermüdung und Form"
          wert={<ChevronRight size={16} style={{ color: 'var(--muted)' }} aria-hidden />}
          zu="/health/form"
        />
      </Karte>

      {naechsteEinheit && (
        <>
          <Abschnitt titel="Letzte Einheit" />
          <Karte>
            <Zeile
              titel={naechsteEinheit.name ?? naechsteEinheit.type ?? 'Einheit'}
              neben={[
                String(naechsteEinheit.start_date_local ?? '').slice(0, 10),
                naechsteEinheit.distance ? `${(naechsteEinheit.distance / 1000).toFixed(1)} km` : '',
                naechsteEinheit.moving_time ? `${Math.round(naechsteEinheit.moving_time / 60)} min` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              wert={<ChevronRight size={16} style={{ color: 'var(--muted)' }} aria-hidden />}
              onClick={() => {
                const ziel = `/einheit/${encodeURIComponent(String((naechsteEinheit as { id?: string }).id ?? ''))}`;
                navigate(ziel);
              }}
            />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <Knopf variante="rand" onClick={() => navigate('/health/aktivitaeten')}>
                Alle Aktivitäten
              </Knopf>
            </div>
          </Karte>
        </>
      )}

      {/* Wege in die Tiefe */}
      <Abschnitt titel="Weiter" />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[
          { to: '/health/schlaf', label: 'Schlaf', icon: Moon },
          { to: '/health/aktivitaeten', label: 'Aktivitäten', icon: Activity },
          { to: '/health/koerper', label: 'Herz & Körper', icon: Heart },
          { to: '/health/bewegung', label: 'Bewegung', icon: Footprints },
        ].map(({ to, label, icon: Icon }) => (
          <Pille key={to} onClick={() => navigate(to)} style={{ minHeight: 44, padding: '0 14px' }}>
            <Icon size={13} aria-hidden />
            {label}
          </Pille>
        ))}
      </div>

      {koerperWerteFehlen && werteVeraltet && (
        <Karte variante="zwei">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <AlertCircle size={16} style={{ color: 'var(--warn)', flexShrink: 0, marginTop: 2 }} aria-hidden />
            <div>
              <Badge ton="warn">Werte fehlen für heute</Badge>
              <p style={{ margin: '8px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
                Für heute liegen noch keine Schlaf-, HRV- oder Pulsdaten vor. Letzter Stand:{' '}
                {letzterKoerperTag ? letzterKoerperTag.split('-').reverse().slice(0, 2).join('.') : 'unbekannt'}.
                Sobald deine Uhr die Nacht synchronisiert hat, erscheinen sie hier.
              </p>
            </div>
          </div>
        </Karte>
      )}

      {daten.nichtVerfuegbar.length > 0 && (
        <Karte variante="zwei">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <AlertCircle size={16} style={{ color: 'var(--muted)', flexShrink: 0, marginTop: 2 }} aria-hidden />
            <div>
              <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
                {daten.quelle === 'garmin'
                  ? `Deine Uhr liefert ${daten.nichtVerfuegbar.join(', ')} nicht — für diese Werte misst das Gerät nicht.`
                  : `Intervals.icu gibt ${daten.nichtVerfuegbar.join(', ')} nicht weiter — verbinde Garmin im Profil für diese Werte.`}
              </p>
              <Knopf variante="rand" onClick={() => navigate('/profile')} style={{ marginTop: 12 }}>
                Garmin verbinden
              </Knopf>
            </div>
          </div>
        </Karte>
      )}

      {offen && kennzahlen[offen] && (
        <KennzahlSheet
          def={kennzahlen[offen].def}
          punkte={kennzahlen[offen].punkte}
          onClose={() => setOffen(null)}
          onTag={(datum) => setTagOffen(datum)}
        />
      )}

      {tagOffen && (() => {
        const t = tage.find((x) => x.date === tagOffen);
        return t ? (
          <Tagesdetail tag={t} aktivitaeten={daten.aktivitaeten} onClose={() => setTagOffen(null)} />
        ) : null;
      })()}

      <EinheitDetailModal einheit={einheitOffen} onClose={() => setEinheitOffen(null)} />
    </div>
  );
}
