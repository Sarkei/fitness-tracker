/**
 * Kartenkacheln für alle Karten der App.
 *
 * Warum nicht CARTO: die `basemaps.cartocdn.com`-Kacheln liefern seit Ende 2026
 * ohne Key nur noch Wasserzeichen („API KEY REQUIRED") — die Route lag damit auf
 * einem grauen Feld. OpenStreetMap direkt blockt die Leitung (HTTP 418, „Access
 * blocked"), das trifft Tims Anschluss genauso wie den Container.
 *
 * Deshalb Esri `World_Street_Map` für **beide** Themes — sie ist die keyfreie
 * Karte mit vollständiger Beschriftung (Orte, Straßen, Gewässer).
 *
 * Die Nachtansicht entsteht nicht durch einen zweiten Kachelsatz, sondern durch
 * einen CSS-Filter auf der Kachelebene (`karte-nacht` in index.css): invertieren
 * plus Farbdrehung macht aus der hellen Karte eine dunkle, **behält aber alle
 * Beschriftungen**. Der Esri-Dark-Gray-Satz war dagegen nur graue Linien mit
 * einer Handvoll Namen — auf dem Handy nicht zu lesen.
 *
 * Der Filter liegt auf `.leaflet-tile-pane`, nicht auf dem Container: sonst
 * würde er Route, Marker und Bedienelemente mit umfärben.
 */

export type KachelEbene = { url: string; maxNativeZoom: number };

export type Kachelsatz = {
  basis: KachelEbene;
  /** true = Kacheln per CSS invertieren (Nachtansicht) */
  nacht?: boolean;
};

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

const STRASSE: KachelEbene = {
  url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
  maxNativeZoom: 19,
};

export const KACHELN: { hell: Kachelsatz; dunkel: Kachelsatz } = {
  hell: { basis: STRASSE },
  dunkel: { basis: STRASSE, nacht: true },
};

export const KACHEL_HINWEIS =
  'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
