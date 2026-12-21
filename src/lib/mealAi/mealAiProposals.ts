import type { CustomFoodDraft, Ingredient, ProposedDbFood } from '../../types';
import type { Food } from '../foodDatabase';
import { isLikelyWholePieceSmokedOrCookedSausageName, normalizeAiParsedFoodPortion, typicalGramsPerPieceFromProductName } from '../portionHeuristics';
import { convertToGrams } from './mealAiIngredients';
import { extractModelJsonObjectString } from './mealAiJson';
import { findBestFoodMatch, levenshteinDistance, matchFoodExactFromPool, normalizeName, parenMatchAllowsDbLink } from './mealAiRanking';
import { FOOD_CATEGORY_LIST, ParsedFoodItem, RESEARCH_DISCLAIMER_DE } from './mealAiTypes';

/**
 * Proposals: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

export function coerceFoodCategory(raw: string | undefined): Food['category'] {
  const s = (raw || '').trim().toLowerCase();
  return (FOOD_CATEGORY_LIST as readonly string[]).includes(s) ? (s as Food['category']) : 'readymeal';
}

export function fallbackMacroEstimateForCategory(cat: Food['category']): {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
} {
  switch (cat) {
    case 'drink':
      return { calories: 55, protein: 2, carbs: 9, fat: 0.5 };
    case 'fruit':
    case 'vegetable':
      return { calories: 65, protein: 1.2, carbs: 14, fat: 0.4 };
    case 'protein':
      return { calories: 175, protein: 24, carbs: 2, fat: 8 };
    case 'sweets':
    case 'bakery':
      return { calories: 340, protein: 5, carbs: 45, fat: 15 };
    case 'fat':
      return { calories: 420, protein: 0.5, carbs: 0, fat: 46 };
    default:
      return { calories: 230, protein: 9, carbs: 24, fat: 10 };
  }
}

export function extractResearchProposalsFromAi(
  content: string,
  fallbackUnmatched: ParsedFoodItem[],
): ProposedDbFood[] {
  const fallbackDisclaimer =
    'Unverifizierte Schätzung: KI-Antwort war nicht als JSON nutzbar. Keine externe Datenquelle.';
  try {
    const jsonStr = extractModelJsonObjectString(content);
    if (!jsonStr) throw new Error('no json');
    const parsed = JSON.parse(jsonStr) as { items?: unknown; disclaimer?: string };
    const disc =
      typeof parsed.disclaimer === 'string' && parsed.disclaimer.trim()
        ? parsed.disclaimer.trim()
        : RESEARCH_DISCLAIMER_DE;
    const items = parsed.items;
    if (!Array.isArray(items) || items.length === 0) throw new Error('no items');
    const out: ProposedDbFood[] = [];
    let idx = 0;
    for (const raw of items) {
      const o = raw as Record<string, unknown>;
      const name = typeof o.name === 'string' ? o.name.trim() : '';
      if (!name) continue;
      const amountRaw = typeof o.amount === 'number' ? o.amount : parseFloat(String(o.amount ?? '0')) || 0;
      const unitRaw = typeof o.unit === 'string' ? o.unit : 'g';
      const nrm = normalizeAiParsedFoodPortion({
        name,
        amount: amountRaw > 0 ? amountRaw : 100,
        unit: unitRaw,
      });
      const amount = nrm.amount > 0 ? nrm.amount : 100;
      const unit = nrm.unit;
      const categoryRaw = typeof o.category === 'string' ? o.category : undefined;
      const category = coerceFoodCategory(categoryRaw);
      const key = `prop_${normalizeName(name).replace(/[^a-z0-9äöüß]+/gi, '_')}_${idx++}`;
      let calories = Math.round(
        typeof o.calories === 'number' ? o.calories : parseFloat(String(o.calories ?? '0')) || 0,
      );
      let protein = typeof o.protein === 'number' ? o.protein : parseFloat(String(o.protein ?? '0')) || 0;
      let carbs = typeof o.carbs === 'number' ? o.carbs : parseFloat(String(o.carbs ?? '0')) || 0;
      let fat = typeof o.fat === 'number' ? o.fat : parseFloat(String(o.fat ?? '0')) || 0;
      if (calories <= 0 && protein <= 0 && carbs <= 0 && fat <= 0) {
        const fb = fallbackMacroEstimateForCategory(category);
        calories = fb.calories;
        protein = fb.protein;
        carbs = fb.carbs;
        fat = fb.fat;
      }
      out.push({
        key,
        name,
        amount: amount > 0 ? amount : 100,
        unit,
        calories: Math.max(0, calories),
        protein: Math.max(0, Math.round(protein * 10) / 10),
        carbs: Math.max(0, Math.round(carbs * 10) / 10),
        fat: Math.max(0, Math.round(fat * 10) / 10),
        category,
        disclaimer: disc,
      });
    }
    return out;
  } catch {
    const fb = fallbackMacroEstimateForCategory('readymeal');
    return fallbackUnmatched.map((item, i) => {
      const nrm = normalizeAiParsedFoodPortion({
        name: item.name,
        amount: item.amount > 0 ? item.amount : 100,
        unit: item.unit || 'g',
      });
      return {
        key: `prop_fb_${normalizeName(item.name).replace(/[^a-z0-9äöüß]+/gi, '_')}_${i}`,
        name: nrm.name,
        amount: nrm.amount > 0 ? nrm.amount : 100,
        unit: nrm.unit,
        calories: fb.calories,
        protein: fb.protein,
        carbs: fb.carbs,
        fat: fb.fat,
        category: 'readymeal',
        disclaimer: fallbackDisclaimer,
      };
    });
  }
}

export function dedupeProposedFoodsAgainstPool(proposed: ProposedDbFood[], fullPool: Food[]): ProposedDbFood[] {
  return proposed.filter(p => {
    if (matchFoodExactFromPool(p.name, fullPool)) return false;
    const fuzzy = findBestFoodMatch(p.name, fullPool);
    if (!fuzzy) return true;
    if (!parenMatchAllowsDbLink(p.name, fuzzy.name)) return true;
    const d = levenshteinDistance(normalizeName(p.name), normalizeName(fuzzy.name));
    return d > 1;
  });
}

export function dedupeProposedByNormalizedName(proposed: ProposedDbFood[]): ProposedDbFood[] {
  const seen = new Set<string>();
  const out: ProposedDbFood[] = [];
  for (const p of proposed) {
    const k = normalizeName(p.name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}

export function finalizeProposedDbFoods(raw: ProposedDbFood[], fullPool: Food[]): ProposedDbFood[] {
  return dedupeProposedByNormalizedName(dedupeProposedFoodsAgainstPool(raw, fullPool));
}

export function nutrientsPer100gFromProposedPortion(p: ProposedDbFood): Food['nutrients'] {
  const grams = convertToGrams(p.amount, p.unit || 'g');
  const factor = grams > 0 ? 100 / grams : 1;
  return {
    calories: Math.max(0, Math.round(p.calories * factor)),
    protein: Math.max(0, Math.round(p.protein * factor * 10) / 10),
    carbs: Math.max(0, Math.round(p.carbs * factor * 10) / 10),
    fat: Math.max(0, Math.round(p.fat * factor * 10) / 10),
  };
}

/** Minimal `Food` für UI (Zutaten-Picker), wenn nur ein KI-Vorschlag ohne DB-Zeile existiert. */
export function syntheticFoodFromProposedDbFood(p: ProposedDbFood): Food {
  const unitLower = (p.unit || 'g').toLowerCase();
  const isStkUnit =
    unitLower.includes('stk') || unitLower.includes('stück') || unitLower.includes('stueck');
  const perPiece =
    typicalGramsPerPieceFromProductName(p.name) ??
    (isLikelyWholePieceSmokedOrCookedSausageName(p.name) ? 55 : null);

  let totalGrams: number;
  if (isStkUnit && p.amount > 0) {
    const pp = perPiece ?? 85;
    totalGrams = Math.max(1, Math.round(p.amount * pp));
  } else {
    totalGrams = Math.max(1, Math.round(convertToGrams(p.amount, p.unit || 'g')));
  }

  const nutrients = nutrientsPer100gFromProposedPortion({
    ...p,
    amount: totalGrams,
    unit: 'g',
  });

  const servings: Food['servings'] = [{ name: '100 g', grams: 100 }];
  if (perPiece != null && perPiece >= 25 && perPiece <= 200) {
    servings.unshift({ name: `1 Stk. (${perPiece} g)`, grams: perPiece });
  }

  return {
    id: `est_${p.key}`,
    name: p.name,
    category: coerceFoodCategory(p.category),
    nutrients,
    servings,
  };
}

/** Ingredient-Zeile für geloggte Mahlzeit aus KI-Vorschlag (nicht in der Food-DB). */
export function ingredientFromProposedDbFood(p: ProposedDbFood): Ingredient {
  return {
    id: `est_${p.key}`,
    name: p.name,
    amount: p.amount,
    unit: p.unit,
    servingName: 'Schätzung',
    calories: p.calories,
    protein: p.protein,
    carbs: p.carbs,
    fat: p.fat,
    nutrientSource: 'model_estimate',
  };
}

/** Server + Client gleiche Logik zur JSON-Extraktion */
export function parseCustomFoodDraftFromAi(content: string, fallbackQuery: string): CustomFoodDraft {
  const q0 = fallbackQuery.trim() || 'Neues Lebensmittel';
  const fallbackDisclaimer =
    'Unverifizierte Schätzung: KI-Antwort war nicht sauber strukturierbar. Bitte Werte vor dem Speichern prüfen.';
  try {
    const jsonStr = extractModelJsonObjectString(content);
    if (!jsonStr) throw new Error('no json');
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
    const categoryRaw = typeof parsed.category === 'string' ? parsed.category : 'readymeal';
    const nper = parsed.nutrients_per_100g as Record<string, unknown> | undefined;
    const cal = typeof nper?.calories === 'number' ? nper.calories : parseFloat(String(nper?.calories ?? 'NaN'));
    const pr = typeof nper?.protein === 'number' ? nper.protein : parseFloat(String(nper?.protein ?? 'NaN'));
    const cb = typeof nper?.carbs === 'number' ? nper.carbs : parseFloat(String(nper?.carbs ?? 'NaN'));
    const ft = typeof nper?.fat === 'number' ? nper.fat : parseFloat(String(nper?.fat ?? 'NaN'));
    const disclaim =
      typeof parsed.disclaimer === 'string' && parsed.disclaimer.trim() ? parsed.disclaimer.trim() : fallbackDisclaimer;

    const servingsRaw = parsed.servings;
    const servingsOut: Food['servings'] = [];
    if (Array.isArray(servingsRaw)) {
      for (const row of servingsRaw) {
        const o = row as Record<string, unknown>;
        const sn = typeof o.name === 'string' ? o.name.trim() : '';
        const gm = typeof o.grams === 'number' ? o.grams : parseFloat(String(o.grams ?? 'NaN'));
        if (!sn || !Number.isFinite(gm)) continue;
        const gRounded = Math.max(1, Math.min(2500, Math.round(gm)));
        servingsOut.push({ name: sn, grams: gRounded });
      }
    }

    let servings = servingsOut.filter(s => Number.isFinite(s.grams));
    const hasSmall = servings.some(s => Math.abs(s.grams - 100) <= 2);
    if (!hasSmall) servings = [{ name: '100 g', grams: 100 }, ...servings];

    const def = parsed.default_portion as Record<string, unknown> | undefined;
    const amt = typeof def?.amount === 'number' ? def.amount : parseFloat(String(def?.amount ?? 'NaN'));
    const unitRaw = typeof def?.unit === 'string' ? def.unit.trim().toLowerCase() : 'g';
    const allowed = new Set(['g', 'ml', 'stk', 'dose', 'glas', 'flasche', 'tl', 'el']);
    const unit = allowed.has(unitRaw) ? unitRaw : 'g';
    let defaultAmount = Number.isFinite(amt) && amt > 0 ? amt : unit === 'g' || unit === 'ml' ? 100 : 1;

    const gppRaw = parsed.grams_per_piece;
    let gramsPerPiece: number | undefined;
    const gpp =
      typeof gppRaw === 'number' ? gppRaw : gppRaw == null ? NaN : parseFloat(String(gppRaw));
    if (Number.isFinite(gpp) && gpp > 0) gramsPerPiece = Math.round(Math.min(2000, gpp));

    if (unit === 'stk' && gramsPerPiece == null) {
      const h = typicalGramsPerPieceFromProductName(name);
      if (h != null) gramsPerPiece = h;
    }

    if (!name) throw new Error('no name');

    return {
      name,
      category: coerceFoodCategory(categoryRaw),
      nutrientsPer100g: {
        calories: Math.max(0, Math.round(Number.isFinite(cal) ? cal : 0)),
        protein: Math.max(0, Math.round((Number.isFinite(pr) ? pr : 0) * 10) / 10),
        carbs: Math.max(0, Math.round((Number.isFinite(cb) ? cb : 0) * 10) / 10),
        fat: Math.max(0, Math.round((Number.isFinite(ft) ? ft : 0) * 10) / 10),
      },
      servings: servings.length > 0 ? servings : [{ name: '100 g', grams: 100 }],
      defaultAmount,
      defaultUnit: unit,
      ...(gramsPerPiece !== undefined ? { gramsPerPiece } : {}),
      disclaimer: disclaim,
    };
  } catch {
    return {
      name: q0,
      category: 'readymeal',
      nutrientsPer100g: { calories: 240, protein: 7, carbs: 40, fat: 5 },
      servings: [{ name: '100 g', grams: 100 }],
      defaultAmount: 100,
      defaultUnit: 'g',
      disclaimer: fallbackDisclaimer,
    };
  }
}

export function syntheticFoodFromCustomDraft(draft: CustomFoodDraft, idSuffix: string): Food {
  const servings = draft.servings.length > 0 ? draft.servings : [{ name: '100 g', grams: 100 }];
  const base: Food & { perPiece?: number } = {
    id: `ucf_preview_${idSuffix}`,
    name: draft.name.trim(),
    category: coerceFoodCategory(draft.category),
    nutrients: { ...draft.nutrientsPer100g },
    servings,
  };
  if (draft.gramsPerPiece && draft.gramsPerPiece > 0) base.perPiece = draft.gramsPerPiece;
  return base;
}
