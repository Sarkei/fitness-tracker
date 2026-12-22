/**
 * Live-PR-Erkennung für den Satz-Player.
 *
 * Arbeitet strukturell auf der Workout-Historie, wie sie der Vorrat und
 * /api/workouts liefern (lockere Typen), statt am vollen Workout-Typ zu
 * hängen. Warm-up- und Cardio-Sätze zählen nicht, Namen werden normalisiert
 * (klein und getrimmt), e1RM nach Epley.
 */
import { normalizeExerciseName } from '@/src/lib/fitnessInsights';

/** Geschätztes 1RM nach Epley, auf eine Nachkommastelle gerundet. */
export function e1rmKg(weight: number, reps: number): number {
  if (!(weight > 0) || !(reps > 0)) return 0;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

export type PrFund =
  | { art: 'e1rm' | 'gewicht'; bisher: number; neu: number }
  | null;

type RoherSatz = { weight?: unknown; reps?: unknown; type?: unknown; completed?: unknown };

/** Kraft-Sätze einer Übung: abgeschlossen, kein Warm-up, Gewicht und Wdh. vorhanden. */
function staerkeSaetze(ex: { sets?: unknown }): Array<{ weight: number; reps: number }> {
  const sets = ex.sets;
  if (!Array.isArray(sets)) return [];
  const saetze: Array<{ weight: number; reps: number }> = [];
  for (const roh of sets) {
    if (typeof roh !== 'object' || roh === null) continue;
    const s = roh as RoherSatz;
    const weight = Number(s.weight) || 0;
    const reps = Number(s.reps) || 0;
    if (weight <= 0 || reps <= 0) continue;
    if (s.completed === false) continue;
    if (s.type === 'warmup') continue;
    saetze.push({ weight, reps });
  }
  return saetze;
}

type HistUebung = { name: string; saetze: Array<{ weight: number; reps: number }> };

/** Kraft-Übungen eines Workups (Cardio und namenlose Zeilen ausgeschlossen). */
function histUebungen(workout: unknown): HistUebung[] {
  if (typeof workout !== 'object' || workout === null) return [];
  const w = workout as { exercises?: unknown };
  if (!Array.isArray(w.exercises)) return [];
  const out: HistUebung[] = [];
  for (const ex of w.exercises) {
    if (typeof ex !== 'object' || ex === null) continue;
    const e = ex as { name?: unknown; sets?: unknown; exerciseCategory?: unknown };
    const name = String(e.name ?? '').trim();
    if (!name) continue;
    if (e.exerciseCategory === 'cardio') continue;
    const saetze = staerkeSaetze(e);
    if (saetze.length > 0) out.push({ name, saetze });
  }
  return out;
}

/** Bisherige Bestwerte einer Übung aus der ganzen Historie. */
export function besteWerte(workouts: unknown[], exerciseName: string): { e1rm: number; gewicht: number } {
  const key = normalizeExerciseName(exerciseName);
  let e1rm = 0;
  let gewicht = 0;
  for (const w of workouts) {
    for (const u of histUebungen(w)) {
      if (normalizeExerciseName(u.name) !== key) continue;
      for (const s of u.saetze) {
        if (s.weight > gewicht) gewicht = s.weight;
        const e = e1rmKg(s.weight, s.reps);
        if (e > e1rm) e1rm = e;
      }
    }
  }
  return { e1rm, gewicht };
}

/**
 * PR-Prüfung für einen gerade abgeschlossenen Satz.
 * Der allererste Satz einer Übung gilt als Rekord (Grundlage zum Feiern);
 * danach zählt besserer e1RM, in zweiter Linie schwerster Satz.
 */
export function pruefeSatz(workouts: unknown[], exerciseName: string, weight: number, reps: number): PrFund {
  if (!(weight > 0) || !(reps > 0)) return null;
  const { e1rm, gewicht } = besteWerte(workouts, exerciseName);
  const neu = e1rmKg(weight, reps);
  if (e1rm <= 0) return { art: 'e1rm', bisher: 0, neu };
  if (neu > e1rm) return { art: 'e1rm', bisher: e1rm, neu };
  if (weight > gewicht) return { art: 'gewicht', bisher: gewicht, neu: weight };
  return null;
}

/** Bestes e1RM je Session für eine Übung, aufsteigend nach Datum (Kurve in der Statistik). */
export function e1rmReihe(workouts: unknown[], exerciseName: string): Array<{ datum: string; e1rm: number }> {
  const key = normalizeExerciseName(exerciseName);
  const reihe: Array<{ datum: string; e1rm: number }> = [];
  for (const w of workouts) {
    if (typeof w !== 'object' || w === null) continue;
    const datum = String((w as { date?: unknown }).date ?? '').slice(0, 10);
    if (!datum) continue;
    let best = 0;
    for (const u of histUebungen(w)) {
      if (normalizeExerciseName(u.name) !== key) continue;
      for (const s of u.saetze) best = Math.max(best, e1rmKg(s.weight, s.reps));
    }
    if (best > 0) reihe.push({ datum, e1rm: best });
  }
  return reihe.sort((a, b) => a.datum.localeCompare(b.datum));
}
