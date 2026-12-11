/**
 * Karte „Push-Benachrichtigungen" für die Einstellungen.
 *
 * Meldet das aktuelle Gerät für Web Push an. Der Browser zeigt beim ersten Mal
 * einen Berechtigungsdialog — ohne Zustimmung passiert nichts.
 *
 * **Auf dem iPhone** funktioniert das nur, wenn die App über „Zum Home-Bildschirm"
 * installiert wurde (ab iOS 16.4). Safari im normalen Tab kann kein Push
 * empfangen; das erkennt die Karte und sagt es klar, statt still zu scheitern.
 *
 */

import { useEffect, useState } from 'react';
import { AlertCircle, Bell, BellOff, Check, Loader2, Smartphone } from 'lucide-react';
import { Badge, Knopf, Schalter } from '@/src/components/kit/kit';

type Status = { angemeldet: number; konfiguriert: boolean };

type KategorieZeile = { kategorie: string; titel: string; beschreibung: string; aktiv: boolean };

type Verlaufszeile = {
  kategorie: string;
  ereignis: string;
  titel: string;
  text: string;
  url: string | null;
  stand: string;
  grund: string | null;
  zeit: string;
};

/** Wie die Unterdrückungs-Gründe in der App heissen. */
const GRUND_TEXT: Record<string, string> = {
  'kategorie-aus': 'Art ist ausgeschaltet',
  'ausserhalb-zeitfenster': 'nicht im Zeitfenster',
  ruhezeit: 'Ruhezeit (22–6 Uhr)',
  tageslimit: 'Tageslimit der Art erreicht',
  'kein-geraet': 'kein Gerät angemeldet',
};

/** Holt den Auth-Header der jeweiligen App (Token liegt in unterschiedlichen Schlüsseln). */
function authHeader(): Record<string, string> {
  const kandidaten = ['vrtx_jwt', 'token', 'mealplanner.token', 'darts-token', 'auth_token'];
  try {
    for (const k of kandidaten) {
      const v = localStorage.getItem(k);
      if (v) return { Authorization: `Bearer ${v}` };
    }
  } catch {
    /* kein localStorage */
  }
  return {};
}

/** Ob dieser Browser Push kann — und ob er es hier auch darf. */
function faehigkeit(): { moeglich: boolean; grund?: string } {
  if (typeof window === 'undefined') return { moeglich: false };
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { moeglich: false, grund: 'Dieser Browser unterstützt kein Push.' };
  }
  // iPhone: nur als installierte App, nicht im Safari-Tab.
  const istIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const installiert =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (istIos && !installiert) {
    return {
      moeglich: false,
      grund: 'Auf dem iPhone erst über „Teilen → Zum Home-Bildschirm" installieren, dann funktioniert Push.',
    };
  }
  return { moeglich: true };
}

/**
 * Base64url → Bytes für `applicationServerKey`.
 *
 * Der Cast auf `BufferSource` ist nötig, weil sich die Typdefinition von
 * `applicationServerKey` zwischen TypeScript-Versionen unterscheidet.
 */
function schluesselAlsBytes(b64: string): BufferSource {
  const roh = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const arr = new Uint8Array(roh.length);
  for (let i = 0; i < roh.length; i += 1) arr[i] = roh.charCodeAt(i);
  return arr as unknown as BufferSource;
}

export default function PushKarte({
  basis = '/api/push',
  kategorienBasis = '/api/benachrichtigungen',
  titel = 'Benachrichtigungen',
  beschreibung = 'Nachrichten direkt aufs Handy — auch wenn die App geschlossen ist.',
}: {
  basis?: string;
  kategorienBasis?: string;
  titel?: string;
  beschreibung?: string;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null);
  const [diesesGeraet, setDiesesGeraet] = useState(false);
  const [kategorien, setKategorien] = useState<KategorieZeile[]>([]);
  const [verlauf, setVerlauf] = useState<Verlaufszeile[]>([]);
  const [verlaufOffen, setVerlaufOffen] = useState(false);

  const f = faehigkeit();

  const laden = async () => {
    try {
      const r = await fetch(basis, { headers: authHeader() });
      if (r.ok) setStatus((await r.json()) as Status);
    } catch {
      setStatus(null);
    }
    // Ist dieses Gerät schon angemeldet?
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setDiesesGeraet(Boolean(sub));
    } catch {
      setDiesesGeraet(false);
    }
    // Welche Arten sind an, und was ist zuletzt rausgegangen?
    try {
      const k = await fetch(`${kategorienBasis}/kategorien`, { headers: authHeader() });
      if (k.ok) {
        const d = (await k.json()) as { kategorien?: KategorieZeile[] };
        setKategorien(d.kategorien ?? []);
      }
    } catch {
      /* Server ohne Kategorien-Endpunkt — dann bleibt die Liste leer */
    }
    try {
      const v = await fetch(`${kategorienBasis}/verlauf?limit=12`, { headers: authHeader() });
      if (v.ok) {
        const d = (await v.json()) as { verlauf?: Verlaufszeile[] };
        setVerlauf(d.verlauf ?? []);
      }
    } catch {
      /* dito */
    }
  };

  const umschalten = async (kategorie: string, aktiv: boolean) => {
    // Sofort umschalten, damit der Tipp nicht hängt; bei Fehler zurückdrehen.
    setKategorien((alt) => alt.map((k) => (k.kategorie === kategorie ? { ...k, aktiv } : k)));
    try {
      const r = await fetch(`${kategorienBasis}/kategorien`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({ kategorie, aktiv }),
      });
      if (!r.ok) throw new Error('abgelehnt');
    } catch {
      setKategorien((alt) => alt.map((k) => (k.kategorie === kategorie ? { ...k, aktiv: !aktiv } : k)));
      setMeldung({ art: 'fehler', text: 'Einstellung konnte nicht gespeichert werden.' });
    }
  };

  /** Zwei `applicationServerKey` byteweise vergleichen. */
  const schluesselGleich = (a: ArrayBuffer | null | undefined, b: BufferSource) => {
    if (!a) return false;
    const x = new Uint8Array(a);
    const y = new Uint8Array(b as ArrayBuffer);
    return x.length === y.length && x.every((v, i) => v === y[i]);
  };

  /**
   * Meldet das Gerät neu an, wenn der Server einen anderen Schlüssel hat als die
   * bestehende Anmeldung. Ohne das bricht `pushManager.subscribe` mit
   * `InvalidStateError` ab und es sähe aus, als wäre das Gerät noch versorgt.
   */
  const heilen = async () => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!reg || !sub) return;

    const kr = await fetch(`${basis}/key`, { headers: authHeader() });
    if (!kr.ok) return;
    const { publicKey } = (await kr.json()) as { publicKey?: string };
    if (!publicKey) return;

    const neu = schluesselAlsBytes(publicKey);
    if (schluesselGleich(sub.options?.applicationServerKey as ArrayBuffer | null, neu)) return;

    await sub.unsubscribe();
    const frisch = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: neu });
    const sr = await fetch(`${basis}/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      body: JSON.stringify({ subscription: frisch.toJSON(), geraet: navigator.userAgent.slice(0, 60) }),
    });
    if (!sr.ok) throw new Error('Server hat die Anmeldung abgelehnt.');
    setDiesesGeraet(true);
    setMeldung({
      art: 'ok',
      text: 'Dieses Gerät war mit einem alten Schlüssel angemeldet und ist jetzt neu verbunden.',
    });
  };

  useEffect(() => {
    void (async () => {
      try {
        await heilen();
      } catch {
        /* still — beim nächsten Öffnen erneut versuchen */
      }
      await laden();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basis]);

  const anmelden = async () => {
    setLaeuft(true);
    setMeldung(null);
    try {
      // Berechtigung erfragen
      const erlaubnis = await Notification.requestPermission();
      if (erlaubnis !== 'granted') {
        setMeldung({ art: 'fehler', text: 'Ohne Berechtigung können keine Nachrichten ankommen.' });
        return;
      }

      // Service Worker registrieren (liegt als /sw.js bereit)
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      // Öffentlichen Schlüssel vom Server holen
      const kr = await fetch(`${basis}/key`, { headers: authHeader() });
      const { publicKey } = (await kr.json()) as { publicKey?: string };
      if (!publicKey) throw new Error('Kein Schlüssel vom Server.');

      // Eine vorhandene Anmeldung mit anderem Schlüssel würde `subscribe` abbrechen.
      const neu = schluesselAlsBytes(publicKey);
      const alt = await reg.pushManager.getSubscription();
      if (alt && !schluesselGleich(alt.options?.applicationServerKey as ArrayBuffer | null, neu)) {
        await alt.unsubscribe();
      }

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: neu,
      });

      const sr = await fetch(`${basis}/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({ subscription: sub.toJSON(), geraet: navigator.userAgent.slice(0, 60) }),
      });
      if (!sr.ok) throw new Error('Server hat die Anmeldung abgelehnt.');

      setDiesesGeraet(true);
      await laden();
      setMeldung({ art: 'ok', text: 'Dieses Gerät ist angemeldet.' });
    } catch (e) {
      setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Anmelden fehlgeschlagen.' });
    } finally {
      setLaeuft(false);
    }
  };

  const testen = async () => {
    setLaeuft(true);
    setMeldung(null);
    try {
      const r = await fetch(`${basis}/test`, { method: 'POST', headers: authHeader() });
      const d = (await r.json()) as { ok?: boolean; fehler?: string };
      setMeldung(
        d.ok
          ? { art: 'ok', text: 'Testnachricht ist raus — schau aufs Handy.' }
          : { art: 'fehler', text: d.fehler ?? 'Versand fehlgeschlagen.' },
      );
    } catch {
      setMeldung({ art: 'fehler', text: 'Test fehlgeschlagen.' });
    } finally {
      setLaeuft(false);
    }
  };

  const abmelden = async () => {
    setLaeuft(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch(`${basis}/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeader() },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setDiesesGeraet(false);
      await laden();
      setMeldung({ art: 'ok', text: 'Dieses Gerät ist abgemeldet.' });
    } catch {
      setMeldung({ art: 'fehler', text: 'Abmelden fehlgeschlagen.' });
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <section className="p-karte" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 620 }}>
          <Bell size={14} aria-hidden style={{ color: 'var(--accent)' }} /> {titel}
        </span>
        {diesesGeraet && (
          <Badge ton="gut">
            <Check size={10} aria-hidden /> aktiv
          </Badge>
        )}
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: 'var(--muted)' }}>{beschreibung}</p>

      {!f.moeglich ? (
        <p
          style={{
            margin: 0,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--surface-2)',
            fontSize: 12,
            lineHeight: 1.5,
            color: 'var(--muted)',
          }}
        >
          <Smartphone size={14} aria-hidden style={{ marginTop: 2, flexShrink: 0 }} />
          {f.grund}
        </p>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {!diesesGeraet ? (
              <Knopf variante="voll" disabled={laeuft} onClick={() => void anmelden()}>
                {laeuft ? <Loader2 size={14} aria-hidden /> : <Bell size={14} aria-hidden />}
                Dieses Gerät anmelden
              </Knopf>
            ) : (
              <>
                <Knopf variante="voll" disabled={laeuft} onClick={() => void testen()}>
                  {laeuft ? <Loader2 size={14} aria-hidden /> : <Bell size={14} aria-hidden />}
                  Testnachricht
                </Knopf>
                <Knopf variante="rand" disabled={laeuft} onClick={() => void abmelden()}>
                  <BellOff size={14} aria-hidden /> Abmelden
                </Knopf>
              </>
            )}
          </div>

          {status && status.angemeldet > 0 && (
            <p style={{ margin: 0, fontSize: 11.5, color: 'var(--muted)' }}>
              {status.angemeldet} {status.angemeldet === 1 ? 'Gerät' : 'Geräte'} angemeldet.
            </p>
          )}
        </>
      )}

      {meldung && (
        <p
          role="status"
          style={{
            margin: 0,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 6,
            borderRadius: 'var(--radius-sm)',
            padding: '8px 10px',
            fontSize: 12,
            lineHeight: 1.5,
            background: meldung.art === 'ok' ? 'var(--success-soft)' : 'var(--danger-soft)',
            color: meldung.art === 'ok' ? 'var(--success)' : 'var(--danger)',
          }}
        >
          {meldung.art === 'ok' ? <Check size={13} aria-hidden style={{ marginTop: 2 }} /> : null}
          {meldung.text}
        </p>
      )}

      {/* ── Was benachrichtigt wird ─────────────────────────────────────── */}
      {kategorien.length > 0 && (
        <div style={{ marginTop: 4, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
          <p
            style={{
              margin: 0,
              fontSize: 11,
              fontWeight: 650,
              letterSpacing: '.07em',
              textTransform: 'uppercase',
              color: 'var(--muted)',
            }}
          >
            Was du bekommst
          </p>
          <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column' }}>
            {kategorien.map((k) => (
              <div
                key={k.kategorie}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 0',
                  borderBottom: '1px solid var(--line)',
                }}
              >
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
                    {k.titel}
                  </span>
                  <span style={{ display: 'block', fontSize: 11.5, lineHeight: 1.45, color: 'var(--muted)' }}>
                    {k.beschreibung}
                  </span>
                </span>
                <Schalter
                  an={k.aktiv}
                  onChange={(an) => void umschalten(k.kategorie, an)}
                  label={k.titel}
                />
              </div>
            ))}
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)' }}>
            Ruhezeit 22–6 Uhr. Höchstens sechs Meldungen je Art und Tag.
          </p>
        </div>
      )}

      {/* ── Was zuletzt rausging ───────────────────────────────────────── */}
      {verlauf.length > 0 && (
        <div style={{ marginTop: 4, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
          <Knopf variante="still" weit onClick={() => setVerlaufOffen((o) => !o)}>
            <span style={{ flex: 1, textAlign: 'left', fontSize: 12, fontWeight: 620 }}>Zuletzt gesendet</span>
            <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--muted)' }}>
              {verlaufOffen ? 'ausblenden' : `${verlauf.length} ansehen`}
            </span>
          </Knopf>

          {verlaufOffen && (
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {verlauf.map((v, i) => {
                const angekommen = v.stand === 'gesendet';
                return (
                  <div
                    key={`${v.zeit}-${v.ereignis}-${i}`}
                    style={{
                      borderRadius: 'var(--radius-sm)',
                      padding: '8px 10px',
                      border: '1px solid var(--line)',
                      background: 'var(--surface-2)',
                      opacity: angekommen ? 1 : 0.8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 620, color: 'var(--ink)' }}>{v.titel}</span>
                      <span style={{ flexShrink: 0, fontSize: 10.5, color: 'var(--muted)' }}>{v.zeit}</span>
                    </div>
                    <p style={{ margin: '2px 0 0', fontSize: 11.5, lineHeight: 1.45, color: 'var(--muted)' }}>
                      {v.text}
                    </p>
                    {!angekommen && (
                      <p style={{ margin: '4px 0 0', display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, color: 'var(--danger)' }}>
                        <AlertCircle size={12} aria-hidden />
                        nicht zugestellt: {v.grund ? (GRUND_TEXT[v.grund] ?? v.grund) : 'unbekannt'}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
