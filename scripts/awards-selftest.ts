/**
 * Selbsttest fuer Erfolgsregister und Wochenaufgabe:
 *   npx tsx scripts/awards-selftest.ts
 */
import { berechneErfolge, wochenZiel } from '../src/lib/awards';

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

const leereHistorie: unknown[] = [];
const zweiEinheiten = [
  {
    date: '2026-12-21',
    exercises: [
      { name: 'Bankdruecken', sets: [
        { weight: 60, reps: 10, type: 'warmup' },
        { weight: 100, reps: 10, type: 'normal' },
      ] },
    ],
  },
  {
    date: '2026-12-22',
    exercises: [
      { name: 'Kniebeuge', sets: [{ weight: 120, reps: 5 }] },
      { name: 'bankdruecken', sets: [{ weight: 100, reps: 10 }] },
    ],
  },
];

const erfolgeLeer = berechneErfolge(leereHistorie, 0);
pruefe('leere Historie: nichts erreicht', erfolgeLeer.filter((a) => a.erreicht).length, 0);
pruefe('leere Historie: Erste Einheit bei 0 von 1', erfolgeLeer.find((a) => a.id === 'session-1'), { id: 'session-1', titel: 'Erste Einheit', beschreibung: 'Die erste Einheit gespeichert', ziel: 1, bisher: 0, erreicht: false });

const erfolgeZwei = berechneErfolge(zweiEinheiten, 2);
pruefe('zwei Einheiten: Erste Einheit erreicht', erfolgeZwei.find((a) => a.id === 'session-1')?.erreicht, true);
pruefe('zwei Einheiten: 10 noch offen (2/10)', erfolgeZwei.find((a) => a.id === 'session-10')?.bisher, 2);
pruefe('Volumen ohne Warm-up (1000 + 600 + 1000)', erfolgeZwei.find((a) => a.id === 'volumen-10t')?.bisher, 2600);
pruefe('Uebungs-Vielfalt normalisiert Namen (2 statt 3)', erfolgeZwei.find((a) => a.id === 'vielfalt-5')?.bisher, 2);
pruefe('Serie-Meilenstein bei 2: serie-3 erreicht nicht', erfolgeZwei.find((a) => a.id === 'serie-3')?.erreicht, false);
pruefe('berechneErfolge liefert 15 Awards', erfolgeZwei.length, 15);

/* Wochenaufgabe: Montag 21.12.2026 (KW 52). */
const montagDez = new Date(2026, 11, 21, 12, 0, 0);
const dienstagDez = new Date(2026, 11, 22, 12, 0, 0);
const zielMontag = wochenZiel(zweiEinheiten, montagDez);
const zielDienstag = wochenZiel(zweiEinheiten, dienstagDez);
pruefe('Wochenaufgabe wechselt nicht innerhalb der Woche', zielMontag.id === zielDienstag.id, true);
pruefe('Montag 21.12.2026: zwei Einheiten gezaehlt', [zielMontag.id, zielMontag.ist], [zielMontag.id, 2]);

/* Drei Wochen Rotation: aufeinanderfolgende Montage muessen rotieren. */
const w1 = wochenZiel([], new Date(2026, 11, 21));
const w2 = wochenZiel([], new Date(2026, 11, 28));
const w3 = wochenZiel([], new Date(2027, 0, 4));
pruefe('Rotation ueber drei Montage', [w1.id, w2.id, w3.id].length === new Set([w1.id, w2.id, w3.id]).size, true);

/* Volumen-Ziel: Vorwoche 2.600 kg x 1.05, auf 100 kg gerundet. */
const volumenWoche = wochenZiel(zweiEinheiten, new Date(2026, 11, 28));
pruefe('Volumen-Ziel bei kleiner Vorwoche: mindestens 1.000 kg', volumenWoche.id === 'volumen' ? volumenWoche.soll >= 1000 : true, true);

/* Konsistenz: in der Rotationswoche zaehlen zwei verschiedene Tage. */
const idx = [w1, w2, w3].findIndex((w) => w.id === 'konsistenz');
const start = new Date(2026, 11, 21 + idx * 7);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const konsistenzZiel = wochenZiel(
  [
    { date: ymd(start), exercises: [{ name: 'A', sets: [{ weight: 10, reps: 10 }] }] },
    { date: ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)), exercises: [{ name: 'B', sets: [{ weight: 10, reps: 10 }] }] },
  ],
  start,
);
pruefe('Konsistenz zaehlt verschiedene Tage', [konsistenzZiel.id, konsistenzZiel.ist], ['konsistenz', 2]);

if (fehler > 0) {
  console.error(`\n${fehler} Pruefung(en) fehlgeschlagen`);
  process.exit(1);
}
console.log('\nErfolge und Wochenaufgabe: alle Pruefungen gruen');
