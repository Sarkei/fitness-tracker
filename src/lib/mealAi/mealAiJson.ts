import { normalizeAiParsedFoodPortion } from '../portionHeuristics';
import { MealTrackingMode, ParsedDecomposedMealItem, ParsedFoodItem } from './mealAiTypes';

/**
 * Json: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

export function visionObservedSummaryText(items: ParsedFoodItem[]): string {
  return items
    .map(i => {
      const n = i.name.trim();
      if (!n) return '';
      const amt = Number.isFinite(i.amount) && i.amount > 0 ? i.amount : 1;
      const u = (i.unit || 'g').trim();
      return `${n} (${amt} ${u})`;
    })
    .filter(Boolean)
    .join('; ');
}

export function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = dataUrl.trim().match(/^data:([^;]+);base64,(.+)$/i);
  if (!m) return null;
  return { mimeType: m[1].trim() || 'image/jpeg', data: m[2].replace(/\s/g, '') };
}

/**
 * Zerlegen-JSON: \`meal_items[]\` mit label + ingredients; Fallback altes \`ingredients[]\` → eine Gruppe.
 */
export function extractDecomposedMealItemsFromAiContent(
  content: string,
  userQueryFallbackLabel: string,
): ParsedDecomposedMealItem[] {
  const fallbackLabel =
    userQueryFallbackLabel.trim().replace(/\r?\n+/g, ' ').slice(0, 120) || 'Mahlzeit';
  try {
    const jsonStr = extractModelJsonObjectString(content);
    if (!jsonStr) return [];
    const parsed = JSON.parse(jsonStr) as {
      meal_items?: unknown;
      ingredients?: unknown;
    };

    const mealItemsRaw = parsed.meal_items;
    if (Array.isArray(mealItemsRaw) && mealItemsRaw.length > 0) {
      const out: ParsedDecomposedMealItem[] = [];
      for (const rawGroup of mealItemsRaw) {
        if (!rawGroup || typeof rawGroup !== 'object') continue;
        const g = rawGroup as Record<string, unknown>;
        const label =
          typeof g.label === 'string' && g.label.trim()
            ? g.label.trim().slice(0, 200)
            : fallbackLabel;
        const ingArr = g.ingredients;
        if (!Array.isArray(ingArr) || ingArr.length === 0) continue;
        const parsedRows = ingArr
          .map(parseParsedFoodItemRow)
          .filter((x): x is ParsedFoodItem => x !== null);
        if (parsedRows.length === 0) continue;
        const tr = g.tracking;
        let tracking: MealTrackingMode | undefined;
        if (tr === 'product' || tr === 'components' || tr === 'auto') tracking = tr;
        out.push({ label, parsed: parsedRows, ...(tracking ? { tracking } : {}) });
      }
      if (out.length > 0) return out;
    }

    const flat = extractIngredientsFromAiContent(content);
    if (flat.length > 0) return [{ label: fallbackLabel, parsed: flat }];
    return [];
  } catch {
    return [];
  }
}

export function stripAiJsonPayload(raw: string): string {
  let s = raw.trim();
  const fence = s.match(/^```(?:json)?\s*([\s\S]*?)```$/im);
  if (fence) s = fence[1].trim();
  return s;
}

/** Erstes ausgewogenes `{...}` aus Modelltext — robuster als greedy `.match(/\{[\s\S]*\}/)`. */
export function extractBalancedJsonObject(s: string): string | null {
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === '\\' && inString) {
      escape = true;
      continue;
    }
    if (c === '"' && !escape) {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) return s.slice(start, i + 1);
      }
    }
  }
  return null;
}

export function extractModelJsonObjectString(content: string): string | null {
  const cleaned = stripAiJsonPayload(String(content ?? ''));
  try {
    JSON.parse(cleaned);
    return cleaned;
  } catch {
    /* fall through */
  }
  const bal = extractBalancedJsonObject(cleaned);
  if (!bal) return null;
  try {
    JSON.parse(bal);
    return bal;
  } catch {
    return bal;
  }
}

export function parseParsedFoodItemRow(raw: unknown): ParsedFoodItem | null {
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name : '';
  const amount = typeof o.amount === 'number' ? o.amount : parseFloat(String(o.amount ?? '0')) || 0;
  const unit = typeof o.unit === 'string' ? o.unit : 'g';
  if (!name.trim()) return null;
  return normalizeAiParsedFoodPortion({ name: name.trim(), amount, unit });
}

export function extractIngredientsFromAiContent(content: string): ParsedFoodItem[] {
  try {
    const jsonStr = extractModelJsonObjectString(content);
    if (!jsonStr) return [];
    const parsed = JSON.parse(jsonStr) as { ingredients?: unknown };
    const ing = parsed.ingredients;
    if (!Array.isArray(ing)) return [];
    return ing.map(parseParsedFoodItemRow).filter((x): x is ParsedFoodItem => x !== null);
  } catch {
    return [];
  }
}

/** Phase-1-Foto: beobachtete Lebensmittel (freie Namen). */
export function extractVisionObservedFromAiContent(content: string): ParsedFoodItem[] {
  try {
    const jsonStr = extractModelJsonObjectString(content);
    if (!jsonStr) return [];
    const parsed = JSON.parse(jsonStr) as {
      observed?: unknown;
      items?: unknown;
      ingredients?: unknown;
    };
    const arr = parsed.observed ?? parsed.items ?? parsed.ingredients;
    if (!Array.isArray(arr)) return [];
    return arr.map(parseParsedFoodItemRow).filter((x): x is ParsedFoodItem => x !== null);
  } catch {
    return [];
  }
}

/** Minimal fallback when the model returns prose */
export function parseSimpleDescription(description: string): ParsedFoodItem[] {
  const items: ParsedFoodItem[] = [];
  const chunks = description.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  for (const chunk of chunks) {
    const m = chunk.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l|oz|lb)?$/i);
    if (m) {
      const amt = parseFloat(m[2].replace(',', '.'));
      items.push({ name: m[1].trim(), amount: amt, unit: m[3] || 'g' });
    } else if (chunk.length > 1 && chunk.length < 120) {
      items.push({ name: chunk, amount: 100, unit: 'g' });
    }
  }
  return items;
}
