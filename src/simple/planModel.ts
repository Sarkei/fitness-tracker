/**
 * Datenmodell des manuellen Trainingsplans.
 *
 * Lag bis 4.3.0 in `TrainingsplanPage.tsx`; seit dem Umbau der Plan-Erstellung
 * (4.4.0) teilen sich Seite und Assistent dieselben Typen. Reine Daten und
 * Hilfsfunktionen, kein React — damit auch außerhalb der Seite nutzbar.
 */

import { Bike, Dumbbell, Flame, Footprints, Layers, Repeat, Timer, Waves, Zap } from 'lucide-react';

/** Art des Trainings — bestimmt den Editor und das Symbol. */
export type TrainingsArt =
  | 'gym'
  | 'laufen'
  | 'rad'
  | 'schwimmen'
  | 'hybrid'
  | 'triathlon'
  | 'emom'
  | 'hiit'
  | 'zirkel'
  | 'frei';

export const ARTEN: Array<{ id: TrainingsArt; label: string; icon: typeof Dumbbell; hinweis: string }> = [
  { id: 'gym', label: 'Gym', icon: Dumbbell, hinweis: 'Übungen mit Sätzen und Gewicht' },
  { id: 'laufen', label: 'Laufen', icon: Footprints, hinweis: 'Distanz, Tempo, Intervalle' },
  { id: 'rad', label: 'Rad', icon: Bike, hinweis: 'Distanz, Watt, Kadenz' },
  { id: 'schwimmen', label: 'Schwimmen', icon: Waves, hinweis: 'Bahnen und Zeiten' },
  { id: 'hybrid', label: 'Hybrid', icon: Layers, hinweis: 'Kraft und Ausdauer gemischt' },
  { id: 'triathlon', label: 'Triathlon', icon: Layers, hinweis: 'Schwimmen, Rad, Laufen' },
  { id: 'emom', label: 'EMOM', icon: Timer, hinweis: 'Jede Minute eine Aufgabe' },
  { id: 'hiit', label: 'HIIT', icon: Zap, hinweis: 'Belastung und Pause im Wechsel' },
  { id: 'zirkel', label: 'Zirkel', icon: Repeat, hinweis: 'Stationen in Runden' },
  { id: 'frei', label: 'Frei', icon: Flame, hinweis: 'Ohne festes Schema' },
];

export const artIcon = (art: TrainingsArt) => ARTEN.find((a) => a.id === art)?.icon ?? Dumbbell;
export const artLabel = (art: TrainingsArt) => ARTEN.find((a) => a.id === art)?.label ?? art;

/** Satztyp — warmup zählt nicht als Arbeitssatz. */
export type SatzTyp = 'warmup' | 'normal' | 'top';

export type Satz = {
  id: string;
  wiederholungen: number | null;
  gewicht: number | null;
  typ: SatzTyp;
};

export type Uebung = {
  id: string;
  name: string;
  /** Supersatz-Gruppe: Übungen mit gleicher Kennung werden im Wechsel gemacht. */
  supersatz: string | null;
  saetze: Satz[];
  /** Nur bei Intervall-Arten: Belastung/Pause in Sekunden. */
  belastungSek?: number | null;
  pauseSek?: number | null;
};

export type IntervallVorgabe = {
  /** EMOM: Minuten. HIIT: Runden. Zirkel: Runden. */
  runden: number | null;
  arbeitSek: number | null;
  pauseSek: number | null;
  /** Zirkel: Stationen je Runde. */
  stationen: number | null;
};

export type Training = {
  id: string;
  name: string;
  art: TrainingsArt;
  notiz: string | null;
  inhalt: { uebungen?: Uebung[]; intervall?: IntervallVorgabe };
  dauer_min: number | null;
};

export type PlanEintrag = {
  id: string;
  datum: string;
  reihenfolge: number;
  trainings_id: string;
  name: string;
  art: TrainingsArt;
  inhalt: Training['inhalt'];
  dauer_min: number | null;
};

export const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export const neueId = () => Math.random().toString(36).slice(2, 10);

/** Leere Übung mit einem Satz. */
export function neueUebung(): Uebung {
  return {
    id: neueId(),
    name: '',
    supersatz: null,
    saetze: [{ id: neueId(), wiederholungen: 10, gewicht: null, typ: 'normal' }],
  };
}

export const leeresIntervall = (): IntervallVorgabe => ({
  runden: null,
  arbeitSek: null,
  pauseSek: null,
  stationen: null,
});

/** Montag der Woche, in der `ymd` liegt. */
export function montagVon(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00`);
  const versatz = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - versatz);
  return d.toISOString().slice(0, 10);
}

export function plusTage(ymd: string, tage: number): string {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + tage);
  return d.toISOString().slice(0, 10);
}

/** ISO-Kalenderwoche — nur fuer die Kopfzeile. */
export function kwVon(ymd: string): number {
  const d = new Date(`${ymd}T12:00:00`);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const tag = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - tag);
  const jahresStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - jahresStart.getTime()) / 86400000 + 1) / 7);
}

export function tagKurz(ymd: string): string {
  return `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}.`;
}

/** Sätze einer Übung gleichmäßig setzen — die schnelle Variante im Assistenten. */
export function saetzeMitAnzahl(uebung: Uebung, anzahl: number, wiederholungen?: number | null): Satz[] {
  const ziel = Math.max(1, Math.min(12, Math.round(anzahl)));
  const wdh = wiederholungen ?? uebung.saetze[0]?.wiederholungen ?? 10;
  const gewicht = uebung.saetze[0]?.gewicht ?? null;
  const vorhanden = uebung.saetze.slice(0, ziel);
  const fehlend = Array.from({ length: Math.max(0, ziel - vorhanden.length) }, () => ({
    id: neueId(),
    wiederholungen: wdh,
    gewicht,
    typ: 'normal' as SatzTyp,
  }));
  return [...vorhanden, ...fehlend];
}

/** Wiederholungen aller Sätze gleich setzen. */
export function wiederholungenSetzen(uebung: Uebung, wiederholungen: number): Satz[] {
  return uebung.saetze.map((s) => ({ ...s, wiederholungen }));
}

/** Gewicht aller Arbeitssätze gleich setzen (Aufwärmen bleibt unberührt). */
export function gewichtSetzen(uebung: Uebung, gewicht: number | null): Satz[] {
  return uebung.saetze.map((s) => (s.typ === 'warmup' ? s : { ...s, gewicht }));
}
