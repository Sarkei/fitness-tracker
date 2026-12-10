/**
 * Barcode-Antwort → anzeigbares Produkt.
 *
 * `/api/foods/barcode/:code` liefert `{ food, source }`. Genau daran ist die
 * Erfassung vorher gescheitert: die Maske las `name`, `kcal`, `protein` direkt
 * von der Antwort, bekam `undefined` und schrieb einen Eintrag ohne Namen und
 * ohne Kalorien — der Server quittierte das mit einem Absturz.
 *
 * Diese Übersetzung ist deshalb die einzige Stelle, an der die Antwort gelesen
 * wird, und sie prüft gleich, ob die Nährwerte brauchbar sind.
 */
import type { NutrientsPer100g, QualityIssue } from './quality';
import { clampGrams, per100gIssues } from './quality';

export type BarcodeFoodPayload = {
  id?: string;
  name?: string | null;
  brand?: string | null;
  nutrients?: Partial<NutrientsPer100g> | null;
  servings?: Array<{ name?: string | null; grams?: number | null }> | null;
};

export type BarcodeProduct = {
  barcode: string;
  name: string;
  brand: string | null;
  per100g: NutrientsPer100g;
  servings: Array<{ label: string; grams: number }>;
  issues: QualityIssue[];
  usable: boolean;
  source: string | null;
};

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Barcode aus beliebiger Eingabe (EAN-8/13, UPC, Code 128 mit Ziffern). */
export function normalizeBarcode(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '');
}

export function isValidBarcode(raw: unknown): boolean {
  const code = normalizeBarcode(raw);
  return code.length >= 8 && code.length <= 14;
}

/** EAN-13-Prüfziffer — erkennt Zahlendreher, bevor Open Food Facts gefragt wird. */
export function ean13ChecksumValid(raw: unknown): boolean {
  const code = normalizeBarcode(raw);
  if (code.length !== 13) return true; // andere Formate hier nicht bewerten
  const digits = code.split('').map(Number);
  const check = digits.pop() as number;
  const summe = digits.reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (summe % 10)) % 10 === check;
}

export function barcodeProductFromFood(
  payload: { food?: BarcodeFoodPayload | null; source?: string | null } | BarcodeFoodPayload | null,
  barcode: string,
): BarcodeProduct | null {
  if (!payload) return null;
  const food = 'food' in payload && payload.food ? payload.food : (payload as BarcodeFoodPayload);
  const name = String(food?.name ?? '').trim();
  if (!name) return null;

  const per100g: NutrientsPer100g = {
    calories: num(food.nutrients?.calories),
    protein: num(food.nutrients?.protein),
    carbs: num(food.nutrients?.carbs),
    fat: num(food.nutrients?.fat),
  };

  const seen = new Set<string>();
  const servings: Array<{ label: string; grams: number }> = [];
  for (const s of food.servings ?? []) {
    const grams = Math.round(num(s?.grams));
    if (grams < 1) continue;
    const label = String(s?.name ?? '').trim() || `${grams} g`;
    const key = `${label}:${grams}`;
    if (seen.has(key)) continue;
    seen.add(key);
    servings.push({ label, grams });
  }
  if (!servings.some((s) => s.grams === 100)) servings.unshift({ label: '100 g', grams: 100 });

  const issues = per100gIssues(per100g);
  return {
    barcode: normalizeBarcode(barcode),
    name,
    brand: food.brand ? String(food.brand).trim() || null : null,
    per100g,
    servings,
    issues,
    usable: issues.every((i) => i.severity !== 'error'),
    source: 'source' in payload && payload.source ? String(payload.source) : (food.id ?? null),
  };
}

/** Nährwerte für eine Menge in Gramm (bzw. Milliliter, gleiche Rechnung). */
export function macrosForAmount(
  per100g: NutrientsPer100g,
  grams: number,
): { kcal: number; protein: number; carbs: number; fat: number; grams: number } {
  const g = clampGrams(grams);
  const f = g / 100;
  return {
    grams: g,
    kcal: Math.round(per100g.calories * f),
    protein: Math.round(per100g.protein * f * 10) / 10,
    carbs: Math.round(per100g.carbs * f * 10) / 10,
    fat: Math.round(per100g.fat * f * 10) / 10,
  };
}

/** Eintragsname mit Menge — so steht es später in der Tagesliste. */
export function barcodeEntryLabel(product: BarcodeProduct, grams: number): string {
  return `${product.name} · ${clampGrams(grams)} g`;
}
