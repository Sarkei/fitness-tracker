/**
 * Planstand auf der Coach-Seite — eine Zeile, keine Karte.
 *
 * Der Chat braucht die Höhe; angeheftet war eine Karte zu viel. Diese Leiste
 * beantwortet die erste Frage („wo stehe ich") in einer Zeile und führt zum
 * Wochenplan. Der alte Plan-Browser (`/coach?plans=1`) ist damit überflüssig.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { dayKeyOf, fetchActivePlan, type PlanDay } from '@/src/simple/simpleApi';

export default function CoachPlanStatus() {
  const [laedt, setLaedt] = useState(true);
  const [plan, setPlan] = useState<{ woche: number; heute: PlanDay | null; einheiten: number } | null>(null);

  useEffect(() => {
    let abgebrochen = false;
    void (async () => {
      try {
        const aktiv = await fetchActivePlan();
        if (abgebrochen) return;
        if (!aktiv) {
          setPlan(null);
          return;
        }
        const wochen = aktiv.weeks ?? [];
        const aktuell = wochen.find((w) => w.week_number === aktiv.plan.current_week) ?? wochen[0] ?? null;
        const tage = aktuell?.schedule?.schedule ?? [];
        const key = dayKeyOf(new Date().toISOString().slice(0, 10));
        setPlan({
          woche: Number(aktuell?.week_number ?? aktiv.plan.current_week ?? 1),
          heute: tage.find((t) => t.day === key) ?? null,
          einheiten: tage.filter((t) => !t.isRest).length,
        });
      } catch {
        if (!abgebrochen) setPlan(null);
      } finally {
        if (!abgebrochen) setLaedt(false);
      }
    })();
    return () => {
      abgebrochen = true;
    };
  }, []);

  if (laedt) {
    return (
      <div
        className="shrink-0"
        style={{ height: 40, borderRadius: 999, background: 'var(--surface-2)', marginBottom: 10 }}
        aria-hidden
      />
    );
  }

  const heuteText = !plan
    ? 'Noch kein Plan — im Chat anfordern'
    : plan.heute && !plan.heute.isRest
      ? (plan.heute.title || 'Einheit')
      : 'Ruhetag';

  return (
    <Link
      to="/plan"
      className="shrink-0"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        minHeight: 44,
        marginBottom: 10,
        padding: '0 14px',
        borderRadius: 999,
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        color: 'inherit',
        textDecoration: 'none',
        fontSize: 13,
      }}
    >
      <CalendarDays size={15} style={{ color: 'var(--muted)', flexShrink: 0 }} />
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {plan ? (
          <>
            <strong style={{ fontWeight: 640 }}>Woche {plan.woche}</strong>
            <span style={{ color: 'var(--muted)' }}>
              {' · '}
              {heuteText}
              {' · '}
              {plan.einheiten} {plan.einheiten === 1 ? 'Einheit' : 'Einheiten'}
            </span>
          </>
        ) : (
          <span style={{ color: 'var(--muted)' }}>{heuteText}</span>
        )}
      </span>
      <ChevronRight size={14} style={{ color: 'var(--muted)', marginLeft: 'auto', flexShrink: 0 }} />
    </Link>
  );
}
