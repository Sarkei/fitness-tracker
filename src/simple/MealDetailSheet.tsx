/**
 * Bestandteile einer getrackten Mahlzeit: ansehen, Mengen anpassen, Teile entfernen.
 *
 * Tims Vorgabe: „Wenn etwas getrackt wurde, will ich, dass wenn ich auf den
 * Eintrag drauf klicke, sich das Popup mit den einzelnen Positionen und Mengen
 * aufgeht und ich da Mengen anpassen bzw. einzelne Bestandteile entfernen kann."
 *
 * Vorher öffnete der Klick nur eine Zeile zum Umbenennen der Mahlzeit — die
 * acht Bestandteile eines McDonald's-Eintrags waren nirgends sichtbar.
 *
 * Rechnen tut der Server (`PATCH /api/nutrition/:id/components`): Er skaliert
 * die Nährwerte linear auf die neue Menge und setzt die Gesamtwerte der
 * Mahlzeit neu. Hier wird nur angezeigt und gesendet.
 */

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Minus, Plus, Trash2, X } from 'lucide-react';
import {
  fetchMealComponents,
  updateMealComponents,
  type MealComponent,
} from './simpleApi';

/** Zeile mit dem aktuell gewählten Gewicht (Änderungen erst beim Speichern). */
type Zeile = MealComponent & { neuGrams: number; weg: boolean };

export default function MealDetailSheet({
  nutritionId,
  mealName,
  onClose,
  onSaved,
}: {
  nutritionId: string;
  mealName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [zeilen, setZeilen] = useState<Zeile[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [speichert, setSpeichert] = useState(false);

  useEffect(() => {
    let ab = false;
    void (async () => {
      try {
        const cs = await fetchMealComponents(nutritionId);
        if (ab) return;
        setZeilen(cs.map((c) => ({ ...c, neuGrams: Number(c.grams) || 0, weg: false })));
      } catch (e) {
        if (!ab) setFehler(e instanceof Error ? e.message : 'Bestandteile nicht ladbar.');
      }
    })();
    return () => {
      ab = true;
    };
  }, [nutritionId]);

  /* Gesamtwerte der aktuell gewählten Mengen — live, ohne Serverrunde. */
  const summe = useMemo(() => {
    if (!zeilen) return null;
    let kcal = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    let gramm = 0;
    for (const z of zeilen) {
      if (z.weg) continue;
      const alt = Number(z.grams) || 1;
      const f = z.neuGrams / alt;
      kcal += (Number(z.kcal) || 0) * f;
      protein += (Number(z.protein_g) || 0) * f;
      carbs += (Number(z.carbs_g) || 0) * f;
      fat += (Number(z.fat_g) || 0) * f;
      gramm += z.neuGrams;
    }
    return {
      kcal: Math.round(kcal),
      protein: Math.round(protein),
      carbs: Math.round(carbs),
      fat: Math.round(fat),
      gramm: Math.round(gramm),
    };
  }, [zeilen]);

  const geaendert = useMemo(
    () =>
      Boolean(
        zeilen?.some((z) => z.weg || Math.abs(z.neuGrams - (Number(z.grams) || 0)) > 0.05),
      ),
    [zeilen],
  );

  const setzen = (id: string, patch: Partial<Zeile>) =>
    setZeilen((alt) => (alt ? alt.map((z) => (z.id === id ? { ...z, ...patch } : z)) : alt));

  const speichern = async () => {
    if (!zeilen) return;
    setSpeichert(true);
    setFehler(null);
    try {
      await updateMealComponents(nutritionId, {
        components: zeilen
          .filter((z) => !z.weg)
          .map((z) => ({ id: z.id, grams: Math.max(1, Math.round(z.neuGrams)) })),
        entfernt: zeilen.filter((z) => z.weg).map((z) => z.id),
      });
      onSaved();
      onClose();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSpeichert(false);
    }
  };

  const inhalt = (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Bestandteile"
    >
      <div
        className="max-h-[88vh] w-full overflow-hidden rounded-t-3xl border border-[var(--border-muted)] bg-[var(--background)] sm:max-w-lg sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Kopf */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-muted)] px-4 py-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Bestandteile
            </p>
            <p className="truncate text-[14px] font-semibold">{mealName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:text-[var(--foreground)]"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-4 py-3">
          {fehler && (
            <p className="mb-3 rounded-lg border border-[var(--simple-clay)] px-3 py-2 text-[12px] text-[var(--simple-clay)]">
              {fehler}
            </p>
          )}

          {!zeilen && !fehler && (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--text-muted)]" />
            </div>
          )}

          {zeilen && zeilen.length === 0 && (
            <p className="py-6 text-center text-[12.5px] text-[var(--text-muted)]">
              Für diesen Eintrag sind keine einzelnen Bestandteile gespeichert — er wurde
              als ein Posten erfasst. Du kannst ihn über das Stift-Symbol umbenennen oder
              die Werte direkt ändern.
            </p>
          )}

          {zeilen && zeilen.length > 0 && (
            <ul className="divide-y divide-[var(--border-muted)]">
              {zeilen.map((z) => {
                const alt = Number(z.grams) || 0;
                const f = alt > 0 ? z.neuGrams / alt : 0;
                const kcal = Math.round((Number(z.kcal) || 0) * f);
                const entf = Math.round(f * 100);
                return (
                  <li
                    key={z.id}
                    className={`py-2.5 ${z.weg ? 'opacity-40' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={`truncate text-[13px] font-medium ${
                            z.weg ? 'line-through' : ''
                          }`}
                        >
                          {z.food_name || z.product_name || 'Posten'}
                        </p>
                        <p className="text-[10.5px] text-[var(--text-muted)]">
                          {z.brand ? `${z.brand} · ` : ''}
                          {kcal} kcal
                          {entf !== 100 ? ` (${entf} %)` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setzen(z.id, { weg: !z.weg })}
                        className={`rounded-md p-1.5 transition ${
                          z.weg
                            ? 'text-[var(--simple-accent)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--simple-clay)]'
                        }`}
                        aria-label={z.weg ? 'Wieder hinzufügen' : 'Entfernen'}
                      >
                        {z.weg ? <Check className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    {!z.weg && (
                      <div className="mt-1.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setzen(z.id, { neuGrams: Math.max(1, Math.round(z.neuGrams) - 10) })
                          }
                          className="rounded-md border border-[var(--border-muted)] p-1 text-[var(--text-muted)]"
                          aria-label="Weniger"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          value={Math.round(z.neuGrams)}
                          onChange={(e) =>
                            setzen(z.id, {
                              neuGrams: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-16 rounded-md border border-[var(--border-muted)] bg-[var(--surface)] px-2 py-1 text-right text-[12.5px] tabular-nums"
                          aria-label={`Menge ${z.food_name} in Gramm`}
                        />
                        <span className="text-[11px] text-[var(--text-muted)]">g</span>
                        <button
                          type="button"
                          onClick={() =>
                            setzen(z.id, { neuGrams: Math.max(1, Math.round(z.neuGrams) + 10) })
                          }
                          className="rounded-md border border-[var(--border-muted)] p-1 text-[var(--text-muted)]"
                          aria-label="Mehr"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Fuß: laufende Summe und Speichern */}
        <div className="border-t border-[var(--border-muted)] px-4 py-3">
          {summe && zeilen && zeilen.length > 0 && (
            <div className="mb-2 flex items-baseline justify-between text-[12px]">
              <span className="text-[var(--text-muted)]">
                {summe.gramm} g · {summe.protein} P · {summe.carbs} K · {summe.fat} F
              </span>
              <span className="text-[15px] font-semibold tabular-nums">{summe.kcal} kcal</span>
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-[var(--border-muted)] py-2.5 text-[12.5px] font-semibold text-[var(--text-muted)]"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => void speichern()}
              disabled={speichert || !geaendert}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--simple-accent)] py-2.5 text-[12.5px] font-semibold text-[var(--background)] disabled:opacity-45"
            >
              {speichert && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {speichert ? 'Speichert …' : geaendert ? 'Speichern' : 'Keine Änderung'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document === 'undefined' ? inhalt : createPortal(inhalt, document.body);
}
