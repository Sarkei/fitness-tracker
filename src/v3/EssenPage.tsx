/**
 * EssenPage — Ernährung, Gestaltungsschicht 3.0.
 *
 * Ein Held (offene Kalorien im Ring), darunter Makros, Wasser, Mahlzeiten und
 * die sieben Tage. Erfassen läuft unverändert über ErfassenSheet/Rezept/Foto/
 * Barcode; nur die Fläche ist neu.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  Droplets,
  Plus,
  Sandwich,
  Sparkles,
  Sun,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { useAiCapabilities } from '../lib/AiCapabilitiesContext';
import { api } from '../lib/api';
import { vorratGarminHeute, vorratMonat, vorratPlan } from '@/src/lib/vorladen';
import { vorratSync } from '@/src/lib/datenVorrat';
import PhotoMealSheet from '../simple/PhotoMealSheet';
import MealplannerRezeptSheet from '../simple/MealplannerRezeptSheet';
import ErfassenSheet, { type MahlzeitId } from '../simple/ErfassenSheet';
import type { MealplanerGericht } from '../simple/simpleApi';
import MealDetailSheet from '../simple/MealDetailSheet';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { deleteFood, fetchDay, shiftYmd, todayYmd, totals, type FoodEntry } from '../simple/simpleApi';
import { erfassteTage, kcalByDay, shiftYmdLocal } from '../simple/analytics';
import { Abschnitt, Badge, Balken, Karte, Kopf, Kennzahl, Leer, Ring, Skelett, tick } from './kit';

/* Barcode-Decoder (ZXing, ~1,3 MB Quellcode) erst beim Oeffnen des Scanners —
   im Startpaket kostete er jeden Kaltstart mit. */
const BarcodeSheet = lazy(() =>
  import('../simple/BarcodeSheet').then((m) => ({ default: m.BarcodeSheet })),
);

const MAHLZEITEN = [
  { id: 'breakfast', label: 'Frühstück', icon: Coffee, match: /fr(ü|u)hst|breakfast/i },
  { id: 'lunch', label: 'Mittag', icon: Sun, match: /mittag|lunch/i },
  { id: 'dinner', label: 'Abend', icon: Utensils, match: /abend|dinner/i },
  { id: 'snack', label: 'Snacks', icon: Sandwich, match: /snack|zwischen/i },
];

const CATEGORY_ALIASES: Record<string, string> = {
  breakfast: 'breakfast', fruehstueck: 'breakfast',
  lunch: 'lunch', mittag: 'lunch',
  dinner: 'dinner', abend: 'dinner', abendessen: 'dinner',
  snack: 'snack',
};

function mahlzeitVon(e: FoodEntry): string {
  const kat = CATEGORY_ALIASES[String(e.category ?? '').toLowerCase()];
  if (kat) return kat;
  const treffer = MAHLZEITEN.find((m) => m.match.test(String(e.meal ?? '')));
  return treffer?.id ?? 'snack';
}

function zahl(v: number): string {
  return Math.round(v).toLocaleString('de-DE');
}

export default function EssenPage() {
  const { profile, updateProfile } = useAuth();
  const [date, setDate] = useState(todayYmd());
  /* Erster Anstrich aus dem Vorrat — der Wechsel zurück auf „Essen" steht sofort. */
  const [entries, setEntries] = useState<FoodEntry[]>(() => {
    const alle = vorratSync<FoodEntry[]>('monat');
    return alle ? alle.filter((e) => String(e.date).slice(0, 10) === date) : [];
  });
  const [monat, setMonat] = useState<FoodEntry[]>(() => vorratSync<FoodEntry[]>('monat') ?? []);
  const [verbrauch, setVerbrauch] = useState<number | null>(null);
  const [trainingDay, setTrainingDay] = useState(false);
  const [laedt, setLaedt] = useState(() => !vorratSync('monat'));
  const [erfassenOffen, setErfassenOffen] = useState(false);
  const [erfassenMahlzeit, setErfassenMahlzeit] = useState<MahlzeitId | null>(null);
  const [rezept, setRezept] = useState<{ gericht: MealplanerGericht; mahlzeit: MahlzeitId } | null>(null);
  const [fotoOffen, setFotoOffen] = useState(false);
  const [barcodeOffen, setBarcodeOffen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [loeschen, setLoeschen] = useState<{ id: string; name: string } | null>(null);

  const laden = useCallback(async () => {
    try {
      const [tag, alle, garmin, plan] = await Promise.allSettled([
        fetchDay(date),
        vorratMonat(),
        vorratGarminHeute(date),
        vorratPlan(),
      ]);
      if (tag.status === 'fulfilled') setEntries(tag.value);
      if (alle.status === 'fulfilled') setMonat(alle.value);
      if (garmin.status === 'fulfilled' && garmin.value.verbunden !== false) {
        setVerbrauch(garmin.value.gesamt != null && garmin.value.gesamt > 0 ? Math.round(garmin.value.gesamt) : null);
      }
      if (plan.status === 'fulfilled' && plan.value) {
        const key = new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
        const tagPlan = (plan.value.week?.schedule ?? []).find((d) => d.day === key);
        setTrainingDay(Boolean(tagPlan && !tagPlan.isRest));
      }
    } finally {
      setLaedt(false);
    }
  }, [date]);

  useEffect(() => {
    void laden();
  }, [laden]);

  const sum = totals(entries);
  const goals = (profile?.goals ?? {}) as {
    dailyCalories?: number;
    macros?: { protein?: number; carbs?: number; fat?: number };
    dailyWater?: number;
  };
  const zuschlag = trainingDay ? 1.12 : 1;
  const karboZuschlag = trainingDay ? 55 : 0;
  const basisKcal = Math.round((Number(goals.dailyCalories) || 2400) * zuschlag);
  const zielKcal = verbrauch ?? basisKcal;
  const zielProtein = Number(goals.macros?.protein) || 180;
  const zielCarbs = (Number(goals.macros?.carbs) || 240) + karboZuschlag;
  const zielFett = Number(goals.macros?.fat) || 80;
  const zielWasser = Number(goals.dailyWater) || 2000;

  const istHeute = date === todayYmd();
  const offen = Math.round(zielKcal - sum.kcal);

  const wasserLog = ((profile as unknown as { dailyWaterLog?: Record<string, number> } | null)?.dailyWaterLog ?? {}) as Record<string, number>;
  const wasser = Number(wasserLog[date] ?? 0);

  const setzeWasser = (ml: number) => {
    tick(6);
    void updateProfile({
      dailyWaterLog: { ...wasserLog, [date]: Math.max(0, ml) },
    } as unknown as Parameters<typeof updateProfile>[0]);
  };

  const gruppen = MAHLZEITEN.map((m) => {
    const liste = entries.filter((e) => mahlzeitVon(e) === m.id);
    return { ...m, entries: liste, kcal: liste.reduce((a, e) => a + (Number(e.calories) || 0), 0) };
  });

  const kcalProTag = useMemo(() => kcalByDay(monat), [monat]);
  const woche = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const ymd = shiftYmdLocal(date, -(6 - i));
        const label = new Date(`${ymd}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short' }).slice(0, 2);
        return { ymd, label, wert: kcalProTag.get(ymd) ?? 0, istHeute: ymd === date };
      }),
    [date, kcalProTag],
  );
  const erfasst = erfassteTage(monat, 7);
  const wochenMax = Math.max(...woche.map((w) => w.wert), 1);

  const { enabled: kiAktiv } = useAiCapabilities();
  const [kiReview, setKiReview] = useState<string | null>(null);
  const [kiLaedt, setKiLaedt] = useState(false);

  useEffect(() => {
    if (!kiAktiv || sum.kcal <= 0) {
      setKiReview(null);
      return;
    }
    let abgebrochen = false;
    /*
     * Die Bilanz ist ein LLM-Aufruf von mehreren Sekunden. Sie lief bisher
     * sofort beim Öffnen und blockierte den ersten Anstrich mit. Jetzt erst,
     * wenn die Seite steht und der Browser Luft hat.
     */
    const starte = () => void (async () => {
      if (abgebrochen) return;
      setKiLaedt(true);
      try {
        const data = await api<{ text?: string }>('/api/ai/daily-nutrition-review', {
          method: 'POST',
          body: JSON.stringify({
            date,
            locale: 'de',
            adjustedCalorieTarget: zielKcal,
            baseCalorieTarget: basisKcal,
            activeBurnToday: verbrauch ?? 0,
            targetMacros: { protein: zielProtein, carbs: zielCarbs, fat: zielFett },
            consumed: { calories: sum.kcal, protein: sum.protein, carbs: sum.carbs, fat: sum.fat },
            meals: entries.map((e) => ({
              meal: e.meal,
              category: mahlzeitVon(e),
              calories: Number(e.calories) || 0,
              protein: Number(e.protein) || 0,
              carbs: Number(e.carbs) || 0,
              fat: Number(e.fat) || 0,
            })),
            goalType: 'maintain',
          }),
        });
        if (!abgebrochen) setKiReview(data.text?.trim() || null);
      } catch {
        if (!abgebrochen) setKiReview(null);
      } finally {
        if (!abgebrochen) setKiLaedt(false);
      }
    })();

    const auftrag =
      typeof window.requestIdleCallback === 'function'
        ? window.requestIdleCallback(starte, { timeout: 2500 })
        : window.setTimeout(starte, 600);

    return () => {
      abgebrochen = true;
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(auftrag);
      window.clearTimeout(auftrag);
    };
  }, [kiAktiv, date, sum.kcal, sum.protein, sum.carbs, sum.fat, zielKcal, basisKcal, zielProtein, zielCarbs, zielFett, verbrauch]);

  const review = useMemo(() => {
    if (sum.kcal === 0) return null;
    const teile: string[] = [];
    if (sum.protein < zielProtein * 0.8) teile.push(`${Math.round(zielProtein - sum.protein)} g Eiweiß fehlen noch`);
    if (offen < -200) teile.push(`${zahl(Math.abs(offen))} kcal über dem Budget`);
    else if (offen > 400) teile.push(`noch ${zahl(offen)} kcal offen`);
    if (wasser < zielWasser * 0.5) teile.push(`${(zielWasser - wasser) / 1000} l Wasser fehlen`);
    if (!teile.length) return 'Tagesbilanz passt: Eiweiß, Kalorien und Wasser sind im Rahmen.';
    return `${teile.join(' · ')}.`;
  }, [sum, zielProtein, offen, wasser, zielWasser]);

  if (laedt) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
        <Skelett hoehe={30} breite="45%" />
        <Skelett hoehe={230} radius={34} />
        <Skelett hoehe={110} radius={26} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Kopf
        augenbraue={
          istHeute
            ? 'Heute'
            : new Date(`${date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
        }
        titel="Ernährung"
        hinweis={`${trainingDay ? 'Trainingstag' : 'Ruhetag'} · ${entries.length} ${entries.length === 1 ? 'Eintrag' : 'Einträge'}`}
        aktion={
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="a-ikonknopf"
              onClick={() => setDate(shiftYmd(date, -1))}
              aria-label="Tag zurück"
            >
              <ChevronLeft size={18} />
            </button>
            {!istHeute ? (
              <button type="button" className="a-chip" onClick={() => setDate(todayYmd())}>
                Heute
              </button>
            ) : null}
            <button
              type="button"
              className="a-ikonknopf"
              onClick={() => setDate(shiftYmd(date, 1))}
              aria-label="Tag vor"
              disabled={istHeute}
              style={istHeute ? { opacity: 0.35 } : undefined}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        }
      />

      {/* ------------------------------------------------------------ Held */}
      <Karte variante="held" verzoegerung={0.02}>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr)', gap: 18, alignItems: 'center' }}>
          <Ring
            wert={sum.kcal}
            max={zielKcal}
            groesse={140}
            dicke={11}
            verlauf="sonne"
            ariaLabel={`${zahl(sum.kcal)} von ${zahl(zielKcal)} Kilokalorien`}
          >
            <span className="a-ring__zahl" style={{ fontSize: 38 }}>{zahl(Math.abs(offen))}</span>
            <span className="a-ring__einheit">{offen >= 0 ? 'kcal offen' : 'kcal über'}</span>
          </Ring>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 9, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 12.5, color: 'var(--a-muted)' }}>
                {zahl(sum.kcal)} von {zahl(zielKcal)} kcal
              </span>
              <Badge ton={trainingDay ? 'mint' : 'still'}>{trainingDay ? 'Trainingstag' : 'Ruhetag'}</Badge>
            </div>
            {[
              { label: 'Eiweiß', wert: sum.protein, ziel: zielProtein, farbe: 'var(--makro-protein)' },
              { label: 'Kohlenhydrate', wert: sum.carbs, ziel: zielCarbs, farbe: 'var(--makro-carbs)' },
              { label: 'Fett', wert: sum.fat, ziel: zielFett, farbe: 'var(--makro-fett)' },
            ].map((m) => (
              <div key={m.label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: 'var(--a-muted)' }}>{m.label}</span>
                  <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                    {Math.round(m.wert)}
                    <span style={{ color: 'var(--a-muted)', fontWeight: 500 }}> / {Math.round(m.ziel)} g</span>
                  </span>
                </div>
                <Balken wert={m.wert} max={m.ziel} farbe={m.farbe} hoehe={6} ariaLabel={m.label} />
              </div>
            ))}
          </div>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.985 }}
          className="a-knopf a-knopf--voll a-knopf--gross a-knopf--weit"
          onClick={() => {
            tick(10);
            setErfassenMahlzeit(null);
            setErfassenOffen(true);
          }}
        >
          <Plus size={17} /> Essen erfassen
        </motion.button>
      </Karte>

      {/* --------------------------------------------------------- Wasser */}
      <Karte verzoegerung={0.06}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 42,
              height: 42,
              borderRadius: '50%',
              background: 'var(--a-cyan-weich)',
              color: 'var(--a-cyan)',
              flexShrink: 0,
            }}
          >
            <Droplets size={19} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Kennzahl
              label="Wasser"
              wert={(wasser / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })}
              einheit={`/ ${(zielWasser / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} l`}
            />
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button type="button" className="a-knopf a-knopf--rand" onClick={() => setzeWasser(wasser - 250)} aria-label="250 ml weniger">
              −250
            </button>
            <button type="button" className="a-knopf a-knopf--voll" onClick={() => setzeWasser(wasser + 250)}>
              +250
            </button>
          </div>
        </div>
        <Balken wert={wasser} max={zielWasser} hoehe={8} ariaLabel="Wasser" />
      </Karte>

      {/* ------------------------------------------------------ Mahlzeiten */}
      <Abschnitt
        titel={`Mahlzeiten · ${entries.length}`}
        aktion={<span style={{ fontSize: 12, color: 'var(--a-muted)' }}>{zahl(sum.kcal)} kcal</span>}
      />

      {gruppen.map((g, index) => {
        const Icon = g.icon;
        return (
          <Karte key={g.id} verzoegerung={0.08 + index * 0.03} style={{ gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 34,
                  height: 34,
                  borderRadius: 12,
                  background: 'var(--a-flaeche-2)',
                  color: 'var(--a-muted)',
                  flexShrink: 0,
                }}
              >
                <Icon size={16} />
              </span>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 620 }}>
                {g.label}
                {g.entries.length ? (
                  <span style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 500, color: 'var(--a-muted)' }}>
                    {g.entries.length}
                  </span>
                ) : null}
              </span>
              <span style={{ fontSize: 12.5, color: 'var(--a-muted)', fontVariantNumeric: 'tabular-nums' }}>
                {zahl(g.kcal)} kcal
              </span>
              <button
                type="button"
                className="a-ikonknopf"
                style={{ width: 34, height: 34 }}
                onClick={() => {
                  tick(6);
                  setErfassenMahlzeit((g.id as MahlzeitId) ?? 'lunch');
                  setErfassenOffen(true);
                }}
                aria-label={`${g.label} ergänzen`}
              >
                <Plus size={16} />
              </button>
            </div>

            {g.entries.length === 0 ? (
              <p className="a-leise" style={{ margin: 0, paddingLeft: 44 }}>Noch nichts erfasst.</p>
            ) : (
              g.entries.map((e) => (
                <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 44 }}>
                  <button
                    type="button"
                    onClick={() => setDetailId(e.id)}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      background: 'none',
                      border: 0,
                      padding: '8px 0',
                      textAlign: 'left',
                      cursor: 'pointer',
                      color: 'inherit',
                      borderBottom: '1px solid var(--a-linie)',
                    }}
                  >
                    <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 540, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {e.meal || 'Eintrag'}
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 620, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                        {zahl(Number(e.calories) || 0)} kcal
                      </span>
                    </span>
                    <span className="a-leise" style={{ display: 'block', fontSize: 11 }}>
                      {Math.round(Number(e.protein) || 0)} g Eiweiß · {Math.round(Number(e.carbs) || 0)} g KH ·{' '}
                      {Math.round(Number(e.fat) || 0)} g Fett
                    </span>
                  </button>
                  <button
                    type="button"
                    className="a-ikonknopf"
                    style={{ width: 34, height: 34, color: 'var(--a-muted)', border: 0, background: 'transparent' }}
                    onClick={() => setLoeschen({ id: e.id, name: e.meal })}
                    aria-label={`${e.meal} löschen`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))
            )}
          </Karte>
        );
      })}

      {/* ----------------------------------------------------- Tagesreview */}
      {kiReview || review ? (
        <div
          style={{
            display: 'flex',
            gap: 12,
            alignItems: 'flex-start',
            padding: 16,
            borderRadius: 'var(--a-r-lg)',
            border: '1px solid var(--a-linie)',
            background:
              'radial-gradient(120% 120% at 0% 0%, var(--a-violett-weich), transparent 60%), var(--a-flaeche-2)',
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 34,
              height: 34,
              borderRadius: '50%',
              background: 'var(--a-violett-weich)',
              color: 'var(--a-violett)',
              flexShrink: 0,
            }}
          >
            <Sparkles size={16} />
          </span>
          <div>
            <p className="a-ueber" style={{ margin: 0 }}>
              {kiReview ? 'Tagesreview · Coach' : 'Tagesbilanz'}
              {kiLaedt ? ' · schreibt …' : ''}
            </p>
            <p style={{ margin: '5px 0 0', fontSize: 14, lineHeight: 1.45 }}>{kiReview ?? review}</p>
          </div>
        </div>
      ) : null}

      {/* ------------------------------------------------------- Woche */}
      <Abschnitt
        titel="Letzte 7 Tage"
        aktion={<span style={{ fontSize: 12, color: 'var(--a-muted)' }}>{erfasst} erfasst</span>}
      />
      <Karte verzoegerung={0.2}>
        {woche.some((w) => w.wert > 0) ? (
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 120 }}>
            {woche.map((w) => (
              <div key={w.ymd} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 9.5, color: 'var(--a-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  {w.wert > 0 ? Math.round(w.wert / 100) / 10 : ''}
                </span>
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(4, (w.wert / wochenMax) * 78)}px` }}
                  transition={{ type: 'spring', stiffness: 90, damping: 18 }}
                  style={{
                    width: '100%',
                    maxWidth: 26,
                    borderRadius: 8,
                    background: w.istHeute ? 'var(--a-verlauf-held)' : 'var(--a-flaeche-3)',
                  }}
                />
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: w.istHeute ? 700 : 500,
                    color: w.istHeute ? 'var(--a-ink)' : 'var(--a-muted)',
                  }}
                >
                  {w.label}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="a-leise" style={{ margin: 0 }}>
            Noch keine erfassten Tage — sobald du isst und einträgst, füllen sich die Balken.
          </p>
        )}
      </Karte>

      {entries.length === 0 ? (
        <Karte verzoegerung={0.22}>
          <Leer
            symbol={<Utensils size={22} />}
            titel="Noch nichts erfasst"
            text="Foto, Barcode, Suche oder eigene Werte — vier Wege, ein Sheet."
            aktion={
              <button
                type="button"
                className="a-knopf a-knopf--voll"
                onClick={() => {
                  setErfassenMahlzeit(null);
                  setErfassenOffen(true);
                }}
              >
                <Plus size={16} /> Erste Mahlzeit
              </button>
            }
          />
        </Karte>
      ) : null}

      <ErfassenSheet
        offen={erfassenOffen}
        date={date}
        startMahlzeit={erfassenMahlzeit ?? undefined}
        onClose={() => {
          setErfassenOffen(false);
          setErfassenMahlzeit(null);
        }}
        onSaved={() => {
          setErfassenOffen(false);
          setErfassenMahlzeit(null);
          void laden();
        }}
        onFoto={() => {
          setErfassenOffen(false);
          setFotoOffen(true);
        }}
        onBarcode={() => {
          setErfassenOffen(false);
          setBarcodeOffen(true);
        }}
        onRezept={(gericht, mahlzeitId) => {
          setErfassenOffen(false);
          setRezept({ gericht, mahlzeit: mahlzeitId });
        }}
      />

      {rezept ? (
        <MealplannerRezeptSheet
          gericht={rezept.gericht}
          kategorie={rezept.mahlzeit}
          datum={date}
          onClose={() => setRezept(null)}
          onSaved={() => {
            setRezept(null);
            void laden();
          }}
        />
      ) : null}

      {fotoOffen ? (
        <PhotoMealSheet
          date={date}
          onClose={() => setFotoOffen(false)}
          onSaved={() => { setFotoOffen(false); void laden(); }}
          onScan={() => { setFotoOffen(false); setBarcodeOffen(true); }}
        />
      ) : null}

      {barcodeOffen ? (
        <Suspense fallback={null}>
          <BarcodeSheet
            category="lunch"
            date={date}
            onClose={() => setBarcodeOffen(false)}
            onSaved={() => { setBarcodeOffen(false); void laden(); }}
          />
        </Suspense>
      ) : null}

      {detailId ? (
        <MealDetailSheet
          nutritionId={detailId}
          mealName={entries.find((e) => e.id === detailId)?.meal ?? 'Eintrag'}
          onClose={() => setDetailId(null)}
          onSaved={() => { setDetailId(null); void laden(); }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(loeschen)}
        title="Eintrag löschen?"
        message={loeschen ? `„${loeschen.name}" wird aus diesem Tag entfernt.` : undefined}
        confirmLabel="Löschen"
        variant="danger"
        onCancel={() => setLoeschen(null)}
        onConfirm={() => {
          const ziel = loeschen;
          setLoeschen(null);
          if (!ziel) return;
          void deleteFood(ziel.id).then(() => void laden());
        }}
      />
    </div>
  );
}
