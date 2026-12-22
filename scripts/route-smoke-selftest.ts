/**
 * Route-Smoke-Test: letzter Baustein von Phase 0 (lebendiger Routen-Check).
 *
 * Startet den echten Server (tsx server.ts, NODE_ENV=production,also mit
 * statischem Frontend-Serving statt Vite-Dev-Middleware) gegen eine frische Test-Postgres und
 * treibt jede API-Route der Goldliste scripts/routeGuard.golden.txt einmal an.
 * Geprueft wird, was der statische Route-Gardist nicht sehen kann:
 *
 *  - Erreichbarkeit: /api/*-Routen muessen JSON antworten. Eine HTML-Antwort
 *    verraet eine zur Laufzeit verlorene Route, die im SPA-Fallback (get *)
 *    verschwindet bzw. Express-404 laeuft. Timeouts und 500er auf Routen ohne
 *    Pfad-Parameter sind harte Befunde; mit synthetischen IDs nur Hinweise.
 *  - Auth-Verhalten: geschuetzte Routen antworten ohne Token mit 401; mit
 *    gueltigem Token darf ausser bei Login-artigen Routen kein 401 mehr
 *    entstehen. Admin-Routen pruefen Basic-Auth aus ADMIN_USERNAME/ADMIN_PASSWORD.
 *  - Oeffentliche Flaeche: alle Routen, die ohne Token antworten, werden als
 *    Liste ausgegeben (Eingang fuer den Sicherheits-Audit in Phase 1).
 *
 * Kein Fachtest-Duplikat: Request-Bodies bleiben leer ({}), inhaltliche
 * Erwartungen treffen die Fach-Selftests.
 *
 * Environment (alles Pflicht, es gibt bewusst keinen Fallback auf
 * Produktivwerte): POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER,
 * POSTGRES_PASSWORD, JWT_SECRET (mindestens 32 Zeichen), ADMIN_PASSWORD
 * (mindestens 12 Zeichen). Optional: ADMIN_USERNAME (Standard admin),
 * SMOKE_PORT (Standard 3999).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dir, '..');

type Phase = 'unauth' | 'auth' | 'admin';

interface RouteSpec {
  method: string;
  path: string;
  url: string;
  hatParams: boolean;
}

interface Probe {
  route: RouteSpec;
  phase: Phase;
  status: number;
  contentType: string;
  bodySnippet: string;
}

const requiredEnv = [
  'POSTGRES_HOST', 'POSTGRES_PORT', 'POSTGRES_DB', 'POSTGRES_USER',
  'POSTGRES_PASSWORD', 'JWT_SECRET', 'ADMIN_PASSWORD',
];
for (const key of requiredEnv) {
  if (!String(process.env[key] ?? '').trim()) {
    console.error('SMOKE-FAIL: Umgebungsvariable ' + key + ' fehlt oder ist leer.');
    process.exit(1);
  }
}

const adminUser = (process.env.ADMIN_USERNAME ?? '').trim() || 'admin';
const adminPass = String(process.env.ADMIN_PASSWORD ?? '');
const port = parseInt(String(process.env.SMOKE_PORT ?? '3999'), 10);
const base = 'http://127.0.0.1:' + String(port);

/**
 * Login-artige und credential-basierte Routen duerfen auch mit gueltigem
 * Nutzer-Token ein 401 liefern (eigene Pruefung statt requireAuth).
 */
function istLoginartig(p: string): boolean {
  return p.startsWith('/api/auth/') || p === '/api/admin/login' || p.endsWith('/webhook');
}

/**
 * Destruktive Lebenszyklus-Routen: sie veraendern den Testaccount selbst
 * (cancel-registration loescht jeden Account mit unvollstaendigem Onboarding,
 * delete-account und change-password aendern die Zugangsdaten). Mit dem Token
 * des Testnutzers angefahren zerstoeren sie den eigenen Lauf; sie werden
 * deshalb nur ohne Token (Erreichbarkeit, 401) geprueft.
 */
const SELBSTZERSTOERER = new Set([
  '/api/auth/cancel-registration',
  '/api/auth/change-password',
  '/api/auth/delete-account',
]);

const goldenPath = path.join(__dir, 'routeGuard.golden.txt');
const routes: RouteSpec[] = fs.readFileSync(goldenPath, 'utf-8')
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => {
    const sp = line.indexOf(' ');
    return { method: line.slice(0, sp).toLowerCase(), path: line.slice(sp + 1) };
  })
  .filter((r) => r.path.startsWith('/api/') && ['get', 'post', 'put', 'patch', 'delete'].includes(r.method))
  .map((r) => ({ ...r, url: r.path.replace(/:[A-Za-z0-9_]+/g, '1'), hatParams: r.path.includes(':') }));

if (routes.length === 0) {
  console.error('SMOKE-FAIL: keine API-Routen in ' + goldenPath + ' gefunden.');
  process.exit(1);
}

let server: ChildProcess | null = null;
let serverLog = '';
let beendetAbsichtlich = false;

function logSchwanz(zeilenzahl: number): string {
  const zeilen = serverLog.split('\n');
  return zeilen.slice(Math.max(0, zeilen.length - zeilenzahl)).join('\n');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function warteAufServer(): Promise<void> {
  const frist = Date.now() + 120000;
  while (Date.now() < frist) {
    if (server && server.exitCode !== null) {
      console.error('SMOKE-FAIL: Server endete vor dem Start, Exit ' + String(server.exitCode));
      console.error(logSchwanz(40));
      process.exit(1);
    }
    try {
      const res = await fetch(base + '/api/ping', { signal: AbortSignal.timeout(3000) });
      if (res.ok) return;
    } catch {
      /* Server noch nicht bereit */
    }
    await sleep(1000);
  }
  console.error('SMOKE-FAIL: /api/ping antwortete nicht innerhalb von 120 s.');
  console.error(logSchwanz(40));
  process.exit(1);
}

async function anfrage(route: RouteSpec, phase: Phase, token: string): Promise<Probe> {
  const start = Date.now();
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (phase === 'auth') headers.cookie = 'vrtx_session=' + token;
  if (phase === 'admin') {
    headers.authorization = 'Basic ' + Buffer.from(adminUser + ':' + adminPass).toString('base64');
  }
  const init: RequestInit = {
    method: route.method.toUpperCase(),
    headers,
    signal: AbortSignal.timeout(30000),
  };
  if (route.method === 'post' || route.method === 'put' || route.method === 'patch') {
    init.body = '{}';
  }
  try {
    const res = await fetch(base + route.url, init);
    const bodyText = await res.text();
    const dauer = Date.now() - start;
    if (dauer > 3000) {
      console.log('Route-Smoke: langsam ' + phase + ' ' + route.method + ' ' + route.url + ' -> ' + String(dauer) + ' ms');
    }
    return {
      route,
      phase,
      status: res.status,
      contentType: String(res.headers.get('content-type') ?? ''),
      bodySnippet: bodyText.slice(0, 160).replace(/\s+/g, ' '),
    };
  } catch {
    const dauer = Date.now() - start;
    if (dauer > 3000) {
      console.log('Route-Smoke: keine Antwort ' + phase + ' ' + route.method + ' ' + route.url + ' nach ' + String(dauer) + ' ms');
    }
    /*
     * Timeout (AbortSignal) oder abgebrochene Verbindung: ebenfalls ein
     * Befund. Eine Route, die auf einer leeren Datenbank laenger als das
     * Zeitlimit blockiert, haengt im echten Betrieb erst recht.
     */
    return { route, phase, status: 0, contentType: '', bodySnippet: '' };
  }
}

/*
 * Prueflaeufe gestaffelt parallelisieren: Routen mit externen Diensten koennen
 * einzeln bis ans Request-Zeitlimit laufen; sequenziell trieb das in der CI den
 * Lauf ueber alle Grenzen (zwei Abbrueche am Job-Limit). Stapelgroesse 10 bleibt
 * fuer den Server und die frische Postgres harmlos.
 */
async function imStapel(routen: RouteSpec[], phase: Phase, token: string): Promise<Probe[]> {
  const ergebnisse: Probe[] = [];
  const STAPEL = 10;
  for (let i = 0; i < routen.length; i += STAPEL) {
    const teil = await Promise.all(routen.slice(i, i + STAPEL).map((r) => anfrage(r, phase, token)));
    ergebnisse.push(...teil);
  }
  return ergebnisse;
}

async function stoppeServer(): Promise<void> {
  beendetAbsichtlich = true;
  if (!server || server.exitCode !== null) return;
  const pid = server.pid;
  try {
    if (pid) process.kill(-pid, 'SIGTERM');
    else server.kill('SIGTERM');
  } catch {
    server.kill('SIGTERM');
  }
  const frist = Date.now() + 5000;
  while (server.exitCode === null && Date.now() < frist) {
    await sleep(200);
  }
  if (server.exitCode === null) {
    const pid = server.pid;
    try {
      if (pid) process.kill(-pid, 'SIGKILL');
      else server.kill('SIGKILL');
    } catch {
      server.kill('SIGKILL');
    }
  }
}

async function main(): Promise<void> {
  console.log('Route-Smoke: ' + String(routes.length) + ' API-Routen aus der Goldliste.');
  try {
    server = spawn('npx', ['tsx', 'server.ts'], {
      cwd: repoRoot,
      env: { ...process.env, PORT: String(port), NODE_ENV: 'production' },
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); });
    server.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
    server.on('exit', (code) => {
      if (!beendetAbsichtlich) {
        console.error('SMOKE-FAIL: Server endete ungewollt, Exit ' + String(code));
        console.error(logSchwanz(40));
        process.exit(1);
      }
    });

    await warteAufServer();
    console.log('Route-Smoke: Server bereit auf Port ' + String(port) + '.');

    const fehler: string[] = [];
    const hinweise: string[] = [];
    const zaehler = new Map<string, number>();
    const unauthStatus = new Map<string, number>();
    const vermerke = (p: Probe): void => {
      const schluessel = p.phase + ':' + String(p.status);
      zaehler.set(schluessel, (zaehler.get(schluessel) ?? 0) + 1);
      if (p.phase === 'unauth') {
        unauthStatus.set(p.route.method + ' ' + p.route.path, p.status);
      }
    };
    /*
     * Hart bewertet wird nur, was eindeutig bruch ist:
     *  - HTML-Antwort auf /api/* (Route geraet in den SPA-Fallback),
     *  - Timeouts und 500er auf Routen OHNE Pfad-Parameter (dort gibt es
     *    keine synthetischen IDs, der Fehler ist echt),
     *  - 401 trotz gueltigem Token (ausser Login-artigen Routen).
     * Routen MIT Pfad-Parametern bekommen synthetische IDs; 4xx/5xx dazu sind
     * ein Hinweis (z.B. UUID-Kolumnen gegen '1'), kein Abbruch. 502/503/504
     * bedeuten 'externer Dienst nicht konfiguriert', ebenfalls nur Hinweis.
     */
    const pruefe = (p: Probe): void => {
      const hart = !p.route.hatParams;
      if (p.status === 0) {
        const meldung = p.phase + ' ' + p.route.method + ' ' + p.route.url + ' -> keine Antwort innerhalb des Zeitlimits (Timeout/Verbindungsabbruch)';
        if (hart) fehler.push(meldung); else hinweise.push(meldung);
        return;
      }
      if (p.status === 500) {
        const meldung = p.phase + ' ' + p.route.method + ' ' + p.route.url + ' -> 500 Body: ' + p.bodySnippet;
        if (hart) fehler.push(meldung); else hinweise.push(meldung);
        return;
      }
      if (p.status >= 500) {
        hinweise.push(p.phase + ' ' + p.route.method + ' ' + p.route.url + ' -> ' + String(p.status) + ' (Dienst nicht verfuegbar/konfiguriert) Body: ' + p.bodySnippet);
        return;
      }
      if (!p.contentType.toLowerCase().includes('json')) {
        fehler.push(p.phase + ' ' + p.route.method + ' ' + p.route.url + ' -> Content-Type ' + (p.contentType || 'leer') + ' statt JSON Body: ' + p.bodySnippet);
      }
    };

    for (const probe of await imStapel(routes, 'unauth', '')) {
      vermerke(probe);
      pruefe(probe);
    }
    console.log('Route-Smoke: Phase ohne Token abgeschlossen.');

    const nutzer = {
      name: 'Route Smoke',
      email: 'route-smoke-' + String(Date.now()) + '@example.test',
      password: 'route-smoke-pass-123',
      healthDataConsent: true,
    };
    const regRes = await fetch(base + '/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(nutzer),
      signal: AbortSignal.timeout(30000),
    });
    let token = '';
    const cookieAus = (res: Response): string => {
      const h = res.headers as unknown as { getSetCookie?: () => string[] };
      const alle =
        typeof h.getSetCookie === 'function' ? h.getSetCookie() : [res.headers.get('set-cookie') ?? ''];
      for (const zeile of alle) {
        const m = /vrtx_session=([^;]+)/.exec(zeile);
        if (m) return m[1];
      }
      return '';
    };
    if (regRes.ok) {
      token = cookieAus(regRes);
    } else if (regRes.status === 409) {
      const loginRes = await fetch(base + '/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(nutzer),
        signal: AbortSignal.timeout(30000),
      });
      if (loginRes.ok) {
        token = cookieAus(loginRes);
      }
    }
    if (!token) {
      console.error('SMOKE-FAIL: Testnutzer konnte nicht registriert/angemeldet werden (Register-Status ' + String(regRes.status) + ').');
      console.error(logSchwanz(40));
      process.exit(1);
    }
    console.log('Route-Smoke: Testnutzer registriert.');

    // Verifikation der Session-Mechanik (harte Pruefungen, Phase 1).
    // 1) Bearer-Rueckfallebene: eigenes JWT mit JWT_SECRET signiert.
    const profilRes = await fetch(base + '/api/profile', {
      headers: { cookie: 'vrtx_session=' + token },
      signal: AbortSignal.timeout(30000),
    });
    const profil = (await profilRes.json()) as { id?: number; uid?: string };
    const nutzerId = Number(profil.id ?? profil.uid);
    const jwtMod = (await import('jsonwebtoken')).default;
    const bearer = jwtMod.sign({ userId: nutzerId }, String(process.env.JWT_SECRET), {
      expiresIn: '1h',
    });
    const bearerRes = await fetch(base + '/api/profile', {
      headers: { authorization: 'Bearer ' + bearer },
      signal: AbortSignal.timeout(30000),
    });
    if (!bearerRes.ok) {
      fehler.push('Bearer-Rueckfallebene: GET /api/profile mit eigenem JWT -> ' + String(bearerRes.status));
    } else {
      console.log('Route-Smoke: Bearer-Rueckfallebene geprueft.');
    }
    // 2) CSRF: schreibende Cookie-Anfrage mit fremdem Origin wird abgewiesen.
    const csrfRes = await fetch(base + '/api/profile', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: 'vrtx_session=' + token,
        origin: 'https://evil.example',
      },
      body: '{}',
      signal: AbortSignal.timeout(30000),
    });
    if (csrfRes.status !== 403) {
      fehler.push('CSRF-Schutz: PATCH /api/profile mit fremdem Origin -> ' + String(csrfRes.status) + ' statt 403');
    } else {
      console.log('Route-Smoke: CSRF-Schutz geprueft.');
    }
    // 3) Logout loescht das Cookie (httpOnly geht nicht ueber den Client).
    const logoutRes = await fetch(base + '/api/auth/logout', {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
    });
    const logoutCookie = logoutRes.headers.get('set-cookie') ?? '';
    if (!logoutRes.ok || logoutCookie.indexOf('vrtx_session=;') < 0 || logoutCookie.indexOf('Expires=Thu, 01 Jan 1970') < 0) {
      fehler.push('Logout-Cookie: Status ' + String(logoutRes.status) + ', Set-Cookie: ' + logoutCookie);
    } else {
      console.log('Route-Smoke: Logout loescht Cookie geprueft.');
    }

    const nutzerRouten = routes.filter(
      (r) => !r.path.startsWith('/api/admin/') && !SELBSTZERSTOERER.has(r.path),
    );
    for (const probe of await imStapel(nutzerRouten, 'auth', token)) {
      vermerke(probe);
      pruefe(probe);
      if (probe.status === 401 && !istLoginartig(probe.route.path)) {
        fehler.push('auth ' + probe.route.method + ' ' + probe.route.url + ' -> 401 trotz gueltigem Token Body: ' + probe.bodySnippet);
      }
    }
    console.log('Route-Smoke: Phase mit Token abgeschlossen (' + String(nutzerRouten.length) + ' Routen).');

    const adminRouten = routes.filter((r) => r.path.startsWith('/api/admin/'));
    for (const probe of await imStapel(adminRouten, 'admin', token)) {
      vermerke(probe);
      pruefe(probe);
      if (probe.status === 401 && !istLoginartig(probe.route.path)) {
        fehler.push('admin ' + probe.route.method + ' ' + probe.route.url + ' -> 401 trotz korrekter Basic-Auth Body: ' + probe.bodySnippet);
      }
    }
    console.log('Route-Smoke: Phase Admin/Basic abgeschlossen (' + String(adminRouten.length) + ' Routen).');

    for (const schluessel of Array.from(zaehler.keys()).sort()) {
      console.log('  ' + schluessel + ': ' + String(zaehler.get(schluessel)));
    }

    const offen = routes.filter((r) => unauthStatus.get(r.method + ' ' + r.path) !== 401);
    console.log('Route-Smoke: ' + String(offen.length) + ' Routen antworten ohne Token (Flaeche fuer den Phase-1-Audit):');
    for (const r of offen) {
      console.log('  OHNE-401 ' + r.method + ' ' + r.path + ' -> ' + String(unauthStatus.get(r.method + ' ' + r.path)));
    }

    if (fehler.length > 0) {
      console.error('SMOKE-FAIL: ' + String(fehler.length) + ' Befund/Befunde:');
      for (const f of fehler) {
        console.error('  ' + f);
      }
      console.error('--- Server-Log (Schwanz) ---');
      console.error(logSchwanz(30));
      console.error('--- Server-Log (nur Request-Zeilen) ---');
      console.error(serverLog.split('\n').filter((zeile) => zeile.includes('DBG ')).join('\n'));
      process.exitCode = 1;
    } else {
      console.log('SMOKE-OK: alle ' + String(routes.length) + ' API-Routen erreichbar, Auth-Verhalten plausibel, keine harten Befunde.');
    }
    if (hinweise.length > 0) {
      console.log('Route-Smoke: ' + String(hinweise.length) + ' Hinweis/Hinweise (synthetische IDs oder nicht konfigurierte Dienste, kein Abbruch):');
      for (const h of hinweise) {
        console.log('  HINWEIS ' + h);
      }
    }
  } finally {
    await stoppeServer();
  }
}

/*
 * Sicherheitsnetz: Der Server laeuft als eigener Prozessgruppen-Fuehrer mit
 * Enkeln (npx -> tsx -> esbuild/node). stoppeServer killt die ganze Gruppe;
 * falls trotzdem ein Handle offen bleibt, beendet der explizite Exit den Lauf.
 */
void main().finally(() => process.exit(process.exitCode ?? 0));
