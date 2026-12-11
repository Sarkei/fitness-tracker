/**
 * Selbsttest für das Kalorienbudget der Widgets (keine Testbibliothek nötig):
 *   npx tsx scripts/widget-budget-selftest.ts
 *
 * Prüft die eine Regel, die Tim gefehlt hat: Garmins Verbrauch gewinnt, das
 * Profilziel ist nur der Rückfall — dieselbe Reihenfolge wie auf „Heute".
 */
import { kcalBudgetAus, ZIEL_KCAL_FALLBACK } from '../src/lib/widgetBudget';

let fehler = 0;
function pruefe(name: string, ist: unknown, soll: unknown) {
  const ok = JSON.stringify(ist) === JSON.stringify(soll);
  if (!ok) {
    fehler += 1;
    console.error(`FEHLER ${name}: ist=${JSON.stringify(ist)} soll=${JSON.stringify(soll)}`);
  } else {
    console.log(`ok     ${name}`);
  }
}

pruefe('Garmin vorhanden', kcalBudgetAus(2850, 2400), { budget: 2850, quelle: 'garmin' });
pruefe('Garmin gewinnt auch unter dem Ziel', kcalBudgetAus(836, 2400), { budget: 836, quelle: 'garmin' });
pruefe('Garmin ohne Profilziel', kcalBudgetAus(2100, 0), { budget: 2100, quelle: 'garmin' });
pruefe('kein Garmin, Profilziel', kcalBudgetAus(0, 2650), { budget: 2650, quelle: 'ziel' });
pruefe('kein Garmin, kein Ziel', kcalBudgetAus(0, 0), { budget: ZIEL_KCAL_FALLBACK, quelle: 'ziel' });
pruefe('Unsinn fällt auf das Ziel zurück', kcalBudgetAus(Number.NaN, 2400), { budget: 2400, quelle: 'ziel' });
pruefe('negative Werte zählen nicht', kcalBudgetAus(-50, 2400), { budget: 2400, quelle: 'ziel' });
pruefe('krumme Werte gerundet', kcalBudgetAus(2850.6, 2400), { budget: 2851, quelle: 'garmin' });

if (fehler > 0) {
  console.error(`\n${fehler} Prüfung(en) fehlgeschlagen`);
  process.exit(1);
}
console.log('\nBudgettabelle: alle Prüfungen grün');
