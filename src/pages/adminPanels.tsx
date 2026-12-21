import { Badge, Balken, Karte, Kennzahl, Knopf, Skelett, Zeile } from '@/src/components/kit/kit';
import { AiProviderName, getModelSelectOptions } from '@/src/lib/aiModelConfig';
import { mobileSheetOverlayClass, overlayPortal } from '@/src/lib/mobileViewport';
import { AlertTriangle, Database, Eye, EyeOff, FlaskConical, Loader2, RefreshCw, Save, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ANBIETER, AiConfigState, AiModelArea, AnbieterId, BatchMigrationDto, MigrationJobDto, MigrationStatusDto } from './adminKonfigTypes';
import { ModelRecommendationHint, ModelSelect, SPALTE, logStatus, meldung } from './adminUi';

/** adminPanels: aus AdminPage.tsx herausgetrennt (Phase 0). */

/** Header fuer Admin-Anfragen: Cookie-Sitzung braucht keinen Authorization-Header. */
function adminAuthHeaders(auth: string): Record<string, string> {
  if (auth === 'cookie') return {};
  return { Authorization: auth };
}

export function ApiKeyEditor({
  provider,
  label,
  configured,
  masked,
  authHeader,
  onSaved,
}: {
  provider: 'deepseek' | 'mistral' | 'gemini';
  label: string;
  configured: boolean;
  masked?: string | null;
  authHeader: string;
  onSaved: () => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const saveKey = async () => {
    if (!apiKey.trim()) {
      setMsg({ type: 'err', text: 'Bitte einen API-Key eingeben.' });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/ai-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...adminAuthHeaders(authHeader) },
        body: JSON.stringify({ provider, apiKey }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setApiKey('');
        setMsg({ type: 'ok', text: 'Key gespeichert (wird in .env aktualisiert).' });
        onSaved();
      } else {
        setMsg({ type: 'err', text: data.error || 'Speichern fehlgeschlagen' });
      }
    } catch {
      setMsg({ type: 'err', text: 'Verbindung zum Server fehlgeschlagen' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Karte style={SPALTE}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ fontSize: 14.5, fontWeight: 620, letterSpacing: '-0.02em' }}>{label}</span>
        <Badge ton={configured ? 'gut' : 'neutral'}>{configured ? 'konfiguriert' : 'nicht gesetzt'}</Badge>
      </div>

      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
        Gespeicherte Schlüssel werden nie angezeigt. Nur ein neuer Schlüssel überschreibt den bestehenden.
      </p>

      {configured && masked ? (
        <span
          className="tabular-nums"
          style={{
            display: 'block',
            padding: '8px 10px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--surface-2)',
            color: 'var(--ink)',
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: '0.06em',
          }}
        >
          {masked}
        </span>
      ) : null}

      <div>
        <label className="p-feld-label" htmlFor={`ai-key-${provider}`}>
          Neuer Schlüssel
        </label>
        <div style={{ position: 'relative' }}>
          <input
            id={`ai-key-${provider}`}
            className="p-feld"
            style={{ paddingRight: 56 }}
            type={showKey ? 'text' : 'password'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Neuen API-Key eingeben…"
            autoComplete="off"
          />
          <Knopf
            variante="still"
            onClick={() => setShowKey((v) => !v)}
            aria-label={showKey ? 'Schlüssel verbergen' : 'Schlüssel anzeigen'}
            style={{
              position: 'absolute',
              right: 4,
              top: '50%',
              transform: 'translateY(-50%)',
              minHeight: 44,
              minWidth: 44,
              padding: 0,
            }}
          >
            {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
          </Knopf>
        </div>
      </div>

      <Knopf variante="voll" weit onClick={saveKey} disabled={saving || !apiKey.trim()}>
        <Save size={15} />
        {saving ? 'API Key aktualisieren…' : 'API Key aktualisieren'}
      </Knopf>

      {msg ? (
        <p style={meldung(msg.type === 'ok' ? 'gut' : 'fehler')} role="status">
          {msg.text}
        </p>
      ) : null}
    </Karte>
  );
}

export function ModelConfigPanel({
  aiConfig,
  authHeader,
  onSaved,
}: {
  aiConfig: AiConfigState;
  authHeader: string;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(aiConfig.models);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(aiConfig.models);
  }, [aiConfig.models]);

  const updateModel = (provider: AnbieterId, area: AiModelArea, value: string) => {
    setDraft((prev) => ({
      ...prev,
      [provider]: { ...prev[provider], [area]: value },
    }));
  };

  const saveModels = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/ai-models', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...adminAuthHeaders(authHeader) },
        body: JSON.stringify({ models: draft }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setMsg('Modelle gespeichert.');
        onSaved();
      } else {
        setMsg(data.error || 'Speichern fehlgeschlagen');
      }
    } catch {
      setMsg('Verbindung zum Server fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Karte variante="gross" style={SPALTE}>
      <div>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 620, letterSpacing: '-0.02em' }}>
          Modell-Mapping pro Bereich
        </p>
        <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
          Modell pro Bereich aus der Liste wählen — Änderungen landen in der .env.
        </p>
      </div>

      {aiConfig.areas.map((area) => (
        <div key={area.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 650,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: 'var(--muted)',
            }}
          >
            {area.label}
          </span>
          <div className="p-raster" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
            {ANBIETER.map((a) => {
              const wert = draft[a.id]?.[area.id] ?? area.recommended[a.id]?.model ?? '';
              return (
                <div key={a.id}>
                  <ModelSelect
                    label={`${area.label} · ${a.label}`}
                    value={wert}
                    options={
                      area.options?.[a.id] ??
                      getModelSelectOptions(a.id as AiProviderName, area.id, draft[a.id]?.[area.id])
                    }
                    onChange={(v) => updateModel(a.id, area.id, v)}
                  />
                  {area.recommended[a.id] ? (
                    <ModelRecommendationHint rec={area.recommended[a.id]} current={wert} />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <Knopf variante="voll" onClick={saveModels} disabled={saving}>
          <Save size={15} />
          {saving ? 'Speichern…' : 'Modelle speichern'}
        </Knopf>
        {msg ? (
          <span
            role="status"
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              color: msg.includes('fehl') ? 'var(--danger)' : 'var(--success)',
            }}
          >
            {msg}
          </span>
        ) : null}
      </div>
    </Karte>
  );
}

export function ExerciseDbKeyEditor({
  configured,
  authHeader,
  onSaved,
}: {
  configured: boolean;
  authHeader: string;
  onSaved: () => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const testKey = async () => {
    if (!apiKey.trim()) {
      setMsg({ type: 'err', text: 'Bitte RapidAPI-Key eingeben.' });
      return;
    }
    setTesting(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/exercisedb-key/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...adminAuthHeaders(authHeader) },
        body: JSON.stringify({ apiKey }),
      });
      const data = await res.json();
      if (res.ok && data.ok) setMsg({ type: 'ok', text: 'Key ist gültig – kann gespeichert werden.' });
      else setMsg({ type: 'err', text: data.error || 'Test fehlgeschlagen' });
    } catch {
      setMsg({ type: 'err', text: 'Verbindung zum Server fehlgeschlagen' });
    } finally {
      setTesting(false);
    }
  };

  const saveKey = async () => {
    if (!apiKey.trim()) {
      setMsg({ type: 'err', text: 'Bitte RapidAPI-Key eingeben.' });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/exercisedb-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...adminAuthHeaders(authHeader) },
        body: JSON.stringify({ apiKey }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setApiKey('');
        setMsg({ type: 'ok', text: 'In .env gespeichert (EXERCISEDB_RAPIDAPI_KEY) – sofort aktiv.' });
        onSaved();
      } else {
        setMsg({ type: 'err', text: data.error || 'Speichern fehlgeschlagen' });
      }
    } catch {
      setMsg({ type: 'err', text: 'Verbindung zum Server fehlgeschlagen' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Karte variante="zwei" style={SPALTE}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ fontSize: 14.5, fontWeight: 620, letterSpacing: '-0.02em' }}>
          ExerciseDB (RapidAPI)
        </span>
        <Badge ton={configured ? 'gut' : 'warn'}>{configured ? 'konfiguriert' : 'nicht in .env'}</Badge>
      </div>

      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
        RapidAPI-Key von{' '}
        <a
          href="https://rapidapi.com/ascendapi/api/edb-with-videos-and-images-by-ascendapi"
          target="_blank"
          rel="noreferrer"
          style={{ color: 'var(--accent)', fontWeight: 600 }}
        >
          AscendAPI ExerciseDB V2
        </a>
        . Auf dem Server als Umgebungsvariable{' '}
        <code
          style={{
            padding: '0 4px',
            borderRadius: 4,
            background: 'var(--surface-3)',
            fontFamily: 'inherit',
            fontSize: 12,
          }}
        >
          EXERCISEDB_RAPIDAPI_KEY
        </code>{' '}
        (Docker/Panel) oder hier in die .env speichern. Lange alphanumerische Keys werden unterstützt.
      </p>

      <div>
        <label className="p-feld-label" htmlFor="exercisedb-key">
          RapidAPI-Key
        </label>
        <div style={{ position: 'relative' }}>
          <input
            id="exercisedb-key"
            className="p-feld"
            style={{ paddingRight: 56 }}
            type={showKey ? 'text' : 'password'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="RapidAPI X-RapidAPI-Key…"
            autoComplete="off"
          />
          <Knopf
            variante="still"
            onClick={() => setShowKey((v) => !v)}
            aria-label={showKey ? 'Schlüssel verbergen' : 'Schlüssel anzeigen'}
            style={{
              position: 'absolute',
              right: 4,
              top: '50%',
              transform: 'translateY(-50%)',
              minHeight: 44,
              minWidth: 44,
              padding: 0,
            }}
          >
            {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
          </Knopf>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Knopf
          variante="rand"
          onClick={() => void testKey()}
          disabled={testing || !apiKey.trim()}
          style={{ flex: '1 1 140px' }}
        >
          <FlaskConical size={15} />
          {testing ? 'Teste…' : 'Testen'}
        </Knopf>
        <Knopf
          variante="voll"
          onClick={() => void saveKey()}
          disabled={saving || !apiKey.trim()}
          style={{ flex: '1 1 160px' }}
        >
          <Save size={15} />
          {saving ? 'Speichern…' : 'In .env speichern'}
        </Knopf>
      </div>

      {msg ? (
        <p style={meldung(msg.type === 'ok' ? 'gut' : 'fehler')} role="status">
          {msg.text}
        </p>
      ) : null}
    </Karte>
  );
}

export function DataMigrationPanel({ authHeader }: { authHeader: string }) {
  const [collapsed, setCollapsed] = useState(true);
  const [status, setStatus] = useState<MigrationStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<BatchMigrationDto | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<MigrationJobDto | null>(null);
  const [showJobModal, setShowJobModal] = useState(false);
  const [err, setErr] = useState('');

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await fetch('/api/admin/migration/status', { headers: adminAuthHeaders(authHeader) });
      if (!res.ok) throw new Error('Status konnte nicht geladen werden');
      setStatus(await res.json());
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Fehler');
    } finally {
      setLoading(false);
    }
  }, [authHeader]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const fetchJob = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/admin/migration/job/${encodeURIComponent(id)}`, {
        headers: adminAuthHeaders(authHeader),
      });
      if (!res.ok) throw new Error('Migrationsstatus konnte nicht geladen werden');
      return (await res.json()) as MigrationJobDto;
    },
    [authHeader],
  );

  useEffect(() => {
    if (!jobId || !running) return;
    let alive = true;
    const tick = async () => {
      try {
        const nextJob = await fetchJob(jobId);
        if (!alive) return;
        setJob(nextJob);
        if (nextJob.status !== 'running') {
          setRunning(false);
          if (nextJob.result) setResult(nextJob.result);
          await fetchStatus();
          return;
        }
      } catch (e: unknown) {
        if (alive) setErr(e instanceof Error ? e.message : 'Statusabfrage fehlgeschlagen');
      }
      if (alive) setTimeout(() => void tick(), 900);
    };
    void tick();
    return () => {
      alive = false;
    };
  }, [jobId, running, fetchJob, fetchStatus]);

  const runMigration = async (force: boolean) => {
    if (!force && status && status.pendingUsers === 0) {
      setErr('Keine ausstehenden Nutzer für Migration.');
      return;
    }
    setRunning(true);
    setResult(null);
    setErr('');
    setJob(null);
    setShowJobModal(true);
    try {
      const res = await fetch('/api/admin/migration/run-all-async', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...adminAuthHeaders(authHeader) },
        body: JSON.stringify({ force }),
      });
      const data = (await res.json()) as { ok?: boolean; jobId?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Migration fehlgeschlagen');
      if (!data.jobId) throw new Error('Migration Job-ID fehlt');
      setJobId(data.jobId);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Migration fehlgeschlagen');
      setRunning(false);
    } finally {
      /* running handled by polling */
    }
  };

  return (
    <Karte variante="gross" style={SPALTE}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          style={{
            flex: '1 1 220px',
            minWidth: 0,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: 0,
            border: 0,
            background: 'none',
            color: 'inherit',
            textAlign: 'left',
            cursor: 'pointer',
            font: 'inherit',
          }}
        >
          <span
            aria-hidden
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 44,
              height: 44,
              flexShrink: 0,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--surface-2)',
              color: 'var(--muted)',
            }}
          >
            <Database size={20} />
          </span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 620, letterSpacing: '-0.02em' }}>
              Daten-Migration
            </span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
              ExerciseDB · Open Food Facts · Zielversion{' '}
              <span className="tabular-nums">{status?.targetVersion ?? '…'}</span> ·{' '}
              {collapsed ? 'Ausklappen' : 'Einklappen'}
            </span>
          </span>
        </button>
        <Knopf
          variante="rand"
          onClick={() => void fetchStatus()}
          disabled={loading || running}
          style={{ padding: '0 14px' }}
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          Aktualisieren
        </Knopf>
      </div>

      {!collapsed ? (
        <>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--muted)' }}>
            Migriert alle aktiven Nutzer auf die aktuelle Datenbank-Version (inkl. Ernährung/Workout/Coach).
          </p>

          {status ? (
            <div className="p-raster p-raster--3">
              <Kennzahl label="Ausstehend" wert={status.pendingUsers} fuss="Nutzer" />
              <Kennzahl label="Aktuell" wert={status.upToDateUsers} fuss="Nutzer" />
              <Kennzahl label="Konten" wert={status.totalActiveUsers} fuss="aktiv" />
            </div>
          ) : loading ? (
            <div className="p-raster p-raster--3">
              <Skelett hoehe={64} radius={18} />
              <Skelett hoehe={64} radius={18} />
              <Skelett hoehe={64} radius={18} />
            </div>
          ) : null}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Knopf
              variante="voll"
              onClick={() => void runMigration(false)}
              disabled={running || loading}
              style={{ flex: '1 1 220px' }}
            >
              {running ? <Loader2 size={16} className="animate-spin" /> : <Database size={16} />}
              {running ? 'Migration läuft…' : 'Nur ausstehende Nutzer migrieren'}
            </Knopf>
            <Knopf
              variante="tinte"
              onClick={() => void runMigration(true)}
              disabled={running || loading}
              style={{ flex: '1 1 220px' }}
              aria-label="Migration für alle Nutzer erzwingen"
            >
              {running ? <Loader2 size={16} className="animate-spin" /> : <Database size={16} />}
              {running ? 'Erzwungene Migration läuft…' : 'Migration erzwingen'}
            </Knopf>
          </div>

          <ExerciseDbKeyEditor
            configured={!!status?.exerciseDbConfigured}
            authHeader={authHeader}
            onSaved={() => void fetchStatus()}
          />

          {status && !status.exerciseDbConfigured ? (
            <div
              style={{
                display: 'flex',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 'var(--radius)',
                background: 'var(--warn-soft)',
                color: 'var(--warn)',
              }}
            >
              <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden />
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 650 }}>Key fehlt im Server-Prozess</p>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, lineHeight: 1.55 }}>
                  Der laufende Server hat keinen gültigen Key unter{' '}
                  <code
                    style={{ padding: '0 4px', borderRadius: 4, background: 'var(--surface)', fontFamily: 'inherit' }}
                  >
                    EXERCISEDB_RAPIDAPI_KEY
                  </code>{' '}
                  (oder den Alternativen unten). Trage den Key in der Host-
                  <code
                    style={{ padding: '0 4px', borderRadius: 4, background: 'var(--surface)', fontFamily: 'inherit' }}
                  >
                    .env
                  </code>{' '}
                  ein und starte den Container neu.
                </p>
                {status.exerciseDbEnvHints && status.exerciseDbEnvHints.length > 0 ? (
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12 }}>
                    {status.exerciseDbEnvHints.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          ) : null}

          {status?.exerciseDbConfigured ? (
            <Zeile
              titel="ExerciseDB"
              neben={[
                status.exerciseDbHost ?? 'exercisedb.p.rapidapi.com',
                status.exerciseDbSource,
                status.keyLength != null ? `Key-Länge ${status.keyLength} Zeichen` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              wert={<Badge ton="gut">aktiv</Badge>}
            />
          ) : null}
        </>
      ) : null}

      {err ? (
        <p style={meldung('fehler')} role="alert">
          {err}
        </p>
      ) : null}

      {result ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '12px 14px',
            borderRadius: 'var(--radius)',
            background: result.ok ? 'var(--success-soft)' : 'var(--warn-soft)',
            color: result.ok ? 'var(--success)' : 'var(--warn)',
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <p style={{ margin: 0 }} className="tabular-nums">
            {result.usersMigrated} Nutzer migriert · {result.usersSkipped} übersprungen
            {result.usersFailed > 0 ? ` · ${result.usersFailed} mit Fehlern` : ''}
          </p>
          <p style={{ margin: 0 }} className="tabular-nums">
            {result.exercisesUpdated} Workout/Vorlagen · {result.nutritionUpdated} Ernährung ·{' '}
            {result.coachWeeksUpdated} Coach-Wochen (Version {result.targetVersion})
          </p>
          {result.errors.length > 0 ? (
            <ul style={{ margin: 0, paddingLeft: 18, fontWeight: 500, maxHeight: 96, overflowY: 'auto' }}>
              {result.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {showJobModal
        ? overlayPortal(
            <div className={mobileSheetOverlayClass()}>
              <div
                className="p-sheet"
                style={{ maxWidth: 520 }}
                role="dialog"
                aria-modal="true"
                aria-label="Migration läuft"
              >
                <div className="p-sheet__griff" aria-hidden />
                <div className="p-sheet__kopf">
                  <div style={{ minWidth: 0 }}>
                    <h2>Migration läuft</h2>
                    <p
                      className="tabular-nums"
                      style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted)' }}
                    >
                      {job ? `${job.processedUsers}/${job.totalUsers} Nutzer verarbeitet` : 'Initialisiere…'}
                    </p>
                  </div>
                  {!running ? (
                    <button
                      type="button"
                      className="p-sheet__schliessen"
                      onClick={() => setShowJobModal(false)}
                      aria-label="Schließen"
                    >
                      <X size={17} />
                    </button>
                  ) : null}
                </div>

                <Balken wert={job?.processedUsers ?? 0} max={job?.totalUsers ?? 1} />

                <div
                  style={{
                    marginTop: 12,
                    maxHeight: 264,
                    overflowY: 'auto',
                    borderRadius: 'var(--radius)',
                    background: 'var(--surface-2)',
                    padding: '10px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  {(job?.logs ?? []).slice(-80).map((l, i) => (
                    <p
                      key={`${l.ts}-${l.userId}-${i}`}
                      className="tabular-nums"
                      style={{ margin: 0, fontSize: 11.5, color: 'var(--ink)' }}
                    >
                      <span style={{ fontWeight: 650 }}>Nutzer #{l.userId}</span> · {logStatus(l.status)} ·{' '}
                      {l.message}
                    </p>
                  ))}
                  {(job?.logs?.length ?? 0) === 0 ? (
                    <p style={{ margin: 0, fontSize: 11.5, color: 'var(--muted)' }}>
                      Warte auf den ersten Nutzer…
                    </p>
                  ) : null}
                </div>
              </div>
            </div>,
          )
        : null}
    </Karte>
  );
}
