import { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  Abschnitt,
  Badge,
  Balken,
  Kapseln,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Ring,
  Seitenkopf,
  Skelett,
  Zeile,
} from '../components/kit/kit';
import PhotoMealSheet from './PhotoMealSheet';
import MealplannerRezeptSheet from './MealplannerRezeptSheet';
import ErfassenSheet, { type MahlzeitId } from './ErfassenSheet';
import type { MealplanerGericht } from './simpleApi';
import { BarcodeSheet } from './BarcodeSheet';
import MealDetailSheet from './MealDetailSheet';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { deleteFood, fetchDay, fetchMonth, shiftYmd, todayYmd, totals, type FoodEntry } from './simpleApi';
import { erfassteTage, kcalByDay, shiftYmdLocal, toYmd } from './analytics';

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

/** Ernährung: eine Zahl führt, drei Makros folgen, dann die Mahlzeiten. */
export default function FoodPage() {
  const { profile, updateProfile } = useAuth();
  const [date, setDate] = useState(todayYmd());
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [monat, setMonat] = useState<FoodEntry[]>([]);
  const [verbrauch, setVerbrauch] = useState<number | null>(null);
  const [trainingDay, setTrainingDay] = useState(false);
  const [laedt, setLaedt] = useState(true);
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
    const neu = Math.max(0, ml);
    void updateProfile({
      dailyWaterLog: { ...wasserLog, [date]: neu },
    } as unknown as Parameters<typeof updateProfile>[0]);
  };

  const gruppen = MAHLZEITEN.map((m) => {
    const liste = entries.filter((e) => mahlzeitVon(e) === m.id);
    return {
      ...m,
      entries: liste,
      kcal: liste.reduce((a, e) => a + (Number(e.calories) || 0), 0),
    };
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

  const { enabled: kiAktiv } = useAiCapabilities();
  const [kiReview, setKiReview] = useState<string | null>(null);
  const [kiLaedt, setKiLaedt] = useState(false);

  /* Tagesreview rechnet die KI, wenn sie verfügbar ist; sonst bleibt die Bilanz. */
  useEffect(() => {
    if (!kiAktiv || sum.kcal <= 0) {
      setKiReview(null);
      return;
    }
    let abgebrochen = false;
    setKiLaedt(true);
    void (async () => {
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
    return () => {
      abgebrochen = true;
    };
    // Bewusst nur an den Summen: die Liste ändert sich sonst bei jedem Laden neu.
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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 12 }}>
        <Skelett hoehe={30} breite="45%" />
        <Skelett hoehe={210} radius={26} />
        <Skelett hoehe={140} radius={18} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Seitenkopf
        augenbraue={istHeute ? 'Heute' : new Date(`${date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}
        titel="Ernährung"
        hinweis={`${trainingDay ? 'Trainingstag' : 'Ruhetag'} · ${entries.length} ${entries.length === 1 ? 'Eintrag' : 'Einträge'}`}
        aktion={
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button type="button" className="p-ikonknopf" onClick={() => setDate(shiftYmd(date, -1))} aria-label="Tag zurück">
              <ChevronLeft size={18} />
            </button>
            {!istHeute ? (
              <Pille onClick={() => setDate(todayYmd())}>Heute</Pille>
            ) : null}
            <button
              type="button"
              className="p-ikonknopf"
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

      {/* Tagesring */}
      <Karte variante="gross">
        <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: 20, alignItems: 'center' }}>
          <Ring wert={sum.kcal} max={zielKcal} groesse={132} dicke={11}>
            <span className="p-ring__zahl" style={{ fontSize: 34 }}>{zahl(Math.abs(offen))}</span>
            <span className="p-ring__einheit">{offen >= 0 ? 'kcal offen' : 'kcal über'}</span>
          </Ring>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                {zahl(sum.kcal)} von {zahl(zielKcal)} kcal
              </span>
              <Badge ton={trainingDay ? 'akzent' : 'neutral'}>{trainingDay ? 'Trainingstag' : 'Ruhetag'}</Badge>
            </div>
            {[
              { label: 'Eiweiß', wert: sum.protein, ziel: zielProtein, farbe: 'var(--makro-protein)' },
              { label: 'Kohlenhydrate', wert: sum.carbs, ziel: zielCarbs, farbe: 'var(--makro-carbs)' },
              { label: 'Fett', wert: sum.fat, ziel: zielFett, farbe: 'var(--makro-fett)' },
            ].map((m) => (
              <div key={m.label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: 'var(--muted)' }}>{m.label}</span>
                  <span style={{ fontWeight: 600 }}>
                    {Math.round(m.wert)}<span style={{ color: 'var(--muted)', fontWeight: 500 }}> / {Math.round(m.ziel)} g</span>
                  </span>
                </div>
                <Balken wert={m.wert} max={m.ziel} farbe={m.farbe} hoehe={6} />
              </div>
            ))}
          </div>
        </div>

        <Knopf
          variante="voll"
          gross
          weit
          style={{ marginTop: 18 }}
          onClick={() => {
            setErfassenMahlzeit(null);
            setErfassenOffen(true);
          }}
        >
          <Plus size={17} /> Essen erfassen
        </Knopf>
      </Karte>

      {/* Wasser */}
      <Karte>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ display: 'grid', placeItems: 'center', width: 42, height: 42, borderRadius: 999, background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <Droplets size={19} />
            </span>
            <div>
              <Kennzahl label="Wasser" wert={(wasser / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} einheit={`/ ${(zielWasser / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Liter`} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <Knopf variante="rand" onClick={() => setzeWasser(wasser - 250)} aria-label="250 ml weniger">
              −250
            </Knopf>
            <Knopf variante="voll" onClick={() => setzeWasser(wasser + 250)}>
              +250 ml
            </Knopf>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <Balken wert={wasser} max={zielWasser} />
        </div>
      </Karte>

      {/* Mahlzeiten */}
      <Abschnitt titel={`Mahlzeiten · ${entries.length}`} aktion={<span style={{ fontSize: 12, color: 'var(--muted)' }}>{zahl(sum.kcal)} kcal</span>} />
      {gruppen.map((g) => {
        const Icon = g.icon;
        return (
          <Karte key={g.id}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: g.entries.length ? 4 : 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <Icon size={17} style={{ color: 'var(--muted)' }} />
                <span style={{ fontSize: 14, fontWeight: 620 }}>{g.label}</span>
                {g.entries.length ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{g.entries.length}</span> : null}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{zahl(g.kcal)} kcal</span>
                <button
                  type="button"
                  className="p-ikonknopf"
                  style={{ width: 32, height: 32 }}
                  onClick={() => {
                    setErfassenMahlzeit((g.id as MahlzeitId) ?? 'lunch');
                    setErfassenOffen(true);
                  }}
                  aria-label={`${g.label} ergänzen`}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            {g.entries.length === 0 ? (
              <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>Noch nichts erfasst.</p>
            ) : (
              g.entries.map((e) => (
                <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setDetailId(e.id)}
                    style={{ flex: 1, minWidth: 0, background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit' }}
                  >
                    <Zeile
                      titel={e.meal || 'Eintrag'}
                      neben={`${Math.round(Number(e.protein) || 0)} g Eiweiß · ${Math.round(Number(e.carbs) || 0)} g KH · ${Math.round(Number(e.fat) || 0)} g Fett`}
                      wert={`${zahl(Number(e.calories) || 0)} kcal`}
                    />
                  </button>
                  <button
                    type="button"
                    className="p-ikonknopf"
                    style={{ width: 34, height: 34, color: 'var(--muted)' }}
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

      {/* Tagesreview */}
      {kiReview || review ? (
        <div className="p-karte p-karte--ki" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span style={{ display: 'grid', placeItems: 'center', width: 34, height: 34, borderRadius: 999, background: 'rgb(255 255 255 / .1)', color: 'var(--akzent-flaeche)', flexShrink: 0 }}>
            <Sparkles size={17} />
          </span>
          <div>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.07em', textTransform: 'uppercase', color: 'var(--ki-muted)' }}>
              {kiReview ? 'Tagesreview · Coach' : 'Tagesbilanz'}
              {kiLaedt ? ' · schreibt …' : ''}
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.45 }}>{kiReview ?? review}</p>
          </div>
        </div>
      ) : null}

      {/* Woche */}
      <Abschnitt titel="Letzte 7 Tage" aktion={<span style={{ fontSize: 12, color: 'var(--muted)' }}>{erfasst} erfasst</span>} />
      <Karte>
        {woche.some((w) => w.wert > 0) ? (
          <Kapseln
            tage={woche}
            schnitt={woche.filter((w) => w.wert > 0).reduce((a, w, _, arr) => a + w.wert / arr.length, 0) || null}
          />
        ) : (
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
            Noch keine erfassten Tage — sobald du isst und einträgst, füllen sich die Balken.
          </p>
        )}
      </Karte>

      {entries.length === 0 ? (
        <Karte>
          <Leer
            symbol={<Utensils size={22} />}
            titel="Noch nichts erfasst"
            text="Foto, Barcode, Suche oder eigene Werte — vier Wege, ein Sheet."
            aktion={
              <Knopf
                variante="voll"
                onClick={() => {
                  setErfassenMahlzeit(null);
                  setErfassenOffen(true);
                }}
              >
                <Plus size={16} /> Erste Mahlzeit
              </Knopf>
            }
          />
        </Karte>
      ) : null}

      {/* Erfassen: Suche, Vorlagen, Rezepte, Eigenes — ein Sheet */}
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
        <BarcodeSheet
          category="lunch"
          date={date}
          onClose={() => setBarcodeOffen(false)}
          onSaved={() => { setBarcodeOffen(false); void laden(); }}
        />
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
