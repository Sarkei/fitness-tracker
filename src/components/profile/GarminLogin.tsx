/**
 * Garmin-Zugang über Anmeldedaten (inoffiziell).
 *
 * Ergänzt die Personal API: kein 100-Anfragen-Limit und Felder, die die
 * offizielle API vorenthält (Schlafphasen, nächtlicher SpO₂, Atemfrequenz,
 * Body Battery). Die Zugangsdaten verlassen den Server nicht.
 */

import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, LogIn, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '@/src/lib/api';
import { Badge, Feld, Knopf, Pille } from '@/src/components/kit/kit';

type Status = {
  verbunden: boolean;
  email?: string | null;
  fehler?: string | null;
  verbundenAm?: string | null;
  tokensGueltig?: boolean;
};

/** „vor 3 Tagen" aus einem ISO-Zeitstempel. */
function seit(wert?: string | null): string {
  if (!wert) return '—';
  const t = Date.parse(wert);
  if (!Number.isFinite(t)) return '—';
  const tage = Math.floor((Date.now() - t) / 86_400_000);
  if (tage <= 0) return 'heute';
  if (tage === 1) return 'gestern';
  return `vor ${tage} Tagen`;
}

export default function GarminLogin() {
  const [offen, setOffen] = useState(false);
  const [email, setEmail] = useState('');
  const [passwort, setPasswort] = useState('');
  const [code, setCode] = useState('');
  const [mfa, setMfa] = useState(false);
  const [arbeitet, setArbeitet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [erfolg, setErfolg] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [laedt, setLaedt] = useState(true);

  const laden = async () => {
    setLaedt(true);
    try {
      const r = await api<Status>('/api/integrations/garmin/login');
      setStatus(r);
    } catch {
      setStatus({ verbunden: false });
    } finally {
      setLaedt(false);
    }
  };

  /*
   * Status beim Einbinden einmal holen. Vorher stand der Aufruf direkt im
   * Render-Body — das setzt State waehrend des Renderns und kann React zum
   * Absturz bringen (Fehler #301 nach dem Umbau).
   */
  useEffect(() => {
    let abgebrochen = false;
    api<Status>('/api/integrations/garmin/login')
      .then((r) => {
        if (!abgebrochen) setStatus(r);
      })
      .catch(() => {
        if (!abgebrochen) setStatus({ verbunden: false });
      })
      .finally(() => {
        if (!abgebrochen) setLaedt(false);
      });
    return () => {
      abgebrochen = true;
    };
  }, []);

  const absenden = async () => {
    setArbeitet(true);
    setFehler(null);
    setErfolg(null);
    try {
      const r = await api<{ ok: boolean; mfa?: boolean; hinweis?: string }>(
        '/api/integrations/garmin/login',
        { method: 'POST', body: JSON.stringify({ email, password: passwort }) },
      );
      if (r.mfa) {
        setMfa(true);
        setErfolg(r.hinweis ?? 'Code eingeben.');
      } else if (r.ok) {
        setErfolg('Verbunden. Die Werte kommen ab jetzt über deinen Garmin-Zugang.');
        setPasswort('');
        setOffen(false);
        await laden();
      }
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setArbeitet(false);
    }
  };

  const codeAbsenden = async () => {
    setArbeitet(true);
    setFehler(null);
    try {
      await api('/api/integrations/garmin/login/mfa', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setMfa(false);
      setCode('');
      setErfolg('Bestätigt. Die Verbindung steht.');
      setOffen(false);
      await laden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Code wurde abgelehnt.');
    } finally {
      setArbeitet(false);
    }
  };

  const trennen = async () => {
    setArbeitet(true);
    try {
      await api('/api/integrations/garmin/login', { method: 'DELETE' });
      setStatus({ verbunden: false });
      setErfolg(null);
      setOffen(false);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Trennen fehlgeschlagen.');
    } finally {
      setArbeitet(false);
    }
  };

  const klebt = status?.verbunden;

  return (
    <section className="p-karte" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <KeyRound size={16} aria-hidden style={{ marginTop: 2, flexShrink: 0, color: 'var(--accent)' }} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13.5, fontWeight: 620 }}>Garmin-Login</span>
            {klebt && (
              <Badge ton="gut">
                <CheckCircle2 size={11} aria-hidden /> verbunden
              </Badge>
            )}
          </div>
          <p style={{ margin: '3px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
            {laedt
              ? 'Status wird geladen …'
              : klebt
                ? `Anmeldedaten seit ${seit(status?.verbundenAm)} gespeichert. Kein Tageslimit, dafür alle Schlafwerte.`
                : 'Zusätzlicher Weg zur Uhr: kein Tageslimit und alle Schlafwerte. E-Mail und Passwort werden verschlüsselt gespeichert.'}
          </p>
          {klebt && status?.fehler && (
            <p style={{ margin: '6px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--danger)' }}>{status.fehler}</p>
          )}
        </div>
        <div style={{ display: 'flex', flexShrink: 0, alignItems: 'center', gap: 6 }}>
          {klebt ? (
            <>
              <Pille onClick={() => setOffen((v) => !v)} style={{ minHeight: 44 }}>
                Neu anmelden
              </Pille>
              <Knopf
                variante="still"
                aria-label="Garmin-Login trennen"
                title="Zugangsdaten löschen"
                disabled={arbeitet}
                onClick={() => void trennen()}
                style={{ width: 44, height: 44, minHeight: 44, padding: 0 }}
              >
                <Trash2 size={17} aria-hidden />
              </Knopf>
            </>
          ) : (
            <Pille onClick={() => setOffen((v) => !v)} style={{ minHeight: 44 }}>
              <LogIn size={14} aria-hidden /> Anmelden
            </Pille>
          )}
        </div>
      </div>

      {offen && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            marginTop: 4,
            paddingTop: 12,
            borderTop: '1px solid var(--line)',
          }}
        >
          {!mfa ? (
            <>
              <Feld
                label="E-Mail"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="deine@garmin-mail.de"
              />
              <Feld
                label="Passwort"
                type="password"
                autoComplete="current-password"
                value={passwort}
                onChange={(e) => setPasswort(e.target.value)}
                placeholder="Garmin-Passwort"
              />
              <Knopf variante="voll" disabled={arbeitet || !email || !passwort} onClick={() => void absenden()}>
                {arbeitet ? <Loader2 size={15} aria-hidden /> : <LogIn size={15} aria-hidden />}
                Anmelden
              </Knopf>
            </>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--accent)' }}>{erfolg}</p>
              <Feld
                label="Bestätigungscode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="123456"
              />
              <Knopf variante="voll" disabled={arbeitet || code.length < 4} onClick={() => void codeAbsenden()}>
                {arbeitet ? <Loader2 size={15} aria-hidden /> : <CheckCircle2 size={15} aria-hidden />}
                Bestätigen
              </Knopf>
            </>
          )}

          {fehler && (
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--danger)' }}>{fehler}</p>
          )}
          {!mfa && erfolg && !fehler && (
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--success)' }}>{erfolg}</p>
          )}

          <p style={{ margin: 0, display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)' }}>
            <ShieldCheck size={13} aria-hidden style={{ marginTop: 2, flexShrink: 0 }} />
            E-Mail und Passwort liegen verschlüsselt auf dem Server und gehen nie an den Browser
            zurück. Zwei-Faktor bleibt eingeschaltet — der Code wird einmalig abgefragt, danach
            laufen Tokens.
          </p>
        </div>
      )}
    </section>
  );
}
