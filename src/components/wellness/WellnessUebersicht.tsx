/**
 * Wellness: Übersicht: nur die Tageslage.
 * Schlaf der letzten Nacht, Schritte heute, Form — ein Bild, kein Detail.
 */

import { useState, type ReactNode } from 'react';
import { Moon, Footprints, Heart, Activity, ChevronRight, AlertCircle } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Card } from '@/src/simple/ui';
import { useWellness, WellnessAktualisieren } from './WellnessProvider';
import { KennzahlSheet, KlickKachel, type KennzahlDef, type KennzahlPunkt } from './KennzahlSheet';
import { Tagesdetail } from './Tagesdetail';
import EinheitDetailModal, { type EinheitDaten } from './EinheitDetailModal';
import { alsHHMM, formLabel, heuteWert, juengsterTag, letzterWert, schlafBewertung, schlafStunden } from '@/src/lib/wellness';

type Kennzahl = { def: KennzahlDef; punkte: KennzahlPunkt[] };


/**
 * Themenblock auf der Wellness-Uebersicht: Trennlinie, Ueberschrift, kurzer
 * Satz, darunter die Kacheln im Raster. Gleiche Optik wie im Integrationen-Tab.
 */
function Gruppe({
  titel,
  hinweis,
  children,
}: {
  titel: string;
  hinweis: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-baseline gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--foreground)]">
          {titel}
        </h3>
        <span className="h-px flex-1 bg-[var(--border-muted)]" />
        <span className="text-[10px] text-[var(--text-muted)]">{hinweis}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{children}</div>
    </section>
  );
}

export default function WellnessUebersicht() {
  const { daten } = useWellness();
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
  const STATUS_TEXT: Record<string, { text: string; farbe: string }> = {
    PRODUCTIVE: { text: 'Produktiv', farbe: 'var(--simple-accent)' },
    MAINTAINING: { text: 'Konstant', farbe: 'var(--simple-accent)' },
    RECOVERY: { text: 'Erholung', farbe: '#4a9eda' },
    STRAINED: { text: 'Belastet', farbe: '#dc5a4a' },
    UNPRODUCTIVE: { text: 'Unproduktiv', farbe: '#d98a2b' },
    OVERREACHING: { text: 'Überlastet', farbe: '#dc5a4a' },
    DETRAINING: { text: 'Abbau', farbe: '#d98a2b' },
    NO_STATUS: { text: 'Kein Status', farbe: 'var(--text-muted)' },
  };
  const statusAnzeige = trainingsStatus
    ? (STATUS_TEXT[trainingsStatus] ?? {
        text: trainingsStatus.charAt(0) + trainingsStatus.slice(1).toLowerCase(),
        farbe: 'var(--text-muted)',
      })
    : null;

  const formFarbe =
    form.tone === 'gut'
      ? 'var(--simple-accent)'
      : form.tone === 'mittel'
        ? '#d98a2b'
        : form.tone === 'schlecht'
          ? '#dc5a4a'
          : 'var(--text-muted)';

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

  return (
    <div className="space-y-4">
      {/* Tageslage: Kopf links, Aktualisieren rechts */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
          Heute
        </p>
        <WellnessAktualisieren />
      </div>

      {/*
       * Alle Kacheln gleich aufgebaut: oben die Beschreibung, darunter der Wert.
       * Früher hingen Etagen, Fitnessalter, Schlafscore und Atemfrequenz als
       * Untertext an einer anderen Kachel — jetzt hat jeder Wert sein eigenes Feld.
       */}
      {/*
        Kacheln nach Themen gruppiert statt in einem Block aus 14 Feldern.
        Reihenfolge folgt dem Tagesablauf: erst die Nacht, dann was der Tag
        verbraucht hat, dann Herz und Kreislauf, zuletzt der Körper.
      */}
      <Gruppe titel="Schlaf" hinweis="Die letzte Nacht">
        <KlickKachel
          label="Schlaf"
          value={schlafLetzteHHMM ?? '—'}
          unit="h"
          onClick={() => navigate('/health/schlaf')}
        />
        <KlickKachel
          label="Schlafscore"
          value={schlafScore != null ? Math.round(schlafScore) : '—'}
          onClick={() => navigate('/health/schlaf')}
        />
        <KlickKachel
          label="HRV"
          value={hrv != null ? Math.round(hrv) : '—'}
          unit="ms"
          onClick={() => navigate('/health/koerper')}
        />
        <KlickKachel
          label="Ruhepuls"
          value={puls != null ? Math.round(puls) : '—'}
          unit="bpm"
          onClick={() => navigate('/health/koerper')}
        />
      </Gruppe>

      <Gruppe titel="Bewegung & Energie" hinweis="Was der Tag verbraucht hat">
        <KlickKachel
          label="Schritte"
          value={schritte != null ? Math.round(schritte).toLocaleString('de-DE') : '—'}
          onClick={() => navigate('/health/bewegung')}
        />
        <KlickKachel
          label="Etagen"
          value={etagen != null ? Math.round(etagen) : '—'}
          onClick={() => navigate('/health/bewegung')}
        />
        <KlickKachel
          label="Verbrauch"
          value={
            (() => {
              const t = [...tage].reverse().find((x) => x.totalCalories != null && x.totalCalories > 0);
              return t?.totalCalories != null ? Math.round(t.totalCalories).toLocaleString('de-DE') : '—';
            })()
          }
          unit="kcal"
          hint={
            (() => {
              const t = [...tage].reverse().find((x) => x.totalCalories != null && x.totalCalories > 0);
              const aktiv = t?.activeCalories != null ? Math.round(t.activeCalories) : null;
              return aktiv != null ? `${aktiv} aktiv` : undefined;
            })()
          }
          onClick={() => navigate('/health/kalorien')}
        />
        <KlickKachel
          label="Body Battery"
          value={bodyBattery != null ? Math.round(bodyBattery) : '—'}
          onClick={() => navigate('/health/koerper')}
        />
      </Gruppe>

      <Gruppe titel="Herz & Kreislauf" hinweis="Belastung und Erholung">
        <KlickKachel
          label="Stress"
          value={stress != null ? Math.round(stress) : '—'}
          onClick={() => navigate('/health/koerper')}
        />
        <KlickKachel
          label="Sauerstoff"
          value={spo2 != null ? Math.round(spo2) : '—'}
          unit="%"
          onClick={() => navigate('/health/koerper')}
        />
        <KlickKachel
          label="Atemfrequenz"
          value={atem != null ? Math.round(atem) : '—'}
          unit="/min"
          onClick={() => navigate('/health/koerper')}
        />
      </Gruppe>

      <Gruppe titel="Körper & Leistung" hinweis="Langfristige Entwicklung">
        <KlickKachel
          label="VO₂max"
          value={vo2 != null ? Math.round(vo2) : '—'}
          onClick={() => navigate('/health/form')}
        />
        <KlickKachel
          label="Fitnessalter"
          value={fitnessAlter != null ? Math.round(fitnessAlter) : '—'}
          unit="Jahre"
          onClick={() => navigate('/health/form')}
        />
        {readiness != null && (
          <KlickKachel
            label="Bereitschaft"
            value={Math.round(readiness)}
            unit={readinessStufe ? (READINESS_STUFE[readinessStufe] ?? '') : undefined}
            onClick={() => navigate('/health/form')}
          />
        )}
        {gewicht != null && (
          <KlickKachel label="Gewicht" value={gewicht} unit="kg" onClick={() => navigate('/health/koerper')} />
        )}
      </Gruppe>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('/health/form')}
          className="rounded-2xl border border-[var(--border-muted)] bg-[var(--card-bg)] px-4 py-3 text-left transition hover:border-[var(--simple-accent)]"
        >
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Trainingsform
          </p>
          <p
            className="mt-1 text-[18px] font-semibold leading-none"
            style={{ color: statusAnzeige?.farbe ?? formFarbe }}
          >
            {statusAnzeige?.text ?? form.text}
          </p>
          <p className="mt-1 text-[10.5px] text-[var(--text-muted)]">
            {statusAnzeige ? 'von der Uhr' : tsb != null ? `TSB ${Math.round(tsb)}` : 'keine Daten'}
          </p>
        </button>
        <Link
          to="/health/form"
          className="flex items-center gap-2 rounded-2xl border border-[var(--border-muted)] bg-[var(--card-bg)] px-4 py-3 text-[12.5px] font-semibold text-[var(--foreground)] transition hover:border-[var(--simple-accent)]"
        >
          Belastung
          <ChevronRight className="ml-auto h-3.5 w-3.5 text-[var(--text-muted)]" />
        </Link>
      </div>

      {naechsteEinheit && (
        <div
          role="button"
          tabIndex={0}
          className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--border-muted)] bg-[var(--card-bg)] p-5 transition hover:border-[var(--simple-accent)]"
          onClick={() => navigate(`/einheit/${encodeURIComponent(String((naechsteEinheit as { id?: string }).id ?? ''))}`)}
          onKeyDown={(ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              navigate(`/einheit/${encodeURIComponent(String((naechsteEinheit as { id?: string }).id ?? ''))}`);
            }
          }}
        >
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Letzte Einheit
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-[var(--foreground)]">
              {naechsteEinheit.name ?? naechsteEinheit.type ?? 'Einheit'}
            </p>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {String(naechsteEinheit.start_date_local ?? '').slice(0, 10)} ·{' '}
              {naechsteEinheit.distance ? `${(naechsteEinheit.distance / 1000).toFixed(1)} km` : ''}{' '}
              {naechsteEinheit.moving_time ? `· ${Math.round(naechsteEinheit.moving_time / 60)} min` : ''}
            </p>
          </div>
          <Link
            to="/health/aktivitaeten"
            className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-[var(--simple-accent)]"
          >
            Alle <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        {[
          { to: '/health/schlaf', label: 'Schlaf', icon: Moon },
          { to: '/health/aktivitaeten', label: 'Aktivitäten', icon: Activity },
          { to: '/health/koerper', label: 'Herz & Körper', icon: Heart },
          { to: '/health/bewegung', label: 'Bewegung', icon: Footprints },
        ].map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="flex items-center gap-2 rounded-xl border border-[var(--border-muted)] px-3 py-3 text-[12.5px] font-semibold text-[var(--foreground)] transition hover:border-[var(--simple-accent)]"
          >
            <Icon className="h-4 w-4 text-[var(--simple-accent)]" />
            {label}
            <ChevronRight className="ml-auto h-3.5 w-3.5 text-[var(--text-muted)]" />
          </Link>
        ))}
      </div>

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

      {koerperWerteFehlen && werteVeraltet && (
        <div className="flex items-start gap-2 rounded-xl bg-[#fbbf24]/10 px-3 py-2.5">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#a16207]" />
          <p className="text-[11px] leading-relaxed text-[#a16207]">
            Für heute liegen noch keine Schlaf-, HRV- oder Pulsdaten vor. Letzter Stand:{' '}
            {letzterKoerperTag ? letzterKoerperTag.split('-').reverse().slice(0, 2).join('.') : 'unbekannt'}.
            Sobald deine Uhr die Nacht synchronisiert hat, erscheinen sie hier.
          </p>
        </div>
      )}

      {daten.nichtVerfuegbar.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-gray)] px-3 py-2.5">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
            {daten.quelle === 'garmin'
              ? `Deine Uhr liefert ${daten.nichtVerfuegbar.join(', ')} nicht — für diese Werte misst das Gerät nicht.`
              : `Intervals.icu gibt ${daten.nichtVerfuegbar.join(', ')} nicht weiter — verbinde Garmin im Profil für diese Werte.`}
          </p>
        </div>
      )}

      <EinheitDetailModal einheit={einheitOffen} onClose={() => setEinheitOffen(null)} />
    </div>
  );
}
