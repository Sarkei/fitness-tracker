/**
 * Kartenkacheln für alle Karten der App.
 *
 * Warum nicht CARTO: die `basemaps.cartocdn.com`-Kacheln liefern seit Ende 2026
 * ohne Key nur noch Wasserzeichen („API KEY REQUIRED") — die Route lag damit auf
 * einem grauen Feld. OpenStreetMap direkt blockt die Leitung (HTTP 418, „Access
 * blocked"), das trifft Tims Anschluss genauso wie den Container.
 *
 * Deshalb Esri `World_Street_Map` — die keyfreie Karte mit vollständiger
 * Beschriftung (Orte, Straßen, Gewässer). **Ein** Kachelsatz für beide Themes.
 *
 * Die Nachtansicht macht CSS, nicht ein zweiter Kachelsatz: im Darkmode wird die
 * Kachelebene invertiert (`index.css`, Abschnitt „Karte bei Nacht"). Damit bleiben
 * alle Straßen- und Ortsnamen lesbar. Der frühere Esri-Dark-Gray-Satz war nur
 * graue Linien mit einer Handvoll Namen — auf dem Handy nicht zu entziffern.
 *
 * Der Farbwechsel hängt am Theme im HTML-Element, nicht an einer React-Klasse:
 * react-leaflet legt `className` am TileLayer nur beim Erzeugen an und
 * aktualisiert sie bei einem Theme-Wechsel nicht mehr.
 */

export type KachelEbene = { url: string; maxNativeZoom: number };

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

/** Straßenkarte mit vollständiger Beschriftung — Grundlage für Tag und Nacht. */
export const KACHEL_STRASSE: KachelEbene = {
  url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
  maxNativeZoom: 19,
};

/** Urheberhinweis als Struktur statt HTML-String: kein dangerouslySetInnerHTML mehr nötig. */
export const KACHEL_HINWEIS_URL = 'https://www.openstreetmap.org/copyright';
export const KACHEL_HINWEIS_TEXT = 'Tiles © Esri — Esri, HERE, Garmin, ©';
