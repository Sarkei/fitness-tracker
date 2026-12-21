import { DECOMPOSE_STOP, STOPWORDS } from './mealAiTypes';

/**
 * Text: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

/** Vor Ranking/KI: Freitext technisch normalisieren (Zeilenumbrüche, Mehrfachspaces). */
export function normalizeGermanMealInputForRanking(raw: string): string {
  return raw.trim().replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ');
}

/** Kurze, deterministische Mengen-Hinweise an das Modell (müssen nicht alle Muster fangen). */
export function buildMealQuantityHintsForPrompt(userText: string): string {
  const t = userText.replace(/\r?\n/g, ' ').trim();
  if (!t) return '';
  const lines: string[] = [];
  const seen = new Set<string>();
  const re =
    /\b(\d+(?:[.,]\d+)?)\s*(scheiben?|stück(?:e)?|stk\.?|x)\s+([^,;]+?)(?=\s+(?:und|plus|dazu|daneben|,)|\s*$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t)) !== null) {
    const n = parseFloat(m[1].replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) continue;
    const w = m[2].toLowerCase();
    const rest = m[3].trim().replace(/\s+/g, ' ').slice(0, 90);
    if (!rest) continue;
    const key = `${n}|${w}|${rest.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (/^scheib/.test(w)) {
      const lo = Math.round(n * 25);
      const hi = Math.round(n * 45);
      lines.push(
        `- „${rest}“: ${n} Scheibe(n) → eine ingredients-Zeile, **unit \"g\"**, **amount** typ. ${lo}–${hi} (Mitte ok, nicht stk).`,
      );
    } else {
      lines.push(
        `- „${rest}“: ${n} ${m[2].trim()} → bei ganzer Brühwurst **stk** (ganzzahlig), sonst **g**; keine Grammzahl bei stk.`,
      );
    }
  }
  if (lines.length === 0) return '';
  return `STRUKTURIERTE_HINWEISE (Leitpfähle — Nutzertext hat Vorrang):\n${lines.join('\n')}`;
}

/** Typische Suffixe abspalten (z. B. „wurstsalat“ → „wurst“) für besseres Matching */
export function expandCompoundTokens(tokens: Set<string>): Set<string> {
  const out = new Set(tokens);
  for (const t of tokens) {
    const suf = ['salat', 'suppe', 'toast', 'salami'];
    for (const s of suf) {
      if (t.endsWith(s) && t.length > s.length + 2) {
        const base = t.slice(0, -s.length);
        if (base.length >= 3) out.add(base);
      }
    }
  }
  return out;
}

export function collectInputTokens(input: string): Set<string> {
  const matches = input.toLowerCase().match(/[a-zäöüß]+/g);
  const raw = (matches ?? []).filter((t: string) => t.length >= 3 && !STOPWORDS.has(t));
  return expandCompoundTokens(new Set(raw));
}

/** Prozentangaben im Lebensmittelnamen (für Ranking / Disambiguierung). */
export function extractPercentHintNumbersFromText(text: string): number[] {
  const lower = text.toLowerCase();
  const out: number[] = [];
  for (const m of lower.matchAll(/(\d{1,2})\s*%/g)) {
    const n = parseInt(m[1], 10);
    if (!Number.isNaN(n)) out.push(n);
  }
  const m2 = lower.match(/\b(\d{1,2})\s*%?\s*fett\b/);
  if (m2) {
    const n = parseInt(m2[1], 10);
    if (!Number.isNaN(n)) out.push(n);
  }
  return [...new Set(out)].filter(n => n >= 0 && n <= 100);
}

export function percentNumbersInFoodName(name: string): number[] {
  const nums: number[] = [];
  for (const m of name.toLowerCase().matchAll(/(\d{1,2})\s*%/g)) {
    const n = parseInt(m[1], 10);
    if (!Number.isNaN(n)) nums.push(n);
  }
  return [...new Set(nums)];
}

/** Ein Gericht mit Zutaten („Nudeln mit Soße und Käse“) — kein Zerlegen in mehrere Mahlzeiten. */
export function mealTextDescribesSingleComposedDish(userText: string): boolean {
  const lower = userText.trim().toLowerCase();
  if (lower.length < 6) return false;
  if (
    /^(nudel|nudeln|pasta|spaghetti|penne|fusilli|tagliatelle|lasagne|pizza|burger|auflauf|curry|reis|risotto|eintopf|suppe|salat|bowl)\b/i.test(
      lower,
    ) &&
    /\bmit\b/.test(lower)
  ) {
    return true;
  }
  if (/\b(überbacken|uberbacken|gratin|carbonara|bolognese|arrabiata)\b/i.test(lower)) return true;
  return false;
}

/** True wenn Freitext klar mehrere getrennte Speisen meint (Zerlegen-Modus). */
export function mealTextSuggestsDecompose(userText: string): boolean {
  const t = userText.trim();
  if (t.length < 4) return false;
  if (mealTextDescribesSingleComposedDish(t)) return false;
  const lower = t.toLowerCase();
  if (/\bdazu\b|\baußerdem\b|\bplus\b|\bauch noch\b/i.test(lower)) return true;
  if (/\b2x\b|\b3x\b|\bje\s+\d+/i.test(lower)) return true;
  if (/[,;]/.test(lower)) {
    const segs = extractMealTextSegments(t);
    if (segs.length >= 2) return true;
  }
  const segs = extractMealTextSegments(t);
  if (segs.length < 2) return false;
  const independent = segs.filter(s => {
    const x = s.trim().toLowerCase();
    if (x.length < 3) return false;
    if (/^mit\s+/.test(x)) return false;
    if (/^(käse|kaese|soße|sose|sauce|sahne|tomaten|überbacken)/.test(x)) return false;
    return true;
  });
  return independent.length >= 2;
}

/** Marke/Restaurant nur wenn der Nutzer sie explizit nennt (z. B. „… von Rewe“). */
export function extractMealBrandHint(userText: string): string | null {
  const t = userText.trim();
  if (!t) return null;
  const von = t.match(/\b(?:von|bei|from)\s+([A-Za-zÄÖÜäöüß][\wÄÖÜäöüß0-9&'. -]{1,48})/i);
  if (!von) return null;
  const brand = von[1].trim().replace(/\s*[,;].*$/, '').trim();
  return brand.length >= 2 ? brand : null;
}

/**
 * „Hähnchenflügel mit Kroketten“ → zwei Komponenten; „Nudeln mit Soße“ bleibt ein Gericht.
 */
export function trySplitMitSideComponents(userText: string): string[] | null {
  const t = normalizeGermanMealInputForRanking(userText);
  if (t.length < 4 || mealTextDescribesSingleComposedDish(t)) return null;
  const parts = t
    .split(/\s+mit\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  if (parts.length !== 2) return null;
  const side = parts[1].toLowerCase();
  if (
    /^(soße|sose|sauce|käse|kaese|sahne|tomatensoße|tomaten|überbacken|uberbacken|pesto|honig|senf|butter|öl|ol|zwiebeln|knoblauch|kräuter|kraeuter)\b/.test(
      side,
    )
  ) {
    return null;
  }
  return parts;
}

/** Getrennte Speisen-Teile — „und“ in Rezepten (mit X und Y) nicht splitten. */
export function extractMealTextSegments(userText: string): string[] {
  const t = normalizeGermanMealInputForRanking(userText);
  if (t.length < 2) return [];
  if (mealTextDescribesSingleComposedDish(t)) return [t];
  const mitParts = trySplitMitSideComponents(t);
  if (mitParts && mitParts.length >= 2) return mitParts.slice(0, 8);
  const parts = t
    .split(/\s*[,;+]\s*|\s+(?:und|plus|sowie|dazu)\s+/i)
    .map(s => s.trim().replace(/^[\d.,]+\s*(scheiben?|stück|stk\.?|x)\s+/i, '').trim())
    .filter(s => s.length >= 2);
  if (parts.length >= 2) return parts.slice(0, 8);
  return [t];
}

export function labelLooksLikeComboWithMit(label: string): boolean {
  return trySplitMitSideComponents(label) != null;
}

/**
 * Mehrere OFF-Suchbegriffe für Gerichtszerlegung (Nudeln ≠ Pizzateig in einer Suche).
 */
export function extractDecomposeSearchQueries(userText: string): string[] {
  const t = normalizeGermanMealInputForRanking(userText);
  const lower = t.toLowerCase();
  const out: string[] = [];
  if (t.length >= 2) out.push(t);

  if (/\bnudel|nudeln|pasta|spaghetti|penne|fusilli|tagliatelle|makkaroni|lasagne\b/i.test(lower)) {
    out.push(
      'gekochte nudeln',
      'pasta gekocht',
      'tomatensoße',
      'tomatensauce',
      'sahne',
      'schlagsahne',
      'käse gerieben',
      'mozzarella',
    );
  } else if (/\bpizza\b/i.test(lower)) {
    out.push('pizzateig', 'tomatensauce pizza', 'mozzarella', 'salami');
  }

  for (const w of lower.split(/\s+/)) {
    const clean = w.replace(/[,;.]+$/g, '');
    if (clean.length >= 4 && !DECOMPOSE_STOP.has(clean)) out.push(clean);
  }

  const seen = new Set<string>();
  const uniq: string[] = [];
  for (const q of out) {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || seen.has(k)) continue;
    seen.add(k);
    uniq.push(q.trim());
  }
  return uniq.slice(0, 10);
}
