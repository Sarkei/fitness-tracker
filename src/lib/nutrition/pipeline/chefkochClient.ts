/**
 * Chefkoch — Rezepte mit echten Nährwerten.
 *
 * Warum: Bei zusammengesetzten Gerichten („Flammkuchen", „Lasagne",
 * „Currywurst mit Pommes") ist die Zerlegung in Zutaten der schwächste Punkt —
 * die KI schätzt dann Gramm und Zutaten, und am Ende steht eine erfundene
 * Kalorienzahl. Chefkoch hat für diese Gerichte geprüfte Rezepte samt
 * Nährwerten je Portion.
 *
 * Quelle ist die öffentliche v2-Schnittstelle (api.chefkoch.de), unangemeldet
 * nutzbar. Beachtet werden darf sie für den privaten Gebrauch dieser App;
 * Rezepttexte und Bilder werden NICHT gespeichert oder angezeigt, nur die
 * Nährwert-Zusammenfassung je Portion.
 */

export type ChefkochRezept = {
  id: string;
  titel: string;
  /** Nährwerte je Portion. */
  kcalPortion: number;
  proteinPortion: number;
  carbsPortion: number;
  fettPortion: number;
  /** Anzahl Portionen, für die die Werte gelten. */
  portionen: number;
  /** Nährwerte je 100 g, falls Chefkoch sie berechnet hat. */
  kcal100: number | null;
  schwierigkeit: number | null;
  arbeitszeitMin: number | null;
  url: string;
  /** Zutaten als „Menge Einheit Name", damit die KI sie auf OFF abgleichen kann. */
  zutaten: string[];
  /** Wie vollständig die Nährwerte sind (Chefkoch: 'partial' | 'complete'). */
  nahrwertStatus: string | null;
};

const KOPF = {
  Accept: 'application/json',
  /* Ohne üblichen Browser-Kopf antwortet Chefkoch mit 403. */
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
};

const cache = new Map<string, ChefkochRezept[]>();
const CACHE_MAX = 200;
let gesperrtBis = 0;
const SPERRE_MS = 10 * 60_000;

type ApiZutat = { name?: string; amount?: number | string; unit?: string; ingredient?: string };
type ApiRezept = {
  id?: string | number;
  title?: string;
  difficulty?: number;
  preparationTime?: number;
  servings?: number;
  siteUrl?: string;
  nutrition?: {
    kCalories?: number;
    proteinContent?: number;
    carbohydrateContent?: number;
    fatContent?: number;
    status?: string;
    servingCount?: number;
    per100g?: { kCalories?: number };
  };
  ingredientGroups?: Array<{ header?: string; ingredients?: ApiZutat[] }>;
};

function zahl(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function ausRezept(r: ApiRezept): ChefkochRezept | null {
  const n = r.nutrition ?? {};
  const kcal = zahl(n.kCalories);
  /* Ohne echten kcal-Wert ist das Rezept für uns wertlos — nicht schätzen. */
  if (kcal == null || kcal <= 0) return null;

  const id = String(r.id ?? '');
  if (!id) return null;

  const zutaten: string[] = [];
  for (const g of r.ingredientGroups ?? []) {
    for (const z of g.ingredients ?? []) {
      const name = String(z.name ?? z.ingredient ?? '').trim();
      if (!name) continue;
      const menge = z.amount == null ? '' : String(z.amount);
      const einheit = String(z.unit ?? '').trim();
      zutaten.push([menge, einheit, name].filter(Boolean).join(' ').trim());
    }
  }

  return {
    id,
    titel: String(r.title ?? 'Rezept').trim(),
    kcalPortion: Math.round(kcal),
    proteinPortion: Math.round((zahl(n.proteinContent) ?? 0) * 10) / 10,
    carbsPortion: Math.round((zahl(n.carbohydrateContent) ?? 0) * 10) / 10,
    fettPortion: Math.round((zahl(n.fatContent) ?? 0) * 10) / 10,
    portionen: Math.max(1, Math.round(zahl(n.servingCount) ?? zahl(r.servings) ?? 1)),
    kcal100: zahl(n.per100g?.kCalories),
    schwierigkeit: zahl(r.difficulty),
    arbeitszeitMin: zahl(r.preparationTime),
    url: String(r.siteUrl ?? `https://www.chefkoch.de/rezepte/${id}`),
    zutaten: zutaten.slice(0, 25),
    nahrwertStatus: n.status ? String(n.status) : null,
  };
}

/**
 * Zutaten eines Rezepts nachladen.
 *
 * Die Suchantwort enthält sie nicht, die Detailantwort schon. Nur nötig, wenn
 * die Pipeline die Zutaten einzeln gegen OFF abgleichen will.
 */
async function ladeZutaten(id: string): Promise<string[]> {
  try {
    const r = await fetch(`https://api.chefkoch.de/v2/recipes/${encodeURIComponent(id)}`, {
      headers: KOPF,
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return [];
    const j = (await r.json()) as { ingredientGroups?: Array<{ ingredients?: ApiZutat[] }> };
    const liste: string[] = [];
    for (const g of j.ingredientGroups ?? []) {
      for (const z of g.ingredients ?? []) {
        const name = String(z.name ?? z.ingredient ?? '').trim();
        if (!name) continue;
        const menge = z.amount == null ? '' : String(z.amount);
        const einheit = String(z.unit ?? '').trim();
        liste.push([menge, einheit, name].filter(Boolean).join(' ').trim());
      }
    }
    return liste.slice(0, 25);
  } catch {
    return [];
  }
}

/**
 * Sucht Rezepte zu einem Gericht und liefert nur solche mit echten Nährwerten.
 *
 * @param gericht     z. B. „Flammkuchen", „Lasagne", „Currywurst"
 * @param grenze      maximale Trefferzahl
 * @param mitZutaten  Zutatenliste nachladen (kostet eine weitere Anfrage)
 */
export async function sucheChefkoch(
  gericht: string,
  grenze = 3,
  mitZutaten = false,
): Promise<ChefkochRezept[]> {
  const q = gericht.trim();
  if (q.length < 3) return [];

  const key = `${q.toLowerCase()}::${grenze}`;
  const gespeichert = cache.get(key);
  if (gespeichert) return gespeichert;

  if (Date.now() < gesperrtBis) return [];

  try {
    const params = new URLSearchParams({ query: q, limit: String(Math.min(10, Math.max(1, grenze))) });
    const r = await fetch(`https://api.chefkoch.de/v2/search/recipe?${params.toString()}`, {
      headers: KOPF,
      signal: AbortSignal.timeout(12_000),
    });
    if (r.status === 429) {
      gesperrtBis = Date.now() + SPERRE_MS;
      console.warn('[chefkoch] Anfrage-Limit erreicht — 10 Minuten pausiert.');
      return [];
    }
    if (!r.ok) {
      console.warn('[chefkoch] Suche fehlgeschlagen', r.status, q);
      return [];
    }

    const daten = (await r.json()) as { results?: Array<{ recipe?: ApiRezept }> };
    const rezepte = (daten.results ?? [])
      .map((e) => ausRezept(e.recipe ?? {}))
      .filter((x): x is ChefkochRezept => x != null);

    /*
     * Treffer mit vollständigen Nährwerten zuerst, dann die mit den meisten
     * Zutaten (aussagekräftiger). Chefkoch markiert „partial", wenn einzelne
     * Zutaten fehlen — solche Werte sind ungenauer und gehören nach hinten.
     */
    rezepte.sort((a, b) => {
      const vollA = a.nahrwertStatus === 'complete' ? 1 : 0;
      const vollB = b.nahrwertStatus === 'complete' ? 1 : 0;
      if (vollA !== vollB) return vollB - vollA;
      return b.zutaten.length - a.zutaten.length;
    });

    if (cache.size > CACHE_MAX) cache.clear();
    if (mitZutaten && rezepte.length > 0) {
      /* Nur den besten Treffer anreichern — eine Anfrage genügt. */
      rezepte[0] = { ...rezepte[0], zutaten: await ladeZutaten(rezepte[0].id) };
    }
    cache.set(key, rezepte);
    return rezepte;
  } catch (e) {
    console.warn('[chefkoch] Suche abgebrochen', e instanceof Error ? e.message : e);
    return [];
  }
}
