/*
 * Theme vor dem ersten Bild setzen.
 *
 * Steht bewusst als eigene Datei statt inline im <head>: die
 * Content-Security-Policy erlaubt nur Skripte von der eigenen Domain
 * (script-src 'self'). Als render-blockierendes Skript im Kopf läuft es
 * trotzdem vor dem ersten Bild, also ohne Aufblitzen des falschen Themes.
 */
(function () {
  try {
    var gespeichert = localStorage.getItem('vrtx_theme');
    /* Hell ist der Start. Dunkel nur, wenn Tim es ausdruecklich gewaehlt hat. */
    var dunkel = gespeichert === 'dark';
    document.documentElement.classList.toggle('dark', dunkel);
    /* farben.css wertet zusätzlich data-theme aus — ohne das Attribut
       blitzt beim Hell-Start kurz das dunkle Design durch. */
    document.documentElement.setAttribute('data-theme', dunkel ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.classList.remove('dark');
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();

/*
 * Haupt-Stylesheet einschalten.
 *
 * Es wird mit media="print" geladen (siehe vite.config.ts), damit der erste
 * Bildaufbau nicht auf 32 KB CSS wartet — das Gerüst in index.html bringt sein
 * Inline-CSS mit. Sobald der Link im DOM steht, gilt die volle Gestaltung.
 */
function stylesheetEinschalten() {
  var blatt = document.querySelector('link[data-css="kritisch"]');
  if (blatt && blatt.media !== 'all') blatt.media = 'all';
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', stylesheetEinschalten);
} else {
  stylesheetEinschalten();
}
/* Nachfassen, falls der Link erst nach dem Ereignis im DOM steht. */
setTimeout(stylesheetEinschalten, 400);
