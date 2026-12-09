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
    var dunkel =
      gespeichert === 'dark' ||
      (gespeichert !== 'light' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches) ||
      !gespeichert;
    document.documentElement.classList.toggle('dark', dunkel);
    /* farben.css wertet zusätzlich data-theme aus — ohne das Attribut
       blitzt beim Hell-Start kurz das dunkle Design durch. */
    document.documentElement.setAttribute('data-theme', dunkel ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.classList.add('dark');
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
