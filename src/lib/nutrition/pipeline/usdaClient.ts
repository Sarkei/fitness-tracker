/**
 * USDA FoodData Central — zweite echte Nährwert-Quelle neben Open Food Facts.
 *
 * Warum überhaupt eine zweite Quelle:
 * Open Food Facts ist ein Crowd-Projekt. Für Markenartikel aus dem Supermarkt
 * ist es stark, für Ketten-Produkte (McDonald's, Burger King …) oft lückenhaft
 * oder ganz leer — dort steht dann nur der Produktname ohne Nährwerte, und die
 * Pipeline fällt auf geschätzte Grammzahlen zurück.
 *
 * USDA FoodData Central führt diese Produkte amtlich:
 *   - `SR Legacy`: vom US-Landwirtschaftsministerium geprüfte Nährwerte,
 *     inklusive „McDONALD'S, BIG MAC", „McDONALD'S, french fries" usw.
 *   - `Branded`: Herstellerangaben (Barcode-Produkte, US-Markt)
 *   - `Foundation`: Grundnahrungsmittel mit geprüften Werten
 *
 * Was hier NICHT passiert: schätzen. Es werden nur Treffer zurückgegeben, die
 * echte kcal-Werte tragen. Fehlt der Wert, ist der Treffer unbrauchbar.
 */

export type UsdaTreffer = {
  /** FDC-ID — stabil und eindeutig. */
  fdcId: number;
  name: string;
  brand: string | null;
  /** Nährwerte je 100 g. */
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  fiber100: number | null;
  /** Portionsangabe von USDA, falls vorhanden (z. B. „1 burger" mit Gramm). */
  portionName: string | null;
  portionGrams: number | null;
  dataType: string;
};

const BASIS = 'https://api.nal.usda.gov/fdc/v1';

/**
 * Schlüssel: eigener aus `.env` (`USDA_API_KEY`), sonst `DEMO_KEY`.
 *
 * `DEMO_KEY` ist offen und ohne Anmeldung nutzbar, aber stark begrenzt
 * (30 Anfragen/Stunde je IP). Für den Alltag reicht das, weil jede Mahlzeit nur
 * wenige Suchanfragen auslöst und Ergebnisse zwischengespeichert werden.
 * Ein eigener Schlüssel ist kostenlos: https://fdc.nal.usda.gov/api-key-signup
 */
function schluessel(): string {
  return (process.env.USDA_API_KEY || '').trim() || 'DEMO_KEY';
}

/** Zwischenspeicher — Nährwerte ändern sich nicht. */
const cache = new Map<string, UsdaTreffer[]>();
const CACHE_MAX = 300;

/**
 * Nach einem 429 wird eine Weile gar nicht gefragt.
 *
 * `DEMO_KEY` erlaubt nur 30 Anfragen je Stunde; ein eigener Schlüssel 1000.
 * Ohne diese Sperre würde jede Mahlzeit erneut ins Limit laufen und die
 * Pipeline bei jedem Baustein zusätzlich warten.
 */
let gesperrtBis = 0;
const SPERRE_MS = 10 * 60_000;

/** Nährwert aus dem USDA-Format ziehen (Werte stehen je 100 g). */
function nährwert(
  nahrung: Array<{ nutrientName?: string; nutrientNumber?: string; unitName?: string; value?: number }>,
  namen: RegExp,
  einheit?: RegExp,
): number | null {
  for (const n of nahrung) {
    const bezeichnung = String(n.nutrientName ?? '');
    if (!namen.test(bezeichnung)) continue;
    if (einheit && !einheit.test(String(n.unitName ?? ''))) continue;
    const wert = Number(n.value);
    if (Number.isFinite(wert) && wert >= 0) return wert;
  }
  return null;
}

function runde(v: number | null): number {
  return v == null ? 0 : Math.round(v * 10) / 10;
}

/**
 * Passt der USDA-Treffer zum gesuchten Produkt?
 *
 * USDA sucht unscharf und liefert bei „Cola Zero" als erstbesten Treffer
 * „Beverages, carbonated, cola, fast-food cola" mit 37 kcal/100 g — also die
 * zuckerhaltige Variante. Ohne diese Prüfung wäre eine Zero-Limonade mit
 * echten Kalorien gebucht worden, was schlimmer ist als eine Schätzung.
 *
 * Regel: Jedes bedeutungstragende Wort der Suche muss im Treffer vorkommen.
 * Zusätze, die den Charakter ändern (zero, diet, light, fettarm …), müssen
 * ebenfalls im Treffer stehen — sonst ist es ein anderes Produkt.
 */
function passtZumSuchbegriff(suche: string, treffer: UsdaTreffer): boolean {
  const normal = (s: string) =>
    s
      .toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const ziel = normal(suche);
  const kandidat = normal(`${treffer.name} ${treffer.brand ?? ''}`);

  /* Wörter, die nichts unterscheiden — Füllwörter und USDA-Floskeln. */
  const FUeLLWOERTER = new Set([
    'der', 'die', 'das', 'und', 'mit', 'von', 'ohne', 'fuer', 'im', 'in',
    'mcdonalds', 'mcdonald', 'burger', 'king', 'the', 'inc', 'company',
    'beverages', 'carbonated', 'fast', 'food', 'regular',
  ]);

  const woerter = ziel.split(' ').filter((w) => w.length > 1 && !FUeLLWOERTER.has(w));
  if (!woerter.length) return false;

  /*
   * Wörter, die den Charakter eines Produkts bestimmen. Fehlt eines davon im
   * Treffer, ist es ein anderes Produkt (Zero vs. normal).
   */
  const CHARAKTER = ['zero', 'diet', 'light', 'lite', 'fettarm', 'fettfrei', 'zuckerfrei', 'sugarfree'];
  const zielCharakter = CHARAKTER.filter((c) => ziel.includes(c));
  const trefferCharakter = CHARAKTER.filter((c) => kandidat.includes(c));
  if (zielCharakter.length && !zielCharakter.every((c) => trefferCharakter.includes(c))) {
    return false;
  }
  /* Umgekehrt: Ein Zero-Produkt darf nicht als vollwertiger Treffer durchgehen. */
  if (!zielCharakter.length && trefferCharakter.length) return false;

  return woerter.every((w) => kandidat.includes(w));
}

/**
 * Sucht ein Produkt bei USDA FoodData Central.
 *
 * @param begriff  Produktname, gern mit Kette („McDonald's Big Rösti")
 * @param grenze   maximale Trefferzahl
 */
export async function sucheUsda(begriff: string, grenze = 5): Promise<UsdaTreffer[]> {
  const q = begriff.trim();
  if (q.length < 2) return [];

  const schluesselWert = `${q.toLowerCase()}::${grenze}`;
  const gespeichert = cache.get(schluesselWert);
  if (gespeichert) return gespeichert;

  /*
   * Nach einem 429 nicht weiter fragen. Statt zu warten geht es sofort ohne
   * USDA weiter — die Pipeline nutzt dann OFF oder die generische Tabelle.
   */
  if (Date.now() < gesperrtBis) return [];

  const params = new URLSearchParams({
    query: q,
    pageSize: String(Math.min(25, Math.max(1, grenze))),
    /*
     * Nur Datenarten mit echten Nährwerten. „Branded" ist der Hersteller-Katalog
     * (US-Markt), „SR Legacy" und „Foundation" sind geprüfte Laborwerte.
     * Survey-Daten (FNDDS) bringen für einzelne Produkte nichts.
     */
    dataType: 'SR Legacy,Foundation,Branded',
    api_key: schluessel(),
  });

  try {
    const r = await fetch(`${BASIS}/foods/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    });
    if (r.status === 429) {
      gesperrtBis = Date.now() + SPERRE_MS;
      console.warn(
        '[usda] Anfrage-Limit erreicht — 10 Minuten pausiert.',
        usdaMitEigenemSchluessel()
          ? ''
          : 'Ohne eigenen USDA_API_KEY gelten nur 30 Anfragen/Stunde (kostenloser Schlüssel: fdc.nal.usda.gov).',
      );
      return [];
    }
    if (!r.ok) {
      console.warn('[usda] Suche fehlgeschlagen', r.status, q);
      return [];
    }
    const daten = (await r.json()) as {
      foods?: Array<{
        fdcId?: number;
        description?: string;
        brandOwner?: string;
        brandName?: string;
        dataType?: string;
        foodNutrients?: Array<{
          nutrientName?: string;
          nutrientNumber?: string;
          unitName?: string;
          value?: number;
        }>;
        servingSize?: number;
        servingSizeUnit?: string;
        householdServingFullText?: string;
      }>;
    };

    const treffer: UsdaTreffer[] = [];
    for (const f of daten.foods ?? []) {
      const id = Number(f.fdcId);
      if (!Number.isFinite(id) || id <= 0) continue;

      const nahrung = f.foodNutrients ?? [];
      /* Energie steht als „Energy" mit unitName KCAL (früher nutrientNumber 208). */
      const kcal = nährwert(nahrung, /^energy$/i, /kcal/i) ?? nährwert(nahrung, /energy/i, /kcal/i);
      /* Ohne echten kcal-Wert ist der Treffer wertlos — nicht schätzen. */
      if (kcal == null || kcal <= 0) continue;

      const protein = nährwert(nahrung, /^protein$/i) ?? 0;
      const carbs = nährwert(nahrung, /^carbohydrate/i) ?? 0;
      const fat = nährwert(nahrung, /^total lipid|^fat$/i) ?? 0;
      const fiber = nährwert(nahrung, /^fiber/i);

      const portionGrams = Number(f.servingSize);
      treffer.push({
        fdcId: id,
        name: String(f.description ?? '').trim(),
        brand: String(f.brandOwner ?? f.brandName ?? '').trim() || null,
        kcal100: Math.round(kcal * 10) / 10,
        protein100: runde(protein),
        carbs100: runde(carbs),
        fat100: runde(fat),
        fiber100: fiber == null ? null : runde(fiber),
        portionName: String(f.householdServingFullText ?? '').trim() || null,
        portionGrams:
          Number.isFinite(portionGrams) && portionGrams > 0 ? Math.round(portionGrams) : null,
        dataType: String(f.dataType ?? ''),
      });
    }

    if (cache.size > CACHE_MAX) cache.clear();
    /*
     * Nur Treffer zurückgeben, die wirklich zum Produkt passen, und die
     * genauesten zuerst. Ohne diesen Filter gewinnt bei „Cola Zero" die
     * zuckerhaltige Cola (erster USDA-Treffer) gegen die Zero-Variante.
     */
    const passend = treffer.filter((t) => passtZumSuchbegriff(q, t));
    const sortiert = (passend.length ? passend : []).sort((a, b) => {
      /* Marken-Treffer vor generischen, dann kürzere Namen (näher am Produkt). */
      const markeA = a.brand ? 1 : 0;
      const markeB = b.brand ? 1 : 0;
      if (markeA !== markeB) return markeB - markeA;
      return a.name.length - b.name.length;
    });
    cache.set(schluesselWert, sortiert);
    return sortiert;
  } catch (e) {
    console.warn('[usda] Suche abgebrochen', e instanceof Error ? e.message : e);
    return [];
  }
}

/**
 * Ist ein USDA-Schlüssel hinterlegt? Ohne eigenen Schlüssel läuft `DEMO_KEY`,
 * der stark limitiert ist. Die Oberfläche kann damit einen Hinweis zeigen.
 */
export function usdaMitEigenemSchluessel(): boolean {
  const s = (process.env.USDA_API_KEY || '').trim();
  return s.length > 0 && s !== 'DEMO_KEY';
}
