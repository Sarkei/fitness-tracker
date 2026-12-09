/**
 * Mealplanner-Verbindung im Profil.
 *
 * Der Kopplungscode wird im Mealplanner unter Profil erzeugt und hier eingetragen.
 * Der Fitness-Tracker liest damit den Wochenplan (Gerichte pro Tag) und zeigt ihn
 * im Coach-Kontext. Der Code bleibt serverseitig und geht nie an den Browser zurück.
 */
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Link2, Loader2, Trash2, Utensils } from 'lucide-react';
import { api } from '@/src/lib/api';
import { Badge, Feld, Knopf, Pille } from '@/src/components/kit/kit';

type Status = {
  connected: boolean;
  baseUrl: string;
  householdName: string | null;
  connectedAt: string | null;
  lastSync: string | null;
  lastError: string | null;
  hasCode: boolean;
};

type WochenEintrag = {
  tag: string;
  mahlzeit: string;
  titel: string;
  portionen: number | null;
  kcal: number | null;
};

type WochenPlan = { woche: string; anzahl: number; kcalSumme: number; eintraege: WochenEintrag[] };

function fmtDatum(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function MealplannerConnect() {
  const [status, setStatus] = useState<Status | null>(null);
  const [woche, setWoche] = useState<WochenPlan | null>(null);
  const [laedt, setLaedt] = useState(true);
  const [arbeitet, setArbeitet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [erfolg, setErfolg] = useState<string | null>(null);
  const [offen, setOffen] = useState(false);
  const [code, setCode] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://meal-planner.nas-timgreen.com');

  const laden = useCallback(async () => {
    setLaedt(true);
    try {
      const s = await api<Status>('/api/integrations/mealplanner');
      setStatus(s);
      setBaseUrl(s.baseUrl);
      if (s.connected) {
        try {
          setWoche(await api<WochenPlan>('/api/integrations/mealplanner/week'));
        } catch {
          setWoche(null);
        }
      } else {
        setWoche(null);
      }
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Status konnte nicht geladen werden.');
    } finally {
      setLaedt(false);
    }
  }, []);

  useEffect(() => {
    void laden();
  }, [laden]);

  const verbinden = async () => {
    if (!code.trim()) {
      setFehler('Bitte den Kopplungscode aus dem Mealplanner einfügen.');
      return;
    }
    setArbeitet(true);
    setFehler(null);
    setErfolg(null);
    try {
      // Eigene Adresse mitgeben: der Mealplanner meldet Planänderungen sofort hierher.
      const eigeneAdresse = `${window.location.origin}/api/integrations/mealplanner/webhook`;
      const res = await api<{ householdName: string | null }>('/api/integrations/mealplanner/connect', {
        method: 'POST',
        body: JSON.stringify({
          code: code.trim(),
          baseUrl: baseUrl.trim(),
          callbackUrl: eigeneAdresse,
        }),
      });
      setCode('');
      setOffen(false);
      setErfolg(`Verbunden mit ${res.householdName || 'dem Mealplanner'}.`);
      await laden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Verbindung fehlgeschlagen.');
    } finally {
      setArbeitet(false);
    }
  };

  const trennen = async () => {
    if (!window.confirm('Mealplanner-Verbindung trennen? Der Wochenplan wird dann nicht mehr gelesen.')) return;
    setArbeitet(true);
    try {
      await api('/api/integrations/mealplanner', { method: 'DELETE' });
      setErfolg('Verbindung getrennt.');
      await laden();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Trennen fehlgeschlagen.');
    } finally {
      setArbeitet(false);
    }
  };

  return (
    <section className="p-karte" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: 'var(--radius-sm)',
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
        >
          <Utensils size={16} aria-hidden />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13.5, fontWeight: 620 }}>Mealplanner</span>
            {status?.connected && (
              <Badge ton="gut">
                <CheckCircle2 size={11} aria-hidden /> verbunden
              </Badge>
            )}
          </div>
          <p style={{ margin: '3px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
            {laedt
              ? 'Status wird geladen …'
              : status?.connected
                ? `Erfolgreich verbunden${status.householdName ? ` · ${status.householdName}` : ''}`
                : 'Kopplungscode im Mealplanner unter Profil erzeugen und hier eintragen.'}
          </p>
          {status?.connected && (
            <p style={{ margin: '3px 0 0', fontSize: 11.5, color: 'var(--muted)' }}>
              Zuletzt synchronisiert: {fmtDatum(status.lastSync ?? status.connectedAt)}
            </p>
          )}
        </div>
        <div style={{ display: 'flex', flexShrink: 0, alignItems: 'center', gap: 6 }}>
          {status?.connected ? (
            <Knopf
              variante="still"
              aria-label="Mealplanner-Verbindung trennen"
              title="Verbindung trennen"
              disabled={arbeitet}
              onClick={() => void trennen()}
              style={{ width: 44, height: 44, minHeight: 44, padding: 0 }}
            >
              <Trash2 size={17} aria-hidden />
            </Knopf>
          ) : (
            <Pille onClick={() => setOffen((v) => !v)} style={{ minHeight: 44 }}>
              <Link2 size={14} aria-hidden /> Verbinden
            </Pille>
          )}
        </div>
      </div>

      {status?.connected && (
        <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)' }}>
          Änderungen an der Woche kommen sofort an — die App meldet jede Planänderung. Der
          Sync-Knopf ist nur für den manuellen Abgleich nötig.
        </p>
      )}

      {offen && !status?.connected && (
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
          <Feld
            label="Kopplungscode"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="XXXX-XXXX-XXXX"
          />
          <Feld
            label="Adresse"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Knopf variante="voll" disabled={arbeitet} onClick={() => void verbinden()}>
              {arbeitet ? <Loader2 size={15} aria-hidden /> : <Link2 size={15} aria-hidden />}
              Verbinden
            </Knopf>
            <a
              href={`${baseUrl.replace(/\/$/, '')}/#/settings`}
              target="_blank"
              rel="noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                minHeight: 44,
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--muted)',
                textDecoration: 'none',
              }}
            >
              Code im Mealplanner holen <ExternalLink size={13} aria-hidden />
            </a>
          </div>
        </div>
      )}

      {status?.connected && woche && woche.anzahl > 0 && (
        <p style={{ margin: 0, paddingTop: 10, borderTop: '1px solid var(--line)', fontSize: 12, color: 'var(--muted)' }}>
          Wochenplan gelesen: {woche.anzahl} {woche.anzahl === 1 ? 'Gericht' : 'Gerichte'} ·{' '}
          {woche.kcalSumme} kcal
        </p>
      )}
      {status?.connected && (!woche || woche.anzahl === 0) && !laedt && (
        <p style={{ margin: 0, paddingTop: 10, borderTop: '1px solid var(--line)', fontSize: 12, color: 'var(--muted)' }}>
          Für diese Woche ist im Mealplanner nichts geplant.
        </p>
      )}

      {fehler && (
        <p
          style={{
            margin: 0,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 6,
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            fontSize: 12,
            lineHeight: 1.5,
          }}
          role="alert"
        >
          <AlertCircle size={14} aria-hidden style={{ marginTop: 1, flexShrink: 0 }} />
          {fehler}
        </p>
      )}
      {erfolg && (
        <p
          style={{
            margin: 0,
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--success-soft)',
            color: 'var(--success)',
            fontSize: 12,
            lineHeight: 1.5,
          }}
        >
          {erfolg}
        </p>
      )}
    </section>
  );
}
