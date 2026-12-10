/**
 * Erfassen-Sheet für /foods: Suche im Katalog, eigene Vorlagen, Rezepte aus
 * dem Mealplanner und freie Eingabe — ein Sheet, vier Wege, dieselbe Portion.
 *
 * Vorher schlossen „Suche" und „Schnell" das Sheet ohne Folge; die Vorlagen und
 * Rezepte lagen auf der stillgelegten /nutrition-Seite. Beides ist jetzt hier.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Loader2, Plus, ScanBarcode, Search, Sparkles, Utensils } from 'lucide-react';
import {
  Feld,
  Knopf,
  Pille,
  Segmentleiste,
  Sheet,
  Skelett,
  Stepper,
  Zeile,
} from '../components/kit/kit';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';
import {
  addFoodEntry,
  fetchMealplannerGerichte,
  type MealplanerGericht,
} from './simpleApi';
import { validateLogEntry } from '../lib/nutrition/quality';

type Reiter = 'suche' | 'vorlagen' | 'rezepte' | 'eigenes';

type KatalogFood = {
  id: string;
  name: string;
  brand?: string | null;
  nutrients: { calories: number; protein: number; carbs: number; fat: number };
  servings?: Array<{ label?: string; grams?: number }>;
};

type Vorlage = {
  id: string;
  name: string;
  category?: string;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  yieldsPortions?: number;
};

export type MahlzeitId = 'breakfast' | 'lunch' | 'dinner' | 'snack';

const MAHLZEITEN: Array<{ id: MahlzeitId; label: string }> = [
  { id: 'breakfast', label: 'Frühstück' },
  { id: 'lunch', label: 'Mittag' },
  { id: 'dinner', label: 'Abend' },
  { id: 'snack', label: 'Snacks' },
];

/** Mahlzeit nach Uhrzeit — morgens Frühstück, abends Abendessen. */
export function mahlzeitJetzt(): MahlzeitId {
  const stunde = new Date().getHours();
  if (stunde < 10) return 'breakfast';
  if (stunde < 15) return 'lunch';
  if (stunde < 21) return 'dinner';
  return 'snack';
}

function zahl(wert: number): string {
  return Math.round(wert).toLocaleString('de-DE');
}

export default function ErfassenSheet({
  offen,
  date,
  startMahlzeit,
  onClose,
  onSaved,
  onFoto,
  onBarcode,
  onRezept,
}: {
  offen: boolean;
  date: string;
  startMahlzeit?: MahlzeitId;
  onClose: () => void;
  onSaved: () => void;
  onFoto: () => void;
  onBarcode: () => void;
  onRezept: (gericht: MealplanerGericht, mahlzeit: MahlzeitId) => void;
}) {
  const { profile } = useAuth();
  const [reiter, setReiter] = useState<Reiter>('suche');
  const [mahlzeit, setMahlzeit] = useState<MahlzeitId>(startMahlzeit ?? 'lunch');

  useEffect(() => {
    if (offen) setMahlzeit(startMahlzeit ?? mahlzeitJetzt());
  }, [offen, startMahlzeit]);

  /* ------------------------------------------------------------- Suche */
  const [suche, setSuche] = useState('');
  const [treffer, setTreffer] = useState<KatalogFood[]>([]);
  const [sucht, setSucht] = useState(false);
  const [suchFehler, setSuchFehler] = useState<string | null>(null);
  const [gewaehlt, setGewaehlt] = useState<KatalogFood | null>(null);
  const [gramm, setGramm] = useState(100);
  const suchLauf = useRef(0);

  useEffect(() => {
    if (!offen) return;
    const q = suche.trim();
    if (q.length < 2) {
      setTreffer([]);
      setSucht(false);
      setSuchFehler(null);
      return;
    }
    const lauf = ++suchLauf.current;
    setSucht(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const r = await api<{ strong?: KatalogFood[]; similar?: KatalogFood[] }>(
            `/api/foods/catalog-search?q=${encodeURIComponent(q)}&max_strong=12&max_similar=12`,
          );
          if (lauf !== suchLauf.current) return;
          setTreffer([...(r.strong ?? []), ...(r.similar ?? [])]);
          setSuchFehler(null);
        } catch (e) {
          if (lauf !== suchLauf.current) return;
          setTreffer([]);
          setSuchFehler(
            e instanceof Error && /rate/i.test(e.message)
              ? 'Katalog antwortet gerade nicht. Eigenes eintragen geht trotzdem.'
              : 'Suche fehlgeschlagen. Eigenes eintragen geht trotzdem.',
          );
        } finally {
          if (lauf === suchLauf.current) setSucht(false);
        }
      })();
    }, 320);
    return () => window.clearTimeout(timer);
  }, [suche, offen]);

  /* ------------------------------------------------------------ Vorlagen */
  const [vorlagen, setVorlagen] = useState<Vorlage[]>([]);
  const [vorlagenLaden, setVorlagenLaden] = useState(false);
  const [vorlagenFehler, setVorlagenFehler] = useState<string | null>(null);
  const [vorlage, setVorlage] = useState<Vorlage | null>(null);
  const [portionen, setPortionen] = useState(1);

  useEffect(() => {
    if (!offen || vorlagen.length || vorlagenLaden) return;
    setVorlagenLaden(true);
    void (async () => {
      try {
        const r = await api<Vorlage[]>('/api/meal-templates');
        setVorlagen(Array.isArray(r) ? r : []);
        setVorlagenFehler(null);
      } catch {
        setVorlagenFehler('Vorlagen konnten nicht geladen werden.');
      } finally {
        setVorlagenLaden(false);
      }
    })();
  }, [offen, vorlagen.length, vorlagenLaden]);

  /* ------------------------------------------------------------- Rezepte */
  const [gerichte, setGerichte] = useState<MealplanerGericht[]>([]);
  const [rezepteLaden, setRezepteLaden] = useState(false);

  useEffect(() => {
    if (!offen || reiter !== 'rezepte' || gerichte.length || rezepteLaden) return;
    setRezepteLaden(true);
    void (async () => {
      const r = await fetchMealplannerGerichte();
      setGerichte(r);
      setRezepteLaden(false);
    })();
  }, [offen, reiter, gerichte.length, rezepteLaden]);

  /* ------------------------------------------------------------ Eigenes */
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fett, setFett] = useState('');
  const [speichert, setSpeichert] = useState(false);

  const zuruecksetzen = useCallback(() => {
    setSuche('');
    setTreffer([]);
    setGewaehlt(null);
    setGramm(100);
    setVorlage(null);
    setPortionen(1);
    setName('');
    setKcal('');
    setProtein('');
    setCarbs('');
    setFett('');
  }, []);

  const speichern = useCallback(
    async (eintrag: {
      meal: string;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      quantity?: number;
      unit?: string;
    }) => {
      if (speichert) return;
      setSpeichert(true);
      try {
        await addFoodEntry({
          meal: eintrag.meal,
          category: mahlzeit,
          calories: eintrag.calories,
          protein: eintrag.protein,
          carbs: eintrag.carbs,
          fat: eintrag.fat,
          date,
          quantity: eintrag.quantity,
          unit: eintrag.unit,
        });
        zuruecksetzen();
        onSaved();
      } finally {
        setSpeichert(false);
      }
    },
    [date, mahlzeit, onSaved, speichert, zuruecksetzen],
  );

  const mahlzeitLabel = MAHLZEITEN.find((m) => m.id === mahlzeit)?.label ?? 'Mahlzeit';

  /* Katalogwerte gelten je 100 g; Portion rechnet anteilig. */
  const katalogWerte = useMemo(() => {
    if (!gewaehlt) return null;
    const f = gramm / 100;
    return {
      kcal: (Number(gewaehlt.nutrients?.calories) || 0) * f,
      protein: (Number(gewaehlt.nutrients?.protein) || 0) * f,
      carbs: (Number(gewaehlt.nutrients?.carbs) || 0) * f,
      fat: (Number(gewaehlt.nutrients?.fat) || 0) * f,
    };
  }, [gewaehlt, gramm]);

  const vorlagenWerte = useMemo(() => {
    if (!vorlage) return null;
    const f = portionen / Math.max(1, Number(vorlage.yieldsPortions) || 1);
    return {
      kcal: (Number(vorlage.totalCalories) || 0) * f,
      protein: (Number(vorlage.totalProtein) || 0) * f,
      carbs: (Number(vorlage.totalCarbs) || 0) * f,
      fat: (Number(vorlage.totalFat) || 0) * f,
    };
  }, [vorlage, portionen]);

  const eigeneWerte = {
    kcal: Number(kcal.replace(',', '.')) || 0,
    protein: Number(protein.replace(',', '.')) || 0,
    carbs: Number(carbs.replace(',', '.')) || 0,
    fat: Number(fett.replace(',', '.')) || 0,
  };
  /*
   * Prüfung schon im Formular, nicht erst am Server.
   *
   * Tims Vorgabe: „nur mit sinnvollen Lebensmitteln und Mengen". Der Server
   * lehnt Unsinn ab (0 kcal, negative Werte, 12 000 kcal); hier sieht man
   * vorher, was nicht passt — und ein Makro-Hinweis blockiert nicht, weil
   * selbst geschätzte Werte legitim ungenau sein dürfen.
   */
  const eigenePruefung = useMemo(
    () =>
      validateLogEntry({
        meal: name,
        calories: eigeneWerte.kcal,
        protein: eigeneWerte.protein,
        carbs: eigeneWerte.carbs,
        fat: eigeneWerte.fat,
      }),
    [name, eigeneWerte.kcal, eigeneWerte.protein, eigeneWerte.carbs, eigeneWerte.fat],
  );
  const eigeneHinweise = eigenePruefung.issues.filter((i) => i.severity !== 'info');
  const eigenesOk = name.trim().length > 0 && eigeneWerte.kcal > 0 && eigenePruefung.ok;

  const gerichteNachTag = useMemo(() => {
    const map = new Map<string, MealplanerGericht[]>();
    gerichte.forEach((g) => {
      const liste = map.get(g.tag) ?? [];
      liste.push(g);
      map.set(g.tag, liste);
    });
    return Array.from(map.entries()).slice(0, 7);
  }, [gerichte]);

  const zielKcal = Number((profile?.goals as { dailyCalories?: number } | undefined)?.dailyCalories) || 0;

  return (
    <Sheet offen={offen} onClose={onClose} titel="Essen erfassen">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Segmentleiste
          label="Erfassungsweg"
          aktiv={reiter}
          onChange={(r) => setReiter(r)}
          ziele={[
            { id: 'suche', label: 'Suche' },
            { id: 'vorlagen', label: 'Vorlagen' },
            { id: 'rezepte', label: 'Rezepte' },
            { id: 'eigenes', label: 'Eigenes' },
          ]}
        />

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Mahlzeit">
          {MAHLZEITEN.map((m) => (
            <Pille key={m.id} aktiv={m.id === mahlzeit} onClick={() => setMahlzeit(m.id)}>
              {m.label}
            </Pille>
          ))}
        </div>

        {/* ------------------------------------------------------- Suche */}
        {reiter === 'suche' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Feld
              label="Lebensmittel suchen"
              value={suche}
              onChange={(e) => {
                setSuche(e.target.value);
                setGewaehlt(null);
              }}
              placeholder="z. B. Magerquark, Haferflocken …"
              inputMode="search"
              autoComplete="off"
            />

            {gewaehlt ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  padding: 16,
                  borderRadius: 'var(--radius-lg)',
                  background: 'var(--surface-2)',
                }}
              >
                <div>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>{gewaehlt.name}</p>
                  {gewaehlt.brand ? (
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted)' }}>{gewaehlt.brand}</p>
                  ) : null}
                </div>
                <Stepper
                  label="Menge"
                  wert={gramm}
                  einheit="g"
                  schritt={10}
                  min={10}
                  max={1500}
                  gross
                  onChange={setGramm}
                />
                <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                  {katalogWerte
                    ? `${zahl(katalogWerte.kcal)} kcal · ${Math.round(katalogWerte.protein)} g Eiweiß · ${Math.round(katalogWerte.carbs)} g KH · ${Math.round(katalogWerte.fat)} g Fett`
                    : ''}
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Knopf variante="still" onClick={() => setGewaehlt(null)}>
                    Andere
                  </Knopf>
                  <Knopf
                    variante="voll"
                    weit
                    disabled={speichert || !katalogWerte}
                    onClick={() =>
                      void speichern({
                        meal: `${gewaehlt.name} · ${gramm} g`,
                        calories: katalogWerte?.kcal ?? 0,
                        protein: katalogWerte?.protein ?? 0,
                        carbs: katalogWerte?.carbs ?? 0,
                        fat: katalogWerte?.fat ?? 0,
                        quantity: gramm,
                        unit: 'g',
                      })
                    }
                  >
                    {speichert ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                    Zu {mahlzeitLabel}
                  </Knopf>
                </div>
              </div>
            ) : null}

            {!gewaehlt && sucht ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Skelett hoehe={44} radius={12} />
                <Skelett hoehe={44} radius={12} />
                <Skelett hoehe={44} radius={12} />
              </div>
            ) : null}

            {!gewaehlt && !sucht && suchFehler ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--danger)' }}>{suchFehler}</p>
            ) : null}

            {!gewaehlt && !sucht && !suchFehler && suche.trim().length >= 2 && treffer.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
                Nichts gefunden. Nimm „Eigenes" und trage die Werte selbst ein.
              </p>
            ) : null}

            {!gewaehlt && treffer.length > 0 ? (
              <div>
                {treffer.map((f) => (
                  <Zeile
                    key={f.id}
                    titel={f.name}
                    neben={f.brand ?? undefined}
                    wert={`${zahl(Number(f.nutrients?.calories) || 0)} kcal / 100 g`}
                    icon={<Utensils size={15} />}
                    onClick={() => {
                      setGewaehlt(f);
                      setGramm(100);
                    }}
                  />
                ))}
              </div>
            ) : null}

            {suche.trim().length < 2 && !gewaehlt ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
                Mindestens zwei Zeichen. Für Verpacktes mit Strichcode ist Barcode schneller.
              </p>
            ) : null}

            <div style={{ display: 'flex', gap: 8 }}>
              <Knopf variante="rand" onClick={onFoto} style={{ flex: 1 }}>
                <Camera size={16} /> Foto
              </Knopf>
              <Knopf variante="rand" onClick={onBarcode} style={{ flex: 1 }}>
                <ScanBarcode size={16} /> Barcode
              </Knopf>
            </div>
          </div>
        ) : null}

        {/* ---------------------------------------------------- Vorlagen */}
        {reiter === 'vorlagen' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {vorlagenLaden ? (
              <>
                <Skelett hoehe={44} radius={12} />
                <Skelett hoehe={44} radius={12} />
              </>
            ) : null}

            {vorlagenFehler ? <p style={{ margin: 0, fontSize: 12.5, color: 'var(--danger)' }}>{vorlagenFehler}</p> : null}

            {!vorlagenLaden && !vorlagenFehler && vorlagen.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
                Noch keine Vorlage. Lege sie im Mealplanner an oder speichere eine Mahlzeit als Vorlage.
              </p>
            ) : null}

            {vorlage ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  padding: 16,
                  borderRadius: 'var(--radius-lg)',
                  background: 'var(--surface-2)',
                }}
              >
                <p style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>{vorlage.name}</p>
                <Stepper
                  label="Portionen"
                  wert={portionen}
                  schritt={0.25}
                  min={0.25}
                  max={Math.max(1, Number(vorlage.yieldsPortions) || 4)}
                  gross
                  onChange={setPortionen}
                />
                <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                  {vorlagenWerte
                    ? `${zahl(vorlagenWerte.kcal)} kcal · ${Math.round(vorlagenWerte.protein)} g Eiweiß · ${Math.round(vorlagenWerte.carbs)} g KH · ${Math.round(vorlagenWerte.fat)} g Fett`
                    : ''}
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Knopf variante="still" onClick={() => setVorlage(null)}>
                    Zurück
                  </Knopf>
                  <Knopf
                    variante="voll"
                    weit
                    disabled={speichert}
                    onClick={() =>
                      void speichern({
                        meal: vorlage.name,
                        calories: vorlagenWerte?.kcal ?? 0,
                        protein: vorlagenWerte?.protein ?? 0,
                        carbs: vorlagenWerte?.carbs ?? 0,
                        fat: vorlagenWerte?.fat ?? 0,
                        quantity: portionen,
                        unit: 'Portion',
                      })
                    }
                  >
                    {speichert ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                    Zu {mahlzeitLabel}
                  </Knopf>
                </div>
              </div>
            ) : (
              vorlagen.map((v) => (
                <Zeile
                  key={v.id}
                  titel={v.name}
                  neben={`${Number(v.yieldsPortions) > 1 ? `${v.yieldsPortions} Portionen · ` : ''}${Math.round(Number(v.totalProtein) || 0)} g Eiweiß`}
                  wert={`${zahl(Number(v.totalCalories) || 0)} kcal`}
                  onClick={() => {
                    setVorlage(v);
                    setPortionen(1);
                  }}
                />
              ))
            )}
          </div>
        ) : null}

        {/* ----------------------------------------------------- Rezepte */}
        {reiter === 'rezepte' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {rezepteLaden ? <Skelett hoehe={44} radius={12} /> : null}
            {!rezepteLaden && gerichte.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
                Kein Mealplanner verbunden oder keine Gerichte diese Woche. Verbinden unter Profil → Mealplanner.
              </p>
            ) : null}
            {gerichteNachTag.map(([tag, liste]) => (
              <div key={tag}>
                <p
                  style={{
                    margin: '4px 0 6px',
                    fontSize: 11,
                    fontWeight: 650,
                    letterSpacing: '.07em',
                    textTransform: 'uppercase',
                    color: 'var(--muted)',
                  }}
                >
                  {new Date(`${tag}T12:00:00`).toLocaleDateString('de-DE', {
                    weekday: 'long',
                    day: '2-digit',
                    month: '2-digit',
                  })}
                </p>
                {liste.map((g) => (
                  <Zeile
                    key={`${tag}-${g.rezeptId ?? g.titel}-${g.mahlzeit ?? ''}`}
                    titel={g.titel}
                    neben={[g.mahlzeit, g.protein != null ? `${Math.round(Number(g.protein))} g Eiweiß` : null]
                      .filter(Boolean)
                      .join(' · ')}
                    wert={g.kcal != null ? `${zahl(Number(g.kcal))} kcal` : undefined}
                    onClick={() => onRezept(g, mahlzeit)}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : null}

        {/* ----------------------------------------------------- Eigenes */}
        {reiter === 'eigenes' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Feld
              label="Was war es?"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Bäckerbrötchen mit Käse"
              autoComplete="off"
            />
            <div className="p-raster p-raster--2" style={{ gap: 10 }}>
              <Feld
                label="Kalorien"
                value={kcal}
                onChange={(e) => setKcal(e.target.value)}
                inputMode="decimal"
                placeholder="0"
              />
              <Feld
                label="Eiweiß (g)"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                inputMode="decimal"
                placeholder="0"
              />
              <Feld
                label="Kohlenhydrate (g)"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                inputMode="decimal"
                placeholder="0"
              />
              <Feld
                label="Fett (g)"
                value={fett}
                onChange={(e) => setFett(e.target.value)}
                inputMode="decimal"
                placeholder="0"
              />
            </div>
            {eigeneHinweise.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {eigeneHinweise.map((hinweis) => (
                  <p
                    key={hinweis.code}
                    style={{
                      margin: 0,
                      fontSize: 12,
                      color: hinweis.severity === 'error' ? 'var(--danger)' : 'var(--warn)',
                    }}
                  >
                    {hinweis.message}
                  </p>
                ))}
              </div>
            ) : null}
            {zielKcal > 0 ? (
              <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                Tagesziel {zahl(zielKcal)} kcal — {mahlzeitLabel}.
              </p>
            ) : null}
            <Knopf
              variante="voll"
              gross
              weit
              disabled={!eigenesOk || speichert}
              onClick={() =>
                void speichern({
                  meal: name.trim(),
                  calories: eigeneWerte.kcal,
                  protein: eigeneWerte.protein,
                  carbs: eigeneWerte.carbs,
                  fat: eigeneWerte.fat,
                })
              }
            >
              {speichert ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              Zu {mahlzeitLabel}
            </Knopf>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
              <Sparkles size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              Foto und Barcode schätzen die Werte für dich — diese Felder sind für alles, was keine Verpackung hat.
            </p>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
