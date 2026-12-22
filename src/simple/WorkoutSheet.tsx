import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Dumbbell, Pause, SkipForward, Sparkles, Timer, Trophy, X } from 'lucide-react';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';
import { Knopf, Pille, Ring, Sheet, Stepper, tick } from '@/src/components/kit/kit';
import { saveWorkout, type PlanDay, type PlanExercise, type SaveSet } from './simpleApi';
import { vorratWorkouts } from '@/src/lib/vorladen';
import { toYmd } from './analytics';
import type { Workout } from '@/src/types';
import { suggestSetForExercise, type SetSuggestion } from '@/src/lib/progressiveOverload';
import { pruefeSatz, type PrFund } from '@/src/lib/prDetection';

type Art = 'normal' | 'warmup' | 'drop' | 'failure';

type Satz = { weight: number; reps: number; erledigt: boolean; art: Art; rpe?: number };
type Uebung = { name: string; plan: string; saetze: Satz[]; rest: number; letztesMal: number | null };

const ARTEN: Array<{ id: Art; label: string }> = [
  { id: 'normal', label: 'Arbeitssatz' },
  { id: 'warmup', label: 'Aufwärmen' },
  { id: 'drop', label: 'Dropsatz' },
  { id: 'failure', label: 'Bis Versagen' },
];

function zahlWert(value: unknown, fallback: number): number {
  const parsed = Number(String(value ?? '').replace(/[^0-9.,]/g, '').replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function saetzeAusPlan(entry: PlanExercise): Satz[] {
  const anzahl = Math.min(10, Math.max(1, Math.round(zahlWert(entry.sets, 3))));
  const reps = zahlWert(entry.reps, 10);
  const gewicht = Number(String(entry.weight ?? '').replace(/[^0-9.,]/g, '').replace(',', '.')) || 0;
  return Array.from({ length: anzahl }, () => ({ weight: gewicht, reps, erledigt: false, art: 'normal' as Art }));
}

function restSekunden(entry: PlanExercise): number {
  const roh = String(entry.rest ?? '');
  const treffer = roh.match(/(\d+)/);
  if (!treffer) return 90;
  const wert = Number(treffer[1]);
  return /min/i.test(roh) ? wert * 60 : wert;
}

function mmss(sekunden: number): string {
  const s = Math.max(0, Math.round(sekunden));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Satz-Player: eine Übung, ein Satz, eine Entscheidung.
 *
 * Vollbild, damit während des Satzes nichts anderes ablenkt. Oben der
 * Fortschritt über die ganze Einheit, in der Mitte die Held-Zahl (Satz von
 * gesamt) im Ring, darunter Gewicht und Wiederholungen als große Stepper.
 * Jeder abgeschlossene Satz landet sofort im Entwurf (localStorage) — ein
 * Absturz oder ein Anruf kostet keinen Satz.
 */
export default function WorkoutSheet({
  day,
  name,
  date,
  onClose,
  onSaved,
}: {
  day: PlanDay | null;
  name: string;
  date: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  useMobileOverlaySheet(true);

  const entwurfKey = `vrtx_spieler_${date}_${name}`;

  const [uebungen, setUebungen] = useState<Uebung[]>(() => {
    const ausPlan = (day?.exercises ?? []).map((e) => ({
      name: e.name,
      plan: `${e.sets ?? 3} × ${e.reps ?? 10}`,
      saetze: saetzeAusPlan(e),
      rest: restSekunden(e),
      letztesMal: null as number | null,
    }));
    if (ausPlan.length) return ausPlan;

    try {
      const roh = localStorage.getItem(entwurfKey);
      if (roh) {
        const gespeichert = JSON.parse(roh) as Uebung[];
        if (Array.isArray(gespeichert) && gespeichert.length) return gespeichert;
      }
    } catch {
      /* Entwurf unlesbar — dann leer starten */
    }
    return [
      {
        name: 'Erste Übung',
        plan: '3 × 10',
        saetze: Array.from({ length: 3 }, () => ({ weight: 0, reps: 10, erledigt: false, art: 'normal' as Art })),
        rest: 90,
        letztesMal: null,
      },
    ];
  });

  const [aktiv, setAktiv] = useState(0);
  const [satzIndex, setSatzIndex] = useState(0);
  const [pause, setPause] = useState(0);
  const [pausenLaenge, setPausenLaenge] = useState(90);
  const [pausenOffen, setPausenOffen] = useState(false);
  const [start] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [fertigOffen, setFertigOffen] = useState(false);
  const [sessionRpe, setSessionRpe] = useState<number | null>(null);
  const [speichert, setSpeichert] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [gewichtFokus, setGewichtFokus] = useState(0);
  const wischStart = useRef<{ x: number; y: number } | null>(null);
  const [historie, setHistorie] = useState<unknown[]>([]);
  const [rekord, setRekord] = useState<PrFund>(null);
  const [vorschlag, setVorschlag] = useState<SetSuggestion | null>(null);

  const uebung = uebungen[aktiv] ?? uebungen[0];
  const satz = uebung?.saetze[satzIndex] ?? uebung?.saetze[0];

  /* Letztes Mal: schwerster Satz dieser Übung aus den letzten Einheiten. */
  useEffect(() => {
    let ab = false;
    void vorratWorkouts()
      .then((liste) => {
        if (ab) return;
        setHistorie(liste);
        setUebungen((prev) =>
          prev.map((u) => {
            const treffer = liste
              .filter((w) => toYmd(w.date) < date && w.source !== 'garmin')
              .sort((a, b) => String(b.date).localeCompare(String(a.date)))
              .flatMap((w) => (w.exercises ?? []).filter((e) => e.name === u.name))
              .flatMap((e) => (Array.isArray((e as { sets?: unknown[] }).sets) ? (e as { sets?: Array<{ weight?: number }> }).sets! : []))
              .map((s) => Number(s.weight) || 0)
              .filter((v) => v > 0);
            return { ...u, letztesMal: treffer.length ? Math.max(...treffer) : null };
          }),
        );
      })
      .catch(() => {});
    return () => {
      ab = true;
    };
  }, [date]);

  /* Overload-Vorschlag aus der Historie: letzte Werte plus Deload-Erkennung. */
  useEffect(() => {
    const u = uebungen[aktiv];
    if (!u || historie.length === 0) {
      setVorschlag(null);
      return;
    }
    try {
      setVorschlag(suggestSetForExercise(historie as unknown as Workout[], u.name, 0));
    } catch {
      setVorschlag(null);
    }
  }, [aktiv, uebungen, historie]);

  /* Rekord-Banner nach sechs Sekunden zurueckziehen (Konfetti fliegt sofort). */
  useEffect(() => {
    if (!rekord) return;
    const id = window.setTimeout(() => setRekord(null), 6000);
    return () => window.clearTimeout(id);
  }, [rekord]);

  /* Takt: Einheiten-Zeit und Pause. */
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000));
      setPause((p) => (p > 0 ? p - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [start]);

  /* Haptik am Pausenende: drei Impulse, dann laeuft es automatisch weiter. */
  useEffect(() => {
    if (pausenOffen && pause === 0) {
      try {
        navigator.vibrate?.([90, 70, 90]);
      } catch {
        /* Geraet ohne Vibrationsmotor */
      }
      tick(6);
      setPausenOffen(false);
    }
  }, [pause, pausenOffen]);

  /* Entwurf sichern — jeder Satz sofort. */
  useEffect(() => {
    try {
      localStorage.setItem(entwurfKey, JSON.stringify(uebungen));
    } catch {
      /* Speicher voll oder gesperrt — die Einheit läuft weiter */
    }
  }, [uebungen, entwurfKey]);

  const erledigt = uebungen.reduce((a, u) => a + u.saetze.filter((s) => s.erledigt).length, 0);
  const gesamt = uebungen.reduce((a, u) => a + u.saetze.length, 0);
  const volumen = uebungen.reduce(
    (a, u) => a + u.saetze.filter((s) => s.erledigt && s.art !== 'warmup').reduce((b, s) => b + s.weight * s.reps, 0),
    0,
  );
  const saetzeAktiv = uebung?.saetze.filter((s) => s.erledigt).length ?? 0;
  const alleFertig = erledigt === gesamt;

  const aendern = (patch: Partial<Satz>) => {
    setUebungen((prev) =>
      prev.map((u, i) =>
        i === aktiv
          ? { ...u, saetze: u.saetze.map((s, j) => (j === satzIndex ? { ...s, ...patch } : s)) }
          : u,
      ),
    );
  };

  const satzAbschliessen = () => {
    if (!satz) return;
    aendern({ erledigt: true });
    setPausenLaenge(uebung.rest);
    setPause(uebung.rest);
    setPausenOffen(true);

    /* Live-PR gegen die Historie: Konfetti nur hier, nicht bei jedem Satz. */
    const fund = pruefeSatz(historie, uebung.name, satz.weight, satz.reps);
    if (fund) {
      setRekord(fund);
      void import('canvas-confetti')
        .then((konfetti) => {
          konfetti.default({
            particleCount: 110,
            spread: 75,
            origin: { y: 0.72 },
            disableForReducedMotion: true,
          });
        })
        .catch(() => {
          /* Konfetti ist Zierde, kein Pflichtteil */
        });
    }

    const naechster = uebung.saetze.findIndex((s, i) => i > satzIndex && !s.erledigt);
    if (naechster >= 0) {
      setSatzIndex(naechster);
      setGewichtFokus((n) => n + 1);
    } else if (aktiv < uebungen.length - 1) {
      setAktiv(aktiv + 1);
      setSatzIndex(0);
      setGewichtFokus((n) => n + 1);
    } else {
      setPausenOffen(false);
      setFertigOffen(true);
    }
  };

  const speichern = async () => {
    const details = uebungen
      .map((u) => ({
        name: u.name,
        saetze: u.saetze
          .filter((s) => s.erledigt)
          .map<SaveSet>((s) => ({
            reps: s.reps,
            weight: s.weight,
            type: s.art === 'warmup' ? 'warmup' : s.art === 'drop' ? 'drop' : s.art === 'failure' ? 'failure' : 'normal',
            rpe: s.rpe,
          })),
      }))
      .filter((u) => u.saetze.length > 0);

    if (!details.length) {
      setFehler('Noch kein Satz abgeschlossen.');
      return;
    }

    setSpeichert(true);
    setFehler(null);
    try {
      await saveWorkout({
        name,
        date,
        duration: Math.max(1, Math.round(elapsed / 60)),
        exercises: [],
        details,
        sessionRpe: sessionRpe ?? undefined,
      });
      try {
        localStorage.removeItem(entwurfKey);
      } catch {
        /* egal */
      }
      onSaved();
      onClose();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Training konnte nicht gespeichert werden.');
      setSpeichert(false);
    }
  };

  const inhalt = (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'var(--bg)',
        display: 'flex',
        flexDirection: 'column',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Training: ${name}`}
    >
      {/* Kopf */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: 'calc(env(safe-area-inset-top, 0px) + 10px) 16px 10px',
          maxWidth: 760,
          width: '100%',
          margin: '0 auto',
          background: 'color-mix(in srgb, var(--a-bg) 78%, transparent)',
          backdropFilter: 'blur(16px) saturate(1.3)',
          WebkitBackdropFilter: 'blur(16px) saturate(1.3)',
          borderBottom: '1px solid var(--a-linie)',
        }}
      >
        <button type="button" className="p-ikonknopf" onClick={onClose} aria-label="Training schließen">
          <X size={20} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            Übung {aktiv + 1} von {uebungen.length}
          </p>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {name}
          </p>
        </div>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, color: 'var(--muted)' }}>
          <Timer size={15} /> {mmss(elapsed)}
        </span>
      </header>

      {/* Fortschritt über alle Sätze */}
      <div
        style={{
          display: 'flex',
          gap: 3,
          padding: '0 16px',
          maxWidth: 760,
          width: '100%',
          margin: '0 auto 10px',
        }}
        aria-hidden
      >
        {uebungen.flatMap((u, ui) =>
          u.saetze.map((s, si) => (
            <span
              key={`${ui}-${si}`}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 999,
                background: s.erledigt ? 'var(--a-glut)' : ui === aktiv && si === satzIndex ? 'var(--a-sonne)' : 'var(--a-flaeche-3)',
                boxShadow: ui === aktiv && si === satzIndex ? '0 0 10px color-mix(in srgb, var(--a-sonne) 55%, transparent)' : undefined,
              }}
            />
          )),
        )}
      </div>

      {/* Mitte */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          padding: '8px 16px 24px',
          maxWidth: 760,
          width: '100%',
          margin: '0 auto',
        }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          wischStart.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const s = wischStart.current;
          wischStart.current = null;
          if (!s || e.changedTouches.length === 0) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - s.x;
          const dy = t.clientY - s.y;
          /* Wischen: links = naechste Uebung, rechts = vorige; Scrollen bleibt unberuehrt. */
          if (Math.abs(dx) < 64 || Math.abs(dy) > 48) return;
          if (dx < 0 && aktiv < uebungen.length - 1) {
            setAktiv(aktiv + 1);
            setSatzIndex(0);
            tick(10);
          } else if (dx > 0 && aktiv > 0) {
            setAktiv(aktiv - 1);
            setSatzIndex(0);
            tick(10);
          }
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 620, letterSpacing: '-0.035em' }}>{uebung.name}</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
            {uebung.plan}
            {uebung.letztesMal ? ` · letztes Mal ${uebung.letztesMal} kg` : ''}
            {aktiv < uebungen.length - 1 ? ` · danach ${uebungen[aktiv + 1].name}` : ' · letzte Übung'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Satzart">
          {ARTEN.map((a) => (
            <Pille key={a.id} aktiv={(satz?.art ?? 'normal') === a.id} onClick={() => aendern({ art: a.id })}>
              {a.label}
            </Pille>
          ))}
        </div>

        {rekord ? (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '12px 14px',
              borderRadius: 18,
              background: 'var(--a-glut-weich)',
              border: '1px solid color-mix(in srgb, var(--a-glut) 40%, transparent)',
            }}
          >
            <Trophy size={18} style={{ color: 'var(--a-glut)', flexShrink: 0 }} />
            <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620, color: 'var(--a-glut)' }}>
              Neuer Rekord
              {rekord.art === 'e1rm' ? ' · geschätztes 1RM ' + rekord.neu + ' kg' : ' · schwerster Satz ' + rekord.neu + ' kg'}
              {rekord.bisher > 0 ? ' (vorher ' + rekord.bisher + ' kg)' : ''}
            </p>
          </div>
        ) : null}

        {vorschlag && !alleFertig ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 18,
              background: 'var(--a-flaeche)',
              border: '1px solid var(--a-linie)',
            }}
          >
            <Sparkles size={16} style={{ color: 'var(--a-sonne)', flexShrink: 0 }} />
            <p style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--muted)' }}>
              Vorschlag:{' '}
              <strong style={{ color: 'var(--ink)' }}>
                {vorschlag.weightKg} kg × {vorschlag.reps}
              </strong>
              {' · '}
              {vorschlag.reasonKey === 'progressive.overload.up'
                ? 'Steigerung'
                : vorschlag.reasonKey === 'progressive.overload.deload'
                  ? 'Deload-Woche'
                  : 'wie letzte Session'}
            </p>
            <Knopf variante="rand" onClick={() => aendern({ weight: vorschlag.weightKg, reps: vorschlag.reps })}>
              Übernehmen
            </Knopf>
          </div>
        ) : null}

        <div style={{ display: 'grid', placeItems: 'center', padding: '4px 0 0' }}>
          <Ring wert={saetzeAktiv} max={uebung.saetze.length} groesse={190} dicke={12}>
            <span className="p-ring__zahl" style={{ fontSize: 48 }}>
              {Math.min(satzIndex + 1, uebung.saetze.length)}/{uebung.saetze.length}
            </span>
            <span className="p-ring__einheit">Satz</span>
          </Ring>
        </div>

        <div className="p-raster p-raster--2 spieler-felder" style={{ gap: 10 }}>
          <div className="p-karte" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 14 }}>
            <span className="p-kennzahl__label">Gewicht</span>
            <Stepper
              wert={satz?.weight ?? 0}
              einheit="kg"
              schritt={2.5}
              min={0}
              max={500}
              onChange={(v) => aendern({ weight: v })}
              label="Gewicht"
              fokusToken={gewichtFokus}
              gross
            />
          </div>
          <div className="p-karte" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 14 }}>
            <span className="p-kennzahl__label">Wiederholungen</span>
            <Stepper
              wert={satz?.reps ?? 10}
              schritt={1}
              min={1}
              max={100}
              onChange={(v) => aendern({ reps: v })}
              label="Wiederholungen"
              gross
            />
          </div>
        </div>

        {alleFertig ? (
          <div className="p-karte" style={{ background: 'var(--a-glut-weich)', borderColor: 'color-mix(in srgb, var(--a-glut) 40%, transparent)' }}>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 620, color: 'var(--a-glut)' }}>
              Alle Sätze stehen. Einheit abschließen und speichern.
            </p>
          </div>
        ) : null}
      </div>

      {/* Fuß */}
      <footer
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 16px calc(16px + env(safe-area-inset-bottom, 0px))',
          borderTop: '1px solid var(--a-linie)',
          background: 'color-mix(in srgb, var(--a-flaeche) 92%, var(--a-bg))',
          maxWidth: 760,
          width: '100%',
          margin: '0 auto',
          borderRadius: '20px 20px 0 0',
        }}
      >
        <button
          type="button"
          className="p-knopf p-knopf--rand"
          onClick={() => {
            setPausenLaenge(uebung.rest);
            setPause(uebung.rest);
            setPausenOffen(true);
          }}
          style={{ minWidth: 96 }}
        >
          <Pause size={16} /> {pause > 0 ? mmss(pause) : 'Pause'}
        </button>

        <Knopf
          variante="voll"
          gross
          style={{ flex: 1 }}
          onClick={alleFertig ? () => setFertigOffen(true) : satzAbschliessen}
        >
          {alleFertig ? 'Einheit abschließen' : `Satz ${satzIndex + 1} abschließen`}
        </Knopf>

        <button
          type="button"
          className="p-ikonknopf"
          onClick={() => {
            if (aktiv < uebungen.length - 1) {
              setAktiv(aktiv + 1);
              setSatzIndex(0);
            } else {
              setFertigOffen(true);
            }
          }}
          aria-label="Nächste Übung"
        >
          <ChevronRight size={20} />
        </button>
      </footer>

      {/* Pause */}
      {pausenOffen ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgb(12 8 14 / 0.55)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            zIndex: 5,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 560,
              margin: '0 12px 12px',
              borderRadius: 'var(--a-r-xl)',
              padding: 22,
              background: 'var(--a-flaeche)',
              border: '1px solid var(--a-linie-stark)',
              boxShadow: 'var(--a-schatten)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 16,
            }}
          >
            <p style={{ margin: 0, fontSize: 12, fontWeight: 650, letterSpacing: '.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
              Pause
            </p>
            <Ring wert={pause} max={pausenLaenge} groesse={148} dicke={10}>
              <span className="p-ring__zahl" style={{ fontSize: 36 }}>{mmss(pause)}</span>
            </Ring>
            <div style={{ display: 'flex', gap: 8, width: '100%' }}>
              <Knopf variante="rand" style={{ flex: '1 1 0', minWidth: 0, padding: '0 10px' }} onClick={() => setPause((p) => p + 15)}>
                +15 s
              </Knopf>
              <Knopf variante="rand" style={{ flex: '1 1 0', minWidth: 0, padding: '0 10px' }} onClick={() => setPause((p) => Math.max(0, p - 15))}>
                −15 s
              </Knopf>
              <Knopf variante="voll" style={{ flex: '1.3 1 0', minWidth: 0, padding: '0 10px' }} onClick={() => setPausenOffen(false)}>
                <SkipForward size={16} /> Weiter
              </Knopf>
            </div>
            <button
              type="button"
              className="p-knopf p-knopf--still"
              onClick={() => {
                setPausenOffen(false);
                setPause(0);
              }}
            >
              Pause überspringen
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      {createPortal(inhalt, document.body)}

      <Sheet offen={fertigOffen} onClose={() => setFertigOffen(false)} titel="Einheit abschließen">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="p-raster p-raster--3">
            <div>
              <span className="p-kennzahl__label">Dauer</span>
              <p style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 600 }}>{Math.max(1, Math.round(elapsed / 60))} min</p>
            </div>
            <div>
              <span className="p-kennzahl__label">Sätze</span>
              <p style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 600 }}>{erledigt}</p>
            </div>
            <div>
              <span className="p-kennzahl__label">Volumen</span>
              <p style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 600 }}>
                {Math.round(volumen).toLocaleString('de-DE')} kg
              </p>
            </div>
          </div>

          <div>
            <p className="p-feld-label">Wie anstrengend war die Einheit?</p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((r) => (
                <Pille key={r} aktiv={sessionRpe === r} onClick={() => setSessionRpe(r)}>
                  {r}
                </Pille>
              ))}
            </div>
          </div>

          {fehler ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--danger)' }} role="alert">
              {fehler}
            </p>
          ) : null}

          <div style={{ display: 'flex', gap: 8 }}>
            <Knopf variante="rand" style={{ flex: 1 }} onClick={() => setFertigOffen(false)}>
              <ChevronLeft size={16} /> Zurück
            </Knopf>
            <Knopf variante="voll" style={{ flex: 1.6 }} disabled={speichert} onClick={() => void speichern()}>
              <Dumbbell size={16} /> {speichert ? 'Speichert …' : 'Einheit speichern'}
            </Knopf>
          </div>
        </div>
      </Sheet>
    </>
  );
}
