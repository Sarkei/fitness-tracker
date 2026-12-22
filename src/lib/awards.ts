/**
 * Erfolgsregister (Awards) und rotierende Wochenaufgabe.
 *
 * Rein rechnerisch aus der Workout-Historie, ohne eigene Tabelle: Meilensteine
 * folgen aus den Daten, nichts muss nachtraeglich gepflegt werden. Warm-ups
 * zaehlen beim Volumen nicht mit.
 */

type RoherSatz = { weight?: unknown; reps?: unknown; type?: unknown };

function ymd(date: unknown): string {
  return String(date ?? '').slice(0, 10);
}

/** Kraft-Volumen eines Workouts in kg (weight x reps, ohne Warm-up-Saetze). */
function workoutVolumen(workout: unknown): number {
  if (typeof workout !== 'object' || workout === null) return 0;
  const exercises = (workout as { exercises?: unknown }).exercises;
  if (!Array.isArray(exercises)) return 0;
  let summe = 0;
  for (const ex of exercises) {
    if (typeof ex !== 'object' || ex === null) continue;
    const sets = (ex as { sets?: unknown }).sets;
    if (!Array.isArray(sets)) continue;
    for (const roh of sets) {
      if (typeof roh !== 'object' || roh === null) continue;
      const s = roh as RoherSatz;
      if (s.type === 'warmup') continue;
      summe += (Number(s.weight) || 0) * (Number(s.reps) || 0);
    }
  }
  return summe;
}

export type AwardStatus = {
  id: string;
  titel: string;
  beschreibung: string;
  ziel: number;
  bisher: number;
  erreicht: boolean;
};

/**
 * Erfolgsregister: Einheiten, laengste Serie, bewegtes Volumen, Uebungs-Vielfalt.
 * serieLaengste kommt aus der Serien-Auswertung (Ruhetage unterbrechen nicht).
 */
export function berechneErfolge(workouts: unknown[], serieLaengste: number): AwardStatus[] {
  const einheiten = workouts.length;
  let volumenKg = 0;
  const uebungen = new Set<string>();
  for (const w of workouts) {
    volumenKg += workoutVolumen(w);
    if (typeof w !== 'object' || w === null) continue;
    const exercises = (w as { exercises?: unknown }).exercises;
    if (!Array.isArray(exercises)) continue;
    for (const ex of exercises) {
      if (typeof ex !== 'object' || ex === null) continue;
      const name = String((ex as { name?: unknown }).name ?? '').trim().toLowerCase();
      if (name) uebungen.add(name);
    }
  }

  const defs: Array<{ id: string; titel: string; beschreibung: string; ziel: number; bisher: number }> = [
    { id: 'session-1', titel: 'Erste Einheit', beschreibung: 'Die erste Einheit gespeichert', ziel: 1, bisher: einheiten },
    { id: 'session-10', titel: '10 Einheiten', beschreibung: 'Zehn Einheiten gespeichert', ziel: 10, bisher: einheiten },
    { id: 'session-25', titel: '25 Einheiten', beschreibung: 'Fuenfundzwanzig Einheiten gespeichert', ziel: 25, bisher: einheiten },
    { id: 'session-50', titel: '50 Einheiten', beschreibung: 'Fuenfzig Einheiten gespeichert', ziel: 50, bisher: einheiten },
    { id: 'session-100', titel: '100 Einheiten', beschreibung: 'Hundert Einheiten gespeichert', ziel: 100, bisher: einheiten },
    { id: 'serie-3', titel: 'Serie: 3', beschreibung: 'Drei geplante Einheiten in Folge gehalten', ziel: 3, bisher: serieLaengste },
    { id: 'serie-7', titel: 'Serie: 7', beschreibung: 'Eine Woche Plan durchgezogen', ziel: 7, bisher: serieLaengste },
    { id: 'serie-14', titel: 'Serie: 14', beschreibung: 'Zwei Wochen Plan durchgezogen', ziel: 14, bisher: serieLaengste },
    { id: 'serie-30', titel: 'Serie: 30', beschreibung: 'Ein Monat Plan durchgezogen', ziel: 30, bisher: serieLaengste },
    { id: 'volumen-10t', titel: '10.000 kg', beschreibung: 'Zehn Tonnen Volumen bewegt (ohne Warm-up)', ziel: 10_000, bisher: volumenKg },
    { id: 'volumen-50t', titel: '50.000 kg', beschreibung: 'Fuenfzig Tonnen Volumen bewegt', ziel: 50_000, bisher: volumenKg },
    { id: 'volumen-250t', titel: '250.000 kg', beschreibung: 'Zweihundertfuenfzig Tonnen Volumen bewegt', ziel: 250_000, bisher: volumenKg },
    { id: 'vielfalt-5', titel: '5 Uebungen', beschreibung: 'Fuenf verschiedene Uebungen trainiert', ziel: 5, bisher: uebungen.size },
    { id: 'vielfalt-15', titel: '15 Uebungen', beschreibung: 'Fuenfzehn verschiedene Uebungen trainiert', ziel: 15, bisher: uebungen.size },
    { id: 'vielfalt-30', titel: '30 Uebungen', beschreibung: 'Dreissig verschiedene Uebungen trainiert', ziel: 30, bisher: uebungen.size },
  ];

  return defs.map((d) => ({ ...d, erreicht: d.bisher >= d.ziel }));
}

export type WochenZiel = {
  id: 'sessions' | 'volumen' | 'konsistenz';
  titel: string;
  beschreibung: string;
  soll: number;
  ist: number;
};

function montagYmd(d: Date): string {
  const kopie = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const wochentag = (kopie.getDay() + 6) % 7; /* Montag = 0 */
  kopie.setDate(kopie.getDate() - wochentag);
  return `${kopie.getFullYear()}-${String(kopie.getMonth() + 1).padStart(2, '0')}-${String(kopie.getDate()).padStart(2, '0')}`;
}

function tageZurueck(ymdStart: string, tage: number): string {
  const [y, m, d] = ymdStart.split('-').map(Number);
  const dt = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() - tage);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/**
 * Wochenaufgabe: rotiert ueber die Kalenderwochen (Montag als Epoche),
 * deterministisch, damit die Aufgabe nicht bei jedem Render wechselt.
 * Ziele: drei Einheiten, Vorwochen-Volumen plus fuenf Prozent, vier aktive Tage.
 */
export function wochenZiel(workouts: unknown[], refDate: Date = new Date()): WochenZiel {
  const montag = montagYmd(refDate);
  const sonntag = tageZurueck(montag, -6);
  const vorMontag = tageZurueck(montag, 7);
  const vorSonntag = tageZurueck(montag, 1);

  let einheitenDiese = 0;
  let volumenDiese = 0;
  const aktiveTage = new Set<string>();
  let volumenVor = 0;

  for (const w of workouts) {
    if (typeof w !== 'object' || w === null) continue;
    const tag = ymd((w as { date?: unknown }).date);
    const vol = workoutVolumen(w);
    if (tag >= montag && tag <= sonntag) {
      einheitenDiese += 1;
      volumenDiese += vol;
      aktiveTage.add(tag);
    } else if (tag >= vorMontag && tag <= vorSonntag) {
      volumenVor += vol;
    }
  }

  /* Kalenderwoche als fortlaufende Zahl: deterministisch ohne Datumsbibliothek. */
  const epochMontag = new Date(`${montag}T00:00:00`).getTime();
  const woche = Math.floor(epochMontag / (7 * 24 * 60 * 60 * 1000));
  const art = Math.abs(woche) % 3;

  if (art === 0) {
    return {
      id: 'sessions',
      titel: 'Drei Einheiten diese Woche',
      beschreibung: 'Konsistenz schlaegt Intensitaet',
      soll: 3,
      ist: einheitenDiese,
    };
  }
  if (art === 1) {
    const soll = Math.max(1_000, Math.round((volumenVor * 1.05) / 100) * 100);
    return {
      id: 'volumen',
      titel: 'Vorwoche steigern',
      beschreibung: 'Fuenf Prozent mehr Volumen als letzte Woche',
      soll,
      ist: volumenDiese,
    };
  }
  return {
    id: 'konsistenz',
    titel: 'Vier aktive Tage',
    beschreibung: 'An vier verschiedenen Tagen trainieren',
    soll: 4,
    ist: aktiveTage.size,
  };
}
