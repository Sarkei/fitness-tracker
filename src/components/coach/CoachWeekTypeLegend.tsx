/**
 * Legende: Kraft (Minze) und Cardio (Kohlenhydrat-Blau) für die Wochenübersicht.
 */

import { cn } from '@/src/lib/utils';
import { coachDisplayCardClasses } from '@/src/lib/coachScheduleGrouping';

type Props = {
  strengthLabel: string;
  cardioLabel: string;
  className?: string;
};

export default function CoachWeekTypeLegend({ strengthLabel, cardioLabel, className }: Props) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-3 text-[9px] font-semibold uppercase tracking-[0.12em]',
        className,
      )}
    >
      <span className="inline-flex items-center gap-2" style={{ color: 'var(--accent)' }}>
        <span className={cn('w-4 h-4 rounded-md border', coachDisplayCardClasses('strength'))} aria-hidden />
        {strengthLabel}
      </span>
      <span className="inline-flex items-center gap-2" style={{ color: 'var(--makro-carbs)' }}>
        <span className={cn('w-4 h-4 rounded-md border', coachDisplayCardClasses('cardio'))} aria-hidden />
        {cardioLabel}
      </span>
    </div>
  );
}
