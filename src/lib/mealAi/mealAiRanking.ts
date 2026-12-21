import type { Ingredient } from '../../types';
import type { Food } from '../foodDatabase';
import { collectInputTokens, extractMealBrandHint, extractPercentHintNumbersFromText, normalizeGermanMealInputForRanking, percentNumbersInFoodName } from './mealAiText';
import { MEAL_AI_MIN_SEMANTIC_SCORE, ParsedFoodItem } from './mealAiTypes';

/**
 * Ranking: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

export function percentSpecScore(foodNameLower: string, wanted: number[]): number {
  if (wanted.length === 0) return 0;
  const inName = percentNumbersInFoodName(foodNameLower);
  let s = 0;
  for (const w of wanted) {
    if (inName.includes(w)) s += 120;
    else if (inName.some(n => Math.abs(n - w) <= 1 && n !== w)) s += 55;
    else if (inName.length > 0 && !inName.some(n => Math.abs(n - w) <= 2)) s -= 85;
  }
  return s;
}

/**
 * True, wenn `token` (z. B. „7“, „10.5“) als Zahl mit Wort-/Prozentgrenzen im Namen vorkommt
 * (vermeidet „7“ in „17“ o. Ä.).
 */
export function nameMatchesNumericToken(name: string, token: string): boolean {
  const raw = token.trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) return false;
  const escaped = raw.replace(/\./g, '\\.');
  const re = new RegExp(`(?:^|[^0-9])${escaped}(?:\\s*%|[^0-9%]|%|$)`, 'i');
  return re.test(name);
}

export function tokenCoverageRatio(tokens: Set<string>, foodNameLower: string): number {
  if (tokens.size === 0) return 0;
  let hit = 0;
  for (const tok of tokens) {
    if (foodNameLower.includes(tok)) hit++;
  }
  return hit / tokens.size;
}

/**
 * Relevanz-Score einer DB-Zeile zu einem Such-/Parse-Text (höher = besser).
 * Wird für Kandidatenfilter und Nachvalidierung genutzt.
 */
export function scoreFoodRelevanceForMealText(food: Food, queryText: string): number {
  const normalized = normalizeGermanMealInputForRanking(queryText);
  const lower = normalized.toLowerCase().trim();
  if (!lower) return 0;
  const tokens = collectInputTokens(normalized);
  const fn = food.name.toLowerCase();
  const fnNorm = normalizeName(food.name);
  let score = 0;

  if (fnNorm === normalizeName(normalized)) score += 140;
  if (lower.length >= 4 && fn.includes(lower)) score += 95;
  if (lower.length >= 4 && lower.includes(fnNorm) && fnNorm.length >= 4) score += 75;

  const coverage = tokenCoverageRatio(tokens, fn);
  score += Math.round(coverage * 55);
  if (tokens.size >= 2 && coverage < 0.34) score -= 70;

  if (fn.length > 78) score -= 28;
  if (/\|/.test(food.name)) score -= 18;
  if (/\b(5|10)\s*kg\b|\bgrossgebinde\b|\bbulk\b/i.test(fn)) score -= 95;
  if (/\bflügel|\bflugel|\bwing/i.test(lower) && /\bflügel|\bflugel|\bwing/i.test(fn)) score += 40;
  if (/\bkroketten\b/i.test(lower) && /\bkroketten\b/i.test(fn)) score += 55;

  score += extractPercentHintNumbersFromText(queryText).length > 0
    ? percentSpecScore(food.name, extractPercentHintNumbersFromText(queryText))
    : 0;

  score += scoreFoodRelevanceCompoundPenalties(fn, lower);

  if (/leberk[aä]s|leberkaas|fleischk[aä]se/i.test(lower)) {
    if (/fleischkäse|leberkaas|leberkäse/i.test(fn)) score += 85;
    if (/leberwurst/i.test(fn) && !/fleischkäse|leberkaas|leberkäse/i.test(fn)) score -= 110;
  }
  if (/\bapfel\b/i.test(lower) && /\bapfel\b/i.test(fn)) score += 90;
  if (/\bapfel\b/i.test(lower) && /müsli|muesli|cornflakes|crunch/i.test(fn)) score -= 90;

  const brand = extractMealBrandHint(queryText);
  if (brand) {
    const brandTokens = collectInputTokens(brand);
    let brandHits = 0;
    for (const tok of brandTokens) {
      if (fn.includes(tok)) brandHits++;
    }
    if (brandHits > 0) score += Math.min(80, 22 * brandHits);
  }

  return score;
}

export function applyContextualMealRankingBonuses(
  score: number,
  food: Food,
  lower: string,
  tokens: Set<string>,
): number {
  let s = score;
  const fn = food.name.toLowerCase();
  const wantedPerc = extractPercentHintNumbersFromText(lower);
  const wantsDeli =
    lower.includes('wurst') ||
    lower.includes('debrez') ||
    lower.includes('knackwurst') ||
    lower.includes('bockwurst') ||
    lower.includes('aufschnitt') ||
    lower.includes('lyoner') ||
    lower.includes('schinken');
  const deliHints =
    /wurst|debreziner|debrecziner|knackwurst|bockwurst|schinken|salami|mortadella|lyoner|bierwurst|bratwurst|leberwurst|leberkäs|fleischkäse|mett|speck|prosciutto|pute|hähnchen|hühnchen/i;
  const wurstSaladVegHints = /gurke|zwiebel|paprika|tomate/i;
  const sandwichBread = /\bsemmel\b|brötchen|weckerl|sandwich|belegte?\s*semmel|stulle|brotzeit|weizenbrötchen/i.test(
    lower,
  );
  const wantsBratenAsSandwich =
    sandwichBread &&
    /\bbraten\b|schweinebraten|schweinsbraten|rostbraten|braten-?semmel/i.test(lower);
  const wantsSweetMustard =
    /sü(ß|ss)(er?)?\s*senf|senf.*sü(ß|ss)|bayerisch(er)?\s*senf|wei(ß|ss)wurstsenf|sü(ß|ss?)senf/i.test(
      lower,
    );
  const wantsHotMustard =
    /\bscharf(er)?\s*senf|senf.*scharf|mittelscharf|dijon|meerrettichsenf/i.test(lower);
  const wantsPastaDish =
    /\bnudel|nudeln|pasta|spaghetti|penne|fusilli|tagliatelle|maccaroni|makkaroni|lasagne\b/i.test(lower);
  const wantsPizzaDish = /\bpizza|pizzateig\b/i.test(lower);
  const wantsBreadDish = /\bsemmel|brötchen|sandwich|toast\b/i.test(lower);

  if (wantsPastaDish && !wantsPizzaDish) {
    if (/pizzateig|pizza\b|pizzarolle/i.test(fn)) s -= 200;
    if (/nudel|pasta|spaghetti|penne|fusilli|tagliatelle|teigwaren/i.test(fn)) s += 45;
  }
  if (wantsPizzaDish && !wantsPastaDish) {
    if (/^nudel|pasta gekocht|spaghetti gekocht/i.test(fn)) s -= 80;
    if (/pizzateig|pizza\b/i.test(fn)) s += 40;
  }
  if (wantsBreadDish && /pizzateig|pasta gekocht|nudeln gekocht/i.test(fn)) s -= 60;

  if (wantedPerc.length > 0) s += percentSpecScore(food.name, wantedPerc);

  for (const tok of tokens) {
    if (fn.includes(tok)) s += 10;
  }

  if (wantsBratenAsSandwich) {
    if (
      /\bbraten\b|schweinebraten|schweinsbraten|rostbraten/i.test(fn) &&
      !/bratwurst|würstchen|wiener|nuernberger|nürnberger/i.test(fn)
    ) {
      s += 95;
    }
    if (/bratwurst|nuernberger|nürnberger|wiener\s*würstchen/i.test(fn)) s -= 110;
  }

  if (wantsSweetMustard && /senf/.test(fn)) {
    if (/sü(ß|ss)|bayerisch/i.test(fn)) s += 70;
    if (/mittelscharf|dijon|sriracha|scharf/i.test(fn)) s -= 55;
  }
  if (wantsHotMustard && /senf/.test(fn)) {
    if (/mittelscharf|dijon/i.test(fn)) s += 55;
    if (/sü(ß|ss)|bayerisch/i.test(fn)) s -= 45;
  }

  if (wantsDeli && deliHints.test(fn)) s += 35;
  if ((wantsDeli || lower.includes('salat')) && food.category === 'vegetable' && wurstSaladVegHints.test(fn)) {
    s += 18;
  }

  const looksLeberkaese =
    /leberkas|leberkäse|leberkaas|fleischkäse/i.test(lower) ||
    [...tokens].some(tk => /leberkas|leberkäse|leberkaas|fleischkäse/i.test(tk));
  if (looksLeberkaese && /leberwurst/i.test(fn) && !/fleischkäse|leberkaas|leberkäse/i.test(fn)) {
    s -= 120;
  }

  return s;
}

/**
 * Ordnet Lebensmittel nach Relevanz zur Freitextbeschreibung.
 * Kein Fallback mehr auf die ersten N Pool-Einträge bei schlechtem Score.
 */
export function rankFoodsForMealDescription(input: string, maxCount = 260, pool: Food[] = []): Food[] {
  const normalized = normalizeGermanMealInputForRanking(input);
  const lower = normalized.toLowerCase().trim();
  const tokens = collectInputTokens(normalized);
  const wantsPastaDish =
    /\bnudel|nudeln|pasta|spaghetti|penne|fusilli|tagliatelle|maccaroni|makkaroni|lasagne\b/i.test(lower);
  const wantsPizzaDish = /\bpizza|pizzateig\b/i.test(lower);

  const scored = pool.map(food => {
    let score = scoreFoodRelevanceForMealText(food, normalized);
    score = applyContextualMealRankingBonuses(score, food, lower, tokens);
    const fn = food.name.toLowerCase();
    if (wantsPastaDish && !wantsPizzaDish) {
      if (/tomaten(sauce|soße|sose)|passata|sugo/i.test(fn)) score += 28;
      if (/sahne|rahm|schmand|creme fraiche|käse|kaese|mozzarella|parmesan|gratink/i.test(fn)) score += 18;
    }
    const words = fn.split(/[\s(),\-\/]+/).filter(w => w.length >= 3);
    for (const w of words) {
      if (lower.includes(w)) score += 8;
    }
    return { food, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const maxPick = Math.min(maxCount, 56);
  const top = scored[0]?.score ?? 0;
  let picked = scored
    .filter(s => s.score >= Math.max(MEAL_AI_MIN_SEMANTIC_SCORE, top * 0.5))
    .slice(0, maxPick)
    .map(s => s.food);

  if (picked.length < 6) {
    picked = scored.filter(s => s.score >= 14).slice(0, maxPick).map(s => s.food);
  }
  if (picked.length < 3 && top > 10) {
    picked = scored.filter(s => s.score > 0).slice(0, maxPick).map(s => s.food);
  }

  return picked;
}

/** Abstrafung falscher OFF-Treffer (z. B. Semmelknödel statt Brötchen). */
export function scoreFoodRelevanceCompoundPenalties(foodNameLower: string, queryLower: string): number {
  let p = 0;
  const fn = foodNameLower;
  const q = queryLower;
  if ((/\bsemmel\b|\bbrötchen\b|\bwecken\b|\bbrot\b/.test(q) || /\bleberk[aä]ssemmel\b/.test(q)) && /\bknödel\b|\bklöß|\bkloß/.test(fn) && !/\bknödel\b/.test(q)) {
    p -= 95;
  }
  if (/\bnudel|pasta|spaghetti|penne|auflauf/i.test(q) && /\bknödel\b|\bsemmel\b|\bbrötchen\b/.test(fn) && !/\bknödel|semmel|brötchen\b/.test(q)) {
    p -= 95;
  }
  if (/\bleberk|fleischk[aä]se|leberkaas/i.test(q) && /\bdebrezin|debrecziner\b/.test(fn) && !/\bdebrez/i.test(q)) {
    p -= 70;
  }
  if (/\btomat|sahne|soße|sose|sauce|käse|kaese/i.test(q) && /\bmüsli|cornflakes|schokolade\b/.test(fn)) {
    p -= 60;
  }
  return p;
}

/** Mehrere Suchanfragen → deduplizierte Kandidaten-Reihenfolge. */
export function rankFoodPoolFromMultipleQueries(queries: string[], pool: Food[], maxCount = 260): Food[] {
  const seen = new Set<string>();
  const merged: Food[] = [];
  for (const q of queries) {
    for (const f of rankFoodsForMealDescription(q, maxCount, pool)) {
      if (!seen.has(f.id)) {
        seen.add(f.id);
        merged.push(f);
      }
      if (merged.length >= maxCount) break;
    }
    if (merged.length >= maxCount) break;
  }
  if (merged.length === 0 && queries.length > 0) {
    return rankFoodsForMealDescription(queries.join(' '), maxCount, pool);
  }
  return merged.slice(0, maxCount);
}

/** Beste DB-Zeile zu einem Parse-Namen (semantisch, nicht nur Levenshtein). */
export function findBestSemanticFoodForPhrase(phrase: string, pool: Food[]): Food | null {
  const q = phrase.trim();
  if (!q || pool.length === 0) return null;
  const exact = matchFoodExactFromPool(q, pool);
  if (exact) return exact;
  let best: Food | null = null;
  let bestScore = MEAL_AI_MIN_SEMANTIC_SCORE - 1;
  for (const food of pool) {
    const s = scoreFoodRelevanceForMealText(food, q);
    if (s > bestScore && parenMatchAllowsDbLink(q, food.name)) {
      bestScore = s;
      best = food;
    }
  }
  return best;
}

/** Entfernt Zeilen mit zu geringer semantischer Passung zum Nutzer-/Parse-Text. */
export function filterIngredientsBySemanticRelevance(
  ingredients: Ingredient[],
  userText: string,
  observedItems: ParsedFoodItem[],
  pool: Food[],
): { kept: Ingredient[]; dropped: ParsedFoodItem[] } {
  const kept: Ingredient[] = [];
  const dropped: ParsedFoodItem[] = [];
  const ut = userText.trim();

  for (const ing of ingredients) {
    const food =
      (ing.id && !String(ing.id).startsWith('est_') ? pool.find(f => f.id === ing.id) : null) ??
      matchFoodExactFromPool(ing.name, pool);
    if (!food) {
      dropped.push({ name: ing.name, amount: ing.amount, unit: ing.unit });
      continue;
    }
    const obs = observedItems.find(
      o =>
        normalizeName(o.name) === normalizeName(ing.name) ||
        scoreFoodRelevanceForMealText(food, o.name) >= MEAL_AI_MIN_SEMANTIC_SCORE,
    );
    const scoreUser = ut ? scoreFoodRelevanceForMealText(food, ut) : 0;
    const scoreObs = obs ? scoreFoodRelevanceForMealText(food, obs.name) : 0;
    const scoreIng = scoreFoodRelevanceForMealText(food, ing.name);
    const best = Math.max(scoreIng, scoreObs, scoreUser * 0.85);
    if (best >= MEAL_AI_MIN_SEMANTIC_SCORE || scoreObs >= 14 || scoreIng >= 14) {
      kept.push(ing);
    } else {
      dropped.push({ name: ing.name, amount: ing.amount, unit: ing.unit });
    }
  }
  if (kept.length === 0 && ingredients.length > 0) {
    return { kept: ingredients, dropped: [] };
  }
  return { kept, dropped };
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array(m + 1)
    .fill(null)
    .map(() => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
  }
  return dp[m][n];
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\(.*\)/g, '')
    .trim();
}

/** Alle (...) Qualifier in Lesereihenfolge, lowercased — für Abgleich Nutzerbegriff ↔ DB-Zeile */
export function parenQualifiersLower(name: string): string[] {
  const out: string[] = [];
  for (const m of name.toLowerCase().matchAll(/\(\s*([^)]*?)\s*\)/g)) {
    const q = m[1].trim();
    if (q) out.push(q);
  }
  return out;
}

/**
 * Wenn der Nutzer Klammer-Zusätze nennt („Pizzateig (Blech)“), darf das nicht still mit
 * einem generischen DB-Eintrag ohne dieselbe Qualifikation gematcht werden — sonst entfällt
 * der Forschungs-/Vorschlags-Pfad und eigene Lebensmittel lassen sich nicht anlegen.
 */
export function parenMatchAllowsDbLink(userRequested: string, dbFoodName: string): boolean {
  const uq = parenQualifiersLower(userRequested);
  if (uq.length === 0) return true;
  const fq = parenQualifiersLower(dbFoodName);
  if (fq.length > 0) return uq.join('|') === fq.join('|');

  const wantedPerc = extractPercentHintNumbersFromText(userRequested);
  if (
    wantedPerc.length > 0 &&
    uq.every(q => /^\d+([.,]\d+)?\s*%?$/.test(q.replace(/\s/g, '')))
  ) {
    const inName = percentNumbersInFoodName(dbFoodName);
    if (wantedPerc.some(w => inName.includes(w))) return true;
  }
  return false;
}

export function findBestFoodMatch(foodName: string, pool: Food[] = []): Food | null {
  return findBestFoodMatchWithHint(foodName, pool);
}

/**
 * Wie findBestFoodMatch, aber Fett-%-Hinweise aus `foodName` (z. B. „Sahne 7 %“) disambiguieren nahe Treffer.
 */
export function findBestFoodMatchWithHint(foodName: string, pool: Food[] = []): Food | null {
  const normalized = normalizeName(foodName);
  const wantedPerc = extractPercentHintNumbersFromText(foodName);
  const candidates: { food: Food; distance: number }[] = [];
  const threshold = 6;

  for (const food of pool) {
    const foodNormalized = normalizeName(food.name);
    const distance = levenshteinDistance(normalized, foodNormalized);

    if (foodNormalized === normalized && parenMatchAllowsDbLink(foodName, food.name)) {
      return food;
    }

    if (distance <= threshold && parenMatchAllowsDbLink(foodName, food.name)) {
      candidates.push({ food, distance });
    }
  }

  if (candidates.length === 0) {
    let bestMatch: Food | null = null;
    let bestScore = Infinity;
    for (const food of pool) {
      const foodNormalized = normalizeName(food.name);
      const distance = levenshteinDistance(normalized, foodNormalized);
      if (
        (foodNormalized.includes(normalized) ||
          normalized.includes(foodNormalized.split(' ')[0])) &&
        parenMatchAllowsDbLink(foodName, food.name)
      ) {
        if (distance < bestScore) {
          bestScore = distance;
          bestMatch = food;
        }
      }
    }
    return bestMatch;
  }

  candidates.sort((a, b) => a.distance - b.distance);
  const bestD = candidates[0].distance;
  const tied = candidates.filter(c => c.distance <= bestD + 1 && parenMatchAllowsDbLink(foodName, c.food.name)).map(c => c.food);
  if (tied.length === 0) return null;
  if (tied.length === 1) return tied[0];

  if (wantedPerc.length > 0) {
    const scored = tied.map(food => ({
      food,
      s: percentSpecScore(food.name, wantedPerc),
    }));
    scored.sort((a, b) => b.s - a.s);
    if (scored[0].s !== scored[1]?.s) return scored[0].food;
  }

  return tied[0];
}

/** Nur exakter Treffer (nach Trim / normalizeName) — für KI-Auswahl aus erlaubter Teilmenge */
export function matchFoodExactFromPool(name: string, pool: Food[]): Food | null {
  const raw = name.trim().toLowerCase();
  if (!raw) return null;
  for (const food of pool) {
    if (food.name.trim().toLowerCase() === raw) return food;
  }
  const norm = normalizeName(name);
  for (const food of pool) {
    if (normalizeName(food.name) !== norm) continue;
    if (!parenMatchAllowsDbLink(name, food.name)) continue;
    return food;
  }
  return null;
}

/** Zerlegen-Modus: Kandidatenpool ohne gespeicherte Kombi-Lebensmittel (User-/DB-Composites). */
export function filterFoodPoolExcludingComposites(pool: Food[]): Food[] {
  return pool.filter(f => !(f.compositeIngredients && f.compositeIngredients.length > 0));
}
