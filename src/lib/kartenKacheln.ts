/**
 * Kartenkacheln für alle Karten der App.
 *
 * Warum nicht CARTO: die `basemaps.cartocdn.com`-Kacheln liefern seit Ende 2026
 * nur noch Wasserzeichen („API KEY REQUIRED") ohne Key — die Route lag damit auf
 * einem grauen Feld. OpenStreetMap direkt blockt die Leitung (HTTP 418,
 * „Access blocked"), das trifft Tims Anschluss genauso wie den Container.
 *
 * Esri liefert beides ohne Key und ohne Wasserzeichen:
 *  - hell  → `World_Street_Map` (Straßenkarte mit Beschriftung, Tagansicht)
 *  - dunkel → `World_Dark_Gray_Base` + `World_Dark_Gray_Reference` (Nachtansicht,
 *             die Beschriftungen liegen in einer zweiten Ebene)
 *
 * Beide sind bis Zoom 19 geprüft. Der Hinweis unten ist Lizenzbedingung, nicht
 * Dekoration — Esri verlangt die Namensnennung.
 */

export type KachelEbene = { url: string; maxNativeZoom: number };

export type Kachelsatz = {
  /** Untere Ebene: Farben und Straßen */
  basis: KachelEbene;
  /** Obere Ebene: Beschriftungen (nur dunkel nötig) */
  beschriftung?: KachelEbene;
};

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export const KACHELN: { hell: Kachelsatz; dunkel: Kachelsatz } = {
  hell: {
    basis: { url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, maxNativeZoom: 19 },
  },
  dunkel: {
    basis: { url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, maxNativeZoom: 19 },
    beschriftung: {
      url: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
      maxNativeZoom: 19,
    },
  },
};

export const KACHEL_HINWEIS =
  'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
