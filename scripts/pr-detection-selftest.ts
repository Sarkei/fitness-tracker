/**
 * Selbsttest für die Live-PR-Erkennung (Satz-Player):
 *   npx tsx scripts/pr-detection-selftest.ts
 *
 * Präzedenz: besserer e1RM, in zweiter Linie schwerster Satz. Warm-up- und
 * Cardio-Sätze zählen nie; Übungsnamen werden normalisiert.
 */
import { e1rmKg, besteWerte, pruefeSatz, e1rmReihe } from '../src/lib/prDetection';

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

const hist = [
  {
    date: '2026-12-01',
    exercises: [
      {
        name: 'Bankdrücken',
        sets: [
          { weight: 60, reps: 10, type: 'warmup', completed: true },
          { weight: 100, reps: 10, type: 'normal', completed: true },
        ],
      },
      { name: 'Laufen', exerciseCategory: 'cardio', sets: [{ weight: 5, reps: 30, completed: true }] },
    ],
  },
  {
    date: '2026-12-08',
    exercises: [{ name: 'bankdrücken', sets: [{ weight: 102.5, reps: 8, completed: true }] }],
  },
];

pruefe('e1RM nach Epley', e1rmKg(100, 10), 133.3);
pruefe('e1RM rundet auf eine Nachkommastelle', e1rmKg(80, 5), 93.3);
pruefe('e1RM ohne Gewicht bleibt 0', e1rmKg(0, 10), 0);
pruefe('e1RM ohne Wiederholungen bleibt 0', e1rmKg(100, 0), 0);

pruefe(
  'Bestwerte: Warm-up und Cardio zaehlen nicht, Namen normalisiert',
  besteWerte(hist, 'BANKDRÜCKEN'),
  { e1rm: 133.3, gewicht: 102.5 },
);
pruefe('Bestwerte bei leerer Historie', besteWerte([], 'Bankdrücken'), { e1rm: 0, gewicht: 0 });

pruefe('erster Satz einer Übung ist ein Rekord', pruefeSatz([], 'Bankdrücken', 80, 5), {
  art: 'e1rm',
  bisher: 0,
  neu: 93.3,
});
pruefe('kein PR bei identischem Bestwert', pruefeSatz(hist, 'Bankdrücken', 100, 10), null);
pruefe('e1RM-PR', pruefeSatz(hist, 'Bankdrücken', 110, 8), { art: 'e1rm', bisher: 133.3, neu: 139.3 });
pruefe('Gewicht-PR trotz niedrigerem e1RM', pruefeSatz(hist, 'Bankdrücken', 110, 3), {
  art: 'gewicht',
  bisher: 102.5,
  neu: 110,
});
pruefe('kein PR unterhalb beider Bestwerte', pruefeSatz(hist, 'Bankdrücken', 90, 8), null);
pruefe('abgebrochene Sätze (completed false) zaehlen nicht', pruefeSatz([
  { date: '2026-12-01', exercises: [{ name: 'Kniebeuge', sets: [{ weight: 140, reps: 5, completed: false }] }] },
], 'Kniebeuge', 60, 5), { art: 'e1rm', bisher: 0, neu: 70 });

pruefe('Reihe: bestes e1RM je Session, aufsteigend sortiert', e1rmReihe(hist, 'Bankdrücken'), [
  { datum: '2026-12-01', e1rm: 133.3 },
  { datum: '2026-12-08', e1rm: 129.8 },
]);
pruefe('Reihe: Cardio-Übungen bleiben leer', e1rmReihe(hist, 'Laufen'), []);

if (fehler > 0) {
  console.error(`\n${fehler} Prüfung(en) fehlgeschlagen`);
  process.exit(1);
}
console.log('\nPR-Erkennung: alle Prüfungen grün');
