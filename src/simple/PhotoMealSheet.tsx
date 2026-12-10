import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, Loader2, ScanBarcode, X } from 'lucide-react';
import { PrimaryButton } from './ui';
import { analyzeFood, fileToDataUrl, saveAnalyzedMeal, type V3Result } from './simpleApi';
import { clampGrams } from '../lib/nutrition/quality';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';
import { useTastaturOffen } from './useTastaturOffen';

/**
 * Sichtbarer Bereich inklusive Tastatur.
 *
 * Warum nicht `--vv-height` aus `mobileViewport.ts`: dort wird in der
 * installierten PWA bewusst `window.innerHeight` gesetzt (damit die Tab-Leiste
 * unten klebt). Diese Höhe schrumpft bei offener Tastatur NICHT — ein Sheet mit
 * `inset-0` sitzt dann komplett hinter der Tastatur. Deshalb misst das Sheet den
 * visualViewport selbst.
 */
function useSichtbarerBereich(aktiv: boolean): { top: number; hoehe: number } {
  const [mass, setMass] = useState(() => ({ top: 0, hoehe: 0 }));

  useEffect(() => {
    if (!aktiv) return;
    const vv = window.visualViewport;

    const messen = () => {
      const top = Math.max(0, Math.round(vv?.offsetTop ?? 0));
      const hoehe = Math.round(vv?.height ?? window.innerHeight);
      setMass({ top, hoehe });
    };

    messen();
    vv?.addEventListener('resize', messen);
    vv?.addEventListener('scroll', messen);
    window.addEventListener('resize', messen);
    return () => {
      vv?.removeEventListener('resize', messen);
      vv?.removeEventListener('scroll', messen);
      window.removeEventListener('resize', messen);
    };
  }, [aktiv]);

  return mass;
}


/** Essen fotografieren → KI erkennt das Gericht → kurz prüfen → speichern. */
export default function PhotoMealSheet({
  date,
  initialCategory,
  onClose,
  onSaved,
  onScan,
}: {
  date: string;
  initialCategory?: string;
  onClose: () => void;
  onSaved: () => void;
  /** Öffnet den Barcode-/QR-Scanner. */
  onScan: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  /*
   * Hintergrund sperren, solange das Sheet offen ist.
   *
   * Ohne diesen Aufruf ließ sich die Seite hinter dem Popup weiter scrollen —
   * Tims Rückmeldung: „wenn ich ein Popup aufmache, soll der Hintergrund
   * gesperrt sein". Der Hook setzt `overflow: hidden` auf body und html.
   */
  useMobileOverlaySheet(true);
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<'pick' | 'working' | 'review'>('pick');

  /*
   * Ziel-Tag im Kopf anzeigen. Heute bleibt unbenannt („Erfassen" genügt),
   * jeder andere Tag wird ausgeschrieben — sonst bucht man beim Blättern
   * versehentlich in den falschen Tag.
   */
  const zielTagLabel = (() => {
    const heute = new Date();
    const heuteYmd = `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, '0')}-${String(heute.getDate()).padStart(2, '0')}`;
    if (!date || date === heuteYmd) return 'für heute';
    const d = new Date(`${date}T12:00:00`);
    if (Number.isNaN(d.getTime())) return `für ${date}`;
    return `für ${d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })}`;
  })();
  const [result, setResult] = useState<V3Result | null>(null);
  const [grams, setGrams] = useState<Record<string, number>>({});
  const [category, setCategory] = useState(initialCategory ?? 'lunch');
  const [error, setError] = useState<string | null>(null);

  const analyze = async (payload: { imageDataUrl?: string; text?: string }) => {
    setPhase('working');
    setError(null);
    try {
      const data = await analyzeFood(payload);
      setResult(data);
      setGrams(Object.fromEntries((data.components ?? []).map((c) => [c.component_id, Math.round(c.grams)])));
      setPhase('review');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Analyse fehlgeschlagen.');
      setPhase('pick');
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setPreview(dataUrl);
      await analyze({ imageDataUrl: dataUrl });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bild konnte nicht verarbeitet werden.');
      setPhase('pick');
    }
  };

  const save = async () => {
    if (!result) return;
    setPhase('working');
    setError(null);
    try {
      await saveAnalyzedMeal({ result, grams, date, category, originalInput: text.trim() || 'Foto' });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.');
      setPhase('review');
    }
  };

  const totalKcal = (result?.components ?? []).reduce((sum, c) => {
    const factor = (grams[c.component_id] ?? c.grams) / Math.max(1, c.grams);
    return sum + c.kcal * factor;
  }, 0);

  /*
   * „Keine Kalorien erkannt" nur, wenn Makros da sind, aber kcal fehlen —
   * das ist ein Datenfehler. Ein Getränk mit 0 kcal (Wasser, schwarzer Kaffee)
   * bleibt eintragbar.
   */
  const makrosOhneKcal =
    totalKcal <= 0 && (result?.totals?.protein ?? 0) + (result?.totals?.carbs ?? 0) + (result?.totals?.fat ?? 0) > 0;

  const bereich = useSichtbarerBereich(true);

  /* Tastatur offen? Dann weicht das Panel nach oben statt mittig zu sitzen. */
  const tastaturOffen = useTastaturOffen();

  const inhalt = (
    <div
      /*
       * Höhe = sichtbarer Bereich (visualViewport), NICHT inset-0.
       *
       * Mit `inset-0` hängt das Sheet am unteren Rand des LAYOUT-Viewports. Sobald
       * die Tastatur aufgeht, liegt dieser Rand hinter der Tastatur — das Panel war
       * zwar richtig hoch, saß aber komplett darunter und man sah nichts mehr von
       * der Eingabe.
       */
      className={`fixed inset-x-0 z-50 flex justify-center bg-black/40 px-3 sm:p-6 ${
        tastaturOffen ? 'items-start pt-3' : 'items-center'
      }`}
      style={
        bereich.hoehe > 0
          ? { top: bereich.top, height: bereich.hoehe }
          : { top: 0, height: 'var(--vv-height, 100dvh)' }
      }
      onClick={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-lg flex-col rounded-3xl border border-[var(--border-muted)] bg-[var(--card-bg)]"
        onClick={(e) => e.stopPropagation()}
      >

        <div className="flex items-center justify-between border-b border-[var(--border-muted)] px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold uppercase tracking-tight">Essen erfassen</p>
            {/*
              Ziel-Tag deutlich machen: Man kann rückwirkend erfassen, und ohne
              diese Zeile wäre beim Blättern auf einen vergangenen Tag nicht
              erkennbar, wohin die Mahlzeit gebucht wird.
            */}
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--simple-accent)]">
              {zielTagLabel}
            </p>
          </div>
          <button className="rounded-full p-1.5 text-[var(--text-muted)]" onClick={onClose} aria-label="Schließen">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {phase === 'pick' && (
            <>
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              {/* Beschreibung zuerst — gross und oben */}
              <div className="space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Beschreibung
                </p>
                <textarea
                  className="w-full rounded-2xl border border-[var(--border-muted)] bg-transparent px-3 py-3 text-sm"
                  rows={4}
                  placeholder="z. B. „2 Brötchen mit Käse und ein Kaffee mit Milch“"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </div>

              {/* Beides über „Aus Text schätzen": scannen oder fotografieren */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onScan}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-[var(--border-muted)] py-3 text-center transition hover:border-[var(--simple-accent)]"
                >
                  <ScanBarcode className="h-5 w-5 text-[var(--simple-accent)]" />
                  <span className="text-[12px] font-semibold">QR / Barcode</span>
                  <span className="px-2 text-[10px] leading-tight text-[var(--text-muted)]">
                    Kamera erkennt den Code
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-[var(--border-muted)] py-3 text-center transition hover:border-[var(--simple-accent)]"
                >
                  <Camera className="h-5 w-5 text-[var(--simple-accent)]" />
                  <span className="text-[12px] font-semibold">Foto machen</span>
                  <span className="px-2 text-[10px] leading-tight text-[var(--text-muted)]">
                    KI erkennt das Gericht
                  </span>
                </button>
              </div>

              <PrimaryButton full disabled={text.trim().length < 3} onClick={() => void analyze({ text: text.trim() })}>
                Aus Text schätzen
              </PrimaryButton>
            </>
          )}

          {phase === 'working' && (
            <div className="flex flex-col items-center gap-3 py-14 text-sm text-[var(--text-muted)]">
              <Loader2 className="h-7 w-7 animate-spin text-brand" />
              {preview ? 'Gericht wird erkannt …' : 'Nährwerte werden geschätzt …'}
            </div>
          )}

          {phase === 'review' && result && (
            <>
              {preview && <img src={preview} alt="" className="max-h-40 w-full rounded-2xl object-cover" />}
              <div>
                <p className="text-base font-bold">{result.analysis?.meal_name ?? 'Mahlzeit'}</p>
                <p className="text-xs text-[var(--text-muted)]">
                  {Math.round(totalKcal)} kcal · {Math.round(result.totals?.protein ?? 0)} g Protein ·{' '}
                  {result.analysis?.confidence_overall === 'low' ? 'unsichere Schätzung' : 'geschätzt'}
                </p>
              </div>

              <div className="space-y-2">
                {result.components.map((component) => {
                  /*
                   * kcal dieser Zeile — und sie rechnet mit, wenn die Grammzahl
                   * geändert wird. Tims Wunsch: „damit ich sehe wie viel kcal hat
                   * der Big Rösti". Ohne die Klammer stand dort nur das Gewicht,
                   * und man musste die Summe selbst im Kopf aufteilen.
                   */
                  const grammJetzt = grams[component.component_id] ?? component.grams;
                  const faktor = grammJetzt / Math.max(1, component.grams);
                  const kcalZeile = Math.round(component.kcal * faktor);
                  return (
                  <div key={component.component_id} className="flex items-center gap-2 rounded-2xl border border-[var(--border-muted)] px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {component.component_name}{' '}
                      <span className="font-normal text-[var(--text-muted)]">({kcalZeile} kcal)</span>
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={3000}
                      className="w-20 rounded-lg bg-[var(--surface-gray)] px-2 py-1 text-center text-sm font-bold outline-none"
                      value={grams[component.component_id] ?? Math.round(component.grams)}
                      onChange={(e) =>
                        setGrams((prev) => ({
                          ...prev,
                          [component.component_id]: clampGrams(e.target.value, prev[component.component_id] ?? component.grams),
                        }))
                      }
                    />
                    <span className="text-xs text-[var(--text-muted)]">g</span>
                  </div>
                  );
                })}
              </div>

              {result.sanityWarnings?.length ? (
                <div className="space-y-1 rounded-2xl bg-amber-500/10 px-3 py-2 text-[11.5px] leading-relaxed text-amber-700">
                  {result.sanityWarnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </div>
              ) : null}

              <div className="flex gap-2">
                {[
                  { id: 'breakfast', label: 'Frühstück' },
                  { id: 'lunch', label: 'Mittag' },
                  { id: 'dinner', label: 'Abend' },
                  { id: 'snack', label: 'Snack' },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setCategory(option.id)}
                    className={`flex-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold ${
                      category === option.id ? 'border-brand bg-brand/10 text-brand' : 'border-[var(--border-muted)] text-[var(--text-muted)]'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {error && <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-500">{error}</p>}
        </div>

        {phase === 'review' && (
          <div className="border-t border-[var(--border-muted)] p-3">
            {makrosOhneKcal ? (
              <p className="mb-2 rounded-xl bg-amber-500/10 px-3 py-2 text-[11.5px] leading-relaxed text-amber-700">
                Makros erkannt, aber keine Kalorien — bitte eine Menge ändern oder das Gericht neu beschreiben.
              </p>
            ) : null}
            <PrimaryButton full disabled={makrosOhneKcal} onClick={() => void save()}>
              <span className="inline-flex items-center justify-center gap-2">
                <Check className="h-4 w-4" /> Eintragen
              </span>
            </PrimaryButton>
          </div>
        )}
      </div>
    </div>
  );

  // Portal statt Inline: der Sheet haengt an <body> und kann die Seite nicht mehr
  // verschieben, wenn nach dem Eintragen neue Werte dazukommen.
  return typeof document === "undefined" ? inhalt : createPortal(inhalt, document.body);
}
