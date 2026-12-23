// Selftest: VRTX-Design-Tokens (Session A, „Cockpit elegant”)
//
// Prüft ohne Browser und ohne Netz:
// 1. src/styles/vrtx-tokens.css enthält alle Werte der Design-Maske 01
//    1:1 (Hex, Radien, Schriftskala).
// 2. vrtx-tokens.css wird in main.tsx nach puls.css und solar.css
//    importiert (Kaskade: die Tokenschicht gewinnt).
// 3. Die tote Datei tokens-2026.css ist entfernt und wird nirgends in
//    src mehr referenziert.
// 4. Die Text-Kontraste der Token-Paare erfüllen WCAG AA rechnerisch
//    (gleiche relative-Luminanz-Formel wie im Design-Generator).

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = dirname(fileURLToPath(import.meta.url));
const repo = join(hier, '..');
const fehler: string[] = [];
const ok = (bedingung: boolean, meldung: string) => {
  if (!bedingung) fehler.push(meldung);
};

// --- 1: Maske-01-Werte in vrtx-tokens.css ------------------------------
const tokensPfad = join(repo, 'src/styles/vrtx-tokens.css');
const tokens = existsSync(tokensPfad) ? readFileSync(tokensPfad, 'utf8') : '';
ok(tokens.length > 0, 'src/styles/vrtx-tokens.css fehlt oder ist leer');

const maske01: Array<[string, string]> = [
  ['bg', '#F3F4F6'],
  ['card', '#FFFFFF'],
  ['border', '#E3E5E9'],
  ['text', '#171A20'],
  ['sub', '#626B79'],
  ['accent', '#1E7A4D'],
  ['accentDeep', '#0F5C38'],
  ['accentSoft', '#E7F2EC'],
  ['info', '#1D6FE0'],
  ['infoSoft', '#E5EFFC'],
  ['warn', '#B45309'],
  ['warnSoft', '#FDF0E3'],
  ['sleepLeicht', '#C4E6D2'],
  ['sleepRem', '#5CA87E'],
];
for (const [name, hex] of maske01) {
  ok(tokens.includes(hex), `Maske-01-Wert ${name} (${hex}) fehlt in vrtx-tokens.css`);
}

// --- 2: Importreihenfolge in main.tsx ----------------------------------
const mainTsx = readFileSync(join(repo, 'src/main.tsx'), 'utf8');
const iIndex = mainTsx.indexOf('./index.css');
const iPuls = mainTsx.indexOf('./styles/puls.css');
const iSolar = mainTsx.indexOf('./styles/solar.css');
const iVrtx = mainTsx.indexOf('./styles/vrtx-tokens.css');
ok(iVrtx > -1, 'main.tsx importiert vrtx-tokens.css nicht');
ok(iPuls > -1 && iVrtx > iPuls, 'vrtx-tokens.css muss nach puls.css importiert werden');
ok(iSolar > -1 && iVrtx > iSolar, 'vrtx-tokens.css muss nach solar.css importiert werden');
ok(iIndex > -1 && iPuls > iIndex, 'puls.css muss nach index.css importiert werden');

// --- 3: Tote Datei entfernt, keine Referenzen mehr ---------------------
ok(!existsSync(join(repo, 'src/styles/tokens-2026.css')), 'tote Datei src/styles/tokens-2026.css existiert noch');

const dateien: string[] = [];
const sammle = (ordner: string) => {
  for (const eintrag of readdirSync(ordner)) {
    const pfad = join(ordner, eintrag);
    if (statSync(pfad).isDirectory()) sammle(pfad);
    else if (/\.(css|tsx?|html)$/.test(eintrag)) dateien.push(pfad);
  }
};
sammle(join(repo, 'src'));
dateien.push(join(repo, 'index.html'));
for (const datei of dateien) {
  ok(!readFileSync(datei, 'utf8').includes('tokens-2026'), `Verweis auf tokens-2026 in ${datei}`);
}

// --- 4: Kontraste nach WCAG (AA) ---------------------------------------
const relativ = (kanal: number) => {
  const v = kanal / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const luminanz = (hex: string) => {
  const g = hex.replace('#', '');
  const r = parseInt(g.slice(0, 2), 16);
  const gr = parseInt(g.slice(2, 4), 16);
  const b = parseInt(g.slice(4, 6), 16);
  return 0.2126 * relativ(r) + 0.7152 * relativ(gr) + 0.0722 * relativ(b);
};
const kontrast = (a: string, b: string) => {
  const la = luminanz(a);
  const lb = luminanz(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

// Text-Paare (Normaltext, AA: >= 4.5)
const textPaare: Array<[string, string, string]> = [
  ['Hell: Tinte auf Hintergrund', '#171A20', '#F3F4F6'],
  ['Hell: Tinte auf Karte', '#171A20', '#FFFFFF'],
  ['Hell: Sekundär auf Karte', '#626B79', '#FFFFFF'],
  ['Hell: Akzent als Text auf Karte', '#1E7A4D', '#FFFFFF'],
  ['Hell: Weiß auf Akzent-Füllung (Knopf)', '#FFFFFF', '#1E7A4D'],
  ['Hell: Akzent-Tinte auf Akzent-Soft (Chips)', '#0F5C38', '#E7F2EC'],
  ['Dunkel: Tinte auf Hintergrund', '#ECF1EE', '#0D1210'],
  ['Dunkel: Tinte auf Karte', '#ECF1EE', '#151A18'],
  ['Dunkel: Sekundär auf Karte', '#A7B3AC', '#151A18'],
  ['Dunkel: Akzent-Tint als Text auf Karte', '#57B887', '#151A18'],
  ['Dunkel: Weiß auf Akzent-Füllung (Knopf)', '#FFFFFF', '#1E7A4D'],
];
for (const [name, a, b] of textPaare) {
  ok(kontrast(a, b) >= 4.5, `${name}: ${kontrast(a, b).toFixed(2)}:1 liegt unter AA (4.5)`);
}

// Flächen-Paare (UI-Komponenten ohne Text, AA: >= 3.0)
const flaecchenPaare: Array<[string, string, string]> = [
  ['Hell: Akzent-Füllung gegen Karte', '#1E7A4D', '#FFFFFF'],
  ['Dunkel: Akzent-Füllung gegen Karte', '#1E7A4D', '#151A18'],
];
for (const [name, a, b] of flaecchenPaare) {
  ok(kontrast(a, b) >= 3, `${name}: ${kontrast(a, b).toFixed(2)}:1 liegt unter 3.0`);
}

// --- 5: Radien der Maske 01 -------------------------------------------
const radien: Array<[string, string]> = [
  ['--radius-xs', '8px'],
  ['--radius-sm', '12px'],
  ['--radius', '14px'],
  ['--radius-lg', '14px'],
  ['--radius-xl', '18px'],
  ['--radius-pill', '999px'],
];
for (const [name, wert] of radien) {
  ok(tokens.includes(`${name}: ${wert};`), `Radius ${name}: ${wert} fehlt in vrtx-tokens.css`);
}

// --- 6: v9-Schriftskala vorhanden -------------------------------------
const skala: Array<[string, string]> = [
  ['--fs-vrtx-display', '36px'],
  ['--fs-vrtx-titel', '20px'],
  ['--fs-vrtx-karte', '16px'],
  ['--fs-vrtx-body', '13px'],
  ['--fs-vrtx-label', '12px'],
  ['--fs-vrtx-klein', '11px'],
];
for (const [name, wert] of skala) {
  ok(tokens.includes(`${name}: ${wert};`), `Schriftskala ${name}: ${wert} fehlt`);
}

// --- Ergebnis ----------------------------------------------------------
if (fehler.length > 0) {
  console.error(`design-tokens-selftest: ${fehler.length} Fehler`);
  for (const f of fehler) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('design-tokens-selftest: alle Prüfungen bestanden ' +
  `(${maske01.length} Maskenwerte, ${textPaare.length + flaecchenPaare.length} Kontrastpaare, ` +
  `${radien.length} Radien, ${skala.length} Schriftstufen)`);
