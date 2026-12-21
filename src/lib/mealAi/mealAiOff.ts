import type { Ingredient } from '../../types';
import type { Food } from '../foodDatabase';
import { extractModelJsonObjectString } from './mealAiJson';
import { matchFoodExactFromPool, normalizeName } from './mealAiRanking';
import { collectInputTokens, extractMealBrandHint, extractMealTextSegments, normalizeGermanMealInputForRanking } from './mealAiText';
import { ParsedFoodItem } from './mealAiTypes';

/**
 * Off: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

/** Open Food Facts-Produkt (Server/Client-Katalog). */
export function isOpenFoodFactsFood(food: Food | { id?: string | null }): boolean {
  const id = food.id != null ? String(food.id).trim() : '';
  return id.startsWith('off_');
}

/** OFF oder App-Lebensmittel-Datenbank (`ucf_*`). */
export function isAppCatalogFood(food: Food | { id?: string | null }): boolean {
  const id = food.id != null ? String(food.id).trim() : '';
  return id.startsWith('off_') || id.startsWith('ucf_');
}

/** Nur Katalog-Zutaten (OFF + App-DB) behalten — keine KI-Schätzungen / synthetische est_*-Zeilen. */
export function filterOffOnlyIngredients(ingredients: Ingredient[], pool: Food[] = []): Ingredient[] {
  return ingredients.filter(ing => {
    const id = ing.id != null ? String(ing.id).trim() : '';
    if (id.startsWith('est_') || id.startsWith('proposal_') || id.startsWith('ucf_preview_')) {
      return false;
    }
    if (ing.nutrientSource === 'model_estimate') return false;
    if (isAppCatalogFood({ id })) return true;
    const food =
      (id ? pool.find(f => f.id === id) : null) ?? matchFoodExactFromPool(ing.name, pool);
    return food != null && isAppCatalogFood(food);
  });
}

/** Dedup-Katalog (typisch Open-Food-Facts-Treffer). Keine Statik-DB, keine Postgres-Kombis. */
export function mergeCatalogFoodPool(catalogFoods: Food[] = []): Food[] {
  const seen = new Set<string>();
  const out: Food[] = [];
  for (const f of catalogFoods) {
    const k = normalizeName(f.name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(f);
  }
  return out;
}

/** Kompakte Kandidatenliste — zu lange Listen führen zu falschen exakten Treffern. */
export function formatAllowedFoodLinesForPrompt(
  foods: Food[],
  maxLines = 80,
): { lines: string; truncated: boolean; total: number } {
  const total = foods.length;
  const slice = foods.slice(0, maxLines);
  const body = slice.map(f => `- ${f.name}`).join('\n');
  const lines = total > maxLines
    ? `${body}\n… (${total - maxLines} weitere Kandidaten ausgeblendet — nur sichtbare Zeilen verwenden oder Position weglassen)`
    : body;
  return { lines, truncated: total > maxLines, total };
}

/** Varianten für eine einzelne Suchphrase (Marke, ohne Marke, Kern-Tokens). */
export function buildOffSearchQueriesForPhrase(phrase: string, userText: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const t = q.trim();
    const k = t.toLowerCase();
    if (t.length < 2 || seen.has(k)) return;
    seen.add(k);
    out.push(t);
  };
  const p = phrase.trim();
  if (p.length < 2) return out;
  add(p);
  const withoutBrand = p.replace(/\s+(?:von|bei|from)\s+.+$/i, '').trim();
  if (withoutBrand.length >= 2 && withoutBrand.toLowerCase() !== p.toLowerCase()) add(withoutBrand);
  const brand = extractMealBrandHint(userText);
  if (brand) {
    const core = withoutBrand.length >= 2 ? withoutBrand : p;
    if (!core.toLowerCase().includes(brand.toLowerCase())) add(`${core} ${brand}`);
  }
  const tokens = [...collectInputTokens(p)].filter(t => t.length >= 3);
  if (tokens.length >= 2) add(tokens.join(' '));
  if (tokens.length >= 3) add(tokens.slice(0, 3).join(' '));
  return out.slice(0, 5);
}

/** Zusätzliche OFF-Queries für noch nicht gematchte Zutaten (ohne KI-Runde). */
export function collectOffQueriesForUnmatchedItems(
  unmatched: ParsedFoodItem[],
  userText: string,
  maxItems = 6,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || seen.has(k)) return;
    seen.add(k);
    out.push(q.trim());
  };
  for (const row of unmatched.slice(0, maxItems)) {
    for (const q of buildOffSearchQueriesForPhrase(row.name, userText)) add(q);
  }
  return out.slice(0, 12);
}

export function extractOffAlternativeQueriesFromAi(
  content: string,
  fallbackUnmatched: ParsedFoodItem[],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || seen.has(k)) return;
    seen.add(k);
    out.push(q.trim());
  };
  try {
    const jsonStr = extractModelJsonObjectString(content);
    if (!jsonStr) throw new Error('no json');
    const parsed = JSON.parse(jsonStr) as { alternatives?: unknown };
    const alts = parsed.alternatives;
    if (Array.isArray(alts)) {
      for (const raw of alts) {
        const o = raw as Record<string, unknown>;
        const queries = o.search_queries;
        if (!Array.isArray(queries)) continue;
        for (const q of queries) {
          if (typeof q === 'string' && q.trim().length >= 2) add(q);
        }
      }
    }
  } catch {
    /* fallback below */
  }
  if (out.length === 0) {
    for (const item of fallbackUnmatched) {
      add(item.name);
      const stripped = item.name.replace(/^\d+(?:[.,]\d+)?\s*(scheiben?|stück|stk\.?|x)\s+/i, '').trim();
      if (stripped.length >= 3) add(stripped);
      for (const tok of collectInputTokens(stripped || item.name)) {
        if (tok.length >= 4) add(tok);
      }
    }
  }
  return out.slice(0, 24);
}

/** OFF-Suchbegriffe für Foto-Sichtbefund (ohne Zerlege-Template-Inflation). */
export function buildVisionOffSearchQueries(visionItems: ParsedFoodItem[], userText: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || seen.has(k)) return;
    seen.add(k);
    out.push(q.trim());
  };
  if (userText.trim().length >= 2) {
    for (const seg of extractMealTextSegments(userText).slice(0, 6)) add(seg);
  }
  for (const item of visionItems) {
    const n = item.name.trim();
    if (n.length >= 2) add(n);
    for (const q of buildOffSearchQueriesForPhrase(n, userText)) add(q);
  }
  return out.slice(0, 18);
}

/** OFF-Suchbegriffe für Text-Phase-1 (pro erkanntem Lebensmittel, keine Pasta/Pizza-Defaults). */
export function buildTextOffSearchQueries(observedItems: ParsedFoodItem[], userText: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (q: string) => {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || seen.has(k)) return;
    seen.add(k);
    out.push(q.trim());
  };
  for (const seg of extractMealTextSegments(userText).slice(0, 8)) {
    add(seg);
    for (const q of buildOffSearchQueriesForPhrase(seg, userText)) add(q);
  }
  for (const item of observedItems) {
    const n = item.name.trim();
    if (n.length >= 2) add(n);
    const stripped = n.replace(/^\d+(?:[.,]\d+)?\s*(scheiben?|stück|stk\.?|x)\s+/i, '').trim();
    if (stripped.length >= 3) add(stripped);
    for (const tok of collectInputTokens(stripped || n)) {
      if (tok.length >= 4) add(tok);
    }
  }
  const norm = normalizeGermanMealInputForRanking(userText);
  if (observedItems.length === 0 && norm.length >= 2 && norm.length <= 48) add(norm);
  return out.slice(0, 12);
}
