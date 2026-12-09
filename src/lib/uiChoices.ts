/**
 * Auswahl- und Buttonstile. Eine Quelle für alle Apps:
 * - Auswahlflächen tragen die Kante, nicht die Füllung; aktiv wird getönt.
 * - Primärknöpfe sind Pillen in der Akzentfarbe, nie Großbuchstaben.
 */
import { cn } from '@/src/lib/utils';

export const uiChoiceBase = 'wahl transition-colors';
export const uiChoiceSelected = 'is-aktiv';
export const uiChoiceUnselected = '';

export function uiChoice(selected: boolean, extra?: string) {
  return cn(uiChoiceBase, selected ? uiChoiceSelected : uiChoiceUnselected, extra);
}

export const uiBtnPrimary =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-5 text-[14px] font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50';

/** @deprecated Nutze uiBtnPrimary — beide Namen liefern denselben Stil. */
export const uiBtnPrimarySolid = uiBtnPrimary;
