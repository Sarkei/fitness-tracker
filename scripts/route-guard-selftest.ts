import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));

/**
 * Route-Guard: stellt sicher, dass bei Refaktorierungen am Server keine Route
 * verloren geht oder neu dazukommt. Goldliste: scripts/routeGuard.golden.txt.
 * Gilt fuer server.ts und alle Module unter src/lib/server/.
 */
function collectRoutes(): string[] {
  const routes: string[] = [];
  const pattern = /app\.(get|post|put|patch|delete|use)\(\s*"([^"]+)"/g;
  const files: string[] = [path.join(__dir, '..', 'server.ts')];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts')) files.push(full);
    }
  };
  walk(path.join(__dir, '..', 'src', 'lib', 'server'));
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf-8');
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(text)) !== null) {
      routes.push(m[1] + ' ' + m[2]);
    }
  }
  return routes.sort();
}

function main(): void {
  const goldenPath = path.join(__dir, 'routeGuard.golden.txt');
  const golden = fs.readFileSync(goldenPath, 'utf-8').split('\n').filter(Boolean).sort();
  const current = collectRoutes();
  const goldenSet = new Set(golden);
  const currentSet = new Set(current);
  const fehlend = golden.filter(r => !currentSet.has(r));
  const neu = current.filter(r => !goldenSet.has(r));
  if (fehlend.length === 0 && neu.length === 0) {
    console.log('Route-Guard: ' + goldenSet.size + ' Routen identisch, alle pruefungen gruen');
    return;
  }
  if (fehlend.length > 0) console.error('Fehlende Routen: ' + fehlend.join(', '));
  if (neu.length > 0) console.error('Neue Routen: ' + neu.join(', '));
  console.error('Route-Guard: Abweichung erkannt. Bei beabsichtigten Aenderungen routeGuard.golden.txt aktualisieren.');
  process.exit(1);
}

main();
