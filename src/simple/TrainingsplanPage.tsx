/**
 * Trainingsplan — manuell, ohne Coach.
 *
 * Wochenansicht Montag bis Sonntag, darunter „Meine Workouts". Angelegt wird
 * seit 4.4.0 über den Assistenten (`TrainingsWizard`): Art → Eckdaten →
 * Übungen → Tage. Vorher waren es zwei Dialoge und danach Suchen in der Liste.
 *
 * Typen und Helfer liegen in `planModel.ts`, weil Seite und Assistent sie
 * gemeinsam brauchen. Sie werden hier weiter exportiert, damit ältere Importe
 * (z. B. `planVorlagen`) unverändert funktionieren.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dumbbell,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/src/lib/api';
import {
  Abschnitt,
  Badge,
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
import TrainingsWizard from './TrainingsWizard';
import {
  WOCHENTAGE,
  artIcon,
  artLabel,
  kwVon,
  montagVon,
  neueId,
  plusTage,
  tagKurz,
  type PlanEintrag,
  type SatzTyp,
  type Training,
} from './planModel';

export type {
  IntervallVorgabe,
  PlanEintrag,
  Satz,
  SatzTyp,
  Training,
  TrainingsArt,
  Uebung,
} from './planModel';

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
  /**
   * Anlegen und Bearbeiten laufen über einen Weg: der Assistent.
   * `null` = geschlossen, `start === null` = neues Workout.
   */
  const [assistent, setAssistent] = useState<{ start: Training | null } | null>(null);
  /** Vorlagen-Bibliothek offen? */
  const [vorlagen, setVorlagen] = useState(false);
  const [vorlagenSuche, setVorlagenSuche] = useState('');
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

  /**
   * Ergebnis des Assistenten übernehmen: Workout anlegen oder ändern und die
   * gewählten Tage in einem Zug einplanen. Fehler gehen zurück an den
   * Assistenten, damit sie dort am Knopf stehen und nichts halb gespeichert wirkt.
   */
  const speichereAusAssistent = async (t: Training, tage: string[]) => {
    const rumpf = {
      name: t.name.trim() || 'Training',
      art: t.art,
      notiz: t.notiz,
      inhalt: t.inhalt,
      dauerMin: t.dauer_min,
    };
    let id = t.id;
    if (id) {
      await api(`/api/trainings/${id}`, { method: 'PUT', body: JSON.stringify(rumpf) });
    } else {
      const antwort = await api<{ training: { id: string } }>('/api/trainings', {
        method: 'POST',
        body: JSON.stringify(rumpf),
      });
      id = antwort.training.id;
    }
    for (const datum of tage) {
      await api('/api/trainings/plan', {
        method: 'POST',
        body: JSON.stringify({ trainingsId: id, datum }),
      });
    }
    setAssistent(null);
    await laden();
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

  /*
   * Der Assistent ersetzt die Seite, statt unter ihr zu hängen: Anlegen ist ein
   * eigener Vorgang, kein Anhängsel der Wochenansicht.
   */
  if (assistent) {
    return (
      <TrainingsWizard
        start={assistent.start}
        woche={woche}
        heute={heute}
        belegteTage={plan.reduce<Record<string, number>>((a, e) => {
          a[e.datum] = (a[e.datum] ?? 0) + 1;
          return a;
        }, {})}
        onAbbrechen={() => setAssistent(null)}
        onFertig={speichereAusAssistent}
      />
    );
  }

  const kopf = (
    <Seitenkopf
      augenbraue={`KW ${kwVon(woche)}`}
      titel="Trainingsplan"
      hinweis={`${plan.length} ${plan.length === 1 ? 'Einheit' : 'Einheiten'} geplant`}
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
        <Knopf variante="voll" onClick={() => setAssistent({ start: null })}>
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
              <CalendarDays size={14} /> {`${tagKurz(tageDerWoche[0])}–${tagKurz(tageDerWoche[6])}`}
              {summe.minuten > 0 ? ` · ${summe.minuten} min` : ''}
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
            <Knopf variante="still" onClick={() => setAssistent({ start: null })}>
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
              <Knopf variante="voll" onClick={() => setAssistent({ start: null })}>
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
                  <IkonKnopf label={`${t.name} bearbeiten`} onClick={() => setAssistent({ start: t })}>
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
                  setAssistent({ start: null });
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
        <input
          value={vorlagenSuche}
          onChange={(e) => setVorlagenSuche(e.target.value)}
          placeholder="Vorlage suchen (Name, Beschreibung oder Übung)"
          aria-label="Vorlage suchen"
          style={{
            width: '100%',
            marginBottom: 12,
            padding: '10px 12px',
            borderRadius: 'var(--radius)',
            border: '1px solid var(--line)',
            background: 'var(--surface)',
            color: 'var(--ink)',
            font: 'inherit',
            fontSize: 14,
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(vorlagenSuche.trim()
            ? VORLAGEN.filter(
                (v) =>
                  v.titel.toLowerCase().includes(vorlagenSuche.trim().toLowerCase()) ||
                  v.beschreibung.toLowerCase().includes(vorlagenSuche.trim().toLowerCase()) ||
                  v.workouts.some((w) =>
                    w.uebungen.some((u) => u.name.toLowerCase().includes(vorlagenSuche.trim().toLowerCase())),
                  ),
              )
            : VORLAGEN
          ).map((v) => (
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
        {VORLAGEN.length > 0 &&
        vorlagenSuche.trim() &&
        !VORLAGEN.some(
          (v) =>
            v.titel.toLowerCase().includes(vorlagenSuche.trim().toLowerCase()) ||
            v.beschreibung.toLowerCase().includes(vorlagenSuche.trim().toLowerCase()) ||
            v.workouts.some((w) =>
              w.uebungen.some((u) => u.name.toLowerCase().includes(vorlagenSuche.trim().toLowerCase())),
            ),
        ) ? (
          <p style={{ margin: '0', fontSize: 12.5, color: 'var(--muted)' }}>
            Keine Vorlage gefunden. Suchbegriff ändern oder Vorlage von Hand anlegen.
          </p>
        ) : null}
      </Sheet>
    </div>
  );
}
