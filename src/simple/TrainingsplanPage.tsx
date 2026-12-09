/**
 * Trainingsplan — manuell, ohne Coach.
 *
 * Tims Vorgabe: Wochenansicht Montag bis Sonntag, darunter Workouts anlegen
 * (Gym, Laufen, Rad, Schwimmen, hybrid, Triathlon, EMOM, HIIT, Zirkel, frei) und
 * per Drag & Drop auf Tage ziehen. Mehrere Workouts je Tag, eines an mehreren
 * Tagen. Uebungen mit Saetzen (Wiederholungen, Gewicht, Satztyp) und Supersaetzen.
 *
 * Gestaltung 2.1: Tagesliste statt Sieben-Spalten-Raster (auf 390 px unlesbar),
 * Sheets statt eigener Overlays, Kennzahlen als Kit-Bausteine, Wochenwechsel im Kopf.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bike,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Dumbbell,
  Flame,
  Footprints,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  Repeat,
  Timer,
  Trash2,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/src/lib/api';
import ExercisePaletteModal from '@/src/components/workout/ExercisePaletteModal';
import type { LibraryExercise } from '@/src/lib/exerciseLibrary';
import {
  Abschnitt,
  Badge,
  Feld,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Seitenkopf,
  Sheet,
  Skelett,
} from '@/src/components/kit/kit';
import { todayYmd } from './simpleApi';
import { VORLAGEN, type Vorlage } from './planVorlagen';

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
  { id: 'gym', label: 'Gym', icon: Dumbbell, hinweis: 'Uebungen mit Saetzen und Gewicht' },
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

/**
 * Vier Arten stehen beim Anlegen zur Wahl — Tim wollte zuerst gefragt werden,
 * was fuer ein Workout entsteht. Die uebrigen Arten (Gym, Laufen, Rad …) bleiben
 * im Datenmodell, werden hier aber nicht mehr angeboten.
 */
export const NEUE_ARTEN: TrainingsArt[] = ['emom', 'hiit', 'zirkel', 'frei'];

/** Satztyp — warmup zaehlt nicht als Arbeitssatz. */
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
  /** Supersatz-Gruppe: Uebungen mit gleicher Kennung werden im Wechsel gemacht. */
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

const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

const artIcon = (art: TrainingsArt) => ARTEN.find((a) => a.id === art)?.icon ?? Dumbbell;
const artLabel = (art: TrainingsArt) => ARTEN.find((a) => a.id === art)?.label ?? art;

/** Montag der Woche, in der `ymd` liegt. */
function montagVon(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00`);
  const versatz = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - versatz);
  return d.toISOString().slice(0, 10);
}

function plusTage(ymd: string, tage: number): string {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + tage);
  return d.toISOString().slice(0, 10);
}

/** ISO-Kalenderwoche — nur fuer die Kopfzeile. */
function kwVon(ymd: string): number {
  const d = new Date(`${ymd}T12:00:00`);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const tag = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - tag);
  const jahresStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - jahresStart.getTime()) / 86400000 + 1) / 7);
}

function tagKurz(ymd: string): string {
  return `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}.`;
}

const neueId = () => Math.random().toString(36).slice(2, 10);

/** Leere Uebung mit einem Satz. */
function neueUebung(): Uebung {
  return {
    id: neueId(),
    name: '',
    supersatz: null,
    saetze: [{ id: neueId(), wiederholungen: 10, gewicht: null, typ: 'normal' }],
  };
}

const leeresIntervall = (): IntervallVorgabe => ({
  runden: null,
  arbeitSek: null,
  pauseSek: null,
  stationen: null,
});

/** Kleiner, quadratischer Icon-Knopf (44 px, wie alle Trefferflaechen). */
function IkonKnopf({
  label,
  onClick,
  children,
  ton,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  ton?: 'still' | 'gefahr' | 'akzent';
  disabled?: boolean;
}) {
  const farbe = ton === 'gefahr' ? 'var(--danger)' : ton === 'akzent' ? 'var(--accent)' : 'var(--muted)';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      disabled={disabled}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 44,
        height: 44,
        flexShrink: 0,
        border: 0,
        borderRadius: 'var(--radius-pill)',
        background: 'transparent',
        color: farbe,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.3 : 1,
      }}
    >
      {children}
    </button>
  );
}

export default function TrainingsplanPage() {
  const navigate = useNavigate();
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [plan, setPlan] = useState<PlanEintrag[]>([]);
  const [woche, setWoche] = useState(() => montagVon(todayYmd()));
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  /** Geoeffneter Editor: neue Vorlage oder bestehende. */
  const [editor, setEditor] = useState<Training | null>(null);
  /** Art-Auswahl vor dem Anlegen: ohne Wahl oeffnet sich kein Editor. */
  const [artWahl, setArtWahl] = useState(false);
  /** Vorlagen-Bibliothek offen? */
  const [vorlagen, setVorlagen] = useState(false);
  /** Tagesauswahl: welches Workout soll auf welchen Tag? (Handy-freundlich) */
  const [tagWahl, setTagWahl] = useState<Training | null>(null);
  /** Umgekehrt: Tag steht fest, Workout wird gewählt. */
  const [waehleTag, setWaehleTag] = useState<string | null>(null);
  /** Läuft gerade eine Vorlage oder das Kopieren? */
  const [arbeitet, setArbeitet] = useState<string | null>(null);
  /** Welches Training wird gerade gezogen (Drag & Drop). */
  const [zieht, setZieht] = useState<string | null>(null);
  /** Tag, ueber dem gerade gezogen wird — fuer die Hervorhebung. */
  const [ueberTag, setUeberTag] = useState<string | null>(null);

  const tageDerWoche = useMemo(
    () => Array.from({ length: 7 }, (_, i) => plusTage(woche, i)),
    [woche],
  );

  const laden = useCallback(async () => {
    setLaedt(true);
    try {
      const [t, p] = await Promise.all([
        api<{ trainings?: Training[] }>('/api/trainings'),
        api<{ eintraege?: PlanEintrag[] }>(
          `/api/trainings/plan?von=${tageDerWoche[0]}&bis=${tageDerWoche[6]}`,
        ),
      ]);
      setTrainings(Array.isArray(t.trainings) ? t.trainings : []);
      setPlan(Array.isArray(p.eintraege) ? p.eintraege : []);
      setFehler(null);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Konnte nicht laden.');
    } finally {
      setLaedt(false);
    }
  }, [tageDerWoche]);

  useEffect(() => {
    void laden();
  }, [laden]);

  /** Workout auf einen Tag legen. */
  const aufTagLegen = async (trainingsId: string, datum: string) => {
    try {
      await api('/api/trainings/plan', {
        method: 'POST',
        body: JSON.stringify({ trainingsId, datum }),
      });
      await laden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Konnte nicht einplanen.');
    }
  };

  /**
   * Fertige Vorlage übernehmen: legt alle Workouts an und verteilt sie auf die
   * Tage dieser Woche. Bestehende Einplanungen bleiben unberührt.
   */
  const legeVorlageAn = async (v: Vorlage) => {
    setArbeitet(v.id);
    setFehler(null);
    try {
      const ids = new Map<string, string>();
      for (const w of v.workouts) {
        const antwort = await api<{ training: { id: string } }>('/api/trainings', {
          method: 'POST',
          body: JSON.stringify({
            name: w.name,
            art: w.art,
            notiz: `Vorlage: ${v.titel}`,
            dauerMin: w.dauer ?? null,
            inhalt: {
              uebungen: w.uebungen.map((ue) => ({
                id: neueId(),
                name: ue.name,
                supersatz: null,
                saetze: Array.from({ length: ue.saetze }, () => ({
                  id: neueId(),
                  wiederholungen: ue.wdh,
                  gewicht: ue.gewicht ?? null,
                  typ: 'normal' as SatzTyp,
                })),
              })),
              intervall: w.intervall ?? { runden: null, arbeitSek: null, pauseSek: null, stationen: null },
            },
          }),
        });
        ids.set(w.key, antwort.training.id);
      }
      for (const eintrag of v.plan) {
        const id = ids.get(eintrag.workout);
        if (!id) continue;
        for (const tag of eintrag.tage) {
          await api('/api/trainings/plan', {
            method: 'POST',
            body: JSON.stringify({ trainingsId: id, datum: plusTage(woche, tag) }),
          });
        }
      }
      setVorlagen(false);
      await laden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Vorlage konnte nicht angelegt werden.');
    } finally {
      setArbeitet(null);
    }
  };

  const planEntfernen = async (id: string) => {
    try {
      await api(`/api/trainings/plan/${id}`, { method: 'DELETE' });
      await laden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Konnte nicht entfernen.');
    }
  };

  const trainingLoeschen = async (id: string) => {
    try {
      await api(`/api/trainings/${id}`, { method: 'DELETE' });
      await laden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Konnte nicht loeschen.');
    }
  };

  const speichern = async (t: Training) => {
    const rumpf = {
      name: t.name.trim() || 'Training',
      art: t.art,
      notiz: t.notiz,
      inhalt: t.inhalt,
      dauerMin: t.dauer_min,
    };
    try {
      if (t.id) {
        await api(`/api/trainings/${t.id}`, { method: 'PUT', body: JSON.stringify(rumpf) });
      } else {
        await api('/api/trainings', { method: 'POST', body: JSON.stringify(rumpf) });
      }
      setEditor(null);
      await laden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Konnte nicht speichern.');
    }
  };

  /** Wochenkennzahlen: dieselben Zahlen wie bisher, nur als Kit-Kennzahlen. */
  const summe = useMemo(() => {
    return plan.reduce(
      (a, x) => {
        const tr = trainings.find((t) => t.id === x.trainings_id);
        const uebungen = tr?.inhalt?.uebungen ?? [];
        return {
          einheiten: a.einheiten + 1,
          uebungen: a.uebungen + uebungen.length,
          saetze: a.saetze + uebungen.reduce((b, u) => b + u.saetze.length, 0),
          volumen:
            a.volumen +
            uebungen.reduce(
              (b, u) =>
                b + u.saetze.reduce((c, s) => c + (s.wiederholungen ?? 0) * (s.gewicht ?? 0), 0),
              0,
            ),
          minuten: a.minuten + (tr?.dauer_min ?? 0),
        };
      },
      { einheiten: 0, uebungen: 0, saetze: 0, volumen: 0, minuten: 0 },
    );
  }, [plan, trainings]);

  const heute = todayYmd();
  const istAktuelleWoche = woche === montagVon(heute);

  const kopf = (
    <Seitenkopf
      augenbraue={`KW ${kwVon(woche)}`}
      titel="Trainingsplan"
      hinweis={`${tagKurz(tageDerWoche[0])} – ${tagKurz(tageDerWoche[6])} · ${plan.length} ${
        plan.length === 1 ? 'Einheit' : 'Einheiten'
      } geplant`}
      aktion={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <IkonKnopf label="Vorige Woche" onClick={() => setWoche(plusTage(woche, -7))}>
            <ChevronLeft size={18} />
          </IkonKnopf>
          <Pille aktiv={istAktuelleWoche} onClick={() => setWoche(montagVon(heute))}>
            Diese Woche
          </Pille>
          <IkonKnopf label="Nächste Woche" onClick={() => setWoche(plusTage(woche, 7))}>
            <ChevronRight size={18} />
          </IkonKnopf>
        </div>
      }
    />
  );

  if (laedt && trainings.length === 0 && plan.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {kopf}
        <div className="p-raster p-raster--auto">
          {[0, 1, 2, 3].map((i) => (
            <Karte key={i}>
              <Skelett hoehe={11} breite="45%" />
              <div style={{ height: 10 }} />
              <Skelett hoehe={24} breite="60%" />
            </Karte>
          ))}
        </div>
        {[0, 1, 2].map((i) => (
          <Skelett key={i} hoehe={96} radius={22} />
        ))}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {kopf}

      {fehler ? (
        <Karte>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 200, fontSize: 13.5, color: 'var(--danger)' }}>{fehler}</span>
            <Knopf variante="rand" onClick={() => void laden()}>
              Erneut versuchen
            </Knopf>
          </div>
        </Karte>
      ) : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Knopf variante="voll" onClick={() => setArtWahl(true)}>
          <Plus size={16} /> Neues Workout
        </Knopf>
        <Knopf variante="rand" onClick={() => setVorlagen(true)}>
          <Copy size={15} /> Vorlagen
        </Knopf>
        <Knopf variante="rand" onClick={() => navigate('/coach')}>
          <Zap size={15} /> Von Coach erstellen
        </Knopf>
      </div>

      <div className="p-raster p-raster--auto">
        <Karte>
          <Kennzahl label="Einheiten" wert={summe.einheiten} einheit="diese Woche" />
        </Karte>
        <Karte>
          <Kennzahl label="Übungen" wert={summe.uebungen} einheit="in Summe" />
        </Karte>
        <Karte>
          <Kennzahl label="Sätze" wert={summe.saetze} einheit="geplant" />
        </Karte>
        <Karte>
          <Kennzahl
            label="Volumen"
            wert={summe.volumen > 0 ? Math.round(summe.volumen).toLocaleString('de-DE') : '—'}
            einheit={summe.volumen > 0 ? 'kg bewegt' : 'ohne Gewichte'}
          />
        </Karte>
      </div>

      <div>
        <Abschnitt
          titel="Woche"
          aktion={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--muted)' }}>
              <CalendarDays size={14} /> {summe.minuten > 0 ? `${summe.minuten} min geplant` : 'ohne Dauer'}
            </span>
          }
        />
        <div
          style={{
            display: 'grid',
            gap: 10,
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))',
          }}
        >
          {tageDerWoche.map((datum, i) => {
            const eintraege = plan.filter((p) => p.datum === datum);
            const istHeute = datum === heute;
            const hervorgehoben = ueberTag === datum;
            return (
              <div
                key={datum}
                onDragOver={(e) => {
                  e.preventDefault();
                  setUeberTag(datum);
                }}
                onDragLeave={() => setUeberTag((d) => (d === datum ? null : d))}
                onDrop={(e) => {
                  e.preventDefault();
                  setUeberTag(null);
                  const id = e.dataTransfer.getData('text/training') || zieht;
                  if (id) void aufTagLegen(id, datum);
                  setZieht(null);
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  padding: 14,
                  borderRadius: 'var(--radius-lg)',
                  background: hervorgehoben ? 'var(--accent-soft)' : 'var(--surface)',
                  border: `1px solid ${
                    hervorgehoben || istHeute ? 'var(--akzent-flaeche)' : 'var(--kante)'
                  }`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 24 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 650,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: istHeute ? 'var(--accent)' : 'var(--muted)',
                    }}
                  >
                    {WOCHENTAGE[i]}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }} className="tabular-nums">
                    {tagKurz(datum)}
                  </span>
                  {istHeute ? <Badge ton="akzent">heute</Badge> : null}
                  <span style={{ flex: 1 }} />
                  {eintraege.length === 0 ? (
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>frei</span>
                  ) : null}
                </div>

                {eintraege.map((e) => {
                  const Icon = artIcon(e.art);
                  return (
                    <div
                      key={e.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 6px 8px 12px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--surface-2)',
                      }}
                    >
                      <Icon size={16} style={{ flexShrink: 0, color: 'var(--accent)' }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {e.name}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {artLabel(e.art)}
                          {e.dauer_min ? ` · ${e.dauer_min} min` : ''}
                        </div>
                      </div>
                      <IkonKnopf label={`${e.name} von diesem Tag entfernen`} onClick={() => void planEntfernen(e.id)}>
                        <X size={16} />
                      </IkonKnopf>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setWaehleTag(datum)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    minHeight: 40,
                    border: '1px dashed var(--line-strong)',
                    borderRadius: 'var(--radius-sm)',
                    background: 'transparent',
                    color: 'var(--muted)',
                    fontFamily: 'inherit',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={14} /> {eintraege.length === 0 ? 'Workout einplanen' : 'Noch eins'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <Karte>
        <Abschnitt
          titel="Meine Workouts"
          aktion={
            <Knopf variante="still" onClick={() => setArtWahl(true)}>
              <Plus size={15} /> Neu
            </Knopf>
          }
        />
        {trainings.length === 0 ? (
          <Leer
            symbol={<Dumbbell size={22} />}
            titel="Noch kein Workout"
            text="Lege eines an — danach lässt es sich auf einen Tag ziehen oder antippen und einplanen."
            aktion={
              <Knopf variante="voll" onClick={() => setArtWahl(true)}>
                Workout anlegen
              </Knopf>
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {trainings.map((t) => {
              const Icon = artIcon(t.art);
              return (
                <div
                  key={t.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/training', t.id);
                    e.dataTransfer.effectAllowed = 'copy';
                    setZieht(t.id);
                  }}
                  onDragEnd={() => setZieht(null)}
                  className="p-zeile"
                  style={{ cursor: 'grab', paddingInline: 0 }}
                >
                  <GripVertical size={15} style={{ flexShrink: 0, color: 'var(--muted)' }} aria-hidden />
                  <Icon size={16} style={{ flexShrink: 0, color: 'var(--accent)' }} />
                  <button
                    type="button"
                    onClick={() => setTagWahl(t)}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      textAlign: 'left',
                      background: 'none',
                      border: 0,
                      padding: '4px 0',
                      fontFamily: 'inherit',
                      color: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    <span className="p-zeile__titel" style={{ display: 'block' }}>
                      {t.name}
                    </span>
                    <span className="p-zeile__neben">
                      {artLabel(t.art)}
                      {t.inhalt?.uebungen?.length ? ` · ${t.inhalt.uebungen.length} Übungen` : ''}
                      {t.dauer_min ? ` · ${t.dauer_min} min` : ''}
                    </span>
                  </button>
                  <IkonKnopf label={`${t.name} bearbeiten`} onClick={() => setEditor(t)}>
                    <Pencil size={16} />
                  </IkonKnopf>
                  <IkonKnopf label={`${t.name} löschen`} ton="gefahr" onClick={() => void trainingLoeschen(t.id)}>
                    <Trash2 size={16} />
                  </IkonKnopf>
                </div>
              );
            })}
          </div>
        )}
        <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
          Workout antippen und Tag wählen — oder am Rechner direkt auf einen Tag ziehen. Dasselbe Workout darf an
          mehreren Tagen liegen.
        </p>
      </Karte>

      {/* Workout → Tag */}
      <Sheet offen={tagWahl !== null} onClose={() => setTagWahl(null)} titel={tagWahl ? `${tagWahl.name} einplanen` : ''}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {tageDerWoche.map((datum, i) => {
            const anzahl = plan.filter((p) => p.datum === datum).length;
            const istHeute = datum === heute;
            return (
              <button
                key={datum}
                type="button"
                onClick={() => {
                  if (tagWahl) void aufTagLegen(tagWahl.id, datum);
                  setTagWahl(null);
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  minHeight: 64,
                  padding: '10px 12px',
                  alignItems: 'flex-start',
                  borderRadius: 'var(--radius)',
                  border: `1px solid ${istHeute ? 'var(--akzent-flaeche)' : 'var(--line)'}`,
                  background: 'var(--surface-2)',
                  color: 'var(--ink)',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 14, fontWeight: 620 }}>{WOCHENTAGE[i]}</span>
                <span style={{ fontSize: 12, color: 'var(--muted)' }} className="tabular-nums">
                  {tagKurz(datum)}
                  {anzahl > 0 ? ` · ${anzahl} geplant` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </Sheet>

      {/* Tag → Workout */}
      <Sheet
        offen={waehleTag !== null}
        onClose={() => setWaehleTag(null)}
        titel={waehleTag ? `Was kommt am ${tagKurz(waehleTag)}?` : ''}
      >
        {trainings.length === 0 ? (
          <Leer
            symbol={<Dumbbell size={22} />}
            titel="Noch kein Workout"
            text="Lege zuerst eines an, dann lässt es sich einplanen."
            aktion={
              <Knopf
                variante="voll"
                onClick={() => {
                  setWaehleTag(null);
                  setArtWahl(true);
                }}
              >
                Workout anlegen
              </Knopf>
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {trainings.map((t) => {
              const Icon = artIcon(t.art);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    void aufTagLegen(t.id, waehleTag ?? heute);
                    setWaehleTag(null);
                  }}
                  className="p-zeile"
                  style={{
                    paddingInline: 0,
                    background: 'none',
                    border: 0,
                    borderBottom: '1px solid var(--line)',
                    fontFamily: 'inherit',
                    color: 'inherit',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Icon size={16} style={{ flexShrink: 0, color: 'var(--accent)' }} />
                  <span className="p-zeile__haupt">
                    <span className="p-zeile__titel">{t.name}</span>
                    <span className="p-zeile__neben">
                      {artLabel(t.art)}
                      {t.inhalt?.uebungen?.length ? ` · ${t.inhalt.uebungen.length} Übungen` : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Sheet>

      {/* Vorlagen */}
      <Sheet offen={vorlagen} onClose={() => setVorlagen(false)} titel="Vorlage übernehmen">
        <p style={{ margin: '0 0 12px', fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
          Legt die Workouts an und verteilt sie auf diese Woche. Danach frei änderbar — nichts ist fest verdrahtet.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {VORLAGEN.map((v) => (
            <div key={v.id} style={{ padding: 14, borderRadius: 'var(--radius)', background: 'var(--surface-2)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 620 }}>{v.titel}</div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 650,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: 'var(--accent)',
                    }}
                  >
                    {v.aufwand}
                  </div>
                </div>
                <Knopf variante="rand" onClick={() => void legeVorlageAn(v)} disabled={arbeitet !== null}>
                  {arbeitet === v.id ? 'Lege an …' : 'Übernehmen'}
                </Knopf>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>{v.beschreibung}</p>
              <p style={{ margin: '4px 0 0', fontSize: 11.5, color: 'var(--muted)' }}>
                {v.workouts.map((w) => `${w.name} (${w.uebungen.length} Übungen)`).join(' · ')}
              </p>
            </div>
          ))}
        </div>
      </Sheet>

      {/* Art-Auswahl */}
      <Sheet offen={artWahl} onClose={() => setArtWahl(false)} titel="Was für ein Workout?">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {NEUE_ARTEN.map((id) => {
            const art = ARTEN.find((a) => a.id === id);
            if (!art) return null;
            const Icon = art.icon;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setArtWahl(false);
                  setEditor({
                    id: '',
                    name: art.label,
                    art: id,
                    notiz: null,
                    inhalt: { uebungen: [], intervall: leeresIntervall() },
                    dauer_min: null,
                  });
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 6,
                  minHeight: 96,
                  padding: 14,
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--line)',
                  background: 'var(--surface-2)',
                  color: 'var(--ink)',
                  fontFamily: 'inherit',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Icon size={18} style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: 14.5, fontWeight: 620 }}>{art.label}</span>
                <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--muted)' }}>{art.hinweis}</span>
              </button>
            );
          })}
        </div>
      </Sheet>

      {editor && (
        <EditorSheet training={editor} onClose={() => setEditor(null)} onSave={(t) => void speichern(t)} />
      )}
    </div>
  );
}

/** Editor fuer ein Workout — Art-abhaengige Felder. */
function EditorSheet({
  training,
  onClose,
  onSave,
}: {
  training: Training;
  onClose: () => void;
  onSave: (t: Training) => void;
}) {
  const [t, setT] = useState<Training>(() => ({
    ...training,
    inhalt: {
      /* Neu: leer starten — Übungen kommen aus dem Katalog, nicht als leere Zeile. */
      uebungen: training.inhalt?.uebungen ?? [],
      intervall: training.inhalt?.intervall ?? leeresIntervall(),
    },
  }));
  /** Übungskatalog (ExerciseDB) offen? */
  const [katalog, setKatalog] = useState(false);

  /** Aus dem Katalog gewählte Übungen als Zeilen übernehmen. */
  const uebernehmeAusKatalog = (liste: LibraryExercise[]) => {
    setT((alt) => {
      const vorhanden = alt.inhalt.uebungen ?? [];
      const neu = liste.map((ex) => ({ ...neueUebung(), name: ex.name }));
      return { ...alt, inhalt: { ...alt.inhalt, uebungen: [...vorhanden, ...neu] } };
    });
    setKatalog(false);
  };

  const istIntervall = ['emom', 'hiit', 'zirkel'].includes(t.art);
  const uebungen = t.inhalt.uebungen ?? [];

  const setUebungen = (liste: Uebung[]) =>
    setT((alt) => ({ ...alt, inhalt: { ...alt.inhalt, uebungen: liste } }));

  const setIntervall = (feld: keyof IntervallVorgabe, wert: number | null) =>
    setT((alt) => ({
      ...alt,
      inhalt: {
        ...alt.inhalt,
        intervall: { ...(alt.inhalt.intervall ?? leeresIntervall()), [feld]: wert },
      },
    }));

  const satzSumme = uebungen.reduce((a, x) => a + x.saetze.length, 0);
  const volumen = uebungen.reduce(
    (a, x) => a + x.saetze.reduce((b, sy) => b + (sy.wiederholungen ?? 0) * (sy.gewicht ?? 0), 0),
    0,
  );
  const Icon = artIcon(t.art);

  return (
    <>
      <Sheet offen onClose={onClose} titel={training.id ? 'Workout bearbeiten' : 'Neues Workout'}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Badge ton="akzent">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon size={13} /> {artLabel(t.art)}
              </span>
            </Badge>
            {uebungen.length > 0 ? (
              <span style={{ fontSize: 12, color: 'var(--muted)' }} className="tabular-nums">
                {uebungen.length} Übungen · {satzSumme} Sätze
                {volumen > 0 ? ` · ${Math.round(volumen).toLocaleString('de-DE')} kg` : ''}
              </span>
            ) : null}
          </div>

          <Feld
            label="Name"
            value={t.name}
            onChange={(e) => setT((alt) => ({ ...alt, name: e.target.value }))}
            placeholder="z. B. Push Day, 5 km locker, EMOM 20"
          />

          {istIntervall && (
            <div
              style={{
                padding: 14,
                borderRadius: 'var(--radius)',
                background: 'var(--surface-2)',
              }}
            >
              <p
                style={{
                  margin: '0 0 10px',
                  fontSize: 11,
                  fontWeight: 650,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--accent)',
                }}
              >
                {t.art === 'emom' ? 'EMOM' : t.art === 'hiit' ? 'HIIT' : 'Zirkel'}-Vorgabe
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                {[
                  { feld: 'runden' as const, label: t.art === 'emom' ? 'Minuten' : 'Runden' },
                  { feld: 'arbeitSek' as const, label: 'Belastung (s)' },
                  { feld: 'pauseSek' as const, label: 'Pause (s)' },
                  { feld: 'stationen' as const, label: 'Stationen' },
                ].map((f) => (
                  <Feld
                    key={f.feld}
                    label={f.label}
                    type="number"
                    inputMode="numeric"
                    className="tabular-nums"
                    value={t.inhalt.intervall?.[f.feld] ?? ''}
                    onChange={(e) => setIntervall(f.feld, e.target.value === '' ? null : Number(e.target.value))}
                  />
                ))}
              </div>
            </div>
          )}

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <p
                style={{
                  margin: 0,
                  fontSize: 11,
                  fontWeight: 650,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--muted)',
                }}
              >
                Übungen
              </p>
              <Knopf variante="rand" onClick={() => setKatalog(true)}>
                <Plus size={15} /> Hinzufügen
              </Knopf>
            </div>

            {uebungen.length === 0 ? (
              <p
                style={{
                  margin: '10px 0 0',
                  padding: 14,
                  borderRadius: 'var(--radius)',
                  border: '1px dashed var(--line-strong)',
                  fontSize: 12.5,
                  lineHeight: 1.5,
                  color: 'var(--muted)',
                }}
              >
                Noch keine Übung. Über „Hinzufügen" öffnest du den Katalog und filterst nach Muskelgruppe.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                {uebungen.map((u, idx) => (
                  <div key={u.id} style={{ padding: 12, borderRadius: 'var(--radius)', background: 'var(--surface-2)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <input
                        value={u.name}
                        onChange={(e) =>
                          setUebungen(uebungen.map((x) => (x.id === u.id ? { ...x, name: e.target.value } : x)))
                        }
                        placeholder="Übung, z. B. Bankdrücken"
                        aria-label="Übungsname"
                        className="p-feld"
                        style={{ flex: 1, minWidth: 150 }}
                      />
                      <Pille
                        aktiv={Boolean(u.supersatz)}
                        onClick={() =>
                          setUebungen(
                            uebungen.map((x) =>
                              x.id === u.id
                                ? { ...x, supersatz: x.supersatz ? null : `S${Math.floor(idx / 2) + 1}` }
                                : x,
                            ),
                          )
                        }
                        title="Supersatz: zwei Übungen im Wechsel"
                      >
                        {u.supersatz ? `SS ${u.supersatz}` : 'Supersatz'}
                      </Pille>
                      <IkonKnopf
                        label="Übung nach oben"
                        disabled={idx === 0}
                        onClick={() =>
                          setUebungen(
                            uebungen.flatMap((x, i2) => {
                              if (i2 !== idx) return [x];
                              if (i2 === 0) return [x, uebungen[1]].filter(Boolean);
                              return [uebungen[i2 - 1], x];
                            }) as Uebung[],
                          )
                        }
                      >
                        <ChevronUp size={16} />
                      </IkonKnopf>
                      <IkonKnopf
                        label="Übung nach unten"
                        disabled={idx === uebungen.length - 1}
                        onClick={() => {
                          if (idx >= uebungen.length - 1) return;
                          const kopie = [...uebungen];
                          [kopie[idx], kopie[idx + 1]] = [kopie[idx + 1], kopie[idx]];
                          setUebungen(kopie);
                        }}
                      >
                        <ChevronDown size={16} />
                      </IkonKnopf>
                      <IkonKnopf
                        label="Übung duplizieren"
                        onClick={() =>
                          setUebungen([
                            ...uebungen.slice(0, idx + 1),
                            { ...u, id: neueId(), saetze: u.saetze.map((sy) => ({ ...sy, id: neueId() })) },
                            ...uebungen.slice(idx + 1),
                          ])
                        }
                      >
                        <Copy size={15} />
                      </IkonKnopf>
                      <IkonKnopf
                        label="Übung entfernen"
                        ton="gefahr"
                        onClick={() => setUebungen(uebungen.filter((x) => x.id !== u.id))}
                      >
                        <Trash2 size={15} />
                      </IkonKnopf>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                      {u.saetze.map((s) => (
                        <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{ width: 44, flexShrink: 0, fontSize: 11.5, color: 'var(--muted)' }}
                            className="tabular-nums"
                          >
                            Satz {u.saetze.indexOf(s) + 1}
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            value={s.wiederholungen ?? ''}
                            onChange={(e) =>
                              setUebungen(
                                uebungen.map((x) =>
                                  x.id === u.id
                                    ? {
                                        ...x,
                                        saetze: x.saetze.map((y) =>
                                          y.id === s.id
                                            ? {
                                                ...y,
                                                wiederholungen:
                                                  e.target.value === '' ? null : Number(e.target.value),
                                              }
                                            : y,
                                        ),
                                      }
                                    : x,
                                ),
                              )
                            }
                            placeholder="Wdh"
                            aria-label="Wiederholungen"
                            className="p-feld tabular-nums"
                            style={{ width: 76 }}
                          />
                          <input
                            type="number"
                            inputMode="decimal"
                            value={s.gewicht ?? ''}
                            onChange={(e) =>
                              setUebungen(
                                uebungen.map((x) =>
                                  x.id === u.id
                                    ? {
                                        ...x,
                                        saetze: x.saetze.map((y) =>
                                          y.id === s.id
                                            ? { ...y, gewicht: e.target.value === '' ? null : Number(e.target.value) }
                                            : y,
                                        ),
                                      }
                                    : x,
                                ),
                              )
                            }
                            placeholder="kg"
                            aria-label="Gewicht"
                            className="p-feld tabular-nums"
                            style={{ width: 76 }}
                          />
                          <select
                            value={s.typ}
                            onChange={(e) =>
                              setUebungen(
                                uebungen.map((x) =>
                                  x.id === u.id
                                    ? {
                                        ...x,
                                        saetze: x.saetze.map((y) =>
                                          y.id === s.id ? { ...y, typ: e.target.value as SatzTyp } : y,
                                        ),
                                      }
                                    : x,
                                ),
                              )
                            }
                            aria-label="Satztyp"
                            className="p-feld"
                            style={{ flex: 1, minWidth: 90 }}
                          >
                            <option value="normal">Arbeit</option>
                            <option value="warmup">Aufwärmen</option>
                            <option value="top">Top-Satz</option>
                          </select>
                          <IkonKnopf
                            label="Satz entfernen"
                            onClick={() =>
                              setUebungen(
                                uebungen.map((x) =>
                                  x.id === u.id ? { ...x, saetze: x.saetze.filter((y) => y.id !== s.id) } : x,
                                ),
                              )
                            }
                          >
                            <X size={15} />
                          </IkonKnopf>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setUebungen(
                            uebungen.map((x) =>
                              x.id === u.id
                                ? {
                                    ...x,
                                    saetze: [
                                      ...x.saetze,
                                      { id: neueId(), wiederholungen: 10, gewicht: null, typ: 'normal' },
                                    ],
                                  }
                                : x,
                            ),
                          )
                        }
                        style={{
                          alignSelf: 'flex-start',
                          marginTop: 2,
                          minHeight: 40,
                          padding: '0 12px',
                          border: 0,
                          borderRadius: 'var(--radius-pill)',
                          background: 'transparent',
                          color: 'var(--accent)',
                          fontFamily: 'inherit',
                          fontSize: 12.5,
                          fontWeight: 620,
                          cursor: 'pointer',
                        }}
                      >
                        + Satz
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Feld
            label="Notiz"
            value={t.notiz ?? ''}
            onChange={(e) => setT((alt) => ({ ...alt, notiz: e.target.value || null }))}
            placeholder="z. B. langsam ablassen, letzter Satz bis zum Versagen"
          />

          <Feld
            label="Dauer (min)"
            type="number"
            inputMode="numeric"
            className="tabular-nums"
            value={t.dauer_min ?? ''}
            onChange={(e) =>
              setT((alt) => ({ ...alt, dauer_min: e.target.value === '' ? null : Number(e.target.value) }))
            }
            placeholder="45"
            style={{ maxWidth: 120 }}
          />

          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <Knopf variante="voll" weit onClick={() => onSave(t)}>
              Speichern
            </Knopf>
            <Knopf variante="still" onClick={onClose}>
              Abbrechen
            </Knopf>
          </div>
        </div>
      </Sheet>

      <ExercisePaletteModal
        open={katalog}
        onClose={() => setKatalog(false)}
        onPickMultiple={uebernehmeAusKatalog}
        multiSelect
      />
    </>
  );
}
