// Selftest: Design-Kaskade (Session B)
//
// Der Design-Tokens-Selftest prüft, dass die Maskenwerte in vrtx-tokens.css
// stehen. Dieser Test prüft das zweite Versprechen der Tokenschicht: dass sie
// die CSS-Kaskade in beiden Themes auch wirklich GEWINNT.
//
// Hintergrund (P1-Fund aus der Stufe-B-Verifikation, 23.12.2026): solar.css
// definiert seine Brücken-Variablen unter anderem mit
// html[data-theme='light']:not(.dark) — Spezifität (0,2,1). Der Hell-Block von
// vrtx-tokens.css hatte nur :root und [data-theme='light'] mit (0,1,0).
// Importreihenfolge schützt nicht vor höherer Spezifität: im Hellmodus gewann
// solar.css, die gesamte App lief orange statt grün, obwohl jeder Maskenwert
// korrekt in der Datei stand.
//
// Der Test simuliert die Kaskade ohne Browser:
// 1. CSS-Dateien in der Importreihenfolge aus src/main.tsx laden
//    (einschließlich der @import-Kette von index.css).
// 2. Alle Regeln einsammeln, die überwachte Design-Variable definieren.
// 3. Für die Zustände hell und dunkel (so setzt theme-init.js sie) je Regel
//    prüfen, ob sie auf html oder body passt, Spezifität berechnen, Sieger
//    bestimmen (Spezifität, dann Reihenfolge).
// 4. Verlangen: Sieger ist jeweils die Regel aus vrtx-tokens.css mit dem
//    Maskenwert. body-Regeln schlagen html-Regeln (näheres Element).

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = dirname(fileURLToPath(import.meta.url));
const repo = join(hier, '..');
const fehler: string[] = [];
const ok = (bedingung: boolean, meldung: string) => {
  if (!bedingung) fehler.push(meldung);
};

const UEBERWACHT = ['--bg', '--surface', '--ink', '--muted', '--accent', '--accent-soft', '--a-glut', '--a-verlauf-held'];

const normalisiere = (wert: string) => wert.replace(/\s+/g, '').toLowerCase();

// --- 1: CSS-Kette in Importreihenfolge ---------------------------------
type DateiText = { datei: string; text: string };

const ladeKette = (): DateiText[] => {
  const mainTsx = readFileSync(join(repo, 'src/main.tsx'), 'utf8');
  const treffer = [...mainTsx.matchAll(/import\s+['"]([^'"]+\.css)['"]\s*;?/g)];
  ok(treffer.length >= 5, 'main.tsx importiert unerwartet wenige CSS-Dateien (' + treffer.length + ')');
  const kette: DateiText[] = [];
  const lese = (basisordner: string, relativ: string): DateiText => {
    const pfad = resolve(basisordner, relativ);
    const label = relativ.replace(/^(\.\/)?/, '').replace(/^src\//, '');
    if (!existsSync(pfad)) {
      ok(false, 'CSS-Datei fehlt: ' + label);
      return { datei: label, text: '' };
    }
    return { datei: label, text: readFileSync(pfad, 'utf8') };
  };
  for (const t of treffer) {
    const relativ = t[1];
    const stueck = lese(join(repo, 'src'), relativ);
    // @import innerhalb der Datei gilt an seiner Position (CSS-Semantik)
    const innen = [...stueck.text.matchAll(/@import\s+(?:url\()?['"]([^'"]+)['"]\s*\)?\s*;/g)];
    for (const inn of innen) {
      if (inn[1].endsWith('.css')) {
        kette.push(lese(join(repo, 'src', dirname(relativ)), inn[1]));
      }
    }
    kette.push(stueck);
  }
  return kette;
};

// --- 2: Regeln parsen ---------------------------------------------------
type GeparsteRegel = { selector: string; medien: string[]; defs: Record<string, string> };
type Regel = GeparsteRegel & { datei: string; ordnung: number };

const parseRegeln = (text: string): GeparsteRegel[] => {
  const regeln: GeparsteRegel[] = [];
  const sauber = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const runter = (abschnitt: string, medien: string[]): void => {
    let puffer = '';
    let i = 0;
    while (i < abschnitt.length) {
      const z = abschnitt[i];
      if (z === '{') {
        const kopf = puffer.trim();
        puffer = '';
        let tiefe = 1;
        let j = i + 1;
        while (j < abschnitt.length && tiefe > 0) {
          if (abschnitt[j] === '{') tiefe += 1;
          else if (abschnitt[j] === '}') tiefe -= 1;
          j += 1;
        }
        const rumpf = abschnitt.slice(i + 1, j - 1);
        i = j;
        if (kopf.startsWith('@media') || kopf.startsWith('@supports')) {
          runter(rumpf, medien.concat(kopf));
        } else if (kopf.startsWith('@')) {
          /* @font-face, @keyframes: keine Token-Definitionen */
        } else {
          const defs: Record<string, string> = {};
          for (const zeile of rumpf.split(';')) {
            const m = zeile.match(/^\s*(--[A-Za-z0-9-]+)\s*:\s*([\s\S]+?)\s*$/);
            if (m) defs[m[1]] = m[2];
          }
          if (Object.keys(defs).length > 0) regeln.push({ selector: kopf, medien, defs });
        }
      } else {
        puffer += z;
        i += 1;
      }
    }
  };
  runter(sauber, []);
  return regeln;
};

// --- 3: Selektoren bewerten ---------------------------------------------
type Zustand = { theme: string | null; klassen: Set<string> };

const spezifitaet = (sel: string): [number, number, number] => {
  let ids = 0;
  let klassen = 0;
  let typen = 0;
  const ohneNot = sel.replace(/:not\(([^()]*)\)/g, (_ganzer, inhalt: string) => {
    const teil = spezifitaet(inhalt);
    ids += teil[0];
    klassen += teil[1];
    typen += teil[2];
    return '';
  });
  const teile = ohneNot.match(/\[[^\]]+\]|[#.:]?[A-Za-z_][A-Za-z0-9_-]*/g) ?? [];
  for (const teil of teile) {
    if (teil.startsWith('#')) ids += 1;
    else if (teil.startsWith('.') || teil.startsWith('[') || teil.startsWith(':')) klassen += 1;
    else typen += 1;
  }
  return [ids, klassen, typen];
};

const vergleiche = (a: [number, number, number], b: [number, number, number]): number => {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
};

const passt = (sel: string, element: 'html' | 'body', zustand: Zustand): boolean => {
  let rest = sel;
  const typ = rest.match(/^(html|body)(?![\w-])/);
  if (typ) {
    if (typ[1] !== element) return false;
    rest = rest.slice(typ[1].length);
  }
  while (rest.length > 0) {
    if (rest.startsWith(':root')) {
      if (element !== 'html') return false;
      rest = rest.slice(5);
      continue;
    }
    const nicht = rest.match(/^:not\(([^()]*)\)/);
    if (nicht) {
      if (passt(nicht[1], element, zustand)) return false;
      rest = rest.slice(nicht[0].length);
      continue;
    }
    const klasse = rest.match(/^\.([A-Za-z_][\w-]*)/);
    if (klasse) {
      if (!zustand.klassen.has(klasse[1])) return false;
      rest = rest.slice(klasse[0].length);
      continue;
    }
    const attr = rest.match(/^\[([A-Za-z-]+)(?:=['"]([^'"]*)['"])?\]/);
    if (attr) {
      const soll = attr[2];
      const aktuell = attr[1] === 'data-theme' ? zustand.theme : null;
      if (soll === undefined) {
        if (aktuell === null) return false;
      } else if (aktuell !== soll) {
        return false;
      }
      rest = rest.slice(attr[0].length);
      continue;
    }
    return false; // unbekanntes Konstrukt: gilt als nicht passend
  }
  return true;
};

// --- 4: Sieger je Zustand bestimmen und prüfen --------------------------
const kette = ladeKette();
const regeln: Regel[] = [];
let ordnung = 0;
for (const stueck of kette) {
  for (const r of parseRegeln(stueck.text)) {
    ordnung += 1;
    regeln.push({ ...r, datei: stueck.datei, ordnung });
  }
}
ok(regeln.length > 10, 'Kaskade: zu wenige Regeln mit Variablen-Definitionen gefunden (' + regeln.length + ')');

// Definitionen in Medienabfragen sind hier nicht simulierbar → laut melden
for (const r of regeln) {
  const namen = Object.keys(r.defs).filter((n) => UEBERWACHT.includes(n));
  if (r.medien.length > 0 && namen.length > 0) {
    ok(false, 'Design-Variable in Medienabfrage definiert (nicht simulierbar): ' + namen.join(', ') + ' in ' + r.datei);
  }
}

// Zustand je ELEMENT, nicht je Theme: html trägt data-theme und die .dark-Klasse
// (so setzt es theme-init.js), body trägt beides nicht. Wer html und body
// denselben Zustand gibt, lässt [data-theme=…] fälschlich auf body passen und
// umgeht die html-Prüfung — genau das maskierte die erste Fassung dieses Tests
// (Vakuum-Grün, gefunden über die berechneten Stile im Audit-Build).
const zustaende: Record<string, Zustand> = {
  hell: { theme: 'light', klassen: new Set<string>() },
  dunkel: { theme: 'dark', klassen: new Set(['dark']) },
};
const bodyZustand: Zustand = { theme: null, klassen: new Set<string>() };

const ERWARTET: Record<string, Record<string, string>> = {
  hell: {
    '--bg': '#F3F4F6',
    '--surface': '#FFFFFF',
    '--ink': '#171A20',
    '--muted': '#626B79',
    '--accent': '#1E7A4D',
    '--accent-soft': '#E7F2EC',
    '--a-glut': 'var(--accent)',
    '--a-verlauf-held': 'var(--akzent-flaeche)',
  },
  dunkel: {
    '--bg': '#0D1210',
    '--surface': '#151A18',
    '--ink': '#ECF1EE',
    '--muted': '#A7B3AC',
    '--accent': '#57B887',
    '--accent-soft': 'rgb(30 122 77 / 0.2)',
    '--a-glut': 'var(--accent)',
    '--a-verlauf-held': 'var(--akzent-flaeche)',
  },
};

type Fund = { regel: Regel; spez: [number, number, number]; selector: string } | null;

const siegerAuf = (element: 'html' | 'body', zustand: Zustand, name: string): Fund => {
  let best: Fund = null;
  for (const r of regeln) {
    if (!(name in r.defs)) continue;
    for (const sel of r.selector.split(',').map((s) => s.trim()).filter((s) => s.length > 0)) {
      if (/\s|>|\+|~/.test(sel)) {
        ok(false, 'Kombinator-Selektor mit Design-Variable (nicht simulierbar): ' + name + ' unter „' + sel + '” in ' + r.datei);
        continue;
      }
      if (!passt(sel, element, zustand)) continue;
      const sp = spezifitaet(sel);
      if (best === null || vergleiche(sp, best.spez) > 0 || (vergleiche(sp, best.spez) === 0 && r.ordnung > best.regel.ordnung)) {
        best = { regel: r, spez: sp, selector: sel };
      }
    }
  }
  return best;
};

let geprueft = 0;
for (const [modus, zustand] of Object.entries(zustaende)) {
  for (const name of UEBERWACHT) {
    const aufBody = siegerAuf('body', bodyZustand, name);
    const sieger = aufBody ?? siegerAuf('html', zustand, name);
    geprueft += 1;
    if (sieger === null) {
      ok(false, 'Kaskade ' + modus + ': kein Sieger für ' + name);
      continue;
    }
    const datei = sieger.regel.datei;
    ok(
      datei === 'styles/vrtx-tokens.css',
      'Kaskade ' + modus + ': ' + name + ' gewinnt in ' + datei + ' („' + sieger.selector + '”), erwartet styles/vrtx-tokens.css',
    );
    const wert = normalisiere(sieger.regel.defs[name]);
    const soll = normalisiere(ERWARTET[modus][name]);
    ok(
      wert === soll,
      'Kaskade ' + modus + ': ' + name + ' = „' + sieger.regel.defs[name] + '” aus ' + datei + ', erwartet „' + ERWARTET[modus][name] + '”',
    );
  }
}

// --- Ergebnis ----------------------------------------------------------
if (fehler.length > 0) {
  console.error('design-cascade-selftest: ' + fehler.length + ' Fehler');
  for (const f of fehler) console.error('  - ' + f);
  process.exit(1);
}
console.log(
  'design-cascade-selftest: alle Prüfungen bestanden (' +
    geprueft +
    ' Siegerprüfungen, vrtx-tokens.css gewinnt hell und dunkel)',
);
