import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Dumbbell, HeartPulse, Plus, Sparkles, Timer, Watch } from 'lucide-react';
import { api } from '../lib/api';
import { Abschnitt, Badge, Karte, Kennzahl, Knopf, Leer, Pille, Seitenkopf, Sheet, Skelett } from '../components/kit/kit';
import WorkoutSheet from './WorkoutSheet';
import { vorratPlan, vorratWorkouts } from '@/src/lib/vorladen';
import {
  dayKeyOf,
  fetchWorkouts,
  formatDay,
  todayYmd,
  type PlanDay,
  type PlanWeek,
  type WorkoutEntry,
} from './simpleApi';
import { shiftYmdLocal, toYmd } from './analytics';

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

  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState(false);
  const [planWochen, setPlanWochen] = useState<PlanWeek[]>([]);
  const [wochenPlan, setWochenPlan] = useState<WochenPlanZeile[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutEntry[]>([]);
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
        fetchWorkouts(),
        api<{ eintraege?: WochenPlanZeile[] }>(`/api/trainings/plan?von=${montag}&bis=${shiftYmdLocal(montag, 6)}`),
      ]);
      if (plan.status === 'fulfilled' && plan.value) setPlanWochen(plan.value.weeks ?? []);
      if (liste.status === 'fulfilled') setWorkouts(liste.value);
      if (planZeilen.status === 'fulfilled') {
        setWochenPlan(Array.isArray(planZeilen.value.eintraege) ? planZeilen.value.eintraege : []);
      }
      await api<{ aktivitaeten?: Array<Record<string, unknown>> }>('/api/integrations/garmin/activities?limit=12')
        .then((r) =>
          setUhr(
            (Array.isArray(r.aktivitaeten) ? r.aktivitaeten : []).map((e) => ({
              id: String(e.id ?? ''),
              datum: String(e.date ?? e.start_date_local ?? '').slice(0, 10),
              trainings_id: '',
              name: String(e.name ?? e.type ?? 'Einheit'),
              art: String(e.type ?? ''),
              dauer_min: e.duration_min != null ? Number(e.duration_min) : null,
            })),
          ),
        )
        .catch(() => setUhr([]));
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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 12 }}>
        <Skelett hoehe={30} breite="40%" />
        <Skelett hoehe={64} radius={26} />
        <Skelett hoehe={180} radius={26} />
        <Skelett hoehe={120} radius={18} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Seitenkopf
        augenbraue="Training"
        titel="Dein Plan"
        hinweis="Woche wählen, Tag antippen, Einheit starten. Jeder Satz wird einzeln festgehalten."
        aktion={<Pille onClick={() => navigate('/plan')}>Plan bearbeiten</Pille>}
      />

      {/* Wochenstreifen */}
      <Karte style={{ padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <button type="button" className="p-ikonknopf" onClick={() => setWocheOffset((w) => w - 1)} aria-label="Vorherige Woche">
            <ChevronLeft size={18} />
          </button>
          <span style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--muted)' }}>
            KW {wochenZahl} · {formatDay(montag)} – {formatDay(shiftYmdLocal(montag, 6))}
          </span>
          <button type="button" className="p-ikonknopf" onClick={() => setWocheOffset((w) => w + 1)} aria-label="Nächste Woche">
            <ChevronRight size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
          {tageDerWoche.map((t) => {
            const aktiv = t.key === tag;
            const geplant = t.eintraege.length > 0 || (t.planTag && !t.planTag.isRest);
            const erledigt = Boolean(t.absolviert);
            const istHeute = t.datum === heute;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTag(t.key)}
                aria-pressed={aktiv}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  padding: '10px 2px',
                  border: '1px solid transparent',
                  borderRadius: 16,
                  background: aktiv ? 'var(--ink)' : istHeute ? 'var(--surface-2)' : 'transparent',
                  color: aktiv ? 'var(--bg)' : 'var(--ink)',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 650, opacity: 0.7 }}>{t.kurz}</span>
                <span style={{ fontSize: 14, fontWeight: 620 }}>{Number(t.datum.slice(8, 10))}</span>
                <span
                  aria-hidden
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    background: aktiv
                      ? 'var(--akzent-flaeche)'
                      : erledigt
                        ? 'var(--success)'
                        : geplant
                          ? 'var(--accent)'
                          : 'var(--surface-3)',
                  }}
                />
              </button>
            );
          })}
        </div>
      </Karte>

      {/* Tageskarte */}
      {heuteEintraege.length > 0 ? (
        heuteEintraege.map((z) => {
          const plan = planDayAusZeile(z);
          const absolviert = gewaehlt?.absolviert;
          return (
            <Karte key={z.id} variante="gross">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14 }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
                    {formatDay(z.datum)}
                  </p>
                  <h2 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 620, letterSpacing: '-0.03em' }}>{z.name}</h2>
                  <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                    {z.dauer_min ? `${Math.round(z.dauer_min)} min` : 'Dauer offen'}
                    {plan.exercises?.length ? ` · ${plan.exercises.length} Übungen` : ''}
                  </p>
                </div>
                {absolviert ? <Badge ton="gut">erledigt</Badge> : null}
              </div>

              {plan.exercises?.length ? (
                <div style={{ marginTop: 12 }}>
                  {plan.exercises.slice(0, 6).map((e, i) => (
                    <div key={`${e.name}-${i}`} className="p-zeile">
                      <span className="p-zeile__haupt">
                        <span className="p-zeile__titel">{e.name}</span>
                      </span>
                      <span className="p-zeile__neben">
                        {e.sets} × {e.reps ?? '—'}
                        {e.weight ? ` · ${e.weight} kg` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <Knopf variante="voll" gross style={{ flex: 1 }} onClick={() => setSpieler({ plan, name: z.name })}>
                  <Dumbbell size={17} /> {absolviert ? 'Nochmal trainieren' : 'Training starten'}
                </Knopf>
                <Knopf variante="rand" onClick={() => navigate('/plan')} aria-label="Plan bearbeiten">
                  <Timer size={16} />
                </Knopf>
              </div>
            </Karte>
          );
        })
      ) : coachTag && !coachTag.isRest && coachTag.title ? (
        <Karte variante="gross">
          <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            {formatDay(gewaehltYmd)}
          </p>
          <h2 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 620, letterSpacing: '-0.03em' }}>{coachTag.title}</h2>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted)' }}>
            {coachTag.estimatedDuration ? `${coachTag.estimatedDuration} min` : 'Dauer offen'}
            {coachTag.exercises?.length ? ` · ${coachTag.exercises.length} Übungen` : ''}
          </p>
          {coachTag.exercises?.length ? (
            <div style={{ marginTop: 12 }}>
              {coachTag.exercises.slice(0, 6).map((e, i) => (
                <div key={`${e.name}-${i}`} className="p-zeile">
                  <span className="p-zeile__haupt">
                    <span className="p-zeile__titel">{e.name}</span>
                  </span>
                  <span className="p-zeile__neben">
                    {e.sets ?? '—'} × {e.reps ?? '—'}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
          <Knopf variante="voll" gross weit style={{ marginTop: 16 }} onClick={() => setSpieler({ plan: coachTag, name: coachTag.title ?? 'Training' })}>
            <Dumbbell size={17} /> Training starten
          </Knopf>
        </Karte>
      ) : (
        <Karte variante="gross">
          {gewaehlt?.absolviert ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Badge ton="gut">erledigt</Badge>
              <h2 style={{ margin: 0, fontSize: 22, fontWeight: 620 }}>{gewaehlt.absolviert.name}</h2>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                {dauerText(gewaehlt.absolviert)}
                {gewaehlt.absolviert.calories ? ` · ${Math.round(Number(gewaehlt.absolviert.calories))} kcal` : ''}
              </p>
              <Knopf variante="rand" onClick={() => navigate('/verlauf')}>Einheit ansehen</Knopf>
            </div>
          ) : (
            <Leer
              symbol={<Dumbbell size={22} />}
              titel={gewaehltYmd === heute ? 'Ruhetag' : 'Nichts geplant'}
              text="Für diesen Tag steht keine Einheit im Plan. Du kannst trotzdem trainieren oder den Plan mit dem Coach bauen."
              aktion={
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Knopf variante="voll" onClick={() => setSpieler({ plan: null, name: 'Freies Training' })}>
                    <Plus size={16} /> Frei trainieren
                  </Knopf>
                  <Knopf variante="rand" onClick={() => navigate('/coach')}>
                    <Sparkles size={16} /> Plan mit Coach
                  </Knopf>
                </div>
              }
            />
          )}
        </Karte>
      )}

      {/* Zuletzt */}
      <Abschnitt titel="Zuletzt" aktion={<button type="button" className="p-pille" onClick={() => navigate('/verlauf')}>Alles</button>} />
      <Karte>
        {letzte.length === 0 ? (
          <p style={{ margin: 0, padding: '8px 2px', fontSize: 13, color: 'var(--muted)' }}>
            Noch keine Einheit aufgezeichnet.
          </p>
        ) : (
          letzte.map((w) => (
            <button key={w.id} type="button" className="p-zeile" onClick={() => navigate('/verlauf')}>
              <span style={{ color: 'var(--muted)' }}>
                <Dumbbell size={17} />
              </span>
              <span className="p-zeile__haupt">
                <span className="p-zeile__titel">{w.name}</span>
                <span className="p-zeile__neben">{formatDay(toYmd(w.date))}</span>
              </span>
              <span className="p-zeile__wert">{dauerText(w)}</span>
            </button>
          ))
        )}
      </Karte>

      {/* Von der Uhr */}
      {uhr.length > 0 ? (
        <>
          <Abschnitt titel="Von der Uhr" aktion={<Badge>nur lesen</Badge>} />
          <Karte>
            {uhr.slice(0, 6).map((e) => (
              <button key={e.id} type="button" className="p-zeile" onClick={() => navigate(`/einheit/${e.id}`)}>
                <span style={{ color: 'var(--muted)' }}>
                  <Watch size={17} />
                </span>
                <span className="p-zeile__haupt">
                  <span className="p-zeile__titel">{e.name}</span>
                  <span className="p-zeile__neben">{formatDay(e.datum)} · von Garmin</span>
                </span>
                <span className="p-zeile__wert">{e.dauer_min ? `${Math.round(e.dauer_min)} min` : '—'}</span>
              </button>
            ))}
          </Karte>
        </>
      ) : null}

      <div className="p-raster p-raster--2">
        <Karte>
          <Kennzahl label="Einheiten" wert={workouts.filter((w) => w.source !== 'garmin').length} fuss="in der App aufgezeichnet" />
        </Karte>
        <Karte>
          <Kennzahl
            label="Diese Woche"
            wert={tageDerWoche.filter((t) => t.absolviert).length}
            einheit="Tage"
            fuss="mit Einheit"
          />
        </Karte>
      </div>

      {fehler ? (
        <Karte>
          <Leer
            symbol={<HeartPulse size={20} />}
            titel="Nicht alles geladen"
            text="Plan und Einheiten konnten nicht vollständig geholt werden. Deine gespeicherten Daten sind unberührt."
            aktion={<Knopf variante="voll" onClick={() => void laden()}>Erneut versuchen</Knopf>}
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
