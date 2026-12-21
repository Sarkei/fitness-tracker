import type { Ingredient } from '../../types';
import type { Food } from '../foodDatabase';
import { ingredientFromParsedItem } from './mealAiIngredients';
import { buildOffSearchQueriesForPhrase, isOpenFoodFactsFood } from './mealAiOff';
import { findBestFoodMatch, findBestSemanticFoodForPhrase, levenshteinDistance, matchFoodExactFromPool, normalizeName, parenMatchAllowsDbLink, rankFoodsForMealDescription, scoreFoodRelevanceForMealText } from './mealAiRanking';
import { collectInputTokens, labelLooksLikeComboWithMit } from './mealAiText';
import { MEAL_AI_MIN_SEMANTIC_SCORE, MEAL_AI_PRODUCT_MATCH_MIN_SCORE, MealTrackingMode, PREPARED_DISH_LABEL_HINT, ParsedDecomposedMealItem, ParsedFoodItem, SIMPLE_WHOLE_FOOD_HINT, SLICE_PRODUCT_HINT } from './mealAiTypes';

/**
 * Decompose: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

/** True if unit should be treated as count/pieces (KI-Zerlegen-Normalisierung). */
export function isParsedStkUnit(unit: string): boolean {
  const u = (unit || '').trim().toLowerCase();
  if (!u) return false;
  if (u.includes('stk') || u.includes('stück') || u.includes('stuck')) return true;
  if (u === 'piece' || u === 'pcs' || u === 'pc' || u === 'x') return true;
  return false;
}

/**
 * Nach Zerlegen-Parse: gebrochene „stk“-Mengen auf ganze Zahlen ≥ 1 begrenzen (Modell hält Prompt-Regeln nicht immer ein).
 */
export function normalizeDecomposedStkAmounts(items: ParsedFoodItem[]): ParsedFoodItem[] {
  return items.map(row => {
    if (!isParsedStkUnit(row.unit)) return row;
    const amt = row.amount;
    if (!Number.isFinite(amt)) return { ...row, amount: 1 };
    if (Number.isInteger(amt) && amt >= 1) return row;
    const rounded = Math.max(1, Math.round(amt));
    return { ...row, amount: rounded };
  });
}

/** Kompakte Zusammenfassung strukturierter meal_items für Phase-2-Match-Prompt. */
export function decomposedGroupsSummaryText(groups: ParsedDecomposedMealItem[]): string {
  const parts: string[] = [];
  for (const g of groups) {
    const label = g.label.trim();
    const rows = g.parsed
      .map(i => {
        const n = i.name.trim();
        if (!n) return '';
        const amt = Number.isFinite(i.amount) && i.amount > 0 ? i.amount : 1;
        const u = (i.unit || 'g').trim();
        return `${n} (${amt} ${u})`;
      })
      .filter(Boolean);
    if (!label && rows.length === 0) continue;
    if (rows.length === 0) parts.push(label || 'Mahlzeit');
    else parts.push(`${label || 'Mahlzeit'}: ${rows.join(', ')}`);
  }
  return parts.join(' | ');
}

/**
 * Ordnet flache KI/OFF-Zutaten den strukturierten meal_items-Gruppen zu.
 */
export function assignIngredientsToDecomposedMealGroups(
  groups: ParsedDecomposedMealItem[],
  ingredients: Ingredient[],
  pool: Food[],
): { mealItemGroups: { label: string; ingredients: Ingredient[] }[]; unmatched: ParsedFoodItem[] } {
  const usedIng = new Set<string>();
  const ingKey = (ing: Ingredient) =>
    `${ing.id ?? ''}|${normalizeName(ing.name)}|${ing.amount}|${ing.unit}`;
  const mealItemGroups: { label: string; ingredients: Ingredient[] }[] = [];
  const unmatched: ParsedFoodItem[] = [];

  const claimIngredient = (ing: Ingredient): boolean => {
    const k = ingKey(ing);
    if (usedIng.has(k)) return false;
    usedIng.add(k);
    return true;
  };

  for (const g of groups) {
    const label = g.label.trim() || 'Mahlzeit';
    const stripped = stripSelfReferentialDecomposeRows(label, g.parsed, pool);
    const rows = normalizeDecomposedParsedItems(stripped);
    const groupIngs: Ingredient[] = [];

    for (const row of rows) {
      const phrase = row.name.trim();
      if (!phrase) continue;
      let bestIng: Ingredient | null = null;
      let bestScore = MEAL_AI_MIN_SEMANTIC_SCORE - 1;
      for (const ing of ingredients) {
        if (usedIng.has(ingKey(ing))) continue;
        const food =
          (ing.id && !String(ing.id).startsWith('est_') ? pool.find(f => f.id === ing.id) : null) ??
          matchFoodExactFromPool(ing.name, pool);
        if (!food) continue;
        const s = Math.max(
          scoreFoodRelevanceForMealText(food, phrase),
          scoreFoodRelevanceForMealText(food, ing.name) * 0.9,
        );
        if (s > bestScore && parenMatchAllowsDbLink(phrase, food.name)) {
          bestScore = s;
          bestIng = ing;
        }
      }
      if (bestIng && claimIngredient(bestIng)) {
        groupIngs.push(bestIng);
      } else {
        unmatched.push(row);
      }
    }

    const ingSan = stripSelfReferentialResolvedIngredients(label, groupIngs, pool);
    if (ingSan.length > 0) {
      mealItemGroups.push({ label, ingredients: ingSan });
    } else if (rows.length === 0) {
      unmatched.push({ name: label, amount: 1, unit: 'g' });
    }
  }

  for (const ing of ingredients) {
    if (!usedIng.has(ingKey(ing))) {
      const orphanLabel = ing.name.trim() || 'Mahlzeit';
      const existing = mealItemGroups.find(g => decomposeLabelsTitleEquivalent(g.label, orphanLabel));
      if (existing && claimIngredient(ing)) {
        existing.ingredients.push(ing);
      } else if (claimIngredient(ing)) {
        mealItemGroups.push({ label: orphanLabel, ingredients: [ing] });
      }
    }
  }

  return { mealItemGroups, unmatched };
}

/**
 * Pro KI-Zutat: kleine OFF-Ranking-Teilmenge → semantisch bester DB-Treffer (kein Raten aus riesiger Liste).
 */
export function resolveMealGroupsAgainstFoodPool(
  groups: ParsedDecomposedMealItem[],
  fullPool: Food[],
  userText: string,
): { mealItemGroups: { label: string; ingredients: Ingredient[] }[]; unmatched: ParsedFoodItem[] } {
  const mealItemGroups: { label: string; ingredients: Ingredient[] }[] = [];
  const unmatched: ParsedFoodItem[] = [];
  const ctx = userText.trim();

  for (const g of groups) {
    const label = g.label.trim() || 'Mahlzeit';
    const mode = inferMealItemTrackingMode(g, ctx);
    const stripped = stripSelfReferentialDecomposeRows(label, g.parsed, fullPool);
    const rows = normalizeDecomposedParsedItems(stripped);

    if ((mode === 'product' || mode === 'auto') && !labelLooksLikeComboWithMit(label)) {
      const whole = tryResolveMealItemAsWholeProduct(label, rows, fullPool, ctx);
      if (whole) {
        mealItemGroups.push({ label, ingredients: [whole] });
        continue;
      }
      if (mode === 'product' && rows.length <= 1) {
        unmatched.push(
          rows[0] ?? { name: label, amount: 1, unit: looksLikePreparedDishLabel(label) ? 'stk' : 'g' },
        );
        continue;
      }
    }

    const ingredients: Ingredient[] = [];

    for (const row of rows) {
      const phrase = row.name.trim();
      if (!phrase) continue;
      const rankQuery = `${phrase} ${label} ${ctx}`.slice(0, 140);
      const localCandidates = rankFoodsForMealDescription(rankQuery, 32, fullPool);
      const poolSlice = localCandidates.length >= 3 ? localCandidates : fullPool;
      let food = findBestSemanticFoodForPhrase(phrase, poolSlice);
      let score = food ? scoreFoodRelevanceForMealText(food, phrase) : 0;
      if (!food || score < MEAL_AI_MIN_SEMANTIC_SCORE) {
        const alt = findBestSemanticFoodForPhrase(phrase, fullPool);
        const altScore = alt ? scoreFoodRelevanceForMealText(alt, phrase) : 0;
        if (alt && altScore > score) {
          food = alt;
          score = altScore;
        }
      }
      if (food && score >= MEAL_AI_MIN_SEMANTIC_SCORE && parenMatchAllowsDbLink(phrase, food.name)) {
        ingredients.push(ingredientFromParsedItem(row, food));
      } else {
        unmatched.push(row);
      }
    }

    const ingSan = stripSelfReferentialResolvedIngredients(label, ingredients, fullPool);
    if (ingSan.length > 0) {
      mealItemGroups.push({ label, ingredients: ingSan });
    } else if (rows.length === 0) {
      unmatched.push({ name: label, amount: 1, unit: 'g' });
    }
  }

  return { mealItemGroups, unmatched };
}

/** Fertiggericht / Restaurant-Gericht (generisch, keine Marken). */
export function looksLikePreparedDishLabel(text: string): boolean {
  const t = text.trim();
  if (t.length < 4) return false;
  if (PREPARED_DISH_LABEL_HINT.test(t)) return true;
  if (/\bmit\s+(soße|sauce|käse|kaese|salat|pommes|reis|nudeln)\b/i.test(t)) return false;
  return false;
}

/** Ein einzelnes Grundlebensmittel ohne Zubereitung (Apfel, Joghurt, …). */
export function isLikelySingleWholeFood(name: string): boolean {
  const t = name.trim();
  if (t.length < 3 || t.length > 48) return false;
  if (/\bmit\b|,|\+| und /.test(t)) return false;
  if (looksLikePreparedDishLabel(t)) return false;
  if (SIMPLE_WHOLE_FOOD_HINT.test(t)) return true;
  const tokens = [...collectInputTokens(t)];
  return tokens.length <= 2 && t.length <= 24;
}

export function inferMealItemTrackingMode(
  group: ParsedDecomposedMealItem,
  _userText: string,
): MealTrackingMode {
  if (group.tracking === 'product' || group.tracking === 'components') return group.tracking;
  const label = group.label.trim();
  const rows = group.parsed;
  if (rows.length === 0) return looksLikePreparedDishLabel(label) ? 'auto' : 'product';
  if (rows.length === 1) {
    const rowName = rows[0].name.trim();
    if (isLikelySingleWholeFood(rowName) || isLikelySingleWholeFood(label)) return 'product';
    if (looksLikePreparedDishLabel(label) || looksLikePreparedDishLabel(rowName)) return 'auto';
    return 'auto';
  }
  if (rows.length >= 2) {
    if (looksLikePreparedDishLabel(label) && rows.length >= 2) return 'components';
    return 'components';
  }
  return 'auto';
}

/** Ein OFF-Produkt für die ganze Position (Fertiggericht / Einzelprodukt). */
export function tryResolveMealItemAsWholeProduct(
  label: string,
  parsed: ParsedFoodItem[],
  pool: Food[],
  userText: string,
): Ingredient | null {
  if (pool.length === 0) return null;
  const phrases = new Set<string>();
  const add = (p: string) => {
    const t = p.trim();
    if (t.length >= 2) phrases.add(t);
  };
  add(label);
  if (parsed.length === 1) add(parsed[0].name);
  for (const q of buildOffSearchQueriesForPhrase(label, userText)) add(q);

  const portionRow: ParsedFoodItem =
    parsed.length === 1
      ? parsed[0]
      : { name: label, amount: 1, unit: looksLikePreparedDishLabel(label) ? 'stk' : 'g' };

  let best: { food: Food; score: number } | null = null;
  for (const phrase of phrases) {
    const food = findBestSemanticFoodForPhrase(phrase, pool);
    if (!food || !isOpenFoodFactsFood(food)) continue;
    const score = Math.max(
      scoreFoodRelevanceForMealText(food, label),
      scoreFoodRelevanceForMealText(food, phrase),
    );
    if (score >= MEAL_AI_PRODUCT_MATCH_MIN_SCORE && (!best || score > best.score)) {
      best = { food, score };
    }
  }
  if (!best) return null;
  return ingredientFromParsedItem(portionRow, best.food);
}

/**
 * Faltet Titel für Zerlegen-Selbstreferenz-Vergleiche (Umlaute, keine Interpunktion).
 */
export function decomposeFoldKey(s: string): string {
  return normalizeName(s)
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '');
}

export function decomposeLabelsTitleEquivalent(label: string, rowName: string): boolean {
  const A = decomposeFoldKey(label);
  const B = decomposeFoldKey(rowName);
  if (A.length < 4 || B.length < 4) return false;
  if (A === B) return true;
  const maxL = Math.max(A.length, B.length);
  if (maxL <= 28 && levenshteinDistance(A, B) <= 1) return true;
  return false;
}

export function isSelfReferentialDecomposeRow(label: string, row: ParsedFoodItem, pool: Food[]): boolean {
  if (decomposeLabelsTitleEquivalent(label, row.name)) return true;
  const exact = matchFoodExactFromPool(row.name, pool);
  if (exact?.compositeIngredients?.length && decomposeLabelsTitleEquivalent(label, exact.name)) return true;
  if (exact) return false;
  const fuzzy = findBestFoodMatch(row.name, pool);
  if (fuzzy?.compositeIngredients?.length && decomposeLabelsTitleEquivalent(label, fuzzy.name)) {
    const fn = decomposeFoldKey(fuzzy.name);
    const rn = decomposeFoldKey(row.name);
    if (fn === rn || levenshteinDistance(fn, rn) <= 2) return true;
  }
  return false;
}

/**
 * Entfernt Zerlegen-Zeilen, die dieselbe Kombination wie `label` repräsentieren (Name/Composite).
 * Leere Ergebnisse bewusst möglich — Aufrufer routed in Forschung/unmatched.
 */
export function stripSelfReferentialDecomposeRows(
  label: string,
  parsed: ParsedFoodItem[],
  pool: Food[],
): ParsedFoodItem[] {
  return parsed.filter(row => !isSelfReferentialDecomposeRow(label, row, pool));
}

export function mergeParsedFoodItemsByNameUnit(rows: ParsedFoodItem[]): ParsedFoodItem[] {
  const map = new Map<string, ParsedFoodItem>();
  for (const r of rows) {
    const u = (r.unit || 'g').trim().toLowerCase();
    const k = `${normalizeName(r.name)}|${u}`;
    const prev = map.get(k);
    if (!prev) map.set(k, { ...r, unit: u });
    else map.set(k, { ...prev, amount: prev.amount + r.amount });
  }
  return [...map.values()];
}

/**
 * Fasst mehrere `meal_items` mit gleichem normalisiertem `label` zusammen; merged `parsed` nach Name+Einheit.
 */
export function dedupeDecomposedMealItemsByLabel(groups: ParsedDecomposedMealItem[]): ParsedDecomposedMealItem[] {
  const map = new Map<string, ParsedDecomposedMealItem>();
  for (const g of groups) {
    const key = decomposeFoldKey(g.label) || normalizeName(g.label).replace(/\s+/g, '') || g.label.trim().toLowerCase();
    if (!key) continue;
    const ex = map.get(key);
    if (!ex) map.set(key, { label: g.label, parsed: [...g.parsed], tracking: g.tracking });
    else {
      ex.parsed.push(...g.parsed);
      if (g.tracking === 'components') ex.tracking = 'components';
      else if (!ex.tracking && g.tracking) ex.tracking = g.tracking;
    }
  }
  return [...map.values()].map(h => ({
    label: h.label,
    parsed: mergeParsedFoodItemsByNameUnit(h.parsed),
    tracking: h.tracking,
  }));
}

/** Nach Resolve: Zutatenzeilen entfernen, die noch die Gesamt-Kombi wie `label` darstellen. */
export function stripSelfReferentialResolvedIngredients(
  label: string,
  ingredients: Ingredient[],
  pool: Food[],
): Ingredient[] {
  return ingredients.filter(ing => {
    if (decomposeLabelsTitleEquivalent(label, ing.name)) return false;
    const id = ing.id != null ? String(ing.id).trim() : '';
    let food: Food | undefined;
    if (id && !id.startsWith('est_')) food = pool.find(x => x.id === id);
    if (!food) {
      const hit = matchFoodExactFromPool(ing.name, pool);
      if (hit) food = hit;
    }
    if (food?.compositeIngredients?.length && decomposeLabelsTitleEquivalent(label, food.name)) return false;
    return true;
  });
}

/** Alle Gruppen-Zeilen in einer flachen Liste (Reihenfolge: Gruppen). */
export function flattenDecomposedMealItems(items: ParsedDecomposedMealItem[]): ParsedFoodItem[] {
  return items.flatMap(m => m.parsed);
}

export function isStkLikeUnit(unit: string): boolean {
  const u = (unit || '').toLowerCase().trim().replace(/\./g, '');
  if (!u) return false;
  if (u === 'stk' || u === 'stück' || u === 'stueck' || u === 'stuck') return true;
  if (/\bstk\b/.test(u) || u.includes('stück') || u.includes('stueck')) return true;
  return false;
}

export function looksLikeSliceableProductName(name: string): boolean {
  return SLICE_PRODUCT_HINT.test((name || '').trim());
}

/**
 * Nach KI-Zerlegen: gebrochene „Stück“-Mengen absichern — Modell ignoriert Prompt-Regeln manchmal.
 * - stk: auf ganze Zahl ≥ 1 runden, außer Scheiben/Aufschnitt → lieber in g (≈ 120 g pro Stück-Anteil).
 */
export function normalizeDecomposedParsedItems(rows: ParsedFoodItem[]): ParsedFoodItem[] {
  return rows.map(row => {
    let { name, amount, unit } = row;
    if (!Number.isFinite(amount) || amount <= 0) amount = 1;
    if (!isStkLikeUnit(unit)) return { name, amount, unit };

    const whole = Math.round(amount);
    const isInteger = Math.abs(amount - whole) < 1e-6;
    if (isInteger && whole >= 1) return { name, amount: whole, unit: 'stk' };

    if (looksLikeSliceableProductName(name)) {
      const grams = Math.max(25, Math.round(amount * 120));
      return { name, amount: grams, unit: 'g' };
    }
    return { name, amount: Math.max(1, whole || 1), unit: 'stk' };
  });
}

/** Kurze Beschreibung ohne klare Aufzählung, aber Modell liefert viele Zeilen → oft fälschlich zerlegt. */
export function mealAnalysisLikelyOverSplit(userText: string, parsedCount: number): boolean {
  if (parsedCount < 3) return false;
  const t = userText.trim();
  if (t.length < 8 || t.length > 200) return false;

  const strongListCue =
    /[,;•*]|\n|\bzwei\b|\bdrei\b|\b2x\b|\b3x\b|\bplus\b|\bdazu\b|\baußerdem\b|\bnoch\s+ein\b|\bje\s+\d+/i.test(t);
  if (strongListCue) return false;

  if (/\bund\b|\boder\b/i.test(t)) return false;

  const dessertCompound =
    /torte|törtchen|kuchen|schoko|schokolade|schnitte|baklava|brownie|muffin|donut|doughnut|croissant|waffel|waffeln|parfait|tiramisu|mousse|tarte|cheesecake|schichtdessert|praline|pralinen|eclair|éclair|schokoladentörtchen|mohntorte|sachertorte|biskuit/i.test(
      t,
    );
  const savoryOnePlate =
    /carbonara|lasagne|lasagna|curry|ragu|ragù|eintopf|auflauf|gratin|risotto|paella|gyros|kebab|käsespätzle|spätzle|pizza|burger|wrap|bowl/i.test(
      t,
    );
  const hyphenProduct = /-/.test(t) && t.split(/\s+/).length <= 10;

  return dessertCompound || savoryOnePlate || hyphenProduct;
}
