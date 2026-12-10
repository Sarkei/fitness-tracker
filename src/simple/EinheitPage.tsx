/**
 * Detailseite einer Einheit — als normale Seite, nicht als Vollbild.
 *
 * Tim will Header und Navigation sehen wie auf jeder anderen Seite. Dafür wird
 * die Route /einheit/:id benutzt; die Seite liegt im normalen Layout.
 *
 * Diagramme statt Einzelwerte: Garmin liefert je Einheit feine Zeitreihen
 * (Puls, Pace, Höhe, Kadenz, Leistung, Body Battery). Die werden hier als
 * Verlauf gezeichnet — aus einer Zahl wie „Puls Ø 170" kann man nichts ablesen,
 * aus dem Verlauf sieht man, wo es hochging.
 */

import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Clock,
  Heart,
  Loader2,
  MapPin,
  Mountain,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { api } from '@/src/lib/api';
import {
  Balken,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Seitenkopf,
  Skelett,
} from '@/src/components/kit/kit';
import RouteKarte from './RouteKarte';

type Punkt = {
  t: number;
  hr?: number;
  speed?: number;
  elevation?: number;
  cadence?: number;
  power?: number;
  bodyBattery?: number;
  temperature?: number;
  distance?: number;
};

type Einheit = {
  id: string;
  name?: string | null;
  type?: string | null;
  date?: string | null;
  start_date_local?: string | null;
  distance?: number | null;
  moving_time?: number | null;
  elapsed_time?: number | null;
  avg_hr?: number | null;
  max_hr?: number | null;
  calories?: number | null;
  total_elevation_gain?: number | null;
  average_speed?: number | null;
  source?: string | null;
};

/**
 * Zusatz-Auswertung aus Garmin Connect (`/detail`).
 * Alle Felder sind optional — was die Uhr nicht aufgezeichnet hat, fehlt.
 */
type GarminDetail = {
  zonenHerz?: Array<{ zone: number; abBpm: number; sekunden: number }>;
  zonenLeistung?: Array<{ zone: number; abWatt: number; sekunden: number }>;
  runden?: Array<{
    nummer: number;
    distanzKm: number | null;
    dauerMin: number | null;
    avgHr: number | null;
    avgPower: number | null;
    aufstiegM: number | null;
  }>;
  effekt?: {
    aerob: number | null;
    anaerob: number | null;
    label: string | null;
    belastung: number | null;
    intensitaetsMinuten: { moderat: number | null; intensiv: number | null } | null;
  };
  leistung?: {
    durchschnitt: number | null;
    normalisiert: number | null;
    maximum: number | null;
    best20Min: number | null;
    arbeitKj: number | null;
  };
  kadenz?: { durchschnitt: number | null; maximum: number | null };
  hoehe?: { aufstiegM: number | null; abstiegM: number | null; maxM: number | null; minM: number | null };
  tempo?: { avgKmh: number | null; maxKmh: number | null };
  material?: string | null;
  ort?: string | null;
  beschreibung?: string | null;
};

/** Typbezeichnung auf Deutsch. */
function typLabel(typ?: string | null): string {
  const t = String(typ ?? '').toLowerCase();
  const tabelle: Record<string, string> = {
    running: 'Laufen', trail_running: 'Trailrunning', treadmill_running: 'Laufband',
    walking: 'Gehen', hiking: 'Wandern', cycling: 'Radfahren', indoor_cycling: 'Indoor-Rad',
    swimming: 'Schwimmen', strength_training: 'Krafttraining', cardio_training: 'Cardio',
    yoga: 'Yoga', rowing: 'Rudern', elliptical: 'Crosstrainer', other: 'Sonstige',
  };
  return tabelle[t] ?? (typ ? String(typ) : 'Einheit');
}

function dauerText(sekunden?: number | null): string {
  if (sekunden == null || !Number.isFinite(sekunden) || sekunden <= 0) return '—';
  const h = Math.floor(sekunden / 3600);
  const m = Math.round((sekunden % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function zeitText(sekunden: number): string {
  const m = Math.floor(sekunden / 60);
  const s = Math.round(sekunden % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Liniendiagramm mit Achsenbeschriftung.
 *
 * Bewusst handgebaut statt Bibliothek: die Seite braucht nur Linien, und eine
 * Chart-Bibliothek würde das Bundle für ein paar Kurven um ein Vielfaches
 * vergrößern.
 */
function Linie({
  werte,
  farbe,
  einheit,
  hoehe = 130,
  formatWert,
  xLabels,
  zeiten,
}: {
  werte: Array<number | null>;
  farbe: string;
  einheit?: string;
  hoehe?: number;
  formatWert?: (v: number) => string;
  xLabels?: [string, string];
  /**
   * Zeitmarke je Messpunkt in Sekunden seit Start. Damit lassen sich
   * Zwischenmarkierungen auf der X-Achse beschriften und beim Antippen der
   * genaue Zeitpunkt anzeigen.
   */
  zeiten?: number[];
}) {
  /** Angetippter bzw. ueberfahrener Messpunkt (Index), null wenn keiner. */
  const [aktiv, setAktiv] = useState<number | null>(null);

  const echte = werte.filter((v): v is number => v != null && Number.isFinite(v));
  if (echte.length < 2) {
    return (
      <p className="py-6 text-center text-[11.5px] text-[var(--muted)]">
        Für dieses Diagramm liegen keine Werte vor.
      </p>
    );
  }

  const min = Math.min(...echte);
  const max = Math.max(...echte);
  // Etwas Luft, damit die Linie nicht am Rand klebt.
  const polster = (max - min) * 0.1 || Math.max(1, max * 0.05);
  const lo = Math.max(0, min - polster);
  const hi = max + polster;

  const w = 300;
  const h = hoehe;
  const schritt = w / Math.max(1, werte.length - 1);
  const y = (v: number) => h - ((v - lo) / (hi - lo || 1)) * h;

  // Lücken (null) überspringen: der Pfad wird in Abschnitte geteilt.
  const abschnitte: string[] = [];
  let aktuell: string[] = [];
  werte.forEach((v, i) => {
    if (v == null || !Number.isFinite(v)) {
      if (aktuell.length > 1) abschnitte.push(aktuell.join(' '));
      aktuell = [];
      return;
    }
    aktuell.push(`${(i * schritt).toFixed(2)},${y(v).toFixed(2)}`);
  });
  if (aktuell.length > 1) abschnitte.push(aktuell.join(' '));

  const zeige = formatWert ?? ((v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : v.toFixed(1)));

  /* ---- Zeitachse: Zwischenmarkierungen und Abfrage per Tippen ---- */

  /** Sekunden als m:ss oder h:mm:ss. */
  const alsZeit = (sek: number) => {
    const x = Math.max(0, Math.round(sek));
    const hh = Math.floor(x / 3600);
    const mm = Math.floor((x % 3600) / 60);
    const ss = x % 60;
    return hh > 0
      ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
      : `${mm}:${String(ss).padStart(2, '0')}`;
  };

  const hatZeiten = Array.isArray(zeiten) && zeiten.length === werte.length;
  /* Vier Marken auf der Zeitachse: Start, zwei Zwischenwerte, Ziel. */
  const marken = hatZeiten
    ? [0, 0.33, 0.66, 1].map((anteil) => {
        const idx = Math.min(werte.length - 1, Math.max(0, Math.round(anteil * (werte.length - 1))));
        return { idx, x: idx * schritt, text: alsZeit(Number(zeiten![idx]) || 0) };
      })
    : [];

  const aktiverIdx = aktiv;
  const aktiverWert = aktiverIdx != null ? werte[aktiverIdx] : null;
  const aktivX = aktiverIdx != null ? aktiverIdx * schritt : 0;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        className="w-full"
        style={{ height: h, touchAction: 'pan-y' }}
        onPointerMove={(e) => {
          if (!hatZeiten) return;
          const r = e.currentTarget.getBoundingClientRect();
          const anteil = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
          setAktiv(Math.round(anteil * (werte.length - 1)));
        }}
        onPointerLeave={() => setAktiv(null)}
        onTouchStart={(e) => {
          if (!hatZeiten) return;
          const t = e.touches[0];
          const r = e.currentTarget.getBoundingClientRect();
          const anteil = Math.min(1, Math.max(0, (t.clientX - r.left) / r.width));
          setAktiv(Math.round(anteil * (werte.length - 1)));
        }}
        onTouchEnd={() => setAktiv(null)}
      >
        {[hi, (hi + lo) / 2, lo].map((linie, i) => (
          <line
            key={i}
            x1={0}
            x2={w}
            y1={y(linie)}
            y2={y(linie)}
            stroke="var(--line)"
            strokeWidth={1}
            strokeDasharray={i === 1 ? '2 3' : undefined}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {/* Senkrechte Zwischenmarkierungen auf der Zeitachse */}
        {marken.map((m, i) => (
          <line
            key={`m${i}`}
            x1={m.x}
            x2={m.x}
            y1={0}
            y2={h}
            stroke="var(--line)"
            strokeWidth={1}
            strokeDasharray="2 4"
            opacity={0.6}
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {abschnitte.map((p, i) => (
          <polyline
            key={i}
            points={p}
            fill="none"
            stroke={farbe}
            strokeWidth={1.8}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}

        {/* Fadenkreuz am angetippten Punkt mit Wert */}
        {aktiverWert != null && Number.isFinite(aktiverWert) && (
          <>
            <line
              x1={aktivX}
              x2={aktivX}
              y1={0}
              y2={h}
              stroke={farbe}
              strokeWidth={1}
              opacity={0.85}
              vectorEffect="non-scaling-stroke"
            />
            <circle
              cx={aktivX}
              cy={y(aktiverWert)}
              r={3}
              fill={farbe}
              stroke="var(--surface)"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
      </svg>

      {/* Achsenwerte rechts, damit nichts verdeckt wird */}
      <div
        className="pointer-events-none absolute inset-y-0 right-0 flex flex-col justify-between pl-1 text-[9px] leading-none text-[var(--muted)]"
        style={{ height: h }}
      >
        <span>{zeige(hi)}{einheit ? ` ${einheit}` : ''}</span>
        <span className="opacity-70">{zeige((hi + lo) / 2)}</span>
        <span>{zeige(lo)}{einheit ? ` ${einheit}` : ''}</span>
      </div>

      {/* Wert und Zeitpunkt des angetippten Punkts */}
      {aktiverWert != null && Number.isFinite(aktiverWert) && (
        <div className="pointer-events-none absolute left-0 top-0 rounded-md bg-[var(--surface)]/95 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums shadow-sm">
          {zeige(aktiverWert)}
          {einheit ? ` ${einheit}` : ''}
          {hatZeiten ? ` · ${alsZeit(Number(zeiten![aktiverIdx!]) || 0)}` : ''}
        </div>
      )}

      {/* Zeitachse: vier Marken, damit man weiss, wann was passiert ist */}
      {marken.length > 0 ? (
        <div className="relative mt-1 h-3 text-[9px] tabular-nums text-[var(--muted)]">
          {marken.map((m, i) => (
            <span
              key={i}
              className="absolute -translate-x-1/2"
              style={{ left: `${(m.idx / Math.max(1, werte.length - 1)) * 100}%` }}
            >
              {m.text}
            </span>
          ))}
        </div>
      ) : (
        xLabels && (
          <div className="mt-1 flex justify-between text-[9px] text-[var(--muted)]">
            <span>{xLabels[0]}</span>
            <span>{xLabels[1]}</span>
          </div>
        )
      )}
    </div>
  );
}

/** Kachel für einen Kennwert — gleiche Sprache wie im Rest der App. */
function Wert({ label, wert, einheit }: { label: string; wert: string; einheit?: string }) {
  const [zahl, ...rest] = wert.split(' ');
  return <Kennzahl label={label} wert={rest.length ? zahl : wert} einheit={einheit ?? (rest.length ? rest.join(' ') : undefined)} />;
}

/** Titelzeile innerhalb einer Karte. */
function Blocktitel({
  titel,
  icon,
  rechts,
}: {
  titel: string;
  icon?: ReactNode;
  rechts?: string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      {icon ? <span style={{ color: 'var(--accent)', display: 'inline-flex' }}>{icon}</span> : null}
      <span
        style={{
          fontSize: 11.5,
          fontWeight: 650,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
        }}
      >
        {titel}
      </span>
      <span style={{ flex: 1 }} />
      {rechts ? (
        <span style={{ fontSize: 11.5, color: 'var(--muted)' }} className="tabular-nums">
          {rechts}
        </span>
      ) : null}
    </div>
  );
}

export default function EinheitPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [einheit, setEinheit] = useState<Einheit | null>(null);
  const [punkte, setPunkte] = useState<Punkt[]>([]);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  /*
   * Zusatz-Auswertung von Garmin: Zonen, Trainings-Effekt, Leistung, Runden.
   * Diese Werte berechnet Garmin Connect selbst — sie stehen nicht in der
   * Aktivitätsliste und auch nicht in den Zeitreihen.
   */
  const [detail, setDetail] = useState<GarminDetail | null>(null);
  /** GPS-Route als [lat, lon]-Paare — leer, wenn die Einheit kein GPS hat. */
  const [route, setRoute] = useState<Array<[number, number]>>([]);

  useEffect(() => {
    if (!id) return;
    let abgebrochen = false;
    setLaedt(true);
    setFehler(null);

    // Einheit aus der Liste holen (dort stehen die Kennzahlen) und parallel die Zeitreihen.
    Promise.all([
      api<{ aktivitaeten?: Einheit[] }>('/api/integrations/garmin/activities?limit=60').then(
        (r) => {
          const liste = Array.isArray(r.aktivitaeten) ? r.aktivitaeten : [];
          /*
           * IDs vergleichen ohne Präfix: die URL trägt `garmin_<zahl>` (so kommt
           * sie aus /api/workouts), die Liste liefert dieselbe Kennung. Fällt das
           * Präfix weg, wurde die Einheit nicht gefunden — die Detailseite blieb
           * leer, obwohl die Aktivität existiert.
           */
          const schluessel = String(id).replace(/^garmin[-_]/, '');
          return (
            liste.find((e) => {
              const kandidat = String(e.id ?? '').replace(/^garmin[-_]/, '');
              return kandidat === schluessel || String(e.id ?? '') === String(id);
            }) ?? null
          );
        },
      ),
      api<{ punkte?: Punkt[] }>(`/api/integrations/garmin/activities/${encodeURIComponent(id)}/timeseries`).catch(
        () => ({ punkte: [] as Punkt[] }),
      ),
      api<GarminDetail>(`/api/integrations/garmin/activities/${encodeURIComponent(id)}/detail`).catch(
        () => ({}) as GarminDetail,
      ),
      api<{ punkte?: Array<{ lat: number; lon: number }> }>(
        `/api/integrations/garmin/activities/${encodeURIComponent(id)}/route?max=800`,
      ).catch(() => ({ punkte: [] })),
    ])
      .then(([e, ts, det, rt]) => {
        if (abgebrochen) return;
        setEinheit(e);
        setDetail(det && Object.keys(det).length ? det : null);
        const rp = Array.isArray(rt?.punkte) ? rt.punkte : [];
        setRoute(rp.map((q) => [Number(q.lat), Number(q.lon)] as [number, number]));
        setPunkte(Array.isArray(ts.punkte) ? ts.punkte : []);
        if (!e) setFehler('Diese Einheit wurde nicht gefunden.');
      })
      .catch((err) => {
        if (!abgebrochen) setFehler(err instanceof Error ? err.message : 'Einheit konnte nicht geladen werden.');
      })
      .finally(() => {
        if (!abgebrochen) setLaedt(false);
      });

    return () => {
      abgebrochen = true;
    };
  }, [id]);

  /** Zeitachse in Minuten für die Beschriftung. */
  const zeitraum = useMemo(() => {
    if (punkte.length < 2) return undefined;
    return [zeitText(punkte[0].t), zeitText(punkte[punkte.length - 1].t)] as [string, string];
  }, [punkte]);

  /** Zeitmarke je Messpunkt in Sekunden — Grundlage der X-Achse. */
  const zeiten = useMemo(() => punkte.map((p) => Number(p.t) || 0), [punkte]);
  const puls = useMemo(() => punkte.map((p) => p.hr ?? null), [punkte]);
  const pace = useMemo(
    () => punkte.map((p) => (p.speed && p.speed > 0.3 ? 1000 / (p.speed * 60) : null)),
    [punkte],
  );
  const hoehe = useMemo(() => punkte.map((p) => p.elevation ?? null), [punkte]);
  const kadenz = useMemo(() => punkte.map((p) => p.cadence ?? null), [punkte]);
  const leistung = useMemo(() => punkte.map((p) => p.power ?? null), [punkte]);
  const akku = useMemo(() => punkte.map((p) => p.bodyBattery ?? null), [punkte]);

  const hat = (reihe: Array<number | null>) => reihe.filter((v) => v != null).length >= 2;

  const distanzKm = einheit?.distance ? einheit.distance / 1000 : null;
  const dauerSek = einheit?.moving_time ?? einheit?.elapsed_time ?? null;
  const tempoWert =
    einheit?.distance && dauerSek
      ? (() => {
          const sekProKm = dauerSek / (einheit.distance! / 1000);
          return `${Math.floor(sekProKm / 60)}:${String(Math.round(sekProKm % 60)).padStart(2, '0')} min/km`;
        })()
      : null;

  const datum = einheit?.start_date_local ?? einheit?.date ?? null;
  const datumText = datum
    ? new Date(String(datum).length <= 10 ? `${datum}T12:00:00` : String(datum)).toLocaleDateString('de-DE', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : '';

  if (laedt) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Skelett hoehe={26} breite="55%" />
        <Skelett hoehe={104} radius={22} />
        <Skelett hoehe={220} radius={26} />
      </div>
    );
  }

  if (fehler || !einheit) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Knopf variante="still" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} /> Zurück
        </Knopf>
        <Karte>
          <Leer
            symbol={<Activity size={22} />}
            titel="Einheit nicht gefunden"
            text={fehler ?? 'Diese Einheit gibt es nicht mehr — vielleicht wurde sie auf der Uhr gelöscht.'}
            aktion={
              <Knopf variante="rand" onClick={() => navigate('/training')}>
                Zum Training
              </Knopf>
            }
          />
        </Karte>
      </div>
    );
  }

  const kopfzeile = `${typLabel(einheit.type)}${einheit.source === 'garmin' ? ' · von der Uhr' : ''}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Seitenkopf
        augenbraue={kopfzeile}
        titel={einheit.name || typLabel(einheit.type)}
        hinweis={datumText}
        aktion={
          <Knopf variante="rand" onClick={() => navigate('/training')}>
            <ArrowLeft size={15} /> Zum Training
          </Knopf>
        }
      />

      {/* Kennzahlen: die erste ist der Held, der Rest in zwei Spalten. */}
      <Karte variante="gross" className="p-hero">
        <div className="p-raster p-raster--auto">
          {distanzKm != null ? (
            <Kennzahl label="Distanz" wert={distanzKm.toFixed(2)} einheit="km" held />
          ) : (
            <Kennzahl label="Dauer" wert={dauerText(dauerSek)} held />
          )}
          <Kennzahl label="Dauer" wert={dauerText(dauerSek)} />
          {tempoWert && <Kennzahl label="Pace" wert={tempoWert.replace(' min/km', '')} einheit="min/km" />}
          {einheit.avg_hr != null && (
            <Kennzahl label="Puls Ø" wert={String(Math.round(einheit.avg_hr))} einheit="bpm" />
          )}
          {einheit.max_hr != null && (
            <Kennzahl label="Puls max." wert={String(Math.round(einheit.max_hr))} einheit="bpm" />
          )}
          {einheit.calories != null && (
            <Kennzahl label="Kalorien" wert={String(Math.round(einheit.calories))} einheit="kcal" />
          )}
          {einheit.total_elevation_gain != null && (
            <Kennzahl label="Aufstieg" wert={String(Math.round(einheit.total_elevation_gain))} einheit="m" />
          )}
        </div>
      </Karte>

      {/* Route: echte Karte mit der gelaufenen Strecke, nur bei GPS-Einheiten. */}
      {route.length >= 2 && (
        <Karte variante="gross">
          <Blocktitel icon={<MapPin size={14} />} titel="Route" rechts={`${route.length} Punkte`} />
          <RouteKarte
            route={route}
            einheitId={String(id ?? '')}
            titel={einheit.name || typLabel(einheit.type)}
          />
        </Karte>
      )}

      {/* Zusatz-Auswertung von Garmin: Zonen, Effekt, Leistung, Runden */}
      {detail &&
        (() => {
          const zonen = detail.zonenHerz ?? [];
          const zonenSumme = zonen.reduce((a, z) => a + z.sekunden, 0);
          const pZonen = detail.zonenLeistung ?? [];
          const pSumme = pZonen.reduce((a, z) => a + z.sekunden, 0);
          const runden = detail.runden ?? [];
          const eff = detail.effekt;
          const leist = detail.leistung;
          const kennzahlen: Array<{ label: string; wert: string }> = [];

          if (leist?.durchschnitt != null) kennzahlen.push({ label: 'Leistung Ø', wert: `${Math.round(leist.durchschnitt)} W` });
          if (leist?.normalisiert != null) kennzahlen.push({ label: 'Normalisiert', wert: `${Math.round(leist.normalisiert)} W` });
          if (leist?.maximum != null) kennzahlen.push({ label: 'Leistung max.', wert: `${Math.round(leist.maximum)} W` });
          if (leist?.best20Min != null) kennzahlen.push({ label: 'Best 20 min', wert: `${Math.round(leist.best20Min)} W` });
          if (leist?.arbeitKj != null) kennzahlen.push({ label: 'Arbeit', wert: `${Math.round(leist.arbeitKj)} kJ` });
          if (detail.kadenz?.durchschnitt != null) kennzahlen.push({ label: 'Kadenz Ø', wert: `${Math.round(detail.kadenz.durchschnitt)} rpm` });
          if (detail.tempo?.avgKmh != null) kennzahlen.push({ label: 'Tempo Ø', wert: `${detail.tempo.avgKmh} km/h` });
          if (detail.tempo?.maxKmh != null) kennzahlen.push({ label: 'Tempo max.', wert: `${detail.tempo.maxKmh} km/h` });
          if (detail.hoehe?.abstiegM != null) kennzahlen.push({ label: 'Abstieg', wert: `${Math.round(detail.hoehe.abstiegM)} m` });
          if (detail.hoehe?.maxM != null) kennzahlen.push({ label: 'Höchster Punkt', wert: `${Math.round(detail.hoehe.maxM)} m` });
          if (detail.material) kennzahlen.push({ label: 'Material', wert: detail.material });
          if (detail.ort) kennzahlen.push({ label: 'Ort', wert: detail.ort });

          const zonenFarbe = [
            'var(--muted)',
            'var(--success)',
            'var(--akzent-flaeche)',
            'var(--warn)',
            'var(--danger)',
            'var(--makro-fett)',
            'var(--line-strong)',
          ];

          return (
            <>
              {eff && (eff.aerob != null || eff.anaerob != null) && (
                <Karte variante="gross">
                  <Blocktitel icon={<TrendingUp size={14} />} titel="Trainings-Effekt" />
                  <div className="p-raster p-raster--auto">
                    <Kennzahl label="Aerob" wert={eff.aerob != null ? eff.aerob.toFixed(1) : '—'} einheit="/ 5" />
                    <Kennzahl
                      label="Anaerob"
                      wert={eff.anaerob != null ? eff.anaerob.toFixed(1) : '—'}
                      einheit="/ 5"
                    />
                    {eff.belastung != null && (
                      <Kennzahl label="Belastung" wert={Math.round(eff.belastung)} />
                    )}
                    {eff.intensitaetsMinuten && (
                      <Kennzahl
                        label="Intensiv"
                        wert={Math.round((eff.intensitaetsMinuten.moderat ?? 0) + (eff.intensitaetsMinuten.intensiv ?? 0))}
                        einheit="min"
                      />
                    )}
                  </div>
                  {eff.label && (
                    <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
                      Garmin stuft die Einheit als {eff.label} ein.
                    </p>
                  )}
                </Karte>
              )}

              {zonen.length > 0 && zonenSumme > 0 && (
                <Karte variante="gross">
                  <Blocktitel icon={<Heart size={14} />} titel="Herzfrequenz-Zonen" />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {zonen.map((z) => (
                      <div key={z.zone} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ width: 24, fontSize: 12, fontWeight: 650, color: 'var(--muted)' }}>Z{z.zone}</span>
                        <span style={{ width: 44, fontSize: 11.5, color: 'var(--muted)' }} className="tabular-nums">
                          {z.abBpm}
                        </span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <Balken wert={z.sekunden} max={zonenSumme} farbe={zonenFarbe[(z.zone - 1) % zonenFarbe.length]} />
                        </span>
                        <span style={{ width: 56, textAlign: 'right', fontSize: 12 }} className="tabular-nums">
                          {Math.floor(z.sekunden / 60)} min
                        </span>
                      </div>
                    ))}
                  </div>
                  <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--muted)' }}>
                    Balkenlänge = Anteil an der Gesamtzeit, Zahl links = Zonenbeginn in bpm.
                  </p>
                </Karte>
              )}

              {pZonen.length > 0 && pSumme > 0 && (
                <Karte variante="gross">
                  <Blocktitel icon={<Zap size={14} />} titel="Leistungs-Zonen" />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {pZonen.map((z) => (
                      <div key={z.zone} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ width: 24, fontSize: 12, fontWeight: 650, color: 'var(--muted)' }}>Z{z.zone}</span>
                        <span style={{ width: 52, fontSize: 11.5, color: 'var(--muted)' }} className="tabular-nums">
                          {z.abWatt} W
                        </span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <Balken wert={z.sekunden} max={pSumme} farbe={zonenFarbe[(z.zone - 1) % zonenFarbe.length]} />
                        </span>
                        <span style={{ width: 56, textAlign: 'right', fontSize: 12 }} className="tabular-nums">
                          {Math.floor(z.sekunden / 60)} min
                        </span>
                      </div>
                    ))}
                  </div>
                </Karte>
              )}

              {kennzahlen.length > 0 && (
                <Karte variante="gross">
                  <Blocktitel titel="Weitere Werte" />
                  <div className="p-raster p-raster--auto">
                    {kennzahlen.map((k) => (
                      <Wert key={k.label} label={k.label} wert={k.wert} />
                    ))}
                  </div>
                </Karte>
              )}

              {runden.length > 1 && (
                <Karte variante="gross">
                  <Blocktitel icon={<Activity size={14} />} titel="Runden" rechts={`${runden.length} Abschnitte`} />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {runden.map((r) => (
                      <div
                        key={r.nummer}
                        className="p-zeile"
                        style={{ display: 'grid', gridTemplateColumns: '28px 1fr 1fr 1fr', alignItems: 'center', gap: 6 }}
                      >
                        <span style={{ fontSize: 12, color: 'var(--muted)' }} className="tabular-nums">
                          {r.nummer}
                        </span>
                        <span style={{ fontSize: 13 }} className="tabular-nums">
                          {r.distanzKm != null ? `${r.distanzKm.toFixed(2)} km` : '—'}
                        </span>
                        <span style={{ fontSize: 13, color: 'var(--muted)' }} className="tabular-nums">
                          {r.dauerMin != null ? `${r.dauerMin} min` : '—'}
                        </span>
                        <span style={{ fontSize: 13, textAlign: 'right' }} className="tabular-nums">
                          {r.avgHr != null ? `${r.avgHr} bpm` : '—'}
                          {r.avgPower != null ? ` · ${r.avgPower} W` : ''}
                          {r.aufstiegM != null ? ` · ↑${r.aufstiegM} m` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </Karte>
              )}
            </>
          );
        })()}

      {/* Diagramme */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {hat(puls) && (
          <Karte variante="gross">
            <Blocktitel icon={<Heart size={14} />} titel="Herzfrequenz" />
            <Linie werte={puls} farbe="var(--danger)" einheit="bpm" xLabels={zeitraum} zeiten={zeiten} />
          </Karte>
        )}

        {hat(pace) && (
          <Karte variante="gross">
            <Blocktitel icon={<TrendingUp size={14} />} titel="Pace" />
            <Linie
              werte={pace}
              farbe="var(--accent)"
              einheit="min/km"
              xLabels={zeitraum}
              formatWert={(v) => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}`}
            />
          </Karte>
        )}

        {hat(hoehe) && (
          <Karte variante="gross">
            <Blocktitel icon={<Mountain size={14} />} titel="Höhenprofil" />
            <Linie werte={hoehe} farbe="var(--muted)" einheit="m" xLabels={zeitraum} zeiten={zeiten} />
          </Karte>
        )}

        {hat(kadenz) && (
          <Karte variante="gross">
            <Blocktitel icon={<Clock size={14} />} titel="Kadenz" />
            <Linie werte={kadenz} farbe="var(--success)" einheit="spm" xLabels={zeitraum} zeiten={zeiten} />
          </Karte>
        )}

        {hat(leistung) && (
          <Karte variante="gross">
            <Blocktitel icon={<Zap size={14} />} titel="Leistung" />
            <Linie werte={leistung} farbe="var(--warn)" einheit="W" xLabels={zeitraum} zeiten={zeiten} />
          </Karte>
        )}

        {hat(akku) && (
          <Karte variante="gross">
            <Blocktitel icon={<MapPin size={14} />} titel="Body Battery" />
            <Linie werte={akku} farbe="var(--muted)" einheit="%" xLabels={zeitraum} zeiten={zeiten} />
          </Karte>
        )}

        {!hat(puls) && !hat(pace) && (
          <Karte>
            <Leer
              symbol={<Activity size={22} />}
              titel="Keine Zeitreihen"
              text="Für diese Einheit hat die Uhr keine Messwerte im Verlauf aufgezeichnet — Diagramme brauchen mehr als einen Durchschnitt."
            />
          </Karte>
        )}
      </div>
    </div>
  );
}
