import { useCallback, useEffect, useRef, useState } from 'react';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';
import { createPortal } from 'react-dom';
import { Camera, Check, Loader2, ScanBarcode, X } from 'lucide-react';
import { api } from '../lib/api';
import {
  barcodeEntryLabel,
  barcodeProductFromFood,
  ean13ChecksumValid,
  isValidBarcode,
  macrosForAmount,
  normalizeBarcode,
  type BarcodeProduct,
} from '../lib/nutrition/barcodeProduct';
import { clampGrams } from '../lib/nutrition/quality';

/**
 * Barcode-Erfassung mit drei Wegen und einem ehrlichen Ende.
 *
 * **Was vorher kaputt war:** Die Maske las `name`, `kcal`, `protein` direkt aus
 * der Antwort von `/api/foods/barcode/:code`. Die liefert aber `{ food, source }`
 * — also war jedes Feld `undefined`, und der Eintrag ging ohne Namen und ohne
 * Kalorien raus. Der Server stürzte daran ab. Außerdem verlangte der Scanner
 * `BarcodeDetector`, den es nur mit den Play-Diensten gibt; ohne ihn war der
 * Weg tot, ein Eingabefeld gab es nicht.
 *
 * **Jetzt:** Die Antwort wird über `barcodeProductFromFood` übersetzt, gescannt
 * wird mit `BarcodeDetector` wenn vorhanden, sonst mit ZXing in JavaScript
 * (gleiche Kamera, kein Play-Dienst nötig). Zusätzlich: Barcode eintippen,
 * Barcode fotografieren, und wenn Open Food Facts das Produkt nicht kennt, das
 * Etikett fotografieren — daraus wird ein eigener Katalogeintrag mit Barcode.
 */

type Phase = 'scan' | 'lookup' | 'found' | 'missing' | 'label' | 'labelReview';

type LabelScan = {
  scan: {
    basis: 'per_100g' | 'per_100ml' | 'per_serving';
    serving_size_text?: string | null;
    nutrients: { calories: number; protein: number; carbs: number; fat: number };
    confidence: number;
    warnings: string[];
  };
  nutrientsPer100g: { calories: number; protein: number; carbs: number; fat: number };
  warnings: string[];
};

const SCAN_INTERVALL_MS = 350;

/** Live-Bild einmal durch ZXing schicken (reines JavaScript, kein Play-Dienst). */
async function zxingAusVideo(video: HTMLVideoElement): Promise<string> {
  const { BrowserMultiFormatReader } = await import('@zxing/browser');
  const reader = new BrowserMultiFormatReader();
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0) return '';
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  try {
    const treffer = await reader.decodeFromCanvas(canvas);
    return normalizeBarcode(treffer?.getText?.() ?? '');
  } catch {
    return '';
  }
}

/** Barcode aus einem Foto lesen — auch ohne Play-Dienste. */
async function zxingAusBild(dataUrl: string): Promise<string> {
  const { BrowserMultiFormatReader } = await import('@zxing/browser');
  const reader = new BrowserMultiFormatReader();
  try {
    const treffer = await reader.decodeFromImageUrl(dataUrl);
    return normalizeBarcode(treffer?.getText?.() ?? '');
  } catch {
    return '';
  }
}

export function BarcodeSheet({
  category,
  date,
  onClose,
  onSaved,
}: {
  category: string;
  date: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  useMobileOverlaySheet(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fotoRef = useRef<HTMLInputElement | null>(null);
  const etikettRef = useRef<HTMLInputElement | null>(null);

  const [phase, setPhase] = useState<Phase>('scan');
  const [message, setMessage] = useState('');
  const [produkt, setProdukt] = useState<BarcodeProduct | null>(null);
  const [gramm, setGramm] = useState(100);
  const [speichert, setSpeichert] = useState(false);
  const [manuell, setManuell] = useState('');
  const [kameraBereit, setKameraBereit] = useState(false);
  const [kameraFehler, setKameraFehler] = useState<string | null>(null);
  const [etikett, setEtikett] = useState<LabelScan | null>(null);
  const [etikettLaeuft, setEtikettLaeuft] = useState(false);
  const [etikettName, setEtikettName] = useState('');
  const [etikettWerte, setEtikettWerte] = useState({ kcal: '', protein: '', carbs: '', fat: '' });
  const [packung, setPackung] = useState('100');
  const [packungEinheit, setPackungEinheit] = useState<'g' | 'ml'>('g');
  const [barcodeFuerEtikett, setBarcodeFuerEtikett] = useState('');

  const stopKamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setKameraBereit(false);
  }, []);

  /** Produkt laden: erst App-Katalog, dann Open Food Facts. */
  const laden = useCallback(
    async (code: string) => {
      const barcode = normalizeBarcode(code);
      if (!isValidBarcode(barcode)) {
        setPhase('missing');
        setMessage('Der Code hat keine 8 bis 14 Ziffern. Bitte prüfen.');
        return;
      }
      stopKamera();
      setPhase('lookup');
      setMessage('');
      try {
        const antwort = await api<{ food: unknown; source?: string; issues?: unknown }>(
          `/api/foods/barcode/${barcode}`,
        );
        const produktDaten = barcodeProductFromFood(
          { food: antwort.food as never, source: antwort.source ?? null },
          barcode,
        );
        if (!produktDaten) {
          setBarcodeFuerEtikett(barcode);
          setPhase('missing');
          setMessage(`Zu ${barcode} ist kein Produkt hinterlegt.`);
          return;
        }
        setBarcodeFuerEtikett(barcode);
        setProdukt(produktDaten);
        /*
         * Startmenge: eine einzelne Portion, wenn das Produkt sie hergibt
         * (Riegel, Dose, Flasche bis 250 g), sonst 100 g. Vorher war es die
         * erste Portion — bei einem 400-g-Glas Nutella also das ganze Glas.
         */
        const einzelportion = produktDaten.servings.find(
          (s) => s.grams > 0 && s.grams <= 250 && !/^\s*100\s*(g|ml)/i.test(s.label),
        );
        setGramm(einzelportion?.grams ?? 100);
        setPhase('found');
      } catch (e) {
        const text = e instanceof Error ? e.message : '';
        setBarcodeFuerEtikett(barcode);
        setPhase('missing');
        setMessage(
          /product-not-found|404/.test(text)
            ? `Zu ${barcode} ist kein Produkt hinterlegt.`
            : /rate/i.test(text)
              ? 'Open Food Facts antwortet gerade nicht. Etikett fotografieren geht trotzdem.'
              : 'Abfrage fehlgeschlagen. Etikett fotografieren oder Code erneut prüfen.',
        );
      }
    },
    [stopKamera],
  );

  /* Kamera + Decoder. Läuft nur in der Scan-Phase. */
  useEffect(() => {
    if (phase !== 'scan') return;
    let abgebrochen = false;
    let takt: number | undefined;
    let erkannt = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setKameraFehler('Diese Umgebung hat keine Kamera-Schnittstelle. Barcode unten eintippen.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (abgebrochen) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        setKameraBereit(true);
        setKameraFehler(null);

        const nativerDetektor =
          'BarcodeDetector' in window
            ? new (
                window as unknown as {
                  BarcodeDetector: new (o: { formats: string[] }) => {
                    detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
                  };
                }
              ).BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] })
            : null;

        const tick = async () => {
          if (abgebrochen || erkannt) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2 && v.videoWidth > 0) {
            try {
              const code = nativerDetektor
                ? normalizeBarcode((await nativerDetektor.detect(v))?.[0]?.rawValue ?? '')
                : await zxingAusVideo(v);
              if (isValidBarcode(code) && ean13ChecksumValid(code) && !erkannt) {
                erkannt = true;
                void laden(code);
                return;
              }
            } catch {
              /* weiter scannen */
            }
          }
          takt = window.setTimeout(tick, SCAN_INTERVALL_MS);
        };
        takt = window.setTimeout(tick, 600);
      } catch (e) {
        const name = (e as { name?: string }).name;
        setKameraFehler(
          name === 'NotAllowedError'
            ? 'Kamera-Zugriff abgelehnt. In den Einstellungen erlauben — oder Barcode eintippen.'
            : name === 'NotFoundError'
              ? 'Keine Kamera gefunden. Barcode eintippen oder Barcode fotografieren.'
              : 'Kamera startet nicht. Barcode eintippen oder fotografieren.',
        );
      }
    }

    void start();
    return () => {
      abgebrochen = true;
      if (takt) window.clearTimeout(takt);
      stopKamera();
    };
  }, [phase, laden, stopKamera]);

  async function barcodeFoto(datei: File | undefined) {
    if (!datei) return;
    setMessage('Barcode wird gelesen …');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const leser = new FileReader();
        leser.onload = () => resolve(String(leser.result ?? ''));
        leser.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
        leser.readAsDataURL(datei);
      });
      const code = await zxingAusBild(dataUrl);
      if (!isValidBarcode(code)) {
        setMessage('Auf dem Foto war kein Barcode zu erkennen. Näher heran, gerade halten, nochmal.');
        return;
      }
      await laden(code);
    } catch {
      setMessage('Bild konnte nicht gelesen werden.');
    }
  }

  async function etikettFoto(datei: File | undefined) {
    if (!datei) return;
    setEtikettLaeuft(true);
    setMessage('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const leser = new FileReader();
        leser.onload = () => resolve(String(leser.result ?? ''));
        leser.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
        leser.readAsDataURL(datei);
      });
      const antwort = await api<LabelScan>('/api/nutrition/scan-nutrition-label', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: dataUrl }),
      });
      const n = antwort.nutrientsPer100g;
      setEtikett(antwort);
      setEtikettWerte({
        kcal: String(Math.round(n.calories)),
        protein: String(n.protein),
        carbs: String(n.carbs),
        fat: String(n.fat),
      });
      setEtikettName('');
      setPackung('100');
      setPhase('labelReview');
    } catch (e) {
      setMessage(
        e instanceof Error && /AI|KI|503/.test(e.message)
          ? 'Etikett-Erkennung ist gerade nicht verfügbar. Werte von Hand eintragen.'
          : 'Etikett konnte nicht gelesen werden. Nochmal, gerader und näher.',
      );
      setPhase('label');
    } finally {
      setEtikettLaeuft(false);
    }
  }

  /** Etikett als eigenes Lebensmittel speichern und sofort erfassen. */
  async function etikettSpeichern() {
    const name = etikettName.trim();
    const kcal = Number(etikettWerte.kcal.replace(',', '.'));
    const protein = Number(etikettWerte.protein.replace(',', '.')) || 0;
    const carbs = Number(etikettWerte.carbs.replace(',', '.')) || 0;
    const fat = Number(etikettWerte.fat.replace(',', '.')) || 0;
    if (!name || !Number.isFinite(kcal) || kcal <= 0) {
      setMessage('Name und Kalorien sind nötig.');
      return;
    }
    setSpeichert(true);
    try {
      const packQty = Math.max(1, Math.round(Number(packung.replace(',', '.')) || 100));
      const antwort = await api<{ food: unknown }>('/api/foods/app-custom', {
        method: 'POST',
        body: JSON.stringify({
          barcode: isValidBarcode(barcodeFuerEtikett) ? barcodeFuerEtikett : undefined,
          draft: {
            name,
            category: 'readymeal',
            nutrientsPer100g: { calories: Math.round(kcal), protein, carbs, fat },
            servings: [
              { name: '100 g', grams: 100 },
              { name: `${packQty} ${packungEinheit}`, grams: packQty },
            ],
            defaultAmount: 100,
            defaultUnit: 'g',
          },
        }),
      });
      const produktDaten = barcodeProductFromFood({ food: antwort.food as never }, barcodeFuerEtikett || 'eigenes');
      if (!produktDaten) {
        setMessage('Gespeichert, aber die Antwort war unvollständig. Bitte über die Suche erfassen.');
        return;
      }
      setProdukt(produktDaten);
      setGramm(packQty > 1 ? packQty : 100);
      setPhase('found');
      setMessage('Als eigenes Lebensmittel gespeichert.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSpeichert(false);
    }
  }

  async function speichern() {
    if (!produkt || !produkt.usable) return;
    const menge = clampGrams(gramm);
    const werte = macrosForAmount(produkt.per100g, menge);
    setSpeichert(true);
    setMessage('');
    try {
      await api('/api/nutrition', {
        method: 'POST',
        body: JSON.stringify({
          meal: barcodeEntryLabel(produkt, menge),
          category,
          calories: werte.kcal,
          protein: werte.protein,
          carbs: werte.carbs,
          fat: werte.fat,
          date,
          ingredients: [produkt.name],
          quantity: menge,
          unit: 'g',
          inputType: 'barcode',
          originalInput: produkt.barcode || produkt.name,
          nutritionLogComponents: [
            {
              component_id: 'barcode',
              food_name: produkt.name,
              product_name: produkt.name,
              brand: produkt.brand,
              grams: menge,
              kcal: werte.kcal,
              protein_g: werte.protein,
              carbs_g: werte.carbs,
              fat_g: werte.fat,
              data_source: produkt.source?.startsWith('off') ? 'openfoodfacts' : 'app',
              confidence_score: 100,
            },
          ],
        }),
      });
      onSaved();
      onClose();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSpeichert(false);
    }
  }

  const werte = produkt ? macrosForAmount(produkt.per100g, gramm) : null;
  const problem = produkt?.issues.filter((i) => i.severity !== 'info') ?? [];
  const zeigeKamera = phase === 'scan' && !kameraFehler;

  const inhalt = (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <ScanBarcode className="h-5 w-5" /> Barcode scannen
        </h2>
        <button onClick={onClose} className="rounded-full bg-white/10 p-2" aria-label="Schließen">
          <X className="h-5 w-5" />
        </button>
      </div>

      {zeigeKamera && (
        <div className="relative flex-1 overflow-hidden">
          <video ref={videoRef} className="absolute inset-0 h-full w-full object-cover" playsInline muted autoPlay />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative">
              <div className="h-[26vh] w-[78vw] max-w-md rounded-2xl border-2 border-white/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]" />
              {kameraBereit && (
                <div className="barcode-linie absolute left-2 right-2 top-1/2 h-0.5 bg-emerald-400/90" />
              )}
            </div>
          </div>
          {!kameraBereit && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/70 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Kamera wird gestartet …
            </div>
          )}
          <p className="absolute inset-x-0 bottom-4 text-center text-[12px] text-white/80">
            Barcode mittig in den Rahmen halten
          </p>
        </div>
      )}

      {(phase === 'scan' || phase === 'missing' || phase === 'label') && (
        <div className="space-y-3 px-4 pb-4 pt-2">
          {kameraFehler && <p className="text-[13px] leading-relaxed text-white/85">{kameraFehler}</p>}
          {message && <p className="text-[13px] leading-relaxed text-white/85">{message}</p>}

          <div className="flex items-center gap-2">
            <input
              value={manuell}
              onChange={(e) => setManuell(normalizeBarcode(e.target.value).slice(0, 14))}
              inputMode="numeric"
              placeholder="Barcode eintippen, z. B. 3017620422003"
              aria-label="Barcode eintippen"
              className="min-w-0 flex-1 rounded-lg border border-white/25 bg-white/10 px-3 py-2.5 text-[13px] text-white placeholder:text-white/45"
            />
            <button
              onClick={() => void laden(manuell)}
              disabled={!isValidBarcode(manuell)}
              className="rounded-lg bg-white/20 px-4 py-2.5 text-[12.5px] font-semibold disabled:opacity-40"
            >
              Suchen
            </button>
          </div>

          <div className="flex gap-2">
            <input
              ref={fotoRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void barcodeFoto(e.target.files?.[0])}
            />
            <button
              onClick={() => fotoRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-white/15 px-3 py-2.5 text-[12.5px] font-semibold"
            >
              <Camera className="h-4 w-4" /> Barcode fotografieren
            </button>
            <input
              ref={etikettRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void etikettFoto(e.target.files?.[0])}
            />
            <button
              onClick={() => etikettRef.current?.click()}
              disabled={etikettLaeuft}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-white/15 px-3 py-2.5 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {etikettLaeuft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              Etikett scannen
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-white/55">
            Etikett scannen: Nährwerttabelle fotografieren — daraus wird ein eigenes Lebensmittel mit diesem Barcode.
          </p>
        </div>
      )}

      {phase === 'lookup' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-white/80">
          <Loader2 className="h-7 w-7 animate-spin" />
          Produkt wird gesucht …
        </div>
      )}

      {phase === 'labelReview' && (
        <div className="flex-1 space-y-3 overflow-y-auto bg-black/90 p-4">
          <div className="mx-auto w-full max-w-md space-y-3 rounded-2xl bg-surface p-4 text-ink">
            <p className="text-sm font-semibold">Etikett prüfen</p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              {etikett
                ? `Erkannt als ${etikett.scan.basis === 'per_serving' ? 'pro Portion' : 'je 100 g'}, Sicherheit ${Math.round(
                    etikett.scan.confidence * 100,
                  )} %. Werte gelten je 100 g.`
                : 'Werte je 100 g eintragen.'}
            </p>
            {etikett?.warnings?.length ? (
              <ul className="space-y-1 text-[11.5px] text-amber-600">
                {etikett.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : null}
            <label className="block text-[11px] font-semibold text-muted">
              Name
              <input
                value={etikettName}
                onChange={(e) => setEtikettName(e.target.value)}
                placeholder="z. B. Proteinriegel Kakao"
                className="mt-1 w-full rounded-lg border border-line-strong px-2 py-2 text-sm text-ink"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['kcal', 'kcal / 100 g'],
                  ['protein', 'Eiweiß (g)'],
                  ['carbs', 'Kohlenhydrate (g)'],
                  ['fat', 'Fett (g)'],
                ] as const
              ).map(([feld, label]) => (
                <label key={feld} className="block text-[11px] font-semibold text-muted">
                  {label}
                  <input
                    value={etikettWerte[feld]}
                    onChange={(e) => setEtikettWerte((prev) => ({ ...prev, [feld]: e.target.value }))}
                    inputMode="decimal"
                    className="mt-1 w-full rounded-lg border border-line-strong px-2 py-2 text-sm text-ink"
                  />
                </label>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <label className="flex-1 text-[11px] font-semibold text-muted">
                Packungsgröße
                <input
                  value={packung}
                  onChange={(e) => setPackung(normalizeBarcode(e.target.value))}
                  inputMode="numeric"
                  className="mt-1 w-full rounded-lg border border-line-strong px-2 py-2 text-sm text-ink"
                />
              </label>
              <div className="flex gap-1">
                {(['g', 'ml'] as const).map((u) => (
                  <button
                    key={u}
                    onClick={() => setPackungEinheit(u)}
                    className={`rounded-lg border px-3 py-2 text-[12px] font-semibold ${
                      packungEinheit === u ? 'border-accent bg-accent/10 text-accent' : 'border-line-strong text-muted'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
            {barcodeFuerEtikett ? (
              <p className="text-[11px] text-muted">Barcode {barcodeFuerEtikett} wird mitgespeichert.</p>
            ) : null}
            {message && <p className="text-[12px] text-red-500">{message}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setPhase('scan');
                  setMessage('');
                }}
                className="flex-1 rounded-lg border border-line-strong px-3 py-2 text-[12.5px] font-semibold text-muted"
              >
                Abbrechen
              </button>
              <button
                onClick={() => void etikettSpeichern()}
                disabled={speichert}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-[12.5px] font-semibold text-on-accent disabled:opacity-60"
              >
                {speichert ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Übernehmen
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'found' && produkt && (
        <div className="flex-1 overflow-y-auto bg-black/90 p-4">
          <div className="mx-auto w-full max-w-md space-y-3 rounded-2xl bg-surface p-4 text-ink">
            <div className="flex gap-3">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-surface-2">
                <Camera className="h-6 w-6 text-muted" />
              </div>
              <div className="min-w-0">
                <p className="truncate font-semibold">{produkt.name}</p>
                <p className="text-xs text-muted">
                  {[produkt.brand, produkt.barcode ? `EAN ${produkt.barcode}` : null].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-1 text-[12.5px]">
                  {produkt.per100g.calories} kcal · {produkt.per100g.protein} g P · {produkt.per100g.carbs} g K ·{' '}
                  {produkt.per100g.fat} g F <span className="text-muted">je 100 g</span>
                </p>
              </div>
            </div>

            {problem.length > 0 && (
              <div
                className={`rounded-lg px-3 py-2 text-[11.5px] leading-relaxed ${
                  produkt.usable ? 'bg-amber-500/10 text-amber-700' : 'bg-red-500/10 text-red-600'
                }`}
              >
                {problem.map((i) => (
                  <p key={i.code}>{i.message}</p>
                ))}
                {!produkt.usable && <p className="mt-1">Etikett scannen, damit die Werte stimmen.</p>}
              </div>
            )}

            {produkt.servings.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {produkt.servings.slice(0, 6).map((s) => (
                  <button
                    key={`${s.label}-${s.grams}`}
                    onClick={() => setGramm(s.grams)}
                    className={`rounded-full border px-3 py-1.5 text-[11.5px] font-semibold ${
                      clampGrams(gramm) === s.grams
                        ? 'border-accent bg-accent/10 text-accent'
                        : 'border-line-strong text-muted'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={3000}
                value={gramm}
                onChange={(e) => setGramm(clampGrams(e.target.value, gramm))}
                className="w-24 rounded-lg border border-line-strong px-2 py-1.5 text-center"
                aria-label="Menge in Gramm"
              />
              <span className="text-sm text-muted">Gramm</span>
              <span className="ml-auto text-sm font-semibold">
                {werte ? `${werte.kcal} kcal` : '—'}
              </span>
            </div>
            {werte && (
              <p className="text-[11.5px] text-muted">
                {werte.protein} g Eiweiß · {werte.carbs} g KH · {werte.fat} g Fett für {werte.grams} g
              </p>
            )}

            {!produkt.usable && (
              <button
                onClick={() => setPhase('label')}
                className="w-full rounded-lg border border-line-strong px-3 py-2 text-[12.5px] font-semibold"
              >
                Etikett scannen und Werte korrigieren
              </button>
            )}
            {message && <p className="text-[12px] text-muted">{message}</p>}

            <div className="flex gap-2">
              <button
                onClick={() => {
                  setProdukt(null);
                  setMessage('');
                  setPhase('scan');
                }}
                className="flex-1 rounded-lg border border-line-strong px-3 py-2 text-[12.5px] font-semibold text-muted"
              >
                Anderer Code
              </button>
              <button
                onClick={() => void speichern()}
                disabled={speichert || !produkt.usable}
                className="flex flex-[1.4] items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-[12.5px] font-semibold text-on-accent disabled:opacity-60"
              >
                {speichert ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Eintragen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document === 'undefined' ? inhalt : createPortal(inhalt, document.body);
}
