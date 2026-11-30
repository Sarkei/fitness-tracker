/**
 * Vorladen der Kern-Daten beim App-Start.
 *
 * Tims Vorgabe: alle Werte sollen beim Start der App geladen sein, damit die
 * einzelnen Seiten beim Öffnen nicht erst laden (und dabei Zwischenwerte wie
 * „2.000 kcal" zeigen, die kurz darauf auf „1.900 kcal" springen).
 *
 * Der Vorrat (siehe `datenVorrat.ts`) teilt die Ergebnisse allen Seiten. Hier
 * stehen nur die Abrufe — eine Stelle, an der nachvollziehbar ist, was beim
 * Start überhaupt geladen wird.
 */
import { api } from './api';
import {
  fetchActivePlan,
  fetchMealplannerGerichte,
  fetchMonth,
  fetchWorkouts,
  type FoodEntry,
  type MealplanerGericht,
  type WorkoutEntry,
  type CoachPlan,
  type CoachWeek,
  type PlanWeek,
} from '@/src/simple/simpleApi';

export type VorratPlan = { plan: CoachPlan; week: CoachWeek; weeks: PlanWeek[] } | null;

export type VorratGarminStats = {
  reihe?: Array<{
    date: string;
    schlafStunden?: number | null;
    schlafScore?: number | null;
    hrv?: number | null;
    ruhepuls?: number | null;
    bodyBatteryMax?: number | null;
  }>;
};

export type VorratGarminHeute = {
  verbunden?: boolean;
  datum?: string;
  gesamt?: number | null;
  aktiv?: number | null;
  passiv?: number | null;
  schnitt?: { gesamt?: number | null };
  /**
   * 30-Tage-Verlauf mit Grundumsatz und Aktivität je Tag. Kommt bei jedem
   * Aufruf mit — deshalb holt die Wochenbilanz ihre Werte ohne eigenen Request.
   */
  verlauf?: Array<{
    date: string;
    total: number;
    aktiv?: number | null;
    passiv?: number | null;
  }>;
};

import { hole } from './datenVorrat';

/* Die Abrufe sind bewusst hier gebündelt, damit die Seiten nur noch den Vorrat
 * fragen und keinen eigenen Lade-State mehr brauchen. */

export const vorratMonat = (): Promise<FoodEntry[]> =>
  hole<FoodEntry[]>('monat', () => fetchMonth(), 60_000);

export const vorratPlan = (): Promise<VorratPlan> =>
  hole<VorratPlan>('plan', () => fetchActivePlan().catch(() => null), 120_000);

export const vorratWorkouts = (): Promise<WorkoutEntry[]> =>
  hole<WorkoutEntry[]>('workouts', () => fetchWorkouts().catch(() => []), 60_000);

export const vorratGerichte = (): Promise<MealplanerGericht[]> =>
  hole<MealplanerGericht[]>('gerichte', () => fetchMealplannerGerichte(), 120_000);

/** Garmin-Tageswerte für die Startseite (Schlaf, HRV, Puls, Body Battery). */
export const vorratGarminStats = (): Promise<VorratGarminStats> =>
  hole<VorratGarminStats>(
    'garminStats',
    () => api<VorratGarminStats>('/api/integrations/garmin/stats'),
    60_000,
  );

/**
 * Verbrauch eines Tages (Grundumsatz + Aktivität) für das Kalorienbudget.
 *
 * Der Schlüssel MUSS das Datum enthalten. Vorher stand hier `garminHeute` für
 * jeden Tag — beim Blättern auf einen vergangenen Tag kam der Verbrauch von
 * heute zurück, und zwar aus dem Cache ohne erneuten Abruf. Genau das zeigte
 * bei alten Tagen die heutigen Kalorien.
 */
export const vorratGarminHeute = (datum: string): Promise<VorratGarminHeute> =>
  hole<VorratGarminHeute>(
    `garminHeute:${datum}`,
    () => api<VorratGarminHeute>(`/api/integrations/garmin/heute?date=${datum}`),
    45_000,
  );

/**
 * Alles, was die Hauptseiten brauchen, in einem Rutsch.
 *
 * Fehler werden geschluckt: Ein nicht verbundenes Garmin oder ein fehlender
 * Mealplanner darf den App-Start nicht aufhalten.
 */
export function vorladenStarten(): void {
  if (typeof window === 'undefined') return;
  void Promise.allSettled([
    vorratMonat(),
    vorratPlan(),
    vorratWorkouts(),
    vorratGerichte(),
    vorratGarminStats(),
  ]);
}

