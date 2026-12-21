/**
 * Karte für die GPS-Route einer Einheit — Vorschau im Detail und Vollbild.
 *
 * Zwei Zustände:
 *  - Vorschau: Karte im Kartenblock der Einheit, fest im Bild. Ein Tipp öffnet
 *    die große Ansicht.
 *  - Vollbild: nur Karte und Route, Zoom und Verschieben frei — wie bei Garmin,
 *    damit man sehen kann, wo man tatsächlich unterwegs war.
 *
 * Kacheln richten sich nach dem Theme: dunkel → Nachtansicht (CARTO dark),
 * hell → Tagansicht (CARTO light). Der Wechsel läuft über einen
 * MutationObserver auf `class` am <html>-Element, weil das Theme dort gesetzt
 * wird (themePreference.ts) — so tauscht die Karte sofort mit, ohne Neuladen.
 *
 * Der Ausschnitt wird per fitBounds gesetzt, nicht über einen festen Zoom:
 * eine Radtour quer durch die Stadt passte mit Zoom 14 nie in den Rahmen.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import 'leaflet/dist/leaflet.css';
import { MapContainer, TileLayer, Polyline, Marker, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Info, Maximize2, X } from 'lucide-react';
import { api } from '@/src/lib/api';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';
import { KACHEL_STRASSE, KACHEL_HINWEIS_TEXT, KACHEL_HINWEIS_URL } from '@/src/lib/kartenKacheln';

export type RoutePunkt = [number, number];

/**
 * Farben der Spur — aus den Design-Tokens, nicht fest verdrahtet. So bleibt
 * die Route in jeder Palette und in beiden Modi dieselbe Marke.
 */
function token(name: string, ersatz: string): string {
  if (typeof document === 'undefined') return ersatz;
  const wert = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return wert || ersatz;
}

function farben(dunkel: boolean) {
  return {
    huelle: dunkel ? 'rgba(0, 0, 0, 0.55)' : 'rgba(255, 255, 255, 0.92)',
    linie: token('--accent', dunkel ? '#6fe3a5' : '#0e7c52'),
    rand: token('--surface', dunkel ? '#111613' : '#ffffff'),
    start: token('--success', '#63d6a1'),
    ziel: token('--makro-carbs', '#6aa8dd'),
  };
}

/**
 * Theme beobachten. Die Klasse `dark` sitzt am <html>-Element; ein Wechsel im
 * Kopfbereich ändert sie ohne React-Rerender dieser Seite — deshalb der
 * Beobachter statt eines Contexts.
 */
export function useDunklesTheme(): boolean {
  const [dunkel, setDunkel] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const el = document.documentElement;
    const sync = () => setDunkel(el.classList.contains('dark'));
    sync();
    const beobachter = new MutationObserver(sync);
    beobachter.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => beobachter.disconnect();
  }, []);

  return dunkel;
}

function punktIcon(farbe: string, rand: string) {
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:14px;height:14px;border-radius:999px;background:${farbe};border:2.5px solid ${rand};box-shadow:0 1px 4px rgba(0,0,0,0.35)"></span>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

/** Ausschnitt auf die ganze Route setzen — auch nach Größenänderung des Containers. */
function Ausschnitt({ route, rand }: { route: RoutePunkt[]; rand: number }) {
  const map = useMap();

  useEffect(() => {
    if (route.length < 2) return;
    const bounds = L.latLngBounds(route.map(([lat, lon]) => L.latLng(lat, lon)));
    map.fitBounds(bounds, { padding: [rand, rand], maxZoom: 17 });
  }, [map, rand, route]);

  /* Im Overlay steht die Größe erst nach dem ersten Layout fest. */
  useEffect(() => {
    const t1 = window.setTimeout(() => map.invalidateSize(), 60);
    const t2 = window.setTimeout(() => map.invalidateSize(), 320);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [map]);

  return null;
}

function Karte({
  route,
  dunkel,
  interaktiv,
  rand,
}: {
  route: RoutePunkt[];
  dunkel: boolean;
  interaktiv: boolean;
  rand: number;
}) {
  const f = farben(dunkel);
  /** Quellenhinweis eingeblendet? Standard aus — Tim will den Schriftzug nicht. */
  const [quellen, setQuellen] = useState(false);
  const start = route[0];
  const ende = route[route.length - 1];
  const mitte = route[Math.floor(route.length / 2)] ?? ([51.16, 10.45] as RoutePunkt);

  const startIcon = useMemo(() => punktIcon(f.start, f.rand), [f.start, f.rand]);
  const endeIcon = useMemo(() => punktIcon(f.ziel, f.rand), [f.ziel, f.rand]);

  return (
    <MapContainer
      center={mitte}
      zoom={14}
      className="h-full w-full"
      zoomControl={false}
      dragging={interaktiv}
      touchZoom={interaktiv}
      scrollWheelZoom={interaktiv}
      doubleClickZoom={interaktiv}
      boxZoom={interaktiv}
      keyboard={interaktiv}
      /*
       * Kein Leaflet-Attributionsband: Tim will den Schriftzug unten nicht.
       * Die Namensnennung ist Lizenzbedingung und steht deshalb hinter dem
       * Info-Knopf unten links — ein Tipp zeigt sie.
       */
      attributionControl={false}
    >
      <TileLayer url={KACHEL_STRASSE.url} maxZoom={19} maxNativeZoom={KACHEL_STRASSE.maxNativeZoom} />
      {/*
       * Hülle unter der Spur: dunkler Rand, damit die Linie auf hellen Kacheln
       * nicht verschwimmt; auf der invertierten Nachtkarte wirkt sie als
       * heller Saum.
       */}
      <Polyline positions={route} pathOptions={{ color: f.huelle, weight: 9, opacity: 0.95 }} />
      <Polyline
        positions={route}
        pathOptions={{ color: f.linie, weight: 4.5, lineCap: 'round', lineJoin: 'round' }}
      />
      {start && <Marker position={start} icon={startIcon} interactive={false} />}
      {ende && route.length > 1 && <Marker position={ende} icon={endeIcon} interactive={false} />}
      {interaktiv && <ZoomControl position="bottomright" />}
      <Ausschnitt route={route} rand={rand} />

      {/* Quellen hinter einem Knopf statt als Band über der Karte */}
      <div className="pointer-events-none absolute bottom-1.5 left-1.5 z-[1200] flex flex-col items-start gap-1">
        {quellen && (
          <p className="pointer-events-auto max-w-[240px] rounded-lg border border-[var(--border-muted)] bg-[var(--card-bg)]/95 px-2 py-1 text-[9.5px] leading-snug text-[var(--text-muted)] shadow-sm backdrop-blur">
            {KACHEL_HINWEIS_TEXT}{' '}
            <a
              href={KACHEL_HINWEIS_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="underline decoration-dotted underline-offset-2 hover:text-[var(--text-secondary)]"
            >
              OpenStreetMap
            </a>
            {' contributors'}
          </p>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setQuellen((v) => !v);
          }}
          aria-label={quellen ? 'Kartenquellen ausblenden' : 'Kartenquellen anzeigen'}
          aria-expanded={quellen}
          className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-muted)] bg-[var(--card-bg)]/85 text-[var(--text-muted)] shadow-sm backdrop-blur"
        >
          <Info className="h-3 w-3" />
        </button>
      </div>
    </MapContainer>
  );
}

/**
 * Große Ansicht: nur Karte und Route.
 *
 * Holt beim Öffnen die volle Punktzahl (bis 2000 statt 800) — die Vorschau
 * braucht die feine Spur nicht, im Vollbild sieht man sie aber.
 */
function Vollbild({
  einheitId,
  route,
  titel,
  onClose,
}: {
  einheitId?: string;
  route: RoutePunkt[];
  titel?: string;
  onClose: () => void;
}) {
  const dunkel = useDunklesTheme();
  const [feine, setFeine] = useState<RoutePunkt[] | null>(null);

  useMobileOverlaySheet(true, { onEscape: onClose });

  useEffect(() => {
    if (!einheitId) return;
    let abgebrochen = false;
    api<{ punkte?: Array<{ lat: number; lon: number }> }>(
      `/api/integrations/garmin/activities/${encodeURIComponent(einheitId)}/route?max=2000`,
    )
      .then((r) => {
        const p = Array.isArray(r?.punkte) ? r.punkte : [];
        if (!abgebrochen && p.length > 1) {
          setFeine(p.map((q) => [Number(q.lat), Number(q.lon)] as RoutePunkt));
        }
      })
      .catch(() => {
        /* Vorschau-Punkte bleiben — dafür ist der Fallback da. */
      });
    return () => {
      abgebrochen = true;
    };
  }, [einheitId]);

  const spur = feine && feine.length > 1 ? feine : route;

  const inhalt = (
    <div
      /*
       * z-[2000]: die Vorschau trägt eigene Elemente bis z-[1200] (Tippfläche,
       * Hinweis) — die liegen sonst über der Vollbildkarte, weil beide direkt
       * an <body> hängen. 2000 deckt zusätzlich Tab-Bar (50) und Sheets (70) ab.
       */
      className="fixed inset-0 z-[2000] flex flex-col bg-[var(--background)]"
      role="dialog"
      aria-modal="true"
      aria-label="Route"
    >
      <div className="relative flex-1 overflow-hidden">
        <Karte route={spur} dunkel={dunkel} interaktiv rand={32} />

        {/* Kopf schwebt über der Karte, damit die Fläche frei bleibt */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1200] flex items-start justify-between gap-2 p-3">
          <div className="pointer-events-auto max-w-[70%] rounded-xl border border-[var(--border-muted)] bg-[var(--card-bg)]/92 px-3 py-1.5 shadow-sm backdrop-blur">
            <p className="truncate text-[12.5px] font-semibold">{titel || 'Route'}</p>
            <p className="text-[10px] tabular-nums text-[var(--text-muted)]">{spur.length} Punkte</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Karte schließen"
            className="pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-muted)] bg-[var(--card-bg)]/92 text-[var(--foreground)] shadow-sm backdrop-blur"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document === 'undefined' ? inhalt : createPortal(inhalt, document.body);
}

/**
 * Kartenblock einer Einheit. Ohne Route zeigt er nichts — der Aufrufer prüft
 * das zusätzlich, damit kein leerer Rahmen stehen bleibt.
 */
export default function RouteKarte({
  route,
  einheitId,
  titel,
}: {
  route: RoutePunkt[];
  einheitId?: string;
  titel?: string;
}) {
  const dunkel = useDunklesTheme();
  const [offen, setOffen] = useState(false);
  const oeffnen = useCallback(() => setOffen(true), []);

  if (route.length < 2) return null;

  return (
    <>
      {/*
       * Höhe: mobil 260 px, ab Handy-Querformat 360 px. Bei 220 px war von der
       * Route kaum etwas zu erkennen — Tims Rückmeldung war „erkennt man nicht".
       */}
      <div className="relative h-[260px] w-full overflow-hidden rounded-xl bg-[var(--surface-2)] sm:h-[360px] lg:h-[420px]">
        <Karte route={route} dunkel={dunkel} interaktiv={false} rand={26} />

        {/*
         * Tippfläche über der Karte: die Vorschau ist nicht verschiebbar, damit
         * ein Tipp sicher öffnet statt zu scrollen. z-[450] liegt über den
         * Kacheln (400), aber unter Leaflets Bedienelementen (800) — der
         * Lizenz-Hinweis bleibt antippbar.
         */}
        <button
          type="button"
          onClick={oeffnen}
          aria-label="Route in großer Ansicht öffnen"
          className="absolute inset-0 z-[450] cursor-zoom-in bg-transparent"
        />

        <span className="pointer-events-none absolute right-2 top-2 z-[1200] flex items-center gap-1 rounded-lg bg-[var(--card-bg)]/90 px-2 py-1 text-[10px] font-semibold shadow-sm backdrop-blur">
          <Maximize2 className="h-3 w-3" /> Tippen für groß
        </span>
      </div>

      {offen && (
        <Vollbild einheitId={einheitId} route={route} titel={titel} onClose={() => setOffen(false)} />
      )}
    </>
  );
}
