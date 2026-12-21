import type { Food } from '../foodDatabase';
import { flattenDecomposedMealItems, inferMealItemTrackingMode } from './mealAiDecompose';
import { buildOffSearchQueriesForPhrase, buildTextOffSearchQueries, buildVisionOffSearchQueries } from './mealAiOff';
import { rankFoodPoolFromMultipleQueries, rankFoodsForMealDescription } from './mealAiRanking';
import { collectInputTokens, extractMealTextSegments, mealTextDescribesSingleComposedDish, normalizeGermanMealInputForRanking } from './mealAiText';
import { ParsedDecomposedMealItem, ParsedFoodItem } from './mealAiTypes';

/**
 * Queries: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

/** OFF-Suchbegriffe aus KI-strukturierten meal_items (nicht aus String-Split des Nutzertexts). */
export function collectOffQueriesFromInterpretedGroups(
  groups: ParsedDecomposedMealItem[],
  userText = '',
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || seen.has(k)) return;
    seen.add(k);
    out.push(q.trim());
  };
  for (const g of groups) {
    const mode = inferMealItemTrackingMode(g, userText);
    if (g.label.trim().length >= 2) add(g.label);
    if (mode === 'product' || mode === 'auto') {
      for (const q of buildOffSearchQueriesForPhrase(g.label, userText)) add(q);
    }
    for (const row of g.parsed) {
      add(row.name);
      const stripped = row.name.replace(/^\d+(?:[.,]\d+)?\s*(scheiben?|stück|stk\.?|x)\s+/i, '').trim();
      if (stripped.length >= 3) add(stripped);
      for (const tok of collectInputTokens(stripped || row.name)) {
        if (tok.length >= 4) add(tok);
      }
    }
  }
  return out.slice(0, 16);
}

/** OFF-Suchbegriffe: KI-Zerlegung + Rohtext-Segmente + beobachtete Zutaten. */
export function collectOffQueriesForTextMealAnalysis(
  groups: ParsedDecomposedMealItem[],
  userText: string,
): string[] {
  const flat = flattenDecomposedMealItems(groups);
  const fromGroups = collectOffQueriesFromInterpretedGroups(groups, userText);
  const fromObserved = buildTextOffSearchQueries(flat, userText);
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || seen.has(k)) return;
    seen.add(k);
    out.push(q.trim());
  };
  for (const q of [...fromGroups, ...fromObserved]) add(q);
  for (const seg of extractMealTextSegments(userText).slice(0, 8)) {
    add(seg);
    for (const q of buildOffSearchQueriesForPhrase(seg, userText)) add(q);
  }
  for (const row of flat) {
    for (const q of buildOffSearchQueriesForPhrase(row.name, userText)) add(q);
  }
  const norm = normalizeGermanMealInputForRanking(userText);
  if (norm.length >= 2 && norm.length <= 80) add(norm);
  return out.slice(0, 18);
}

/** OFF-Suchbegriffe für Foto-Analyse (Sichtbefund + Varianten). */
export function collectOffQueriesForVisionAnalysis(
  observed: ParsedFoodItem[],
  userText: string,
): string[] {
  const ctx = userText.trim() || observed.map((i) => i.name).join(', ');
  const groups: ParsedDecomposedMealItem[] = observed.map((row) => ({
    label: row.name.trim() || 'Mahlzeit',
    parsed: [row],
    tracking: 'auto',
  }));
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || seen.has(k)) return;
    seen.add(k);
    out.push(q.trim());
  };
  for (const q of collectOffQueriesForTextMealAnalysis(groups, ctx)) add(q);
  for (const q of buildVisionOffSearchQueries(observed, userText)) add(q);
  return out.slice(0, 20);
}

/** Kandidaten für analyze-meal: Text/Foto mit Phase-1-Items + OFF, kein blindes Pool-Slicing. */
export function resolveCandidateFoodsForAnalysis(
  userText: string,
  hasImage: boolean,
  pool: Food[] = [],
  observedItems: ParsedFoodItem[] = [],
): Food[] {
  const t = userText.trim();
  let picked: Food[] = [];
  if (observedItems.length > 0) {
    const queries = hasImage
      ? buildVisionOffSearchQueries(observedItems, t)
      : buildTextOffSearchQueries(observedItems, t);
    if (queries.length > 0) {
      picked = rankFoodPoolFromMultipleQueries(queries, pool, 120).slice(0, 56);
    }
  }
  if (picked.length === 0 && t.length >= 2) {
    if (!mealTextDescribesSingleComposedDish(t)) {
      const segments = extractMealTextSegments(t);
      if (segments.length >= 2) {
        picked = rankFoodPoolFromMultipleQueries(segments, pool, 120).slice(0, 56);
      }
    }
    if (picked.length === 0) {
      picked = rankFoodsForMealDescription(t, 56, pool);
    }
  }
  if (picked.length === 0 && pool.length > 0) {
    picked = rankFoodsForMealDescription(t || 'mahlzeit', 40, pool);
  }
  if (hasImage && picked.length === 0) return rankFoodsForMealDescription('', 40, pool);
  return picked;
}
