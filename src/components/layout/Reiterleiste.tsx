import type { LucideIcon } from 'lucide-react';

/**
 * Reiterleiste im Designsystem-Stil.
 *
 * Ersetzt das alte 2×2-Kachelraster (`PageTabGrid`): eine Zeile, aktiver Reiter
 * als gefüllte Pille — dieselbe Sprache wie die Navigation in der Kopfzeile
 * (`--accent-soft` + Innenkante). Auf schmalen Geräten scrollt die Zeile
 * waagerecht, damit vier deutsche Reiter nicht umbrechen und keine zweite
 * Reihe entsteht.
 */
export type Reiter = {
  id: string;
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
  disabledTitle?: string;
};

export default function Reiterleiste({
  tabs,
  activeId,
  onChange,
  label,
}: {
  tabs: Reiter[];
  activeId: string;
  onChange: (id: string) => void;
  /** Vorlese-Name der Leiste (z. B. „Workout-Bereiche"). */
  label?: string;
}) {
  return (
    <div className="reiter" role="tablist" aria-label={label}>
      {tabs.map((tab) => {
        const active = activeId === tab.id;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={undefined}
            disabled={tab.disabled}
            title={tab.disabled ? tab.disabledTitle : undefined}
            onClick={() => {
              if (tab.disabled) return;
              onChange(tab.id);
            }}
            className={`reiter__knopf${active ? ' is-active' : ''}`}
          >
            {Icon ? <Icon size={15} strokeWidth={1.9} /> : null}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
