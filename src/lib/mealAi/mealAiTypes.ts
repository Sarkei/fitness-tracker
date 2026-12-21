/**
 * Types: aus mealAiShared.ts herausgetrennt (Phase 0). Barrel bleibt src/lib/mealAiShared.ts.
 */

export const FOOD_CATEGORY_LIST = [
  'protein',
  'carbs',
  'fat',
  'fruit',
  'vegetable',
  'dairy',
  'sauce',
  'snack',
  'drink',
  'canned',
  'frozen',
  'fastfood',
  'readymeal',
  'bakery',
  'sweets',
  'spice',
  'breakfast',
] as const;

/** KI: konkrete Alltags-Portionen als Anker (reduziert unsinnige Mengen). */
export const MEAL_AI_PORTION_ANCHOR_GUIDE_DE = `Orientierung pro **einer** Log-Zeile / einer üblichen Einzelportion: kleines Brötchen/Semmel 50–90 g; Scheibe Aufschnitt/Wurst/Käse 25–45 g; eine Bratwurst/„Würstchen“ als Stück typ. 50–120 g (oder **g** statt gebrochener „stk“); Hähnchenflügel / Chicken Wings als Hauptgericht 150–250 g (nicht Scheiben-Größe); Kroketten als Beilage 120–200 g; Apfel 130–200 g, Banane ~120 g; gekochte Pasta/Nudeln als Hauptgericht 180–320 g fertig; Reis gekocht ~150–250 g; Pommes klein ~120–200 g, größere Portion ~220–320 g; Salat-Beilage ohne Dressing oft 80–180 g; Joghurt-Becher 150–200 g; Milch/Kaffee klein 200 ml, groß 300–500 ml, Softdrink-Dose ~330 ml. Soßen, Senf, Ketchup, Dressing am Sandwich meist 5–25 g — nicht 100+ g, außer der Nutzer sagt „extra viel“. Wenn der Nutzer **keine** Menge nennt: wähle die **Mitte** dieser Spannen, nicht reflexhaft immer 100 g, 25 g oder 1 stk. Bei „X mit Y“ (z. B. Wings mit Kroketten): **zwei** ingredients-Zeilen mit je eigener realistischer Portion.`;

export const RESEARCH_DISCLAIMER_DE =
  'Unverifizierte Modellschätzung; keine externe Nährwert-API in dieser App angebunden.';

export interface ParsedFoodItem {
  name: string;
  amount: number;
  unit: string;
}

/** Deutsche Stopwords für einfache Token-Gewichtung */
export const STOPWORDS = new Set([
  'und',
  'oder',
  'mit',
  'ohne',
  'ein',
  'eine',
  'einen',
  'der',
  'die',
  'das',
  'den',
  'dem',
  'des',
  'ist',
  'war',
  'hab',
  'hat',
  'aus',
  'auf',
  'als',
  'wie',
  'mir',
  'mal',
  'bitte',
  'ca',
  'zum',
  'zur',
  'vom',
]);

/** Mindest-Relevanz DB-Zeile ↔ Nutzer-/Parse-Text (0–100 Skala). */
export const MEAL_AI_MIN_SEMANTIC_SCORE = 20;

export const DECOMPOSE_STOP = new Set([
  'und', 'mit', 'ohne', 'sowie', 'dazu', 'daneben', 'überbacken', 'uberbacken', 'gegessen', 'mahlzeit',
  'gericht', 'portion', 'stück', 'stk', 'ca', 'circa', 'etwas', 'viel', 'wenig',
]);

/** Wie eine Mahlzeit-Position in OFF getrackt werden soll. */
export type MealTrackingMode = 'product' | 'components' | 'auto';

/** Eine Nutzer-sichtbare Verzehr-Position mit DB-Zutatenzeilen (KI-Zerlegen). */
export interface ParsedDecomposedMealItem {
  label: string;
  parsed: ParsedFoodItem[];
  /** KI/Heuristik: Fertigprodukt, Zutatenliste oder erst Produkt dann Zerlegung. */
  tracking?: MealTrackingMode;
}

/** Mindest-Score für „ein OFF-Produkt = ganze Position“ (strenger als Einzelzutat). */
export const MEAL_AI_PRODUCT_MATCH_MIN_SCORE = 30;

export const PREPARED_DISH_LABEL_HINT =
  /\b(burger|cheeseburger|hamburger|pizza|pizz|wrap|döner|doner|kebab|lasagne|sandwich|panini|bagel|menü|menu|nuggets|schnitzel|currywurst|auflauf|carbonara|bolognese|risotto|sushi|bowl|burrito|taco|quesadilla|fertig|tiefkühl|tiefkuehl|frozen|ready\s*meal|fertiggericht)\b/i;

export const SIMPLE_WHOLE_FOOD_HINT =
  /^(apfel|äpfel|banane|birne|orange|mandarine|joghurt|yogurt|milch|wasser|kaffee|tee|ei|eier|tomate|gurke|karotte|möhre|mozzarella|butter|honig|nuss|nüsse|beere|beeren|traube|trauben)(\s|$)/i;

export const SLICE_PRODUCT_HINT =
  /leberk|leberka|fleischk|lyoner|mortadell|salami|schinken|aufschnitt|rohwurst|gelbwurst|bierschinken|extrawurst|käse|kaese|schnittk|emment|gouda|tilsit|brie|camembert|scheiben|wurst|pastete|braten/i;

export const COMPOSITE_FALLBACK_UNIT_GRAMS: Record<string, number> = {
  g: 1,
  ml: 1,
  tl: 5,
  el: 15,
  stk: 100,
  stück: 100,
  stueck: 100,
  scheibe: 35,
  slice: 35,
  dose: 330,
  glas: 200,
  flasche: 500,
  portion: 100,
};
