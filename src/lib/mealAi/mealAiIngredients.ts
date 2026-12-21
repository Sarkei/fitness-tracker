import type { Ingredient } from '../../types';
import type { Food } from '../foodDatabase';
import { estimateTypicalMealGramsForPhrase, normalizeAiParsedFoodPortion } from '../portionHeuristics';
import { inferDefaultLogPortionForFood, inferDoseGramsFromFood, inferFlascheGramsFromFood, inferGlasMlFromFood, inferPortionGramsFromFood, inferScheibeGramsFromFood, inferStueckGramsFromFood } from '../portionUtils';
import { isOpenFoodFactsFood } from './mealAiOff';
import { findBestFoodMatch, findBestSemanticFoodForPhrase, matchFoodExactFromPool, normalizeName, scoreFoodRelevanceForMealText } from './mealAiRanking';
import { COMPOSITE_FALLBACK_UNIT_GRAMS, ParsedFoodItem } from './mealAiTypes';

/**
 * Ingredients: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

/** Ersetzt KI-Treffer durch semantisch bessere DB-Zeilen (gleiche Menge/Einheit). */
export function remapIngredientsToSemanticBestMatch(
  ingredients: Ingredient[],
  parsedItems: ParsedFoodItem[],
  pool: Food[],
): Ingredient[] {
  return ingredients.map(ing => {
    const parsed =
      parsedItems.find(p => p.name.trim().toLowerCase() === ing.name.trim().toLowerCase()) ??
      parsedItems.find(p => normalizeName(p.name) === normalizeName(ing.name));
    const phrase = parsed?.name?.trim() || ing.name;
    const currentFood =
      (ing.id && !String(ing.id).startsWith('est_') ? pool.find(f => f.id === ing.id) : null) ??
      matchFoodExactFromPool(ing.name, pool);
    const currentScore = currentFood ? scoreFoodRelevanceForMealText(currentFood, phrase) : 0;
    const better = findBestSemanticFoodForPhrase(phrase, pool);
    if (!better || better.id === currentFood?.id) return ing;
    const betterScore = scoreFoodRelevanceForMealText(better, phrase);
    if (betterScore < currentScore + 12) return ing;
    const row = parsed ?? { name: ing.name, amount: ing.amount, unit: ing.unit };
    return ingredientFromParsedItem(row, better);
  });
}

export function convertToGrams(amount: number, unit: string): number {
  const unitLower = unit.toLowerCase();

  if (unitLower.includes('g') || unitLower.includes('gram')) return amount;
  if (unitLower.includes('oz')) return amount * 28.35;
  if (unitLower.includes('lb')) return amount * 453.6;
  if (unitLower.includes('ml') || unitLower.includes('l')) return amount;
  if (unitLower.includes('cup') || unitLower.includes('tasse')) return amount * 240;
  if (unitLower.includes('tbsp') || unitLower.includes('el')) return amount * 15;
  if (unitLower.includes('tsp') || unitLower.includes('tl')) return amount * 5;

  return amount;
}

/** Gramm pro „Stück“ für ein Food (optional `perPiece`, sonst inferiert wie manuelles Loggen). */
export function pieceGramsForMatchedFood(food: Food): number {
  const pp = 'perPiece' in food ? (food as Food & { perPiece?: number }).perPiece : undefined;
  return pp && pp > 0 ? pp : inferStueckGramsFromFood(food);
}

/** Gesamt-Gramm aus Anzeige-Menge/Einheit (tl/el/stk/dose/glas/flasche — wie FoodLogModal). */
export function gramsFromQtyUnitForFood(qty: number, unit: string, food: Food): number {
  const u = (unit || 'g').toLowerCase().replace(/\./g, '');
  const stkG = pieceGramsForMatchedFood(food);
  const doseG = inferDoseGramsFromFood(food);
  const glasMl = inferGlasMlFromFood(food);
  const flascheMl = inferFlascheGramsFromFood(food);
  const scheibeG = inferScheibeGramsFromFood(food);
  const portionG = inferPortionGramsFromFood(food);

  const map: Record<string, number | undefined> = {
    g: 1,
    ml: 1,
    tl: 5,
    el: 15,
    stk: stkG,
    stück: stkG,
    stueck: stkG,
    scheibe: scheibeG ?? stkG,
    slice: scheibeG ?? stkG,
    portion: portionG ?? stkG,
    dose: doseG ?? undefined,
    glas: glasMl ?? undefined,
    flasche: flascheMl ?? undefined,
  };
  const mul = map[u];
  if (mul != null && mul > 0) return Math.max(0, qty * mul);

  const fb =
    Math.max(1, food.servings?.find(s => s.grams > 0)?.grams ?? 100);
  if (u === 'dose') return Math.max(0, qty * fb);
  if (u === 'glas') return Math.max(0, qty * (glasMl ?? fb));
  if (u === 'flasche') return Math.max(0, qty * (flascheMl ?? fb));

  return Math.max(0, convertToGrams(qty, unit));
}

/** Baue eine Datenbank-Zutatenzeile aus Menge + Einheit (Nährwerte konsistent zu 100-g-Basis). */
export function ingredientFromFoodQtyUnit(food: Food, qty: number, unit: string): Ingredient {
  const gramsTotal = gramsFromQtyUnitForFood(qty, unit, food);
  const safeGrams = gramsTotal > 0 ? gramsTotal : Math.max(1, food.servings[0]?.grams || 100);
  const ratio = safeGrams / 100;
  const n = food.nutrients;
  const nearestServing =
    food.servings?.length > 0
      ? food.servings.reduce(
          (best, s) => (Math.abs(s.grams - safeGrams) < Math.abs(best.grams - safeGrams) ? s : best),
          food.servings[0],
        )
      : undefined;

  return {
    id: food.id,
    name: food.name,
    amount: qty,
    unit,
    servingName: nearestServing?.name,
    calories: Math.round(n.calories * ratio),
    protein: Math.round(n.protein * ratio * 10) / 10,
    carbs: Math.round(n.carbs * ratio * 10) / 10,
    fat: Math.round(n.fat * ratio * 10) / 10,
    nutrientSource: 'database',
  };
}

/** Referenz-Gramm einer Zutatenzeile (Pool-Treffer bevorzugt). */
export function referenceGramsForIngredientLine(line: Ingredient, pool: Food[]): number {
  const id = line.id != null ? String(line.id).trim() : '';
  if (id && !id.startsWith('est_')) {
    const f = pool.find(x => x.id === id);
    if (f) return gramsFromQtyUnitForFood(Number(line.amount) || 0, String(line.unit || 'g'), f);
  }
  const nm = String(line.name || '').trim().toLowerCase();
  if (nm) {
    const f = pool.find(x => x.name.trim().toLowerCase() === nm);
    if (f) return gramsFromQtyUnitForFood(Number(line.amount) || 0, String(line.unit || 'g'), f);
  }
  const u = String(line.unit || 'g').toLowerCase();
  const amt = Math.max(0.001, Number(line.amount) || 1);
  return amt * (COMPOSITE_FALLBACK_UNIT_GRAMS[u] ?? 100);
}

/** Summe der Referenzmassen — Skalierungsbasis für Kombi-Lebensmittel. */
export function compositeReferenceGramsTotal(lines: Ingredient[], pool: Food[]): number {
  let g = 0;
  for (const line of lines) g += referenceGramsForIngredientLine(line, pool);
  return Math.max(1, g);
}

/** Nährwerte je 100 g „Mischung“ aus den Referenz-Zutatenzeilen (Kombi-Speichern). */
export function aggregateNutrientsPer100gFromReferenceIngredients(
  lines: Ingredient[],
  pool: Food[],
): Food['nutrients'] {
  const refG = compositeReferenceGramsTotal(lines, pool);
  let tc = 0;
  let tp = 0;
  let tcb = 0;
  let tf = 0;
  for (const line of lines) {
    tc += Number(line.calories) || 0;
    tp += Number(line.protein) || 0;
    tcb += Number(line.carbs) || 0;
    tf += Number(line.fat) || 0;
  }
  const f = 100 / refG;
  return {
    calories: Math.max(0, Math.round(tc * f)),
    protein: Math.max(0, Math.round(tp * f * 10) / 10),
    carbs: Math.max(0, Math.round(tcb * f * 10) / 10),
    fat: Math.max(0, Math.round(tf * f * 10) / 10),
  };
}

export function ingredientDedupeKey(i: Ingredient): string {
  const id = i.id != null ? String(i.id).trim() : '';
  const unitNorm = String(i.unit ?? '').trim().toLowerCase();
  if (id) return `id:${id}|${unitNorm}`;
  return `name:${String(i.name).trim().toLowerCase()}|${unitNorm}`;
}

export function mergeTwoIngredients(base: Ingredient, add: Ingredient): Ingredient {
  return {
    ...base,
    amount: (Number(base.amount) || 0) + (Number(add.amount) || 0),
    calories: Math.round((base.calories || 0) + (add.calories || 0)),
    protein: Math.round(((base.protein || 0) + (add.protein || 0)) * 10) / 10,
    carbs: Math.round(((base.carbs || 0) + (add.carbs || 0)) * 10) / 10,
    fat: Math.round(((base.fat || 0) + (add.fat || 0)) * 10) / 10,
    nutrientSource:
      base.nutrientSource === 'model_estimate' || add.nutrientSource === 'model_estimate'
        ? 'model_estimate'
        : base.nutrientSource ?? add.nutrientSource,
  };
}

/** Deduplizierung gleicher DB-Zeilen (gleiches id+unit / name+unit). */
export function collapseDuplicateIngredients(lines: Ingredient[]): Ingredient[] {
  const out: Ingredient[] = [];
  for (const line of lines) {
    const key = ingredientDedupeKey(line);
    const idx = out.findIndex(o => ingredientDedupeKey(o) === key);
    if (idx === -1) out.push({ ...line });
    else out[idx] = mergeTwoIngredients(out[idx], line);
  }
  return out;
}

/** Summiert Zutatenzeilen zu einem Ernährungs-Log-Eintrag. */
export function mergeSessionIngredients(lines: Ingredient[]): {
  meal: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  ingredients: Ingredient[];
} {
  const merged = collapseDuplicateIngredients(lines);
  const calories = Math.round(merged.reduce((s, i) => s + (i.calories || 0), 0));
  const protein = Math.round(merged.reduce((s, i) => s + (i.protein || 0), 0) * 10) / 10;
  const carbs = Math.round(merged.reduce((s, i) => s + (i.carbs || 0), 0) * 10) / 10;
  const fat = Math.round(merged.reduce((s, i) => s + (i.fat || 0), 0) * 10) / 10;
  const names = merged.map(l => l.name).filter(Boolean);
  let meal: string;
  if (names.length === 0) meal = '—';
  else if (names.length <= 3) meal = names.join(', ');
  else meal = `${names.slice(0, 2).join(', ')} (+${names.length - 2})`;
  meal = meal.slice(0, 200);
  return { meal, calories, protein, carbs, fat, ingredients: merged };
}

/** Parst gespeichertes `composite_ingredients` (user_custom_foods) zu Zutatenzeilen. */
export function compositeIngredientsJsonToLines(ciRaw: unknown): Ingredient[] {
  if (ciRaw == null) return [];
  const arr = typeof ciRaw === 'string' ? (JSON.parse(ciRaw) as unknown) : (ciRaw as unknown);
  if (!Array.isArray(arr)) return [];
  const lines: Ingredient[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const nm = typeof o.name === 'string' ? o.name.trim() : '';
    if (!nm) continue;
    const amount = typeof o.amount === 'number' ? o.amount : parseFloat(String(o.amount ?? '0')) || 0;
    const unit = typeof o.unit === 'string' && o.unit.trim() ? o.unit.trim() : 'g';
    const id0 = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : undefined;
    const cal = typeof o.calories === 'number' ? o.calories : parseFloat(String(o.calories ?? '0')) || 0;
    const pr = typeof o.protein === 'number' ? o.protein : parseFloat(String(o.protein ?? '0')) || 0;
    const cb = typeof o.carbs === 'number' ? o.carbs : parseFloat(String(o.carbs ?? '0')) || 0;
    const ft = typeof o.fat === 'number' ? o.fat : parseFloat(String(o.fat ?? '0')) || 0;
    const sn = typeof o.servingName === 'string' ? o.servingName : undefined;
    const nsrc =
      o.nutrientSource === 'model_estimate' || o.nutrientSource === 'database' ? o.nutrientSource : undefined;
    lines.push({
      ...(id0 ? { id: id0 } : {}),
      name: nm,
      amount,
      unit,
      ...(sn ? { servingName: sn } : {}),
      calories: Math.round(cal),
      protein: Math.round(pr * 10) / 10,
      carbs: Math.round(cb * 10) / 10,
      fat: Math.round(ft * 10) / 10,
      ...(nsrc ? { nutrientSource: nsrc } : {}),
    });
  }
  return lines;
}

/**
 * Deterministische Signatur für „dieselbe“ Kombination (Reihenfolge egal nach collapse).
 * Nur für DB-verknüpfte Zeilen sinnvoll (siehe ingredientsEligibleForAutoCombo).
 */
export function ingredientComboSignature(lines: Ingredient[]): string {
  const collapsed = collapseDuplicateIngredients(lines.map(l => ({ ...l })));
  const parts = collapsed.map(l => {
    const id = l.id != null ? String(l.id).trim() : '';
    const key = id && !id.startsWith('est_') ? id : `n:${normalizeName(l.name)}`;
    const u = String(l.unit || 'g').trim().toLowerCase();
    const amt = Math.round((Number(l.amount) || 0) * 1000) / 1000;
    return `${key}|${u}|${amt}`;
  });
  parts.sort();
  return parts.join('~');
}

/** Mind. zwei referenzierbare DB-Zeilen, keine reine Modellschätzung. */
export function ingredientsEligibleForAutoCombo(lines: Ingredient[]): boolean {
  const collapsed = collapseDuplicateIngredients(lines.map(l => ({ ...l })));
  if (collapsed.length < 2) return false;
  for (const l of collapsed) {
    const id = l.id != null ? String(l.id).trim() : '';
    if (!id || id.startsWith('est_')) return false;
    if (l.nutrientSource === 'model_estimate') return false;
  }
  return true;
}

/** Beim Loggen: Kombi-Eintrag → skalierteEinzelzutaten. */
export function expandCompositeFoodToIngredients(
  food: Food,
  qty: number,
  unit: string,
  pool: Food[],
): Ingredient[] {
  const comp = food.compositeIngredients;
  if (!comp?.length) return [];
  const refGrams = compositeReferenceGramsTotal(comp, pool);
  const userGrams = gramsFromQtyUnitForFood(qty, unit, food);
  const factor = refGrams > 0 && userGrams > 0 ? userGrams / refGrams : 1;
  const out: Ingredient[] = [];
  for (const line of comp) {
    const id = line.id != null ? String(line.id).trim() : '';
    let sub: Food | undefined;
    if (id && !id.startsWith('est_')) sub = pool.find(x => x.id === id);
    if (!sub) {
      const nm = String(line.name || '').trim().toLowerCase();
      if (nm) sub = pool.find(x => x.name.trim().toLowerCase() === nm);
    }
    if (sub) {
      const g0 = gramsFromQtyUnitForFood(Number(line.amount) || 0, String(line.unit || 'g'), sub);
      const g1 = Math.max(0.01, g0 * factor);
      out.push(ingredientFromFoodQtyUnit(sub, g1, 'g'));
    } else {
      out.push({
        ...line,
        amount: Math.max(0.01, (Number(line.amount) || 0) * factor),
        calories: Math.round((line.calories || 0) * factor),
        protein: Math.round((line.protein || 0) * factor * 10) / 10,
        carbs: Math.round((line.carbs || 0) * factor * 10) / 10,
        fat: Math.round((line.fat || 0) * factor * 10) / 10,
      });
    }
  }
  return collapseDuplicateIngredients(out);
}

export function foodNameHintsCondiment(name: string): boolean {
  return /senf|ketchup|mayo|dressing|so(ß|s)e|sauce|essig|\böl\b|olivenöl|salz|pfeffer|gewürz|kräuter|pesto|remoulade|dip/i.test(
    name.toLowerCase(),
  );
}

/**
 * Obere/untere Gramm-Grenze nach DB-Zeile — begrenzt extrem falsche KI-Mengen beim Nährwert-Mapping.
 */
export function clampTotalGramsForAiMatchedFood(grams: number, food: Food): number {
  if (!Number.isFinite(grams)) return Math.max(1, food.servings[0]?.grams || 100);
  const g0 = Math.max(0, grams);
  const n = food.name.toLowerCase();
  const condiment =
    food.category === 'sauce' ||
    food.category === 'spice' ||
    food.category === 'fat' ||
    foodNameHintsCondiment(n);
  let maxG: number;
  if (condiment) maxG = 180;
  else if (food.category === 'drink') maxG = 1800;
  else if (food.category === 'fruit' || food.category === 'vegetable') maxG = 750;
  else if (food.category === 'protein') maxG = 850;
  else if (food.category === 'bakery' || food.category === 'sweets') maxG = 550;
  else if (food.category === 'snack') maxG = 700;
  else maxG = 1100;

  let minG = 10;
  if (condiment) minG = 2;
  if (food.category === 'drink') minG = 20;

  return Math.min(maxG, Math.max(minG, g0));
}

/** Untere Grenze & typische Abendessen-Portion — verhindert 25 g Flügel / 0,25 stk. */
export function ensureRealisticMealGrams(grams: number, food: Food, phrase: string): number {
  const typical = estimateTypicalMealGramsForPhrase(phrase);
  const ctx = `${food.name} ${phrase}`.toLowerCase();
  let floor = 10;
  if (food.category === 'protein' || /\bflügel|wing|hähnchen|chicken|pute|schnitzel|steak|fisch/i.test(ctx)) {
    floor = Math.min(typical, 120);
  }
  if (/\bkroketten|pommes|frites\b/i.test(ctx)) floor = Math.min(typical, 100);
  if (/\b(5|10)\s*kg\b/i.test(food.name.toLowerCase()) && grams < 100) return typical;
  if (!Number.isFinite(grams) || grams <= 0) return typical;
  if (grams < floor) return typical;
  return grams;
}

/** Standard-Menge nach Einheitswechsel (g/ml → 100, sonst → 1). */
export function defaultQuantityForNutritionUnit(unit: string): number {
  const u = (unit || '').toLowerCase();
  if (u === 'g' || u === 'ml') return 100;
  return 1;
}

export function ingredientFromParsedItem(item: ParsedFoodItem, matchedFood: Food): Ingredient {
  const norm = normalizeAiParsedFoodPortion(item);
  const rawUnit = (norm.unit || 'g').toLowerCase();
  let gramsAmount: number;
  if (/\bstk\b|stück|stueck|piece|pc\b/.test(rawUnit)) {
    gramsAmount = Math.max(0, norm.amount * pieceGramsForMatchedFood(matchedFood));
  } else {
    gramsAmount = convertToGrams(norm.amount, norm.unit || 'g');
  }
  if (!Number.isFinite(gramsAmount) || gramsAmount <= 0) {
    gramsAmount = matchedFood.servings[0]?.grams || 100;
  }
  gramsAmount = ensureRealisticMealGrams(gramsAmount, matchedFood, norm.name);
  gramsAmount = clampTotalGramsForAiMatchedFood(gramsAmount, matchedFood);

  let preferredUnit = inferDefaultLogPortionForFood(matchedFood).unit;
  const perUnit = gramsFromQtyUnitForFood(1, preferredUnit, matchedFood);
  const safePer =
    perUnit > 0 ? perUnit : Math.max(1, matchedFood.servings?.find(s => s.grams > 0)?.grams ?? 100);

  if (preferredUnit === 'stk') {
    const asStk = gramsAmount / safePer;
    if (asStk < 1) {
      preferredUnit = 'g';
      return ingredientFromFoodQtyUnit(matchedFood, Math.round(gramsAmount), 'g');
    }
    const qtyRounded = Math.max(1, Math.round(asStk));
    return ingredientFromFoodQtyUnit(matchedFood, qtyRounded, preferredUnit);
  }

  const qty = Math.max(0.25, gramsAmount / safePer);
  const qtyRounded = Math.round(qty * 1000) / 1000;
  return ingredientFromFoodQtyUnit(matchedFood, qtyRounded, preferredUnit);
}

/**
 * Erst KI-Kandidaten-Pool (exakt), dann gesamte App-Datenbank inkl. Nutzer-Einträge (exakt).
 * Optional Fuzzy (`allowFuzzyDbMatch`): älteres Verhalten — kann „halb passende“ Einträge treffen.
 * Für `/api/ai/analyze-meal` ist Fuzzy standardmäßig aus — ohne exakten Treffer → Forschungs-Pfad / Vorschläge → wachsende Nutzer-DB.
 */
export function resolveParsedAgainstLocalFoodDb(
  items: ParsedFoodItem[],
  candidateFoods: Food[],
  fullPool: Food[],
  options?: { allowFuzzyDbMatch?: boolean },
): { ingredients: Ingredient[]; unmatched: ParsedFoodItem[] } {
  const allowFuzzy = options?.allowFuzzyDbMatch ?? true;
  const ingredients: Ingredient[] = [];
  const unmatched: ParsedFoodItem[] = [];

  for (const item of items) {
    const row = normalizeAiParsedFoodPortion(item);
    let matched: Food | null = matchFoodExactFromPool(row.name, candidateFoods);
    if (!matched) matched = matchFoodExactFromPool(row.name, fullPool);
    if (!matched && allowFuzzy) {
      const offPool = fullPool.filter(f => isOpenFoodFactsFood(f));
      matched =
        findBestSemanticFoodForPhrase(row.name, offPool.length > 0 ? offPool : fullPool) ??
        findBestFoodMatch(row.name, fullPool);
    }
    if (matched) ingredients.push(ingredientFromParsedItem(row, matched));
    else unmatched.push(row);
  }

  return { ingredients, unmatched };
}

export function mapParsedToIngredients(
  items: ParsedFoodItem[],
  options?: { restrictToFoods?: Food[]; strictPoolMatch?: boolean },
): Ingredient[] {
  const validatedIngredients: Ingredient[] = [];
  const pool = options?.restrictToFoods;
  const strict = options?.strictPoolMatch ?? Boolean(pool?.length);

  for (const item of items) {
    const matchedFood =
      strict && pool?.length
        ? matchFoodExactFromPool(item.name, pool)
        : findBestFoodMatch(item.name, pool ?? []);

    if (!matchedFood) {
      console.warn(`mealAi: no DB match for "${item.name}"`);
      continue;
    }
    validatedIngredients.push(ingredientFromParsedItem(item, matchedFood));
  }

  return validatedIngredients;
}
