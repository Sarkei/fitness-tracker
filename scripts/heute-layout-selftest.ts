/**
 * Selbsttest für die Anordnung der Heute-Seite:
 *   npx tsx scripts/heute-layout-selftest.ts
 */
import {
  HEUTE_ZEILEN_IDS,
  normalisiereLayout,
  schalteZeile,
  sichtbareZeilen,
  istStandard,
  verschiebeAuf,
  verschiebeZeile,
  zuruecksetzen,
  type HeuteLayout,
} from '../src/lib/heuteLayout';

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

/* Leer und kaputt landet im Standard. */
pruefe('null -> Standard', normalisiereLayout(null).reihenfolge, HEUTE_ZEILEN_IDS);
pruefe('null -> nichts ausgeblendet', normalisiereLayout(undefined).aus, []);
pruefe('unbekannte Kennung fliegt raus', normalisiereLayout({ reihenfolge: ['gibtsnicht', 'essen'] }).reihenfolge, [
  'essen',
  ...HEUTE_ZEILEN_IDS.filter((id) => id !== 'essen'),
]);
pruefe('doppelte Kennung nur einmal', normalisiereLayout({ reihenfolge: ['essen', 'essen'] }).reihenfolge.length, 7);
pruefe(
  'neue Zeile landet an Standardstelle',
  normalisiereLayout({ reihenfolge: ['essen', 'trainig'] }).reihenfolge.slice(0, 2),
  ['essen', 'fasten'],
);

/* Ausblenden und wieder einblenden. */
const ohneWasser = schalteZeile(normalisiereLayout(null), 'wasser');
pruefe('Wasser ausgeblendet', ohneWasser.aus, ['wasser']);
pruefe('Wasser nicht mehr sichtbar', sichtbareZeilen(ohneWasser).includes('wasser'), false);
pruefe('andere Zeilen bleiben', sichtbareZeilen(ohneWasser).length, 6);
pruefe('Ausblenden ist umkehrbar', schalteZeile(ohneWasser, 'wasser').aus, []);
pruefe('alles ausblendbar', sichtbareZeilen({ reihenfolge: HEUTE_ZEILEN_IDS, aus: HEUTE_ZEILEN_IDS }).length, 0);

/* Verschieben mit Pfeilen. */
const hoch = verschiebeZeile(normalisiereLayout(null), 'training', -1);
pruefe('Training eine Zeile hoch', hoch.reihenfolge.slice(0, 3), ['fasten', 'training', 'tagesform']);
pruefe('Anzahl bleibt gleich', hoch.reihenfolge.length, 7);
pruefe('oben am Rand passiert nichts', verschiebeZeile(normalisiereLayout(null), 'fasten', -1).reihenfolge, HEUTE_ZEILEN_IDS);
pruefe(
  'unten am Rand passiert nichts',
  verschiebeZeile(normalisiereLayout(null), 'schnellzugriff', 1).reihenfolge,
  HEUTE_ZEILEN_IDS,
);

/* Ziehen. */
const gezogen = verschiebeAuf(normalisiereLayout(null), 'schnellzugriff', 'fasten');
pruefe('Schnellzugriff nach ganz oben', gezogen.reihenfolge[0], 'schnellzugriff');
pruefe('Fasten rutscht eins nach unten', gezogen.reihenfolge[1], 'fasten');
pruefe('Ziehen auf sich selbst ändert nichts', verschiebeAuf(normalisiereLayout(null), 'essen', 'essen').reihenfolge, HEUTE_ZEILEN_IDS);
pruefe(
  'Reihenfolge bleibt vollständig',
  [...gezogen.reihenfolge].sort().join(','),
  [...HEUTE_ZEILEN_IDS].sort().join(','),
);

/* Standard erkennen und wiederherstellen. */
pruefe('Standard erkannt', istStandard(normalisiereLayout(null)), true);
pruefe('Abweichung erkannt', istStandard(hoch), false);
pruefe('Zurücksetzen ist Standard', istStandard(zuruecksetzen()), true);
pruefe('Zurücksetzen räumt Ausblendungen', zuruecksetzen().aus, []);

/* Gespeicherter Wert wird nicht verändert (rein). */
const original = { reihenfolge: ['essen', 'fasten'], aus: ['wasser'] } as unknown as HeuteLayout;
const kopie = JSON.stringify(original);
normalisiereLayout(original);
schalteZeile(original, 'training');
verschiebeZeile(original, 'essen', 1);
pruefe('Eingabe bleibt unberührt', JSON.stringify(original), kopie);

if (fehler > 0) {
  console.error(`\n${fehler} Fehler`);
  process.exit(1);
}
console.log('\nAlle Prüfungen grün');
