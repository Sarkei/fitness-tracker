import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useAuth } from '@/src/lib/AuthContext';
import { fastenSerie } from '@/src/simple/serien';
import { useI18n } from '@/src/lib/i18n';
import {
  fastingStatus,
  formatClock,
  formatRemaining,
  isValidPlan,
  nextEatingStart,
  planLabel,
  type FastingPlan,
} from '@/src/lib/fasting';

/**
 * Intervallfasten-Box für die Startseite (oberste Karte).
 *
 * Zeigt dauerhaft laufend — mit Sekunden — ob gerade Fastenzeit oder Essensfenster ist
 * und wie lange die Phase noch dauert. Der Plan (16:8, 18:6 … und die Startzeit) wird am
 * Profil gespeichert (`goals.fasting`), damit die Box auf jedem Gerät denselben Plan zeigt.
 *
 * Gewählt wird der Plan in den Einstellungen (Profil → Ziele, siehe
 * `components/profile/FastingSettings.tsx`). Tim wollte den „Plan ändern"-Knopf nicht
 * mehr mitten in der Uhr — hier steht deshalb nur die laufende Anzeige.
 */
export function FastingCard(): ReactElement | null {
  const { profile, updateProfile } = useAuth();
  const { locale } = useI18n();
  const de = locale !== 'en';
  /** Kurzzeitige Rückmeldung beim Umschalten, damit der Klick nicht „verpufft". */
  const [schaltet, setSchaltet] = useState(false);

  const goals = (profile as unknown as {
    goals?: { fasting?: FastingPlan; fastingEnabled?: boolean; fastingSince?: string };
  } | null)?.goals;
  const saved = goals?.fasting;
  const plan: FastingPlan | null = isValidPlan(saved) ? (saved as FastingPlan) : null;

  const [now, setNow] = useState(() => new Date());

  // Uhr läuft dauerhaft — jede Sekunde neu rechnen, kostet praktisch nichts.
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const status = useMemo(() => (plan ? fastingStatus(plan, now) : null), [plan, now]);

  /**
   * Phase vorzeitig umschalten.
   *
   * In der Fastenzeit beginnt das Essen sofort, in der Essenszeit das Fasten.
   * Ab dem Umschaltpunkt läuft der Plan mit seiner normalen Dauer weiter —
   * danach greift wieder der Zeitplan. Wer nie umschaltet, bleibt im
   * endlosen Rhythmus.
   */
  const umschalten = async () => {
    if (!plan || !status || schaltet) return;
    setSchaltet(true);
    try {
      const neuePhase = status.phase === 'fasting' ? 'eating' : 'fasting';
      /*
       * Nur den Fasten-Schlüssel senden, nicht das ganze goals-Objekt.
       *
       * Der Server führt `goals` zwar zusammen, aber je weniger der Client
       * überschreibt, desto weniger kann schiefgehen: Ein veralteter
       * Profilstand im State darf Kalorienziel und Makros nicht berühren.
       */
      await updateProfile({
        goals: {
          fasting: {
            ...plan,
            umschaltung: { phase: neuePhase, seit: new Date().toISOString() },
          },
        },
      } as never);
      setNow(new Date());
    } catch {
      /* Fehler: Anzeige bleibt, wie sie war — der Nutzer kann es erneut tippen. */
    } finally {
      setSchaltet(false);
    }
  };

  /*
   * Fasten-Serie in Tagen.
   *
   * Tims Beobachtung: „die Fasten-Serie geht wieder nicht". Ursache: Ein
   * Startdatum wird nur beim Onboarding und beim Schalter im Profil
   * gespeichert — wer über die Karte aktiviert, hatte nie eines und sah
   * dauerhaft 0. Jetzt zählt die Serie ab dem frühesten bekannten Punkt:
   * gespeichertes Datum, sonst der Beginn der laufenden Phase minus einem Tag
   * (damit der erste Tag mitzählt). Unterbrochen wird sie nur durch ein
   * ausdrückliches Zurücksetzen — nicht durch das Umschalten der Phase.
   */
  const serie = useMemo(() => {
    if (!plan) return 0;
    const ersatz = status ? new Date(status.phaseStart.getTime() - 86400000) : null;
    const ersatzYmd = ersatz
      ? `${ersatz.getFullYear()}-${String(ersatz.getMonth() + 1).padStart(2, '0')}-${String(ersatz.getDate()).padStart(2, '0')}`
      : null;
    const r = fastenSerie(goals?.fastingSince, undefined, ersatzYmd);
    return r.tage;
  }, [plan, status, goals?.fastingSince]);

  /*
   * Box nur, wenn Fasten wirklich gewollt ist — Tims Vorgabe: „nur angezeigt
   * werden, wenn man auch fasten will".
   *
   * Regel: ausgeschaltet (`fastingEnabled === false`) oder kein Plan → keine
   * Box. Wer frueher schon einen Plan gespeichert hat, bei dem das Flag noch
   * fehlt, behaelt seine Box — der Plan selbst ist die Willensbekundung.
   * Neue Konten setzen das Flag im Onboarding ausdruecklich.
   */
  if (goals?.fastingEnabled === false) return null;
  if (!plan) return null;

  const titel = de ? 'Intervallfasten' : 'Intermittent fasting';

  return (
    <section className="fast-card" aria-label={titel}>
      <div className="fast-card__head">
        <div className="fast-card__title">
          <span className={`fast-card__dot ${status?.phase === 'fasting' ? 'is-fasting' : 'is-eating'}`} aria-hidden />
          <h2>{titel}</h2>
          {plan ? <span className="fast-card__plan">{planLabel(plan)}</span> : null}
          {serie > 0 && (
            <span
              className="fast-card__serie"
              title={de ? 'Tage seit Beginn des Fastens' : 'Days since you started fasting'}
            >
              {serie} {serie === 1 ? (de ? 'Tag' : 'day') : de ? 'Tage' : 'days'}
            </span>
          )}
        </div>
      </div>

      {!plan ? (
        <div className="fast-card__empty">
          <p>
            {de
              ? 'Kein Fastenplan gewählt. Unter Profil → Ziele kannst du Fasten einschalten und Verhältnis sowie Startzeit festlegen.'
              : 'No fasting plan yet. Turn fasting on under Profile → Goals to pick a ratio and the start time.'}
          </p>
        </div>
      ) : (
        <div className="fast-card__body">
          <div className="fast-card__phase">
            {status?.phase === 'fasting' ? <Moon size={18} /> : <Sun size={18} />}
            <span>
              {status?.phase === 'fasting'
                ? de
                  ? 'Fastenzeit'
                  : 'Fasting'
                : de
                  ? 'Essensfenster'
                  : 'Eating window'}
            </span>
          </div>

          <p className="fast-card__clock" aria-live="off" title={de ? 'Restzeit dieser Phase' : 'Time left in this phase'}>
            {formatRemaining(status?.remainingMinutes ?? 0)}
            <span className="fast-card__unit">{de ? 'übrig' : 'left'}</span>
          </p>

          <div className="fast-card__track" role="presentation">
            <div
              className={`fast-card__fill ${status?.phase === 'fasting' ? 'is-fasting' : 'is-eating'}`}
              style={{ width: `${Math.round((status?.progress ?? 0) * 100)}%` }}
            />
          </div>

          {/*
            Vorzeitig umschalten: In der Fastenzeit das Essen einleiten, in der
            Essenszeit das Fasten starten. Danach läuft der Plan ab dieser
            Uhrzeit weiter; ohne Klick läuft er endlos im Rhythmus.
          */}
          <button
            type="button"
            onClick={() => void umschalten()}
            disabled={schaltet}
            className="fast-card__switch"
            aria-label={
              status?.phase === 'fasting'
                ? de ? 'Fastenzeit vorzeitig beenden' : 'End fasting early'
                : de ? 'Fastenzeit vorzeitig starten' : 'Start fasting early'
            }
          >
            {status?.phase === 'fasting'
              ? de ? 'Essen jetzt einleiten' : 'Start eating now'
              : de ? 'Fasten jetzt starten' : 'Start fasting now'}
          </button>

          <dl className="fast-card__meta">
            <div>
              <dt>{de ? 'Fasten' : 'Fasting'}</dt>
              <dd>
                {status?.phase === 'fasting'
                  ? `${formatClock(status.phaseStart)} – ${formatClock(status.phaseEnd)}`
                  : `${de ? 'bis' : 'until'} ${plan.startTime}`}
              </dd>
            </div>
            <div>
              <dt>{de ? 'Essen' : 'Eating'}</dt>
              <dd>
                {status?.phase === 'eating'
                  ? `${formatClock(status.phaseStart)} – ${formatClock(status.phaseEnd)}`
                  : `${de ? 'ab' : 'from'} ${formatClock(nextEatingStart(plan, now))}`}
              </dd>
            </div>
            <div>
              <dt>{de ? 'Phase' : 'Phase'}</dt>
              <dd>{Math.round((status?.progress ?? 0) * 100)} %</dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  );
}
