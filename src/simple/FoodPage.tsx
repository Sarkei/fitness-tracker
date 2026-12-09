import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { vorratMonat, vorratPlan, vorratGerichte, vorratGarminHeute } from '@/src/lib/vorladen';
import { vorratVerwerfen as vorratWeg } from '@/src/lib/datenVorrat';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Dumbbell,
  Loader2,
  Moon,
  Plus,
  Sandwich,
  Sun,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import {
  BarRow,
  Card,
  EmptyState,
  GhostButton,
  Heatmap,
  MacroBar,
  PageHeader,
  PrimaryButton,
  ProgressBar,
  Ring,
  SectionTitle,
  Sparkline,
  StatTile,
} from './ui';
import PhotoMealSheet from './PhotoMealSheet';
import MealEditRow from './EditRows';
import MealDetailSheet from './MealDetailSheet';
import MealplannerRezeptSheet from './MealplannerRezeptSheet';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { BarcodeSheet } from './BarcodeSheet';
import { isValidPlan, liegtImFasten, type FastingPlan } from '../lib/fasting';
import { aufSyncFertig } from '../lib/syncStatus';
import {
  addFoodEntry,
  dayKeyOf,
  deleteFood,
  fetchActivePlan,
  fetchMealplannerGerichte,
  fetchMonth,
  formatDay,
  shiftYmd,
  todayYmd,
  totals,
  type FoodEntry,
  type MealplanerGericht,
} from './simpleApi';
import {
  dayLabelShort,
  erfassteTage,
  kcalByDay,
  kcalDurchschnitt,
  shiftYmdLocal,
  toYmd,
} from './analytics';

const MEALS = [
  { id: 'breakfast', label: 'Frühstück', hours: '06–10', icon: Coffee, match: /fr(ü|u)hst|breakfast/i },
  { id: 'lunch', label: 'Mittag', hours: '11–15', icon: Sun, match: /mittag|lunch/i },
  { id: 'dinner', label: 'Abend', hours: '17–21', icon: Utensils, match: /abend|dinner|abendessen/i },
  { id: 'snack', label: 'Snacks', hours: 'zwischendurch', icon: Sandwich, match: /snack|zwischen/i },
];

const CATEGORY_ALIASES: Record<string, string> = {
  breakfast: 'breakfast',
  fruehstueck: 'breakfast',
  lunch: 'lunch',
  mittag: 'lunch',
  dinner: 'dinner',
  abend: 'dinner',
  snack: 'snack',
};

function bucketOf(entry: FoodEntry): string {
  const category = CATEGORY_ALIASES[String(entry.category ?? '').toLowerCase()];
  if (category) return category;
  const meal = String(entry.meal ?? '');
  const hit = MEALS.find((item) => item.match.test(meal));
  return hit?.id ?? 'snack';
}

export default function FoodPage() {
  const { profile } = useAuth();
  const [date, setDate] = useState(todayYmd());
  /** Tagesleiste: darin wird der gewählte Tag automatisch in den Blick gescrollt. */
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [monat, setMonat] = useState<FoodEntry[]>([]);
  /**
   * Kalorienverbrauch von der Uhr. `gesamt` ist Grundumsatz plus Aktivitaet und
   * waechst ueber den Tag — das Tagesziel richtet sich danach, sobald Garmin
   * verbunden ist (Tims Vorgabe: Markierung statt fixem Ziel).
   */
  const [verbrauch, setVerbrauch] = useState<{
    aktiv: number;
    gesamt: number | null;
    passiv: number | null;
    schnitt: number | null;
  } | null>(null);
  const [trainingDay, setTrainingDay] = useState(false);
  /** 30-Tage-Verbrauch je Tag (Grundumsatz + Aktivität) für die Wochenbilanz. */
  const [wochenVerbrauch, setWochenVerbrauch] = useState<
    Array<{ date: string; total: number; aktiv?: number | null; passiv?: number | null }>
  >([]);
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  /** Eintrag, dessen Löschung bestätigt werden soll. */
  const [loeschKandidat, setLoeschKandidat] = useState<{ id: string; name: string } | null>(null);
  /** Offener Barcode-/QR-Scanner und die Mahlzeit, in die gescannt wird. */
  const [scanFor, setScanFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(true);
  /** Gerichte aus dem verbundenen Mealplanner für die Schnellerfassung. */
  const [gerichte, setGerichte] = useState<MealplanerGericht[]>([]);
  const [schnellBusy, setSchnellBusy] = useState<string | null>(null);
  /** Offene Rezeptkarte aus dem Mealplanner (Klick auf die Vorlage). */
  const [rezeptOffen, setRezeptOffen] = useState<{ gericht: MealplanerGericht; kategorie: string } | null>(null);
  /**
   * Bestandteile des angeklickten Eintrags. Der Klick auf einen Eintrag öffnet
   * dieses Popup — vorher landete man in der Zeilenbearbeitung und sah die
   * einzelnen Posten gar nicht.
   */
  const [detailOffen, setDetailOffen] = useState<{ id: string; name: string } | null>(null);

  const load = useCallback(async () => {
    setLaedt(true);
    /*
     * Beim Datumswechsel den alten Verbrauch wegräumen.
     *
     * Sonst stand beim Blättern auf einen vergangenen Tag erst der Verbrauch
     * des vorher gezeigten Tages im Ring — und weil die Seite mit dem alten
     * Wert weiterrechnete, sah es aus, als gälten die heutigen Kalorien.
     */
    setVerbrauch(null);
    try {
      /*
       * Alle drei Abrufe laufen über den Datenvorrat: Beim App-Start schon
       * geladen, kommt hier sofort ein Wert zurück — kein Zwischenstand mit
       * Fallback-Zahlen mehr (das war das „2.000 → 1.900 kcal").
       */
      const [month, plan, mp] = await Promise.all([
        vorratMonat(),
        vorratPlan(),
        vorratGerichte(),
      ]);
      setMonat(month);
      setEntries(month.filter((e) => toYmd(e.date) === date));
      setGerichte(mp);

      /*
       * Aktivkalorien der Uhr für heute holen. Das Tagesziel enthält den
       * Grundumsatz; die Aktivkalorien kommen obendrauf. Ohne diesen Abruf sieht
       * man an einem Lauftag nicht, warum mehr Kalorien offen sind.
       */
      /*
       * Verbrauch der Uhr für den GEWÄHLTEN Tag holen — nicht für heute.
       *
       * Die Seite kann auf vergangene Tage blättern. Vorher kam immer der
       * heutige Tag zurück: Beim Blick auf gestern stand dort der halbe
       * Verbrauch von heute (Grundumsatz 836 statt 2.614 kcal) und das Budget
       * rechnete mit dem falschen Wert.
       */
      vorratGarminHeute(date)
        .then((r) => {
          const gesamt = r.gesamt ?? null;
          const aktiv = Number(r.aktiv ?? 0);
          if (!r.verbunden || (gesamt == null && aktiv <= 0)) {
            setVerbrauch(null);
            return;
          }
          setVerbrauch({
            aktiv: Math.round(aktiv),
            gesamt: gesamt != null ? Math.round(gesamt) : null,
            passiv: r.passiv != null ? Math.round(r.passiv) : null,
            schnitt: r.schnitt?.gesamt != null ? Math.round(r.schnitt.gesamt) : null,
          });
          /*
           * Der Verlauf kommt bei jedem Aufruf mit (30 Tage mit Grundumsatz und
           * Aktivität). Die Wochenbilanz braucht ihn — ohne diese Zeile hätte
           * sie einen zweiten Request pro Tag ausgelöst.
           */
          if (Array.isArray(r.verlauf) && r.verlauf.length > 0) setWochenVerbrauch(r.verlauf);
        })
        .catch(() => {});

      const key = dayKeyOf(date);
      const day = (plan?.week?.schedule ?? []).find((d) => d.day === key);
      setTrainingDay(Boolean(day && !day.isRest));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Konnte nicht laden.');
    } finally {
      setLaedt(false);
    }
  }, [date]);

  useEffect(() => {
    void load();
    /*
     * Nach einem Garmin-Sync sind Verbrauch und Tageswerte neu — den Vorrat
     * verwerfen, sonst zeigen andere Seiten weiter den alten Stand.
     */
    const ab = aufSyncFertig(() => {
      vorratWeg('garminHeute');
      vorratWeg('garminStats');
      void load();
    });
    return ab;
  }, [load]);

  const sum = totals(entries);
  const goals = (profile?.goals ?? {}) as {
    dailyCalories?: number;
    macros?: { protein?: number; carbs?: number; fat?: number };
    fasting?: FastingPlan;
  };

  /**
   * Fastenplan → welche Mahlzeiten liegen außerhalb des Essensfensters?
   * Bei 20:4 (Essen 16–20 Uhr) sind Frühstück und Mittag gesperrt. Die Zeiten
   * kommen aus der MEALS-Liste, damit Markierung und Anzeige zusammenpassen.
   */
  const fastenSperre = useMemo(() => {
    const plan = goals.fasting;
    const leer = new Map<string, 'gesperrt' | 'teilweise'>();
    if (!plan || !isValidPlan(plan)) return leer;
    const zeitFenster: Record<string, [string, string]> = {
      breakfast: ['06:00', '10:00'],
      lunch: ['11:00', '15:00'],
      dinner: ['17:00', '21:00'],
      snack: ['15:00', '17:00'],
    };
    const karte = new Map<string, 'gesperrt' | 'teilweise'>();
    for (const [id, [von, bis]] of Object.entries(zeitFenster)) {
      const r = liegtImFasten(plan, von, bis);
      if (r.komplett) karte.set(id, 'gesperrt');
      else if (r.teilweise) karte.set(id, 'teilweise');
    }
    return karte;
  }, [goals.fasting]);
  // An Trainingstagen mehr Kalorien und Kohlenhydrate — wie bei MacroBurn.
  const kcalBoost = trainingDay ? 1.12 : 1;
  const carbBoost = trainingDay ? 55 : 0;
  const basisKcal = Math.round(Number(goals.dailyCalories) || 2400);
  const goalProtein = Number(goals.macros?.protein) || 180;
  const goalCarbs = (Number(goals.macros?.carbs) || 240) + carbBoost;
  const goalFat = Number(goals.macros?.fat) || 80;
  /**
   * Gemeinsames Tagesbudget: Ziel (inkl. Trainingszuschlag) plus die heute von der
   * Uhr verbrauchten Aktivkalorien. Ring, „noch übrig" und die Aufschlüsselung
   * müssen dieselbe Zahl verwenden — sonst widersprechen sie sich.
   */
  /*
   * Tagesbudget.
   *
   * Mit Garmin: `gesamt` ist Grundumsatz plus Aktivitaet und waechst ueber den Tag.
   * Das Profilziel dient dann nur noch als Markierung — der Verbrauch der Uhr
   * bestimmt das Budget.
   *
   * Ohne Garmin: wie bisher Profilziel (mit Trainingszuschlag) plus Aktivitaeten
   * aus den Einheiten.
   */
  const garminGesamt = verbrauch?.gesamt ?? null;
  /*
   * Ist das Budget belastbar?
   *
   * Vorher rechnete die Seite sofort mit `basisKcal` (Fallback 2400), bis der
   * Garmin-Abruf zurückkam — sichtbar als Zahl, die kurz nach dem Öffnen sprang.
   * Solange geladen wird, zeigen wir lieber „—“ als eine falsche Zahl.
   */
  const budgetBereit = verbrauch !== null || !laedt;
  const goalKcal =
    garminGesamt != null && garminGesamt > 0
      ? Math.round(garminGesamt)
      : Math.round(basisKcal * kcalBoost) + (verbrauch?.aktiv ?? 0);
  /** Profilziel als reine Markierung — zeigt, wo die Vorgabe lag. */
  const zielMarke = Math.round(basisKcal * kcalBoost);
  const remaining = Math.round(goalKcal - sum.kcal);
  const ueber = sum.kcal > goalKcal;
  const isToday = date === todayYmd();

  const grouped = MEALS.map((meal) => {
    const liste = entries.filter((entry) => bucketOf(entry) === meal.id);
    return {
      ...meal,
      entries: liste,
      kcal: liste.reduce((acc, entry) => acc + (Number(entry.calories) || 0), 0),
      protein: liste.reduce((acc, entry) => acc + (Number(entry.protein) || 0), 0),
    };
  });

  /**
   * Vorlage aus dem Mealplanner — nur für HEUTE und nur die passende Mahlzeit.
   *
   * Der Mealplanner kennt die Slots fruehstueck/mittag/abend/snack; hier heißen sie
   * breakfast/lunch/dinner/snack. Was an einem anderen Tag liegt, wird bewusst
   * ignoriert: die Vorlage gehört zum heutigen Tag.
   */
  const SLOT_ZU_MAHLZEIT: Record<string, string> = {
    fruehstueck: 'breakfast',
    mittag: 'lunch',
    abend: 'dinner',
    mahlzeit: 'dinner', // unspezifischer Eintrag landet beim Abendessen
    snack: 'snack',
  };

  const vorlageProMahlzeit = useMemo(() => {
    const karte = new Map<string, MealplanerGericht>();
    // Nur heute: das Datum der Seite muss der heutige Tag sein.
    if (date !== todayYmd()) return karte;
    // Der Mealplanner liefert tagIndex (Montag = 0); fehlt er, zählt der Wochentagsname.
    const heuteIndex = (new Date().getDay() + 6) % 7;
    const heuteName = new Date().toLocaleDateString('de-DE', { weekday: 'long' }).toLowerCase();
    for (const g of gerichte) {
      const index = (g as { tagIndex?: number }).tagIndex;
      const istHeute =
        typeof index === 'number'
          ? index === heuteIndex
          : String(g.tag ?? '').toLowerCase() === heuteName;
      if (!istHeute) continue;
      const ziel = SLOT_ZU_MAHLZEIT[String(g.mahlzeit ?? '').toLowerCase()] ?? 'dinner';
      if (!karte.has(ziel)) karte.set(ziel, g);
    }
    return karte;
  }, [gerichte, date]);

  // Auswertungen über 30 Tage
  const map = useMemo(() => kcalByDay(monat), [monat]);
  const oKcal = kcalDurchschnitt(monat, 7);
  const erfasst7 = erfassteTage(monat, 7);
  const erfasst30 = erfassteTage(monat, 30);
  const verlauf = Array.from({ length: 14 }, (_, i) => {
    const ymd = shiftYmdLocal(date, -(13 - i));
    return { ymd, kcal: map.get(ymd) ?? 0 };
  });
  const hatVerlauf = verlauf.some((v) => v.kcal > 0);
  const heatmap = Array.from({ length: 84 }, (_, i) => {
    const ymd = shiftYmdLocal(date, -(83 - i));
    return { ymd, value: map.get(ymd) ?? 0 };
  });

  // Mahlzeiten-Verteilung heute
  const verteilung = grouped
    .map((m) => ({ label: m.label, wert: m.kcal }))
    .filter((m) => m.wert > 0);
  const maxVerteilung = Math.max(1, ...verteilung.map((v) => v.wert));

  // Protein pro Kalorie — zeigt, ob genug Eiweiß drin ist
  const proteinProKcal = sum.kcal > 0 ? (sum.protein / sum.kcal) * 100 : 0;

  return (
    <div className="space-y-5 lg:space-y-6">
      <PageHeader
        eyebrow={isToday ? 'Heute' : formatDay(date)}
        title="Ernährung"
        hint={`${entries.length} ${entries.length === 1 ? 'Eintrag' : 'Einträge'} · ${trainingDay ? 'Trainingstag' : 'Ruhetag'} · Ziel ${goalKcal} kcal`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <GhostButton onClick={() => setDate(shiftYmd(date, -1))}>
              <ChevronLeft className="h-3.5 w-3.5" />
            </GhostButton>
            <GhostButton onClick={() => setDate(shiftYmd(date, 1))} disabled={isToday}>
              <ChevronRight className="h-3.5 w-3.5" />
            </GhostButton>
            <PrimaryButton onClick={() => setSheetFor('lunch')}>
              <Camera className="h-4 w-4" /> Erfassen
            </PrimaryButton>
          </div>
        }
      />

      {/* Kennzahlen */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Gegessen"
          value={Math.round(sum.kcal)}
          unit="kcal"
          hint={
            ueber
              ? `${Math.round(sum.kcal - goalKcal).toLocaleString('de-DE')} über Budget`
              : `noch ${remaining.toLocaleString('de-DE')} übrig`
          }
          tone={ueber ? 'warn' : sum.kcal > 0 ? 'accent' : 'muted'}
        />
        <StatTile
          label="Ø 7 Tage"
          value={oKcal || '—'}
          unit={oKcal ? 'kcal' : undefined}
          hint={erfasst7 ? `${erfasst7} von 7 Tagen erfasst` : 'Keine Daten'}
          tone={oKcal > 0 ? 'default' : 'muted'}
        />
        <StatTile
          label="Protein"
          value={Math.round(sum.protein)}
          unit={`/ ${goalProtein} g`}
          hint={proteinProKcal > 0 ? `${proteinProKcal.toFixed(1)} g pro 100 kcal` : 'Noch nichts erfasst'}
          tone={sum.protein >= goalProtein ? 'accent' : sum.protein > 0 ? 'default' : 'muted'}
        />
        <StatTile
          label="Erfasste Tage"
          value={erfasst30}
          unit="von 30"
          hint={erfasst30 >= 25 ? 'Sehr konsequent' : erfasst30 >= 15 ? 'Gute Spur' : 'Luft nach oben'}
          tone={erfasst30 >= 25 ? 'accent' : 'default'}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:items-stretch">
        {/* Tagesring */}
        <Card className="flex min-w-0 flex-col p-5 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                {ueber ? 'Über dem Ziel' : 'Noch übrig'}
              </p>
              <p
                className="text-[22px] font-semibold leading-none tabular-nums"
                style={{ color: ueber ? 'var(--danger)' : undefined }}
              >
                {Math.abs(remaining).toLocaleString('de-DE')}
                <span className="ml-1 text-[11px] font-normal text-[var(--text-muted)]">kcal</span>
              </p>
              {/*
                Kurze Einordnung direkt unter der Zahl. Der Kopf war vorher
                eine Zeile hoch, darunter blieb Leerraum bis zum Ring.
              */}
              <p className="mt-1 text-[10.5px] leading-snug text-[var(--text-muted)]">
                {sum.kcal > 0
                  ? `${Math.round((sum.kcal / Math.max(1, goalKcal)) * 100)} % des Budgets gegessen`
                  : `Budget ${goalKcal.toLocaleString('de-DE')} kcal`}
              </p>
            </div>
            <span
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
                trainingDay
                  ? 'bg-[var(--simple-accent-soft)] text-[var(--simple-accent)]'
                  : 'bg-[var(--border-muted)]/50 text-[var(--text-muted)]'
              }`}
            >
              {trainingDay ? <Dumbbell className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
              {trainingDay ? 'Trainingstag' : 'Ruhetag'}
            </span>
          </div>

          <div className="mt-3 flex flex-1 flex-col items-center justify-center gap-5 sm:flex-row sm:items-center">
            {/* Solange das Budget noch lädt, kein Ring mit Fallback-Zahl. */}
            {budgetBereit ? (
              <Ring value={sum.kcal} max={goalKcal} label="gegessen" unit="kcal" size={148} />
            ) : (
              <div className="flex h-[148px] w-[148px] items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--text-muted)]" />
              </div>
            )}
            <div className="w-full flex-1 space-y-3.5">
              <MacroBar label="Protein" value={sum.protein} max={goalProtein} />
              <MacroBar label="Kohlenhydrate" value={sum.carbs} max={goalCarbs} />
              <MacroBar label="Fett" value={sum.fat} max={goalFat} />
            </div>
          </div>

          {/*
            Tagesbilanz offenlegen. Mit Garmin: Grundumsatz + Aktivitaet = Verbrauch
            der Uhr, das ist das Budget. Ohne: Profilziel als Grundumsatz.
          */}
          {verbrauch && (
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--border-muted)] bg-[var(--background)] px-3 py-2.5">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                  {verbrauch.passiv != null ? 'Grundumsatz' : 'Ziel'}
                </p>
                <p className="mt-0.5 text-[13.5px] font-semibold tabular-nums">
                  {(verbrauch.passiv ?? basisKcal).toLocaleString('de-DE')}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--simple-accent)]">
                  + Aktivität
                </p>
                <p className="mt-0.5 text-[13.5px] font-semibold tabular-nums text-[var(--simple-accent)]">
                  {verbrauch.aktiv.toLocaleString('de-DE')}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
                  Noch offen
                </p>
                <p className="mt-0.5 text-[13.5px] font-semibold tabular-nums">
                  {remaining.toLocaleString('de-DE')}
                </p>
              </div>
            </div>
          )}

          {/* Steigt der Verbrauch ueber den Tag, waechst das Budget mit. */}
          {verbrauch?.gesamt != null && (
            <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--text-muted)]">
              Verbrauch {isToday ? 'heute' : `am ${formatDay(date)}`}{' '}
              {verbrauch.gesamt.toLocaleString('de-DE')} kcal
              {verbrauch.schnitt != null ? ` · Schnitt ${verbrauch.schnitt.toLocaleString('de-DE')} kcal` : ''}
              {' '}· Ziel {zielMarke.toLocaleString('de-DE')} kcal als Markierung
            </p>
          )}

          {trainingDay && (
            <p className="mt-3 rounded-lg bg-[var(--simple-accent-soft)] px-3 py-2 text-[11px] leading-relaxed text-[var(--simple-accent)]">
              Trainingstag: Ziel um 12 % angehoben ({Math.round(goalKcal - (Number(goals.dailyCalories) || 2400))} kcal
              mehr) und {carbBoost} g mehr Kohlenhydrate.
            </p>
          )}

          {verteilung.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-[var(--border-muted)] pt-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Verteilung heute
              </p>
              {verteilung.map((v) => (
                <BarRow key={v.label} label={v.label} value={v.wert} max={maxVerteilung} caption={`${Math.round(v.wert)}`} />
              ))}
            </div>
          )}
        </Card>

        {/* Wochenbilanz: letzte 7 Tage als Liste mit den vier Größen */}
        <Card className="flex min-w-0 flex-col p-5">
          <SectionTitle action={<GhostButton onClick={() => setDate(todayYmd())}>Heute</GhostButton>}>
            Wochenbilanz
          </SectionTitle>
          {/*
            Tims Vorgabe: statt der Balken eine Liste der letzten sieben Tage mit
            Datum, farblich getrennt nach Grundumsatz, Aktivität, Gesamt und
            Konsumiert. Die Zahlen kommen aus `wochenVerbrauch` (30-Tage-Verlauf
            des Garmin-Endpoints) und `map` (erfasste Mahlzeiten je Tag).
          */}
          {(() => {
            /*
             * Neuester Tag oben: Tim liest die Liste vom heutigen Tag aus nach
             * unten. Vorher stand der älteste oben, der heutige am Ende.
             */
            const tage = Array.from({ length: 7 }, (_, i) => shiftYmd(todayYmd(), -i));
            const zeilen = tage.map((ymd) => {
              const v = wochenVerbrauch.find((x) => String(x.date).slice(0, 10) === ymd);
              const grund = v?.passiv != null ? Math.round(Number(v.passiv)) : null;
              const aktiv = v?.aktiv != null ? Math.round(Number(v.aktiv)) : null;
              const gesamt = v?.total != null ? Math.round(Number(v.total)) : null;
              const konsum = Math.round(map.get(ymd) ?? 0);
              const bilanz = gesamt != null && konsum > 0 ? gesamt - konsum : null;
              return { ymd, grund, aktiv, gesamt, konsum, bilanz };
            });
            /*
             * Durchschnitte nur über Tage MIT Einträgen.
             *
             * Über alle sieben Tage gerechnet kam „Ø Gegessen 999" heraus,
             * obwohl an fünf Tagen getrackt wurde — die zwei leeren Tage zogen
             * den Schnitt künstlich nach unten.
             */
            const mitEintrag = zeilen.filter((z) => z.konsum > 0);
            const nEintrag = Math.max(1, mitEintrag.length);
            const summe = {
              grund: zeilen.reduce((a, z) => a + (z.grund ?? 0), 0),
              aktiv: zeilen.reduce((a, z) => a + (z.aktiv ?? 0), 0),
              gesamt: zeilen.reduce((a, z) => a + (z.gesamt ?? 0), 0),
              konsum: zeilen.reduce((a, z) => a + z.konsum, 0),
              konsumSchnitt: mitEintrag.reduce((a, z) => a + z.konsum, 0),
            };
            /*
             * Wochenbilanz nur über abgeschlossene Tage mit Einträgen.
             *
             * Der laufende Tag hat noch nicht seinen vollen Verbrauch — ihn
             * mitzuzählen ergab „15.290 kcal unter dem Verbrauch", obwohl das
             * an zwei leeren Tagen und am laufenden Tag lag.
             */
            const heute0 = todayYmd();
            const bilanzTage = zeilen.filter((z) => z.konsum > 0 && z.ymd !== heute0 && z.bilanz != null);
            const bilanzSumme = bilanzTage.reduce((a, z) => a + (z.bilanz ?? 0), 0);
            const zahl = (v: number | null) =>
              v == null ? '—' : Math.round(v).toLocaleString('de-DE');

            return (
              <div className="mt-1 space-y-2">
                {/* Legende: welche Farbe steht für welche Größe */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[9.5px]">
                  {[
                    { label: 'Grundumsatz', farbe: 'var(--text-muted)' },
                    { label: 'Aktivität', farbe: 'var(--simple-accent)' },
                    { label: 'Gesamt', farbe: 'var(--foreground)' },
                    { label: 'Konsumiert', farbe: 'var(--simple-clay)' },
                  ].map((l) => (
                    <span key={l.label} className="inline-flex items-center gap-1">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ background: l.farbe }}
                      />
                      <span className="text-[var(--text-muted)]">{l.label}</span>
                    </span>
                  ))}
                </div>

                <div className="overflow-hidden rounded-xl border border-[var(--border-muted)]">
                  <table className="w-full text-[11.5px]">
                    <thead>
                      <tr className="border-b border-[var(--border-muted)] text-[9px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        <th className="px-2 py-1.5 text-left font-semibold">Tag</th>
                        <th className="px-1 py-1.5 text-right font-semibold" title="Grundumsatz">Grund</th>
                        <th className="px-1 py-1.5 text-right font-semibold" title="Aktivität">Aktiv</th>
                        <th className="px-1 py-1.5 text-right font-semibold" title="Gesamtverbrauch">Gesamt</th>
                        <th className="px-2 py-1.5 text-right font-semibold" title="Konsumiert">Gegessen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-muted)]">
                      {zeilen.map((z) => {
                        const aktiv0 = z.ymd === date;
                        const ueberZiel = z.bilanz != null && z.bilanz < 0;
                        return (
                          <tr
                            key={z.ymd}
                            onClick={() => setDate(z.ymd)}
                            className={`cursor-pointer transition hover:bg-[var(--border-muted)]/40 ${
                              aktiv0 ? 'bg-[var(--simple-accent-soft)]' : ''
                            }`}
                            title={
                              z.bilanz != null
                                ? `${z.ymd}: ${zahl(z.bilanz)} kcal ${z.bilanz >= 0 ? 'offen' : 'über dem Verbrauch'}`
                                : z.ymd
                            }
                          >
                            <td className="px-2 py-1.5">
                              <span className={aktiv0 ? 'font-semibold text-[var(--simple-accent)]' : ''}>
                                {dayLabelShort(z.ymd)}
                              </span>
                              <span className="ml-1 text-[9.5px] tabular-nums text-[var(--text-muted)]">
                                {z.ymd.slice(8, 10)}.{z.ymd.slice(5, 7)}.
                              </span>
                            </td>
                            <td className="px-1 py-1.5 text-right tabular-nums text-[var(--text-muted)]">
                              {zahl(z.grund)}
                            </td>
                            <td
                              className="px-1 py-1.5 text-right tabular-nums font-medium"
                              style={{ color: 'var(--simple-accent)' }}
                            >
                              {z.aktiv != null ? `+${zahl(z.aktiv)}` : '—'}
                            </td>
                            <td className="px-1 py-1.5 text-right tabular-nums font-semibold">
                              {zahl(z.gesamt)}
                            </td>
                            <td
                              className="px-2 py-1.5 text-right tabular-nums font-semibold"
                              style={{ color: z.konsum > 0 ? 'var(--simple-clay)' : 'var(--text-muted)' }}
                            >
                              {z.konsum > 0 ? zahl(z.konsum) : '—'}
                              {ueberZiel && (
                                <span className="ml-0.5 text-[9px] text-[var(--simple-clay)]">!</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>

                  </table>
                </div>

                {/*
                  Durchschnitt abgesetzt von der Tabelle: eigene Karte mit
                  Abstand und Akzentkante. Vorher stand er als Fusszeile direkt
                  in der Tabelle und war von den Tageszeilen kaum zu trennen.
                */}
                <div
                  className="mt-3 rounded-xl border border-[var(--border-muted)] px-3 py-2.5"
                  style={{
                    borderLeftWidth: 3,
                    borderLeftColor: 'var(--simple-accent)',
                    background: 'var(--simple-accent-soft)',
                  }}
                >
                  <div className="flex items-baseline justify-between">
                    <p className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      Ø pro Tag
                    </p>
                    <p className="text-[9.5px] text-[var(--text-muted)]">
                      {mitEintrag.length} {mitEintrag.length === 1 ? 'Tag' : 'Tage'} mit Einträgen
                    </p>
                  </div>
                  <div className="mt-1.5 grid grid-cols-4 gap-1 text-[11.5px]">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Grund</p>
                      <p className="tabular-nums text-[var(--text-muted)]">{zahl(summe.grund / 7)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Aktiv</p>
                      <p className="tabular-nums font-medium" style={{ color: 'var(--simple-accent)' }}>
                        +{zahl(summe.aktiv / 7)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Gesamt</p>
                      <p className="tabular-nums font-semibold">{zahl(summe.gesamt / 7)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Gegessen</p>
                      <p className="tabular-nums font-semibold" style={{ color: 'var(--simple-clay)' }}>
                        {summe.konsumSchnitt > 0 ? zahl(summe.konsumSchnitt / nEintrag) : '—'}
                      </p>
                    </div>
                  </div>
                </div>

              </div>
            );
          })()}
        </Card>
      </div>

      {/* Mahlzeiten */}
      <div className="grid gap-4 sm:grid-cols-2">
        {grouped.map((meal) => {
          const Icon = meal.icon;
          const anteil = goalKcal > 0 ? Math.round((meal.kcal / goalKcal) * 100) : 0;
          // Vorlage aus dem Mealplanner für genau diese Mahlzeit (nur heute).
          const vorlage = vorlageProMahlzeit.get(meal.id) ?? null;
          // Liegt diese Mahlzeit im Fastenfenster? Dann deutlich markieren.
          const fasten = fastenSperre.get(meal.id) ?? null;
          const gesperrt = fasten === 'gesperrt';
          return (
            <Card
              key={meal.id}
              className={`flex flex-col p-5 ${
                gesperrt ? 'border-[var(--danger)] bg-[var(--danger-soft)]' : ''
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                    gesperrt
                      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'bg-[var(--simple-accent-soft)] text-[var(--simple-accent)]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold ${gesperrt ? 'text-[var(--danger)]' : ''}`}>
                    {meal.label}
                  </p>
                  <p className="text-[10.5px] text-[var(--text-muted)]">
                    {meal.hours}
                    {gesperrt ? ' · Fastenzeit' : fasten === 'teilweise' ? ' · teils Fastenzeit' : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tabular-nums">{Math.round(meal.kcal)}</p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {anteil ? `${anteil} %` : 'kcal'}
                  </p>
                </div>
              </div>

              {meal.entries.length === 0 ? (
                <div className="my-2 flex-1">
                  {vorlage ? (
                    <button
                      type="button"
                      disabled={Boolean(schnellBusy)}
                      onClick={() => setRezeptOffen({ gericht: vorlage, kategorie: meal.id })}
                      className="flex w-full items-center gap-2.5 rounded-xl border border-dashed border-[var(--simple-accent)]/50 bg-[var(--simple-accent-soft)]/40 px-3 py-2.5 text-left transition hover:border-[var(--simple-accent)] disabled:opacity-50"
                      title="Rezept ansehen und eintragen"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--simple-accent)] text-white">
                        {schnellBusy === meal.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        {/* Zweizeilig statt gekürzt: Gerichtnamen sind sonst
                            nach 20 Zeichen abgeschnitten. */}
                        <span className="line-clamp-2 block text-[12.5px] font-semibold leading-snug">{vorlage.titel}</span>
                        <span className="block text-[11px] text-[var(--text-muted)]">
                          aus dem Mealplanner
                          {vorlage.kcal ? ` · ${vorlage.kcal} kcal` : ''}
                          {vorlage.protein ? ` · ${Math.round(vorlage.protein)} P` : ''}
                          {vorlage.carbs ? ` · ${Math.round(vorlage.carbs)} KH` : ''}
                          {vorlage.fat ? ` · ${Math.round(vorlage.fat)} F` : ''}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <p className="py-3 text-center text-[11.5px] text-[var(--text-muted)]">
                      Noch nichts eingetragen
                    </p>
                  )}
                </div>
              ) : (
                <ul className="my-2 flex-1 divide-y divide-[var(--border-muted)]">
                  {meal.entries.map((entry) =>
                    editId === entry.id ? (
                      <MealEditRow
                        key={entry.id}
                        entry={entry}
                        onSaved={() => {
                          setEditId(null);
                          vorratWeg('monat');
                          void load();
                        }}
                        onCancel={() => setEditId(null)}
                      />
                    ) : (
                    <li key={entry.id} className="flex items-center gap-2 py-2">
                      {/* Klick auf den Namen oeffnet die Karte zum Gericht (Zutaten, Portionen). */}
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left transition hover:opacity-80"
                        onClick={() => {
                          const ausPlan = gerichte.find(
                            (g) => g.titel.trim().toLowerCase() === String(entry.meal).trim().toLowerCase(),
                          );
                          if (ausPlan) {
                            setRezeptOffen({ gericht: ausPlan, kategorie: meal.id });
                          } else {
                            /* Bestandteile zeigen: Mengen anpassen, Teile entfernen. */
                            setDetailOffen({ id: entry.id, name: entry.meal });
                          }
                        }}
                        aria-label={`${entry.meal} öffnen`}
                      >
                        <p className="truncate text-[13px]">{entry.meal}</p>
                        <p className="text-[10.5px] text-[var(--text-muted)]">
                          {Math.round(Number(entry.protein) || 0)} P · {Math.round(Number(entry.carbs) || 0)} K ·{' '}
                          {Math.round(Number(entry.fat) || 0)} F
                        </p>
                      </button>
                      <span className="text-[13px] font-semibold tabular-nums">
                        {Math.round(Number(entry.calories) || 0)}
                      </span>
                      <button
                        className="rounded-md p-1 text-[var(--text-muted)] transition hover:text-[var(--simple-clay)]"
                        onClick={() => setLoeschKandidat({ id: entry.id, name: entry.meal })}
                        aria-label="Löschen"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                    ),
                  )}
                </ul>
              )}

              <GhostButton onClick={() => setSheetFor(meal.id)}>
                <Plus className="h-3.5 w-3.5" /> Hinzufügen
              </GhostButton>
            </Card>
          );
        })}
      </div>

      {/* Verlauf */}
      <div className="grid gap-4 lg:grid-cols-3 lg:items-stretch">
        <Card className="flex min-w-0 flex-col p-5 lg:col-span-2">
          <SectionTitle
            action={
              <span className="text-[11px] text-[var(--text-muted)]">
                Ziel {goalKcal} kcal
                {verbrauch?.aktiv ? ` (inkl. ${verbrauch.aktiv} aktiv)` : ''}
              </span>
            }
          >
            Kalorien · 14 Tage
          </SectionTitle>
          {hatVerlauf ? (
            <>
              <Sparkline values={verlauf.map((v) => v.kcal)} goal={goalKcal} height={64} einheit="kcal" minY={0} />
              {/* Tag antippen, um ihn zu laden */}
              <div className="mt-1 flex gap-1 text-[9.5px] text-[var(--text-muted)]">
                {verlauf.map((v, i) => (
                  <button
                    key={v.ymd}
                    type="button"
                    onClick={() => setDate(v.ymd)}
                    className="flex-1 rounded transition hover:bg-[var(--surface-gray)]"
                  >
                    <span className={v.ymd === date ? 'font-semibold text-[var(--simple-accent)]' : ''}>
                      {i % 2 === 0 ? dayLabelShort(v.ymd) : ''}
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                Tippe einen Tag an, um ihn zu öffnen.
              </p>
            </>
          ) : (
            <EmptyState
              icon={<Utensils className="h-6 w-6" />}
              title="Noch kein Verlauf"
              hint="Erfasse ein paar Tage, dann siehst du hier deine Kurve."
            />
          )}
        </Card>

        <Card className="p-5">
          <SectionTitle>Erfassung · 12 Wochen</SectionTitle>
          <Heatmap days={heatmap} weeks={12} />
          <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--text-muted)]">
            Je dunkler, desto mehr Kalorien an dem Tag.
          </p>
        </Card>
      </div>

      {error && <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-600">{error}</p>}

      <ConfirmDialog
        open={Boolean(loeschKandidat)}
        title="Eintrag löschen?"
        message={loeschKandidat ? `„${loeschKandidat.name}" wird aus dem Tag entfernt.` : undefined}
        confirmLabel="Löschen"
        variant="danger"
        onCancel={() => setLoeschKandidat(null)}
        onConfirm={() => loeschKandidat && void remove(loeschKandidat.id)}
      />

      {rezeptOffen && (
        <MealplannerRezeptSheet
          gericht={rezeptOffen.gericht}
          kategorie={rezeptOffen.kategorie}
          datum={date}
          onClose={() => setRezeptOffen(null)}
          onSaved={() => {
            vorratWeg('monat');
            void load();
          }}
        />
      )}

      {sheetFor && (
        <PhotoMealSheet
          date={date}
          initialCategory={sheetFor}
          onClose={() => setSheetFor(null)}
          onSaved={() => {
            vorratWeg('monat');
            void load();
          }}
          onScan={() => {
            const ziel = sheetFor;
            setSheetFor(null);
            setScanFor(ziel);
          }}
        />
      )}

      {detailOffen && (
        <MealDetailSheet
          nutritionId={detailOffen.id}
          mealName={detailOffen.name}
          onClose={() => setDetailOffen(null)}
          onSaved={() => {
            vorratWeg('monat');
            void load();
          }}
        />
      )}

      {scanFor && (
        <BarcodeSheet
          category={scanFor}
          date={date}
          onClose={() => setScanFor(null)}
          onSaved={() => {
            setScanFor(null);
            void load();
          }}
        />
      )}
    </div>
  );

  async function remove(id: string) {
    try {
      await deleteFood(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Löschen fehlgeschlagen.');
    } finally {
      setLoeschKandidat(null);
    }
  }
}
