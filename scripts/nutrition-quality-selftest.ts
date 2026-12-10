/**
 * Selbsttest für Nährwert-Plausibilität und Barcode-Übersetzung.
 *   npx tsx scripts/nutrition-quality-selftest.ts
 *
 * Deckt genau die Fälle ab, die am 2026-12-10 schiefgingen: Barcode-Antwort
 * ohne flache Felder, Eintrag ohne Namen, 0 kcal aus ungepflegten
 * Open-Food-Facts-Daten und unsinnige Mengen.
 */
import {
  LIMITS,
  clampGrams,
  hasUsableNutrients,
  per100gIssues,
  validateLogEntry,
} from '../src/lib/nutrition/quality';
import {
  barcodeEntryLabel,
  barcodeProductFromFood,
  ean13ChecksumValid,
  isValidBarcode,
  macrosForAmount,
  normalizeBarcode,
} from '../src/lib/nutrition/barcodeProduct';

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

const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

/* ---------- Nährwerte je 100 g ---------- */
pruefe('gültige Werte ohne Befund', per100gIssues({ calories: 350, protein: 12, carbs: 55, fat: 6 }), []);
pruefe('0 kcal mit Makros ist ein Fehler', codes(per100gIssues({ calories: 0, protein: 10, carbs: 20, fat: 5 })), [
  'kcal-missing',
]);
pruefe('leere Nährwerte sind ein Fehler', codes(per100gIssues({ calories: 0, protein: 0, carbs: 0, fat: 0 })), [
  'nutrients-empty',
]);
pruefe('negative Werte sind ein Fehler', codes(per100gIssues({ calories: -10, protein: 1, carbs: 1, fat: 1 })), [
  'nutrients-negative',
]);
pruefe('fehlende Felder sind ein Fehler', codes(per100gIssues({ calories: 300 })), ['nutrients-missing']);
pruefe(
  'über 900 kcal je 100 g ist unmöglich',
  codes(per100gIssues({ calories: 1200, protein: 0, carbs: 0, fat: 100 })).includes('kcal-too-high'),
  true,
);
pruefe(
  'Makros über 100 g je 100 g fallen auf',
  codes(per100gIssues({ calories: 500, protein: 60, carbs: 60, fat: 20 })).includes('macro-mass-too-high'),
  true,
);
pruefe(
  'Makro-Abweichung ist nur ein Hinweis',
  per100gIssues({ calories: 500, protein: 5, carbs: 5, fat: 5 }).map((i) => i.severity),
  ['warning'],
);
pruefe('reines Fett ist plausibel', hasUsableNutrients({ calories: 900, protein: 0, carbs: 0, fat: 100 }), true);
pruefe('0-kcal-Produkt ist nicht verwendbar', hasUsableNutrients({ calories: 0, protein: 3, carbs: 4, fat: 1 }), false);

/* ---------- Mengen ---------- */
pruefe('0 g wird auf 1 g gehoben', clampGrams(0), 1);
pruefe('negative Menge wird auf 1 g gehoben', clampGrams(-40), 1);
pruefe('Tippfehler 40000 g wird gedeckelt', clampGrams(40000), LIMITS.gramsPerComponentMax);
pruefe('Unsinn fällt auf den Ersatzwert', clampGrams('abc', 180), 180);
pruefe('normale Menge bleibt', clampGrams(87.4), 87);

/* ---------- Einträge ---------- */
pruefe(
  'Eintrag ohne Namen wird abgelehnt',
  validateLogEntry({ meal: '', calories: 500, protein: 30, carbs: 40, fat: 20 }).ok,
  false,
);
pruefe(
  'Eintrag ohne Namen nennt den Grund',
  (validateLogEntry({ meal: '   ', calories: 500, protein: 30, carbs: 40, fat: 20 }) as { issues: { code: string }[] })
    .issues[0].code,
  'meal-missing',
);
pruefe(
  'negative Kalorien werden abgelehnt',
  validateLogEntry({ meal: 'Test', calories: -500, protein: 0, carbs: 0, fat: 0 }).ok,
  false,
);
pruefe(
  '12000 kcal werden abgelehnt',
  validateLogEntry({ meal: 'Riesenportion', calories: 12000, protein: 40, carbs: 40, fat: 40 }).ok,
  false,
);
pruefe(
  'plausibles Mittagessen geht durch',
  validateLogEntry({ meal: 'Hähnchen mit Reis', calories: 650, protein: 45, carbs: 70, fat: 18 }).ok,
  true,
);

const normalisiert = validateLogEntry({ meal: '  Apfel   mit  Schale ', calories: 95, protein: 0.4, carbs: 22, fat: 0.3 });
pruefe('Name wird getrimmt und geglättet', normalisiert.ok && normalisiert.value.meal, 'Apfel mit Schale');
pruefe('Kalorien werden gerundet', normalisiert.ok && normalisiert.value.calories, 95);
pruefe('Makros auf eine Nachkommastelle', normalisiert.ok && normalisiert.value.protein, 0.4);

const mismatch = validateLogEntry({ meal: 'Etikett falsch', calories: 500, protein: 5, carbs: 5, fat: 5 });
pruefe('Makro-Hinweis blockiert nicht', mismatch.ok, true);
pruefe(
  'Makro-Hinweis wird gemeldet',
  mismatch.ok && mismatch.issues.some((i) => i.code === 'macro-kcal-mismatch'),
  true,
);

pruefe(
  'Menge 0 wird abgelehnt',
  validateLogEntry({ meal: 'Test', calories: 200, protein: 10, carbs: 10, fat: 5, quantity: 0 }).ok,
  false,
);
pruefe(
  'Menge über 3000 wird nur gemeldet',
  validateLogEntry({ meal: 'Test', calories: 200, protein: 10, carbs: 10, fat: 5, quantity: 4000 }).ok,
  true,
);

/* ---------- Barcode-Antwort der API ---------- */
pruefe('Barcode normalisiert', normalizeBarcode('4008-400 410626'), '4008400410626');
pruefe('8 Ziffern reichen', isValidBarcode('12345678'), true);
pruefe('7 Ziffern reichen nicht', isValidBarcode('1234567'), false);
pruefe('15 Ziffern reichen nicht', isValidBarcode('123456789012345'), false);
pruefe('gültige EAN-13', ean13ChecksumValid('3017620422003'), true);
pruefe('EAN-13 mit Zahlendreher', ean13ChecksumValid('3017620422004'), false);

const apiAntwort = {
  food: {
    id: 'off_4008400410626',
    name: 'Kinder Schokolade',
    brand: 'Ferrero',
    nutrients: { calories: 566, protein: 8.7, carbs: 53, fat: 35 },
    servings: [
      { name: '100 g', grams: 100 },
      { name: '1 Packung (21 g)', grams: 21 },
    ],
  },
  source: 'openfoodfacts',
};
const produkt = barcodeProductFromFood(apiAntwort, '4008400410626');
pruefe('Name aus { food } gelesen', produkt?.name, 'Kinder Schokolade');
pruefe('Marke gelesen', produkt?.brand, 'Ferrero');
pruefe('kcal je 100 g gelesen', produkt?.per100g.calories, 566);
pruefe('Portionen übernommen', produkt?.servings.length, 2);
pruefe('Produkt ist verwendbar', produkt?.usable, true);
pruefe('Quelle übernommen', produkt?.source, 'openfoodfacts');

/* Die alte, flache Form darf ebenfalls funktionieren (Rückwärtskompatibilität). */
const flach = barcodeProductFromFood(
  { name: 'Testprodukt', nutrients: { calories: 100, protein: 1, carbs: 2, fat: 3 } },
  '12345678',
);
pruefe('flache Form funktioniert', flach?.name, 'Testprodukt');
pruefe('ohne Portionen entsteht 100 g', flach?.servings, [{ label: '100 g', grams: 100 }]);

/* Genau der Fehler von vorher: leere Antwort darf kein Produkt ergeben. */
pruefe('leere Antwort ergibt kein Produkt', barcodeProductFromFood(null, '12345678'), null);
pruefe('Antwort ohne Namen ergibt kein Produkt', barcodeProductFromFood({ food: { nutrients: {} } }, '12345678'), null);

const ohneKcal = barcodeProductFromFood(
  { food: { name: 'Ungepflegtes Produkt', nutrients: { calories: 0, protein: 5, carbs: 6, fat: 7 } } },
  '12345678',
);
pruefe('0-kcal-Produkt ist gesperrt', ohneKcal?.usable, false);
pruefe('0-kcal-Produkt nennt den Grund', ohneKcal ? codes(ohneKcal.issues) : [], ['kcal-missing']);

/* ---------- Rechnen ---------- */
const menge = macrosForAmount({ calories: 566, protein: 8.7, carbs: 53, fat: 35 }, 21);
pruefe('kcal für 21 g', menge.kcal, 119);
pruefe('Protein für 21 g', menge.protein, 1.8);
pruefe('Menge wird begrenzt', macrosForAmount({ calories: 100, protein: 1, carbs: 1, fat: 1 }, 0).grams, 1);
pruefe('Eintragsname mit Menge', barcodeEntryLabel(produkt!, 21), 'Kinder Schokolade · 21 g');

if (fehler > 0) {
  console.error(`\n${fehler} Fehler`);
  process.exit(1);
}
console.log('\nAlle Prüfungen grün');
