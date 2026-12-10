/**
 * VerlaufPage — alle Einheiten, nach Monat.
 *
 * Unverändert: Suche, Herkunftsfilter, Monatsgruppierung, Summen, Verweise auf
 * /einheit/<id> bzw. /training. Neu: neue Fläche, Segment statt Pillen, Zeilen
 * aus dem Kit.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Dumbbell, RefreshCw, Search, Watch } from 'lucide-react';
import { dauerMinuten, formatDay, type WorkoutEntry } from '../simple/simpleApi';
import { toYmd } from '../simple/analytics';
import { aufSyncFertig } from '../lib/syncStatus';
import { vorratWorkouts } from '@/src/lib/vorladen';
import { vorratSync } from '@/src/lib/datenVorrat';
import { strengthVolumeForWorkout } from '@/src/lib/workoutAnalytics';
import type { Workout } from '@/src/types';
import { Abschnitt, Karte, Kopf, Leer, Segment, Skelett } from './kit';

type Herkunft = 'alle' | 'uhr' | 'eigene';

function monatLabel(ymd: string): string {
  const d = new Date(`${ymd.slice(0, 7)}-01T12:00:00`);
  if (Number.isNaN(d.getTime())) return ymd.slice(0, 7);
  return d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
}

function zahl(v: number): string {
  return Math.round(v).toLocaleString('de-DE');
}

function volumenKg(w: WorkoutEntry): number {
  const v = strengthVolumeForWorkout(w as unknown as Workout);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
}

export default function VerlaufPage() {
  const navigate = useNavigate();
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>(
    () => vorratSync<WorkoutEntry[]>('workouts') ?? [],
  );
  const [laedt, setLaedt] = useState(() => !vorratSync('workouts'));
  const [fehler, setFehler] = useState<string | null>(null);
  const [suche, setSuche] = useState('');
  const [filter, setFilter] = useState<Herkunft>('alle');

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
    const abSync = aufSyncFertig(() => void laden());
    return abSync;
  }, [laden]);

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

  if (laedt) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
        <Skelett hoehe={30} breite="40%" />
        <Skelett hoehe={140} radius={26} />
        <Skelett hoehe={220} radius={26} />
      </div>
    );
  }

  if (fehler && workouts.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Kopf augenbraue="Training" titel="Verlauf" />
        <Karte variante="held">
          <Leer
            symbol={<RefreshCw size={22} />}
            titel="Verlauf konnte nicht geladen werden"
            text={`${fehler} Deine gespeicherten Einheiten sind nicht verloren — es fehlt nur die Verbindung.`}
            aktion={
              <button type="button" className="a-knopf a-knopf--voll" onClick={() => void laden()}>
                Erneut versuchen
              </button>
            }
          />
        </Karte>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Kopf
        augenbraue="Training"
        titel="Verlauf"
        hinweis={`${zahl(summe.einheiten)} Einheiten · ${zahl(summe.minuten)} min${
          summe.km > 0
            ? ` · ${summe.km.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
            : ''
        }`}
        aktion={
          <button type="button" className="a-chip" onClick={() => navigate('/training')}>
            <ArrowLeft size={14} /> Training
          </button>
        }
      />

      {/* Filter */}
      <Karte verzoegerung={0.02} style={{ gap: 12 }}>
        <div style={{ position: 'relative' }}>
          <Search size={16} aria-hidden style={{ position: 'absolute', left: 14, top: 14, color: 'var(--a-muted)' }} />
          <input
            className="a-feld"
            style={{ paddingLeft: 40 }}
            type="search"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            placeholder="Nach Name suchen"
            aria-label="Einheit nach Name suchen"
          />
        </div>

        <Segment<Herkunft>
          werte={[
            { wert: 'alle', label: 'Alle' },
            { wert: 'eigene', label: 'App' },
            { wert: 'uhr', label: 'Uhr' },
          ]}
          aktiv={filter}
          onChange={setFilter}
          ariaLabel="Nach Herkunft filtern"
        />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0,1fr))',
            gap: 10,
            paddingTop: 12,
            borderTop: '1px solid var(--a-linie)',
          }}
        >
          {[
            { label: 'Einheiten', wert: zahl(summe.einheiten), einheit: '' },
            { label: 'Dauer', wert: zahl(summe.minuten), einheit: 'min' },
            {
              label: 'Distanz',
              wert: summe.km > 0 ? summe.km.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—',
              einheit: summe.km > 0 ? 'km' : '',
            },
          ].map((k) => (
            <div key={k.label} style={{ minWidth: 0 }}>
              <span className="a-ueber" style={{ display: 'block' }}>{k.label}</span>
              <span className="a-zahl" style={{ display: 'block', marginTop: 2, fontSize: 20 }}>
                {k.wert}
                {k.einheit ? (
                  <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--a-muted)', marginLeft: 4 }}>{k.einheit}</span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      </Karte>

      {fehler ? (
        <Karte variante="zwei" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 160, fontSize: 13, lineHeight: 1.5 }}>
            <strong style={{ fontWeight: 620 }}>Nicht alles geladen.</strong> {fehler}
          </span>
          <button type="button" className="a-knopf a-knopf--still" onClick={() => void laden()}>
            <RefreshCw size={15} /> Erneut
          </button>
        </Karte>
      ) : null}

      {gruppen.length === 0 ? (
        <Karte variante="held" verzoegerung={0.06}>
          {workouts.length === 0 ? (
            <Leer
              symbol={<Dumbbell size={22} />}
              titel="Noch keine Einheiten"
              text="Sobald du trainierst oder die Uhr abgleichst, erscheint hier jede Einheit — nach Monat sortiert."
              aktion={
                <button type="button" className="a-knopf a-knopf--voll" onClick={() => navigate('/training')}>
                  <Dumbbell size={16} /> Training starten
                </button>
              }
            />
          ) : (
            <Leer
              symbol={<Search size={22} />}
              titel="Kein Treffer"
              text={
                filter === 'alle' && !suche.trim()
                  ? 'Für diesen Filter gibt es keine Einheit.'
                  : 'Andere Schreibweise versuchen oder auf „Alle" zurückstellen.'
              }
              aktion={
                <button
                  type="button"
                  className="a-knopf a-knopf--rand"
                  onClick={() => {
                    setSuche('');
                    setFilter('alle');
                  }}
                >
                  Filter zurücksetzen
                </button>
              }
            />
          )}
        </Karte>
      ) : (
        gruppen.map((g, gi) => (
          <section key={g.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Abschnitt
              titel={g.label}
              aktion={
                <span style={{ fontSize: 12, color: 'var(--a-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  {g.liste.length} {g.liste.length === 1 ? 'Einheit' : 'Einheiten'}
                </span>
              }
            />
            <Karte verzoegerung={0.04 + gi * 0.03} style={{ gap: 0 }}>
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
                  <button
                    key={w.id}
                    type="button"
                    className="a-zeile"
                    onClick={() => navigate(istUhr ? `/einheit/${encodeURIComponent(w.id)}` : '/training')}
                  >
                    <span
                      style={{
                        display: 'grid',
                        placeItems: 'center',
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        background: istUhr ? 'var(--a-cyan-weich)' : 'var(--a-koralle-weich)',
                        color: istUhr ? 'var(--a-cyan)' : 'var(--a-koralle)',
                        flexShrink: 0,
                      }}
                    >
                      {istUhr ? <Watch size={17} /> : <Dumbbell size={17} />}
                    </span>
                    <span className="a-zeile__haupt">
                      <span className="a-zeile__titel">{w.name}</span>
                      <span className="a-zeile__neben">{neben}</span>
                    </span>
                    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1, flexShrink: 0 }}>
                      <span className="a-zahl" style={{ fontSize: 14 }}>{minuten > 0 ? `${minuten} min` : '—'}</span>
                      {zweitwert ? <span style={{ fontSize: 11, color: 'var(--a-muted)' }}>{zweitwert}</span> : null}
                    </span>
                  </button>
                );
              })}
            </Karte>
          </section>
        ))
      )}
    </div>
  );
}
