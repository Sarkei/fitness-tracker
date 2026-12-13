/**
 * TrainingPage — Wochenplan, Tageskarte, Start.
 *
 * Gleiche Datenwege wie 2.2.2 (Plan, Planzeilen, Workouts, Uhr), neue Fläche:
 * Woche als Kreisstreifen mit gleitender Auswahl, Tageskarte als Held.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Dumbbell, HeartPulse, Plus, Sparkles, Timer, Watch } from 'lucide-react';
import { api } from '../lib/api';
import WorkoutSheet from '../simple/WorkoutSheet';
import { vorratPlan, vorratWorkouts } from '@/src/lib/vorladen';
import { vorratSync } from '@/src/lib/datenVorrat';
import {
  dayKeyOf,
  formatDay,
  todayYmd,
  type PlanDay,
  type PlanWeek,
  type WorkoutEntry,
} from '../simple/simpleApi';
import { shiftYmdLocal, toYmd } from '../simple/analytics';
import { Abschnitt, Badge, Karte, Kennzahl, Kopf, Leer, Skelett, Zahl, Zeile, tick } from './kit';

const WOCHENTAGE = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const KURZ: Record<string, string> = {
  Monday: 'Mo', Tuesday: 'Di', Wednesday: 'Mi', Thursday: 'Do', Friday: 'Fr', Saturday: 'Sa', Sunday: 'So',
};

type WochenPlanZeile = {
  id: string;
  datum: string;
  trainings_id: string;
  name: string;
  art: string;
  dauer_min: number | null;
  inhalt?: { uebungen?: Array<{ name: string; saetze: Array<{ wiederholungen: number | null; gewicht: number | null }> }> };
};

function montagVon(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00`);
  const tag = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - tag);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ymdVon(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function planDayAusZeile(z: WochenPlanZeile): PlanDay {
  const uebungen = z.inhalt?.uebungen ?? [];
  return {
    day: '',
    title: z.name,
    estimatedDuration: z.dauer_min ?? undefined,
    exercises: uebungen.map((u) => ({
      name: u.name,
      sets: u.saetze.length,
      reps: u.saetze[0]?.wiederholungen ?? undefined,
      weight: u.saetze[0]?.gewicht != null ? String(u.saetze[0].gewicht) : undefined,
    })),
  };
}

function dauerText(w: WorkoutEntry): string {
  const min = Math.round(Number(w.duration || w.duration_min || 0));
  return min > 0 ? `${min} min` : 'Dauer offen';
}

export default function TrainingPage() {
  const navigate = useNavigate();
  const heute = todayYmd();

  /* Vorhandenes sofort zeigen, statt für jeden Wechsel ein Skelett zu malen. */
  const [laedt, setLaedt] = useState(() => !vorratSync('plan'));
  const [fehler, setFehler] = useState(false);
  const [planWochen, setPlanWochen] = useState<PlanWeek[]>(
    () => vorratSync<{ weeks: PlanWeek[] }>('plan')?.weeks ?? [],
  );
  const [wochenPlan, setWochenPlan] = useState<WochenPlanZeile[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>(
    () => vorratSync<WorkoutEntry[]>('workouts') ?? [],
  );
  const [uhr, setUhr] = useState<WochenPlanZeile[]>([]);
  const [wocheOffset, setWocheOffset] = useState(0);
  const [tag, setTag] = useState(dayKeyOf(heute));
  const [spieler, setSpieler] = useState<{ plan: PlanDay | null; name: string } | null>(null);

  const montag = useMemo(() => {
    const basis = new Date(`${montagVon(heute)}T12:00:00`);
    basis.setDate(basis.getDate() + wocheOffset * 7);
    return ymdVon(basis);
  }, [heute, wocheOffset]);

  const laden = useCallback(async () => {
    setFehler(false);
    try {
      const [plan, liste, planZeilen] = await Promise.allSettled([
        vorratPlan(),
        vorratWorkouts(),
        api<{ eintraege?: WochenPlanZeile[] }>(`/api/trainings/plan?von=${montag}&bis=${shiftYmdLocal(montag, 6)}`),
      ]);
      if (plan.status === 'fulfilled' && plan.value) setPlanWochen(plan.value.weeks ?? []);
      if (liste.status === 'fulfilled') setWorkouts(liste.value);
      if (planZeilen.status === 'fulfilled') {
        setWochenPlan(Array.isArray(planZeilen.value.eintraege) ? planZeilen.value.eintraege : []);
      }
      try {
        const garmin = await api<{ aktivitaeten?: WochenPlanZeile[] }>(
          `/api/integrations/garmin/aktivitaeten?von=${montag}&bis=${shiftYmdLocal(montag, 6)}`,
        );
        setUhr(Array.isArray(garmin.aktivitaeten) ? garmin.aktivitaeten : []);
      } catch {
        setUhr([]);
      }
    } catch {
      setFehler(true);
    } finally {
      setLaedt(false);
    }
  }, [montag]);

  useEffect(() => {
    void laden();
  }, [laden]);

  const tageDerWoche = useMemo(() => {
    const schedule = planWochen.find((w) => w.start_date === montag)?.schedule?.schedule ?? [];
    return WOCHENTAGE.map((key, i) => {
      const datum = shiftYmdLocal(montag, i);
      const planTag = schedule.find((d) => d.day === key) ?? null;
      const eintraege = wochenPlan.filter((z) => z.datum === datum);
      const absolviert = workouts.find((w) => toYmd(w.date) === datum) ?? null;
      return { key, kurz: KURZ[key], datum, planTag, eintraege, absolviert };
    });
  }, [planWochen, montag, wochenPlan, workouts]);

  const gewaehlt = tageDerWoche.find((t) => t.key === tag) ?? tageDerWoche[0];
  const gewaehltYmd = gewaehlt?.datum ?? heute;
  const heuteEintraege = gewaehlt?.eintraege ?? [];
  const coachTag = gewaehlt?.planTag ?? null;

  const letzte = useMemo(
    () =>
      [...workouts]
        .filter((w) => w.source !== 'garmin')
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, 3),
    [workouts],
  );

  const wochenZahl = (() => {
    const d = new Date(`${montag}T12:00:00`);
    const donnerstag = new Date(d);
    donnerstag.setDate(d.getDate() + 3);
    const jahrStart = new Date(donnerstag.getFullYear(), 0, 4);
    const tage = Math.floor((donnerstag.getTime() - jahrStart.getTime()) / 86400000);
    return 1 + Math.floor((tage + ((jahrStart.getDay() + 6) % 7)) / 7);
  })();

  if (laedt) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
        <Skelett hoehe={30} breite="45%" />
        <Skelett hoehe={112} radius={26} />
        <Skelett hoehe={210} radius={34} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Kopf
        augenbraue="Training"
        titel="Dein Plan"
        hinweis="Woche wählen, Tag antippen, Einheit starten. Jeder Satz wird einzeln festgehalten."
        aktion={
          <button type="button" className="a-chip" onClick={() => navigate('/plan')}>
            Plan bearbeiten
          </button>
        }
      />

      <div className="a-zwei">
      <div className="a-zwei__haupt">

      {/* -------------------------------------------------------- Woche */}
      <Karte verzoegerung={0.02} style={{ padding: 14, gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button
            type="button"
            className="a-ikonknopf"
            onClick={() => {
              tick(5);
              setWocheOffset((w) => w - 1);
            }}
            aria-label="Vorherige Woche"
          >
            <ChevronLeft size={18} />
          </button>
          <span style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--a-muted)' }}>
            KW {wochenZahl} · {formatDay(montag)} – {formatDay(shiftYmdLocal(montag, 6))}
          </span>
          <button
            type="button"
            className="a-ikonknopf"
            onClick={() => {
              tick(5);
              setWocheOffset((w) => w + 1);
            }}
            aria-label="Nächste Woche"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
          {tageDerWoche.map((t) => {
            const aktiv = t.key === tag;
            const geplant = t.eintraege.length > 0 || (t.planTag && !t.planTag.isRest);
            const erledigt = Boolean(t.absolviert);
            const istHeute = t.datum === heute;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  tick(5);
                  setTag(t.key);
                }}
                aria-pressed={aktiv}
                style={{
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 3,
                  padding: '9px 2px',
                  border: 0,
                  borderRadius: 16,
                  background: 'transparent',
                  color: aktiv ? 'var(--a-ink)' : 'var(--a-ink)',
                  cursor: 'pointer',
                  opacity: aktiv || istHeute || erledigt || geplant ? 1 : 0.55,
                }}
              >
                {aktiv ? (
                  <motion.span
                    layoutId="woche-auswahl"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 16,
                      background: 'var(--a-flaeche-3)',
                      border: '1px solid var(--a-linie-stark)',
                    }}
                  />
                ) : null}
                <span style={{ position: 'relative', fontSize: 10.5, fontWeight: 650, letterSpacing: '.04em', color: 'var(--a-muted)' }}>
                  {t.kurz}
                </span>
                <span style={{ position: 'relative', fontSize: 15, fontWeight: 620 }}>{Number(t.datum.slice(8, 10))}</span>
                <span
                  aria-hidden
                  style={{
                    position: 'relative',
                    width: 5,
                    height: 5,
                    borderRadius: 999,
                    background: erledigt
                      ? 'var(--a-mint)'
                      : geplant
                        ? 'var(--a-cyan)'
                        : 'transparent',
                  }}
                />
              </button>
            );
          })}
        </div>
      </Karte>

      {/* ---------------------------------------------------- Tageskarte */}
      {heuteEintraege.length > 0 ? (
        heuteEintraege.map((z) => {
          const plan = planDayAusZeile(z);
          const absolviert = gewaehlt?.absolviert;
          return (
            <Karte variante="held" key={z.id} verzoegerung={0.06} style={{ gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <span className="a-ueber">{formatDay(z.datum)}</span>
                  <h2 style={{ margin: '5px 0 0', fontSize: 26, fontWeight: 540, letterSpacing: '-0.035em', lineHeight: 1.1 }}>
                    {z.name}
                  </h2>
                  <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--a-muted)' }}>
                    {z.dauer_min ? `${Math.round(z.dauer_min)} min` : 'Dauer offen'}
                    {plan.exercises?.length ? ` · ${plan.exercises.length} Übungen` : ''}
                  </p>
                </div>
                {absolviert ? <Badge>erledigt</Badge> : null}
              </div>

              {plan.exercises?.length ? (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {plan.exercises.slice(0, 6).map((e, i) => (
                    <Zeile
                      key={`${e.name}-${i}`}
                      titel={e.name}
                      wert={`${e.sets} × ${e.reps ?? '—'}${e.weight ? ` · ${e.weight} kg` : ''}`}
                    />
                  ))}
                </div>
              ) : null}

              <div style={{ display: 'flex', gap: 8 }}>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.975 }}
                  className="a-knopf a-knopf--voll a-knopf--gross"
                  style={{ flex: 1 }}
                  onClick={() => {
                    tick(12);
                    setSpieler({ plan, name: z.name });
                  }}
                >
                  <Dumbbell size={17} /> {absolviert ? 'Nochmal trainieren' : 'Training starten'}
                </motion.button>
                <button
                  type="button"
                  className="a-knopf a-knopf--rand a-knopf--gross"
                  onClick={() => navigate('/plan')}
                  aria-label="Plan bearbeiten"
                >
                  <Timer size={16} />
                </button>
              </div>
            </Karte>
          );
        })
      ) : coachTag && !coachTag.isRest && coachTag.title ? (
        <Karte variante="held" verzoegerung={0.06} style={{ gap: 14 }}>
          <div>
            <span className="a-ueber">{formatDay(gewaehltYmd)}</span>
            <h2 style={{ margin: '5px 0 0', fontSize: 26, fontWeight: 540, letterSpacing: '-0.035em', lineHeight: 1.1 }}>
              {coachTag.title}
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--a-muted)' }}>
              {coachTag.estimatedDuration ? `${coachTag.estimatedDuration} min` : 'Dauer offen'}
              {coachTag.exercises?.length ? ` · ${coachTag.exercises.length} Übungen` : ''}
            </p>
          </div>
          {coachTag.exercises?.length ? (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {coachTag.exercises.slice(0, 6).map((e, i) => (
                <Zeile key={`${e.name}-${i}`} titel={e.name} wert={`${e.sets} × ${e.reps ?? '—'}`} />
              ))}
            </div>
          ) : null}
          <motion.button
            type="button"
            whileTap={{ scale: 0.975 }}
            className="a-knopf a-knopf--voll a-knopf--gross"
            onClick={() => {
              tick(12);
              setSpieler({ plan: coachTag, name: coachTag.title ?? 'Training' });
            }}
          >
            <Dumbbell size={17} /> Training starten
          </motion.button>
        </Karte>
      ) : (
        <Karte variante="held" verzoegerung={0.06}>
          <Leer
            symbol={<Dumbbell size={22} />}
            titel={gewaehltYmd === heute ? 'Ruhetag' : 'Nichts geplant'}
            text="Für diesen Tag steht keine Einheit im Plan. Du kannst trotzdem trainieren oder den Plan mit dem Coach bauen."
            aktion={
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="a-knopf a-knopf--voll"
                  onClick={() => {
                    tick(10);
                    setSpieler({ plan: null, name: 'Freies Training' });
                  }}
                >
                  <Plus size={16} /> Frei trainieren
                </button>
                <button type="button" className="a-knopf a-knopf--rand" onClick={() => navigate('/coach')}>
                  <Sparkles size={16} /> Plan mit Coach
                </button>
              </div>
            }
          />
        </Karte>
      )}

      </div>

      <aside className="a-zwei__neben">
      {/* -------------------------------------------------- Zuletzt / Uhr */}
      <div className="a-bento">
        <Karte verzoegerung={0.1}>
          <Kennzahl
            label="Einheiten"
            wert={<Zahl wert={workouts.filter((w) => w.source !== 'garmin').length} />}
            fuss="in der App aufgezeichnet"
          />
        </Karte>
        <Karte verzoegerung={0.12}>
          <Kennzahl
            label="Diese Woche"
            wert={<Zahl wert={tageDerWoche.filter((t) => t.absolviert).length} />}
            einheit="Tage"
            fuss="mit Einheit"
          />
        </Karte>
      </div>

      <Abschnitt
        titel="Zuletzt"
        aktion={
          <button type="button" className="a-chip" onClick={() => navigate('/verlauf')}>
            Alles
          </button>
        }
      />
      <Karte verzoegerung={0.14}>
        {letzte.length === 0 ? (
          <p className="a-leise" style={{ margin: 0 }}>Noch keine Einheit aufgezeichnet.</p>
        ) : (
          letzte.map((w) => (
            <button key={w.id} type="button" className="a-zeile" onClick={() => navigate('/verlauf')}>
              <span
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: 'var(--a-koralle-weich)',
                  color: 'var(--a-koralle)',
                }}
              >
                <Dumbbell size={17} />
              </span>
              <span className="a-zeile__haupt">
                <span className="a-zeile__titel">{w.name}</span>
                <span className="a-zeile__neben">{formatDay(toYmd(w.date))}</span>
              </span>
              <span className="a-zeile__wert">{dauerText(w)}</span>
            </button>
          ))
        )}
      </Karte>

      {uhr.length > 0 ? (
        <>
          <Abschnitt titel="Von der Uhr" aktion={<Badge ton="still">nur lesen</Badge>} />
          <Karte verzoegerung={0.16}>
            {uhr.slice(0, 6).map((e) => (
              <button key={e.id} type="button" className="a-zeile" onClick={() => navigate(`/einheit/${e.id}`)}>
                <span
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    background: 'var(--a-cyan-weich)',
                    color: 'var(--a-cyan)',
                  }}
                >
                  <Watch size={17} />
                </span>
                <span className="a-zeile__haupt">
                  <span className="a-zeile__titel">{e.name}</span>
                  <span className="a-zeile__neben">{formatDay(e.datum)} · von Garmin</span>
                </span>
                <span className="a-zeile__wert">{e.dauer_min ? `${Math.round(e.dauer_min)} min` : '—'}</span>
              </button>
            ))}
          </Karte>
        </>
      ) : null}
      </aside>
      </div>

      {fehler ? (
        <Karte>
          <Leer
            symbol={<HeartPulse size={20} />}
            titel="Nicht alles geladen"
            text="Plan und Einheiten konnten nicht vollständig geholt werden. Deine gespeicherten Daten sind unberührt."
            aktion={
              <button type="button" className="a-knopf a-knopf--voll" onClick={() => void laden()}>
                Erneut versuchen
              </button>
            }
          />
        </Karte>
      ) : null}

      {spieler ? (
        <WorkoutSheet
          day={spieler.plan}
          name={spieler.name}
          date={gewaehltYmd}
          onClose={() => setSpieler(null)}
          onSaved={() => {
            setSpieler(null);
            void laden();
          }}
        />
      ) : null}
    </div>
  );
}
