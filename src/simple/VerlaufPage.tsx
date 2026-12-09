/**
 * Vollständiger Trainingsverlauf — alle Einheiten, die es je gab.
 *
 * Warum eine eigene Seite und nicht der Block auf der Trainingsseite: dort
 * stehen aus Gründen der Übersicht nur die letzten 10. Wer ältere Einheiten
 * ansehen will, musste bisher auf die Statistik ausweichen — dort gab es aber
 * keine Details. Diese Seite listet alles, gruppiert nach Monat, und jede Zeile
 * führt zur vollen Detailansicht:
 *  - Einheit von der Uhr → /einheit/<id> (Route, Zonen, Effekt, Diagramme)
 *  - selbst erfasste Einheit → /training (Tagesdetail mit Übungen und Sätzen)
 *
 * Darstellung in der Gestaltungsschicht „Puls": Seitenkopf, Filter als Pillen,
 * je Monat ein Abschnitt mit Zeilen. Suche, Filter, Gruppierung und Summen sind
 * unverändert; nur Hülle, Farben und Abstände kommen aus puls.css und dem Kit.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Dumbbell, RefreshCw, Search, Watch } from 'lucide-react';
import {
  Abschnitt,
  Feld,
  Karte,
  Knopf,
  Leer,
  Pille,
  Seitenkopf,
  Skelett,
  Zeile,
} from '../components/kit/kit';
import { dauerMinuten, formatDay, type WorkoutEntry } from './simpleApi';
import { toYmd } from './analytics';
import { aufSyncFertig } from '../lib/syncStatus';
import { vorratWorkouts } from '@/src/lib/vorladen';
import { strengthVolumeForWorkout } from '@/src/lib/workoutAnalytics';
import type { Workout } from '@/src/types';

type Herkunft = 'alle' | 'uhr' | 'eigene';

/** Reihenfolge der Filterpillen: alles, App, Uhr. */
const HERKUNFT: Array<{ id: Herkunft; label: string }> = [
  { id: 'alle', label: 'Alle' },
  { id: 'eigene', label: 'App' },
  { id: 'uhr', label: 'Uhr' },
];

/**
 * Monatskarten: eine Spalte am Handy (360–430 px), ab Rechnerbreite zwei bis
 * drei Spalten. min(100 %, 340 px) verhindert, dass eine Spur schmaler wird
 * als der Bildschirm — deshalb ohne eigenen Breakpoint.
 */
const MONATSRASTER = {
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
} as const;

/** Filterleiste: am Handy untereinander, ab mittlerer Breite nebeneinander. */
const FILTERRASTER = {
  display: 'grid',
  gap: 10,
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
  alignItems: 'center',
} as const;

/** Monatsname für die Gruppenüberschrift. */
function monatLabel(ymd: string): string {
  const d = new Date(`${ymd.slice(0, 7)}-01T12:00:00`);
  if (Number.isNaN(d.getTime())) return ymd.slice(0, 7);
  return d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
}

/** Zahl deutsch, ohne überflüssige Nullen. */
function zahl(v: number): string {
  return Math.round(v).toLocaleString('de-DE');
}

/** Trainingsvolumen einer Einheit in kg — 0, wenn keine Sätze erfasst sind. */
function volumenKg(w: WorkoutEntry): number {
  const v = strengthVolumeForWorkout(w as unknown as Workout);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
}

export default function VerlaufPage() {
  const navigate = useNavigate();
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>([]);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  const [suche, setSuche] = useState('');
  /** 'alle' | 'uhr' | 'eigene' — Filter nach Herkunft. */
  const [filter, setFilter] = useState<Herkunft>('alle');

  /**
   * Daten holen.
   *
   * Als eigene Funktion, weil sie an zwei Stellen gebraucht wird: beim Öffnen
   * und nach einem Abgleich. Vorher lud die Seite nur einmal beim Mount —
   * Herunterziehen holte zwar neue Daten in die Datenbank, diese Liste blieb
   * aber auf dem alten Stand stehen. Genau deshalb wirkte der Sync folgenlos.
   */
  const laden = useCallback(async () => {
    try {
      const liste = await vorratWorkouts();
      setWorkouts(liste);
      setFehler(null);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Verlauf konnte nicht geladen werden.');
    }
  }, []);

  useEffect(() => {
    void laden().finally(() => setLaedt(false));
    /* Nach einem Abgleich (Pull oder Knopf) neu holen. */
    const abSync = aufSyncFertig(() => void laden());
    return abSync;
  }, [laden]);

  /** Gefiltert und nach Datum absteigend — neueste zuerst. */
  const gefiltert = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return workouts
      .filter((w) => {
        if (filter === 'uhr' && w.source !== 'garmin') return false;
        if (filter === 'eigene' && w.source === 'garmin') return false;
        if (q && !String(w.name ?? '').toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => String(toYmd(b.date)).localeCompare(String(toYmd(a.date))));
  }, [workouts, suche, filter]);

  /** Nach Monat gruppieren, Reihenfolge bleibt erhalten. */
  const gruppen = useMemo(() => {
    const map = new Map<string, WorkoutEntry[]>();
    for (const w of gefiltert) {
      const ymd = toYmd(w.date);
      const schluessel = ymd.slice(0, 7) || 'unbekannt';
      const liste = map.get(schluessel);
      if (liste) liste.push(w);
      else map.set(schluessel, [w]);
    }
    return [...map.entries()].map(([key, liste]) => ({
      key,
      label: key === 'unbekannt' ? 'Ohne Datum' : monatLabel(`${key}-01`),
      liste,
    }));
  }, [gefiltert]);

  /** Gesamtzahlen für den Kopf. */
  const summe = useMemo(() => {
    let minuten = 0;
    let km = 0;
    for (const w of gefiltert) {
      minuten += dauerMinuten(w);
      const d = Number(w.distance_km);
      if (Number.isFinite(d) && d > 0) km += d;
    }
    return { einheiten: gefiltert.length, minuten: Math.round(minuten), km: Math.round(km * 10) / 10 };
  }, [gefiltert]);

  /* --- Zustand 1: lädt — Skelett in Form der Seite ---------------------- */
  if (laedt) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 12 }}>
        <Skelett hoehe={30} breite="40%" />
        <Skelett hoehe={56} radius={18} />
        <div className="p-raster p-raster--3">
          <Skelett hoehe={58} radius={18} />
          <Skelett hoehe={58} radius={18} />
          <Skelett hoehe={58} radius={18} />
        </div>
        <div className="p-raster" style={MONATSRASTER}>
          {[0, 1].map((i) => (
            <Karte key={i}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <Skelett hoehe={12} breite="45%" />
                {[0, 1, 2, 3].map((j) => (
                  <div key={j} style={{ padding: '12px 2px' }}>
                    <Skelett hoehe={16} breite={`${72 - j * 8}%`} />
                  </div>
                ))}
              </div>
            </Karte>
          ))}
        </div>
      </div>
    );
  }

  /* --- Zustand 2: Fehler — Klartext und ein Weg zurück ------------------ */
  if (fehler && workouts.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Seitenkopf augenbraue="Training" titel="Verlauf" />
        <Karte variante="gross">
          <Leer
            symbol={<RefreshCw size={22} />}
            titel="Verlauf konnte nicht geladen werden"
            text={`${fehler} Deine gespeicherten Einheiten sind nicht verloren — es fehlt nur die Verbindung.`}
            aktion={
              <Knopf variante="voll" onClick={() => void laden()}>
                Erneut versuchen
              </Knopf>
            }
          />
        </Karte>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Seitenkopf
        augenbraue="Training"
        titel="Verlauf"
        hinweis={`${zahl(summe.einheiten)} Einheiten · ${zahl(summe.minuten)} min${
          summe.km > 0 ? ` · ${summe.km.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km` : ''
        }`}
        aktion={
          <Knopf variante="rand" onClick={() => navigate('/training')}>
            <ArrowLeft size={15} /> Zum Training
          </Knopf>
        }
      />

      {/* Filter und Suche */}
      <Karte>
        <div style={FILTERRASTER}>
          <Feld
            type="search"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            placeholder="Nach Name suchen"
            aria-label="Einheit nach Name suchen"
          />
          <div
            role="group"
            aria-label="Nach Herkunft filtern"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {HERKUNFT.map((h) => (
              <Pille
                key={h.id}
                aktiv={filter === h.id}
                onClick={() => setFilter(h.id)}
                style={{ minHeight: 44, paddingInline: 16 }}
              >
                {h.label}
              </Pille>
            ))}
          </div>
        </div>

        {/* Zahlen zum aktuellen Filter: Apps und Uhr zusammen. */}
        <div
          className="p-raster p-raster--3"
          style={{ gap: 10, marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}
        >
          {[
            { label: 'Einheiten', wert: zahl(summe.einheiten), einheit: '' },
            { label: 'Dauer', wert: zahl(summe.minuten), einheit: 'min' },
            {
              label: 'Distanz',
              wert:
                summe.km > 0
                  ? summe.km.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
                  : '—',
              einheit: summe.km > 0 ? 'km' : '',
            },
          ].map((k) => (
            <div key={k.label} style={{ minWidth: 0 }}>
              <span
                style={{
                  display: 'block',
                  fontSize: 10.5,
                  fontWeight: 650,
                  letterSpacing: '.06em',
                  textTransform: 'uppercase',
                  color: 'var(--muted)',
                }}
              >
                {k.label}
              </span>
              <span
                className="tabular-nums"
                style={{ display: 'block', marginTop: 2, fontSize: 20, fontWeight: 560, letterSpacing: '-0.03em' }}
              >
                {k.wert}
                {k.einheit ? (
                  <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--muted)', marginLeft: 4 }}>
                    {k.einheit}
                  </span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      </Karte>

      {/* Teilfehler: Liste steht, der letzte Abgleich nicht. */}
      {fehler ? (
        <Karte variante="zwei">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 160, fontSize: 13, lineHeight: 1.5 }}>
              <strong style={{ fontWeight: 620 }}>Nicht alles geladen.</strong> {fehler}
            </span>
            <Knopf variante="still" onClick={() => void laden()}>
              <RefreshCw size={15} /> Erneut versuchen
            </Knopf>
          </div>
        </Karte>
      ) : null}

      {/* Zustand 3: leer / kein Treffer — je mit einer Handlung */}
      {gruppen.length === 0 ? (
        <Karte variante="gross">
          {workouts.length === 0 ? (
            <Leer
              symbol={<Dumbbell size={22} />}
              titel="Noch keine Einheiten"
              text="Sobald du trainierst oder die Uhr abgleichst, erscheint hier jede Einheit — nach Monat sortiert."
              aktion={
                <Knopf variante="voll" onClick={() => navigate('/training')}>
                  <Dumbbell size={16} /> Training starten
                </Knopf>
              }
            />
          ) : (
            <Leer
              symbol={<Search size={22} />}
              titel="Kein Treffer"
              text={
                filter === 'alle' && !suche.trim()
                  ? 'Für diesen Filter gibt es keine Einheit.'
                  : 'Andere Schreibweise versuchen oder auf „Alle“ zurückstellen.'
              }
              aktion={
                <Knopf
                  variante="rand"
                  onClick={() => {
                    setSuche('');
                    setFilter('alle');
                  }}
                >
                  Filter zurücksetzen
                </Knopf>
              }
            />
          )}
        </Karte>
      ) : (
        /* Zustand 4: gefüllt — ein Abschnitt je Monat */
        <div className="p-raster" style={MONATSRASTER}>
          {gruppen.map((g) => (
            <div key={g.key} style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              <Abschnitt
                titel={g.label}
                aktion={
                  <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {g.liste.length} {g.liste.length === 1 ? 'Einheit' : 'Einheiten'}
                  </span>
                }
              />
              <Karte>
                {g.liste.map((w) => {
                  const istUhr = w.source === 'garmin';
                  const minuten = Math.round(dauerMinuten(w));
                  const km = Number(w.distance_km);
                  const uebungen = Array.isArray(w.exercises) ? w.exercises.length : 0;
                  const volumen = istUhr ? 0 : volumenKg(w);
                  const neben = [
                    formatDay(toYmd(w.date)),
                    istUhr ? 'Uhr' : 'App',
                    uebungen ? `${uebungen} Übungen` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const zweitwert =
                    Number.isFinite(km) && km > 0
                      ? `${km.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
                      : volumen > 0
                        ? `${zahl(volumen)} kg`
                        : '';

                  return (
                    <Zeile
                      key={w.id}
                      zu={istUhr ? `/einheit/${encodeURIComponent(w.id)}` : '/training'}
                      icon={istUhr ? <Watch size={17} /> : <Dumbbell size={17} />}
                      titel={w.name}
                      neben={neben}
                      wert={
                        <span
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-end',
                            gap: 1,
                            flexShrink: 0,
                          }}
                        >
                          <span className="tabular-nums">{minuten > 0 ? `${minuten} min` : '—'}</span>
                          {zweitwert ? (
                            <span
                              className="tabular-nums"
                              style={{ fontSize: 11, fontWeight: 500, color: 'var(--muted)', letterSpacing: 0 }}
                            >
                              {zweitwert}
                            </span>
                          ) : null}
                        </span>
                      }
                    />
                  );
                })}
              </Karte>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
