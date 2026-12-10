/**
 * Plausibilität für Nährwerte und Mengen — eine Stelle, die Server und App teilen.
 *
 * Grundsatz: Nichts wird stillschweigend verbogen. Was offensichtlich falsch ist
 * (fehlende Kalorien, negative Werte, 12 000 kcal in einer Zeile), wird abgelehnt;
 * was nur ungewöhnlich ist, wird als Hinweis zurückgegeben und darf gespeichert
 * werden. So bleibt Tims eigener Eintrag möglich, ohne dass Datenmüll entsteht.
 */

export type QualitySeverity = 'info' | 'warning' | 'error';

export type QualityIssue = {
  code: string;
  severity: QualitySeverity;
  message: string;
};

export type NutrientsPer100g = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

/** Grenzen, die überall gelten (Server prüft dieselben). */
export const LIMITS = {
  /** 900 kcal/100 g ist reines Fett — mehr gibt es nicht. */
  kcalPer100gMax: 900,
  /** 100 g Makronährstoffe je 100 g Produkt, plus Toleranz für Rundung. */
  macroMassPer100gMax: 105,
  /** Eine Portion/Einzelposition über 3 kg ist ein Tippfehler. */
  gramsPerComponentMax: 3000,
  /** Eine Mahlzeit über 5000 kcal ist ein Tippfehler, nicht ein Mittagessen. */
  kcalPerEntryMax: 5000,
  /** Makros je Einzelposition. */
  macroPerEntryMax: 400,
  mealNameMax: 160,
} as const;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** kcal, die aus den Makros folgen (4/4/9). */
export function impliedKcal(n: NutrientsPer100g): number {
  return n.protein * 4 + n.carbs * 4 + n.fat * 9;
}

/**
 * Prüft Nährwerte je 100 g. Fehler heißen: so nicht verwendbar.
 * Genau diese Fälle treten bei Open Food Facts auf (Produkt angelegt, Etikett
 * aber nie gepflegt) und führten bisher zu Einträgen mit 0 kcal.
 */
export function per100gIssues(n: Partial<NutrientsPer100g> | null | undefined): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const values = [n?.calories, n?.protein, n?.carbs, n?.fat];
  if (values.some((v) => !isFiniteNumber(v))) {
    return [
      {
        code: 'nutrients-missing',
        severity: 'error',
        message: 'Für dieses Lebensmittel fehlen Nährwerte.',
      },
    ];
  }
  const { calories, protein, carbs, fat } = n as NutrientsPer100g;
  if (values.some((v) => (v as number) < 0)) {
    issues.push({
      code: 'nutrients-negative',
      severity: 'error',
      message: 'Nährwerte enthalten negative Werte.',
    });
    return issues;
  }

  const macroMass = protein + carbs + fat;
  if (calories <= 0 && macroMass <= 0) {
    issues.push({
      code: 'nutrients-empty',
      severity: 'error',
      message: 'Nährwerte sind leer (0 kcal, 0 g Makros).',
    });
    return issues;
  }
  if (calories <= 0) {
    issues.push({
      code: 'kcal-missing',
      severity: 'error',
      message: 'Kalorien fehlen, obwohl Makros hinterlegt sind.',
    });
  }
  if (calories > LIMITS.kcalPer100gMax) {
    issues.push({
      code: 'kcal-too-high',
      severity: 'error',
      message: `${Math.round(calories)} kcal je 100 g gibt es nicht — höchstens 900.`,
    });
  }
  if (macroMass > LIMITS.macroMassPer100gMax) {
    issues.push({
      code: 'macro-mass-too-high',
      severity: 'error',
      message: `${round1(macroMass)} g Makros je 100 g — das passt nicht.`,
    });
  }
  if (calories > 0 && macroMass > 0) {
    const implied = impliedKcal({ calories, protein, carbs, fat });
    const ratio = implied / calories;
    if (ratio < 0.55 || ratio > 1.6) {
      issues.push({
        code: 'macro-kcal-mismatch',
        severity: 'warning',
        message: `Makros ergeben ${Math.round(implied)} kcal, angegeben sind ${Math.round(calories)} kcal.`,
      });
    }
  }
  return issues;
}

/** true, wenn die Nährwerte ohne Vorbehalt verwendet werden dürfen. */
export function hasUsableNutrients(n: Partial<NutrientsPer100g> | null | undefined): boolean {
  return per100gIssues(n).every((i) => i.severity !== 'error');
}

/** Menge einer Einzelposition auf sinnvolle Grenzen bringen. */
export function clampGrams(grams: unknown, fallback = 100): number {
  const n = Number(grams);
  if (!Number.isFinite(n)) return Math.round(fallback);
  return Math.min(LIMITS.gramsPerComponentMax, Math.max(1, Math.round(n)));
}

export type LogEntryInput = {
  meal: unknown;
  calories: unknown;
  protein: unknown;
  carbs: unknown;
  fat: unknown;
  quantity?: unknown;
};

export type LogEntryResult =
  | {
      ok: true;
      value: {
        meal: string;
        calories: number;
        protein: number;
        carbs: number;
        fat: number;
        quantity: number | null;
      };
      issues: QualityIssue[];
    }
  | { ok: false; issues: QualityIssue[] };

/**
 * Prüft einen Eintrag, bevor er in die Datenbank geht.
 *
 * Fehler: kein Name, negative Werte, 0 kcal, absurd hohe Werte.
 * Hinweise: Makros passen schlecht zu den Kalorien, Menge ungewöhnlich.
 */
export function validateLogEntry(input: LogEntryInput): LogEntryResult {
  const issues: QualityIssue[] = [];
  const meal = String(input.meal ?? '').replace(/\s+/g, ' ').trim();
  if (!meal) {
    issues.push({ code: 'meal-missing', severity: 'error', message: 'Name des Lebensmittels fehlt.' });
  } else if (meal.length > LIMITS.mealNameMax) {
    issues.push({
      code: 'meal-too-long',
      severity: 'error',
      message: `Name ist länger als ${LIMITS.mealNameMax} Zeichen.`,
    });
  }

  const nums = [input.calories, input.protein, input.carbs, input.fat].map((v) => Number(v ?? 0));
  if (nums.some((v) => !Number.isFinite(v))) {
    issues.push({ code: 'numbers-invalid', severity: 'error', message: 'Nährwerte sind keine Zahlen.' });
  }
  if (nums.some((v) => v < 0)) {
    issues.push({ code: 'numbers-negative', severity: 'error', message: 'Nährwerte dürfen nicht negativ sein.' });
  }
  const [calories, protein, carbs, fat] = nums;
  if (Number.isFinite(calories) && calories <= 0) {
    issues.push({ code: 'kcal-missing', severity: 'error', message: 'Kalorien fehlen.' });
  }
  if (calories > LIMITS.kcalPerEntryMax) {
    issues.push({
      code: 'kcal-too-high',
      severity: 'error',
      message: `${Math.round(calories)} kcal für einen Eintrag sind zu viel (max. ${LIMITS.kcalPerEntryMax}).`,
    });
  }
  if ([protein, carbs, fat].some((v) => v > LIMITS.macroPerEntryMax)) {
    issues.push({
      code: 'macro-too-high',
      severity: 'error',
      message: `Ein Makronährstoff liegt über ${LIMITS.macroPerEntryMax} g für einen Eintrag.`,
    });
  }
  if (calories > 0 && calories <= LIMITS.kcalPerEntryMax && protein + carbs + fat > 0) {
    const implied = protein * 4 + carbs * 4 + fat * 9;
    const ratio = implied / calories;
    if (ratio < 0.55 || ratio > 1.6) {
      issues.push({
        code: 'macro-kcal-mismatch',
        severity: 'warning',
        message: `Makros ergeben ${Math.round(implied)} kcal, eingetragen sind ${Math.round(calories)} kcal.`,
      });
    }
  }

  const quantity = input.quantity == null || input.quantity === '' ? null : Number(input.quantity);
  if (quantity != null && (!Number.isFinite(quantity) || quantity <= 0)) {
    issues.push({ code: 'quantity-invalid', severity: 'error', message: 'Menge ist keine positive Zahl.' });
  } else if (quantity != null && quantity > LIMITS.gramsPerComponentMax) {
    issues.push({
      code: 'quantity-too-high',
      severity: 'warning',
      message: `${Math.round(quantity)} als Menge ist ungewöhnlich hoch.`,
    });
  }

  if (issues.some((i) => i.severity === 'error')) return { ok: false, issues };

  return {
    ok: true,
    issues,
    value: {
      meal,
      calories: Math.round(calories),
      protein: round1(protein),
      carbs: round1(carbs),
      fat: round1(fat),
      quantity,
    },
  };
}
