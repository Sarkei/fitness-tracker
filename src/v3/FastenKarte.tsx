import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { Karte, tick } from './kit';
import { fastenSerie } from '../simple/serien';
import {
  fastingStatus,
  formatClock,
  formatRemaining,
  isValidPlan,
  planLabel,
  type FastingPlan,
} from '@/src/lib/fasting';

/**
 * Intervallfasten auf „Heute".
 *
 * Die Karte stand bis 2.2.0 als `components/dashboard/FastingCard` auf der
 * Startseite und fiel beim Auflösen der alten Seiten mit raus. Neu gebaut in der
 * Solar-Sprache: Ring für den Phasenfortschritt, große Uhr mit Sekunden, Glut
 * beim Fasten, Lagune im Essensfenster.
 *
 * Der Plan liegt in `goals.fasting` am Profil (gesetzt unter Profil → Ziele),
 * damit jedes Gerät denselben Rhythmus zeigt. Gerechnet wird lokal ohne
 * Serveraufruf — nur das Umschalten schreibt.
 */
export function FastenKarte() {
  const { profile, updateProfile } = useAuth();
  const navigate = useNavigate();
  const ruhig = useReducedMotion();
  const [schaltet, setSchaltet] = useState(false);

  const goals = (profile as unknown as {
    goals?: { fasting?: FastingPlan; fastingEnabled?: boolean; fastingSince?: string };
  } | null)?.goals;
  const saved = goals?.fasting;
  const plan: FastingPlan | null = isValidPlan(saved) ? (saved as FastingPlan) : null;

  const [now, setNow] = useState(() => new Date());

  /* Jede Sekunde neu rechnen — die Uhr soll laufen, nicht springen. */
  useEffect(() => {
    if (!plan) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [plan]);

  const status = useMemo(() => (plan ? fastingStatus(plan, now) : null), [plan, now]);

  /*
   * Serie ab dem frühesten bekannten Punkt: gespeichertes Datum, sonst der
   * Beginn der laufenden Phase minus einem Tag (damit Tag 1 mitzählt).
   */
  const serie = useMemo(() => {
    if (!plan) return 0;
    const ersatz = status ? new Date(status.phaseStart.getTime() - 86400000) : null;
    const ersatzYmd = ersatz
      ? `${ersatz.getFullYear()}-${String(ersatz.getMonth() + 1).padStart(2, '0')}-${String(ersatz.getDate()).padStart(2, '0')}`
      : null;
    return fastenSerie(goals?.fastingSince, undefined, ersatzYmd).tage;
  }, [plan, status, goals?.fastingSince]);

  /*
   * Ausgeschaltet heißt keine Karte. Wer einen Plan gespeichert hat, bei dem
   * das Flag fehlt, behält sie — der Plan selbst ist die Willensbekundung.
   */
  if (goals?.fastingEnabled === false) return null;

  const gehen = (pfad: string) => {
    tick(6);
    navigate(pfad);
  };

  if (!plan) {
    return (
      <Karte als="section" variante="nackt" verzoegerung={0.05} className="a-fast a-fast--leer">
        <header className="a-fast__kopf">
          <span className="a-fast__titel">
            <span className="a-fast__dot" aria-hidden />
            Intervallfasten
          </span>
        </header>
        <p className="a-fast__leer">
          Noch kein Plan. Unter Profil → Ziele schaltest du Fasten ein und legst Verhältnis und
          Startzeit fest.
        </p>
        <button type="button" className="a-knopf a-knopf--rand a-knopf--weit" onClick={() => gehen('/profile')}>
          Fasten einrichten
        </button>
      </Karte>
    );
  }

  const fastet = status?.phase === 'fasting';
  const rest = formatRemaining(status?.remainingMinutes ?? 0);
  const prozent = Math.round((status?.progress ?? 0) * 100);
  const umfang = 2 * Math.PI * 43;

  /*
   * Phase vorzeitig umschalten. Ab dem Umschaltpunkt läuft der Plan mit seiner
   * normalen Dauer weiter; ohne Klick bleibt es beim endlosen Rhythmus.
   */
  const umschalten = async () => {
    if (!plan || !status || schaltet) return;
    setSchaltet(true);
    try {
      await updateProfile({
        goals: {
          fasting: {
            ...plan,
            umschaltung: { phase: fastet ? 'eating' : 'fasting', seit: new Date().toISOString() },
          },
        },
      } as never);
      setNow(new Date());
    } catch {
      /* Anzeige bleibt stehen — der Nutzer kann es erneut tippen. */
    } finally {
      setSchaltet(false);
    }
  };

  return (
    <Karte
      als="section"
      variante="nackt"
      verzoegerung={0.05}
      className={`a-fast ${fastet ? 'is-fasting' : 'is-eating'}`}
    >
      <header className="a-fast__kopf">
        <span className="a-fast__titel">
          <span className="a-fast__dot" aria-hidden />
          Intervallfasten
        </span>
        <span className="a-fast__rechts">
          {serie > 0 ? (
            <span className="a-fast__serie" title="Tage seit Beginn des Fastens">
              {serie} {serie === 1 ? 'Tag' : 'Tage'}
            </span>
          ) : null}
          <button
            type="button"
            className="a-fast__plan"
            onClick={() => gehen('/profile')}
            title="Plan im Profil ändern"
          >
            {planLabel(plan)}
          </button>
        </span>
      </header>

      <div className="a-fast__held">
        <div className="a-fast__ring" role="img" aria-label={`${prozent} Prozent dieser Phase geschafft`}>
          <svg viewBox="0 0 100 100" aria-hidden>
            <circle className="a-fast__spur" cx="50" cy="50" r="43" />
            <motion.circle
              className="a-fast__bogen"
              cx="50"
              cy="50"
              r="43"
              strokeDasharray={`${umfang} ${umfang}`}
              initial={false}
              animate={{
                strokeDashoffset: umfang * (1 - Math.max(0.001, status?.progress ?? 0)),
              }}
              transition={ruhig ? { duration: 0 } : { duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            />
          </svg>
          <span className="a-fast__prozent">
            {prozent}
            <small>%</small>
          </span>
        </div>

        <div className="a-fast__text">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={status?.phase ?? 'leer'}
              className="a-fast__phase"
              initial={ruhig ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={ruhig ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.28 }}
            >
              {fastet ? <Moon size={15} /> : <Sun size={15} />}
              {fastet ? 'Fastenzeit' : 'Essensfenster'}
            </motion.span>
          </AnimatePresence>
          <span className="a-fast__uhr" role="timer" aria-live="off">
            {rest}
          </span>
          <span className="a-fast__fuss">übrig · bis {formatClock(status!.phaseEnd)}</span>
        </div>
      </div>

      <div className="a-fast__track" role="presentation">
        <span style={{ width: `${prozent}%` }} />
      </div>

      <dl className="a-fast__meta">
        <div>
          <dt>Fasten</dt>
          <dd>
            {fastet
              ? `${formatClock(status!.phaseStart)} – ${formatClock(status!.phaseEnd)}`
              : `ab ${formatClock(status!.phaseEnd)}`}
          </dd>
        </div>
        <div>
          <dt>Essen</dt>
          <dd>
            {fastet
              ? `ab ${formatClock(status!.phaseEnd)}`
              : `${formatClock(status!.phaseStart)} – ${formatClock(status!.phaseEnd)}`}
          </dd>
        </div>
      </dl>

      <button type="button" className="a-knopf a-knopf--rand a-knopf--weit" onClick={() => void umschalten()} disabled={schaltet}>
        {fastet ? 'Essen jetzt einleiten' : 'Fasten jetzt starten'}
      </button>
    </Karte>
  );
}
