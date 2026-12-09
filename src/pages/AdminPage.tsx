import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  LogOut,
  Pencil,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '@/src/lib/i18n';
import { resolveUserNameFields } from '@/src/lib/userName';
import { getModelSelectOptions, type AiProviderName } from '@/src/lib/aiModelConfig';
import { mobileSheetOverlayClass, overlayPortal } from '@/src/lib/mobileViewport';
import {
  Abschnitt,
  Badge,
  Balken,
  Feld,
  Karte,
  Kennzahl,
  KiKarte,
  Knopf,
  Leer,
  Segmentleiste,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';

type AiModelArea = 'coach_workout' | 'coach_nutrition' | 'meal' | 'meal_vision' | 'workout_template';
type AnbieterId = 'ollama' | 'deepseek' | 'mistral' | 'gemini';
type Bereich = 'nutzer' | 'ki' | 'coach' | 'system' | 'eingriffe';

interface AiModelRecommendation {
  model: string;
  hint: string;
}

interface AiModelOptionDto {
  id: string;
  label: string;
}

interface AiAreaMeta {
  id: AiModelArea;
  label: string;
  recommended: {
    ollama: AiModelRecommendation;
    deepseek: AiModelRecommendation;
    mistral: AiModelRecommendation;
    gemini: AiModelRecommendation;
  };
  options?: {
    ollama: AiModelOptionDto[];
    deepseek: AiModelOptionDto[];
    mistral: AiModelOptionDto[];
    gemini: AiModelOptionDto[];
  };
}

interface AiConfigState {
  active: 'ollama' | 'deepseek' | 'gemini' | 'mistral' | 'none';
  ollamaConfigured: boolean;
  deepseekConfigured: boolean;
  geminiConfigured: boolean;
  mistralConfigured: boolean;
  ollama?: {
    baseUrl: string;
    model: string;
    configured: boolean;
  };
  keys: {
    deepseek: { configured: boolean; masked?: string | null };
    mistral: { configured: boolean; masked?: string | null };
    gemini: { configured: boolean; masked?: string | null };
  };
  models: {
    ollama: Record<AiModelArea, string>;
    deepseek: Record<AiModelArea, string>;
    mistral: Record<AiModelArea, string>;
    gemini: Record<AiModelArea, string>;
  };
  areas: AiAreaMeta[];
}

const DEFAULT_AI_MODELS: AiConfigState['models'] = {
  deepseek: {
    coach_workout: 'deepseek-chat',
    coach_nutrition: 'deepseek-chat',
    meal: 'deepseek-chat',
    meal_vision: 'deepseek-chat',
    workout_template: 'deepseek-chat',
  },
  ollama: {
    coach_workout: 'gemma4:e2b',
    coach_nutrition: 'gemma4:e2b',
    meal: 'gemma4:e2b',
    meal_vision: 'gemma4:e2b',
    workout_template: 'gemma4:e2b',
  },
  mistral: {
    coach_workout: 'mistral-large-latest',
    coach_nutrition: 'mistral-large-latest',
    meal: 'mistral-small-latest',
    meal_vision: 'pixtral-large-latest',
    workout_template: 'mistral-large-latest',
  },
  gemini: {
    coach_workout: 'gemini-2.5-flash',
    coach_nutrition: 'gemini-2.5-flash',
    meal: 'gemini-2.5-flash',
    meal_vision: 'gemini-2.5-flash',
    workout_template: 'gemini-2.5-flash',
  },
};

const ANBIETER: Array<{ id: AnbieterId; label: string }> = [
  { id: 'ollama', label: 'Ollama (lokal)' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'mistral', label: 'Mistral' },
  { id: 'gemini', label: 'Gemini' },
];

const BEREICHE: Array<{ id: Bereich; label: string }> = [
  { id: 'nutzer', label: 'Nutzer' },
  { id: 'ki', label: 'KI-Modelle' },
  { id: 'coach', label: 'Coach-Kennzahlen' },
  { id: 'system', label: 'Systemwerte' },
  { id: 'eingriffe', label: 'Eingriffe' },
];

function anbieterName(id: AiConfigState['active']): string {
  if (id === 'ollama') return 'Ollama (lokal)';
  if (id === 'deepseek') return 'DeepSeek';
  if (id === 'mistral') return 'Mistral';
  if (id === 'gemini') return 'Gemini';
  return 'keine Engine';
}

function logStatus(status: 'started' | 'skipped' | 'success' | 'failed'): string {
  if (status === 'started') return 'läuft';
  if (status === 'skipped') return 'übersprungen';
  if (status === 'success') return 'fertig';
  return 'Fehler';
}

/* --- Layout-Griffe, die auf jeder Seite gleich aussehen ---------------- */

const SPALTE: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14 };
const KARTENRASTER: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
  gap: 12,
};
const FELDRASTER: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  gap: 10,
};

function meldung(ton: 'fehler' | 'gut' | 'warn'): CSSProperties {
  return {
    margin: 0,
    padding: '10px 12px',
    borderRadius: 'var(--radius-sm)',
    fontSize: 12.5,
    fontWeight: 600,
    lineHeight: 1.5,
    background:
      ton === 'fehler' ? 'var(--danger-soft)' : ton === 'gut' ? 'var(--success-soft)' : 'var(--warn-soft)',
    color: ton === 'fehler' ? 'var(--danger)' : ton === 'gut' ? 'var(--success)' : 'var(--warn)',
  };
}

/* --- Rahmen der Verwaltung --------------------------------------------- */

function VerwaltungsRahmen({
  unter,
  titel,
  aktionen,
  children,
}: {
  unter?: string;
  titel: string;
  aktionen?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--ink)' }}>
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'color-mix(in srgb, var(--bg) 88%, transparent)',
          backdropFilter: 'blur(14px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(14px) saturate(1.4)',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 1240,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            minHeight: 60,
            padding: '8px 16px',
          }}
        >
          <Link
            to="/"
            className="p-ikonknopf"
            aria-label="Zurück zur App"
            style={{ textDecoration: 'none', flexShrink: 0, width: 44, height: 44 }}
          >
            <ArrowLeft size={18} />
          </Link>
          <div style={{ minWidth: 0, flex: 1 }}>
            {unter ? (
              <p
                style={{
                  margin: 0,
                  fontSize: 10.5,
                  fontWeight: 650,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  color: 'var(--muted)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {unter}
              </p>
            ) : null}
            <h1
              style={{
                margin: 0,
                fontSize: 19,
                fontWeight: 620,
                letterSpacing: '-0.03em',
                lineHeight: 1.15,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {titel}
            </h1>
          </div>
          {aktionen ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>{aktionen}</div>
          ) : null}
        </div>
      </header>
      <main style={{ width: '100%', maxWidth: 1240, margin: '0 auto', padding: '16px 16px 56px' }}>
        {children}
      </main>
    </div>
  );
}

/* --- Auswahlfeld für Modelle ------------------------------------------- */

function ModelSelect({
  value,
  options,
  onChange,
  label,
}: {
  value: string;
  options: AiModelOptionDto[];
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <select
      className="p-feld"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ paddingRight: 12, fontSize: 13.5, fontWeight: 560, cursor: 'pointer' }}
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function ModelRecommendationHint({
  rec,
  current,
}: {
  rec: AiModelRecommendation;
  current: string;
}) {
  const matches = current.trim() === rec.model;
  return (
    <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Badge ton={matches ? 'gut' : 'warn'}>
        <Sparkles size={10} /> {matches ? 'Empfehlung aktiv' : 'Empfehlung abweichend'}
      </Badge>
      <span style={{ fontSize: 11.5, lineHeight: 1.45, color: 'var(--muted)' }}>
        <span style={{ fontWeight: 650, color: 'var(--ink)' }}>{rec.model}</span>
        {rec.hint ? ` · ${rec.hint}` : ''}
      </span>
    </div>
  );
}

/* --- Passwortfeld mit Auge (mindestens 44 px Trefferfläche) ------------ */

function PasswortFeld({
  id,
  label,
  wert,
  onChange,
  platzhalter,
  autoComplete,
  erforderlich,
  minLaenge,
}: {
  id: string;
  label: string;
  wert: string;
  onChange: (v: string) => void;
  platzhalter?: string;
  autoComplete?: string;
  erforderlich?: boolean;
  minLaenge?: number;
}) {
  const [sichtbar, setSichtbar] = useState(false);
  return (
    <div>
      <label className="p-feld-label" htmlFor={id}>
        {label}
      </label>
      <div style={{ position: 'relative' }}>
        <input
          id={id}
          className="p-feld"
          style={{ paddingRight: 56 }}
          type={sichtbar ? 'text' : 'password'}
          value={wert}
          onChange={(e) => onChange(e.target.value)}
          placeholder={platzhalter}
          autoComplete={autoComplete}
          required={erforderlich}
          minLength={minLaenge}
        />
        <Knopf
          variante="still"
          onClick={() => setSichtbar((v) => !v)}
          aria-label={sichtbar ? 'Passwort verbergen' : 'Passwort anzeigen'}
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
          {sichtbar ? <EyeOff size={16} /> : <Eye size={16} />}
        </Knopf>
      </div>
    </div>
  );
}

interface AdminUser {
  id: number;
  name: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  has_password: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

function adminUserNames(u: AdminUser): { firstName: string; lastName: string; displayName: string } {
  return resolveUserNameFields({
    first_name: u.first_name,
    last_name: u.last_name,
    display_name: u.name,
    name: u.name,
  });
}

// ─── Auth helper ─────────────────────────────────────────────────────────────

function makeBasicAuth(user: string, pass: string) {
  return 'Basic ' + btoa(`${user}:${pass}`);
}

// ─── Login Screen ─────────────────────────────────────────────────────────────

function AdminLogin({ onLogin }: { onLogin: (auth: string) => void }) {
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (res.ok) {
        onLogin(makeBasicAuth(username, password));
      } else {
        setError(t('admin.login.badCreds'));
      }
    } catch {
      setError(t('admin.login.noServer'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <VerwaltungsRahmen unter={t('admin.controlPanel')} titel="Verwaltung">
      <div style={{ maxWidth: 380, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <span
            aria-hidden
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 56,
              height: 56,
              borderRadius: 'var(--radius-lg)',
              background: 'var(--akzent-flaeche)',
              color: 'var(--auf-akzent)',
            }}
          >
            <ShieldCheck size={26} />
          </span>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
            Anmeldung für Betreiber — Nutzer, Modelle und Systemwerte.
          </p>
        </div>

        <Karte variante="gross">
          <form onSubmit={handleSubmit} style={SPALTE}>
            <div>
              <label className="p-feld-label" htmlFor="admin-user">
                {t('admin.login.username')}
              </label>
              <input
                id="admin-user"
                className="p-feld"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('admin.login.placeholderUser')}
                autoComplete="username"
                required
              />
            </div>

            <PasswortFeld
              id="admin-pw"
              label={t('admin.login.password')}
              wert={password}
              onChange={setPassword}
              platzhalter={t('admin.login.placeholderPw')}
              autoComplete="current-password"
              erforderlich
            />

            {error ? (
              <p style={meldung('fehler')} role="alert">
                {error}
              </p>
            ) : null}

            <Knopf variante="voll" gross weit type="submit" disabled={loading}>
              {loading ? t('admin.login.signingIn') : t('admin.login.signIn')}
            </Knopf>
          </form>
        </Karte>

        <p style={{ margin: 0, fontSize: 12, textAlign: 'center', color: 'var(--muted)' }}>
          Kein Zugang?{' '}
          <Link to="/" style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Zurück zur App
          </Link>
        </p>
      </div>
    </VerwaltungsRahmen>
  );
}

// ─── Edit Modal ───────────────────────────────────────────────────────────────

function EditModal({
  user,
  authHeader,
  onClose,
  onSaved,
}: {
  user: AdminUser;
  authHeader: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const initial = adminUserNames(user);
  const [firstName, setFirstName] = useState(initial.firstName);
  const [lastName, setLastName] = useState(initial.lastName);
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (firstName.trim().length < 2 || lastName.trim().length < 2) {
      setError(t('auth.nameRequired'));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email,
          password: password || undefined,
        }),
      });
      if (!res.ok) throw new Error(t('admin.edit.saveErr'));
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err.message || t('admin.edit.saveErr'));
    } finally {
      setLoading(false);
    }
  };

  return overlayPortal(
    <div className={mobileSheetOverlayClass()}>
      <div
        className="p-sheet"
        style={{ maxWidth: 460 }}
        role="dialog"
        aria-modal="true"
        aria-label={t('admin.edit.title')}
      >
        <div className="p-sheet__griff" aria-hidden />
        <div className="p-sheet__kopf">
          <div style={{ minWidth: 0 }}>
            <h2>{t('admin.edit.title')}</h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted)' }} className="tabular-nums">
              {t('admin.edit.id', { id: user.id })}
            </p>
          </div>
          <button
            type="button"
            className="p-sheet__schliessen"
            onClick={onClose}
            aria-label={t('admin.edit.cancel')}
          >
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSave} style={SPALTE}>
          <div style={FELDRASTER}>
            <Feld
              label={t('admin.edit.firstName')}
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
              minLength={2}
            />
            <Feld
              label={t('admin.edit.lastName')}
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
              minLength={2}
            />
          </div>

          <Feld
            label={t('admin.edit.email')}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />

          <PasswortFeld
            id="admin-edit-pw"
            label={t('admin.edit.newPw')}
            wert={password}
            onChange={setPassword}
            platzhalter={t('admin.edit.newPwPh')}
            autoComplete="new-password"
          />

          {error ? (
            <p style={meldung('fehler')} role="alert">
              {error}
            </p>
          ) : null}

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <Knopf variante="rand" weit onClick={onClose}>
              {t('admin.edit.cancel')}
            </Knopf>
            <Knopf variante="voll" weit type="submit" disabled={loading}>
              {loading ? t('admin.edit.saving') : t('admin.edit.save')}
            </Knopf>
          </div>
        </form>
      </div>
    </div>,
  );
}

// ─── API Key Editor (never shows stored key) ───────────────────────────────────

function ApiKeyEditor({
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
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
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

// ─── Model Config ──────────────────────────────────────────────────────────────

function ModelConfigPanel({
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
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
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

// ─── ExerciseDB RapidAPI Key (wie Mistral/Gemini → schreibt in .env) ─────────

function ExerciseDbKeyEditor({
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
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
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
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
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

// ─── Daten-Migration (ExerciseDB + Open Food Facts) ───────────────────────────

type MigrationStatusDto = {
  targetVersion: number;
  pendingUsers: number;
  upToDateUsers: number;
  totalActiveUsers: number;
  exerciseDbConfigured: boolean;
  exerciseDbSource?: string | null;
  exerciseDbHost?: string;
  exerciseDbEnvHints?: string[];
  envFilePath?: string;
  envFileProblem?: string | null;
  keyLength?: number | null;
};

type BatchMigrationDto = {
  ok: boolean;
  targetVersion: number;
  usersMigrated: number;
  usersSkipped: number;
  usersFailed: number;
  exercisesUpdated: number;
  nutritionUpdated: number;
  coachWeeksUpdated: number;
  errors: string[];
};

type MigrationJobDto = {
  jobId: string;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'completed' | 'failed';
  totalUsers: number;
  processedUsers: number;
  force: boolean;
  logs: Array<{
    ts: string;
    userId: number;
    status: 'started' | 'skipped' | 'success' | 'failed';
    message: string;
  }>;
  result: BatchMigrationDto | null;
};

function DataMigrationPanel({ authHeader }: { authHeader: string }) {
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
      const res = await fetch('/api/admin/migration/status', { headers: { Authorization: authHeader } });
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
        headers: { Authorization: authHeader },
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
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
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

// ─── Main Admin Panel ─────────────────────────────────────────────────────────

export default function AdminPage() {
  const { locale, t } = useI18n();
  const [authHeader, setAuthHeader] = useState<string | null>(
    () => sessionStorage.getItem('vrtx_admin_auth')
  );
  const [bereich, setBereich] = useState<Bereich>('nutzer');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [editUser, setEditUser] = useState<AdminUser | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [aiConfig, setAiConfig] = useState<AiConfigState | null>(null);
  const [modelsCollapsed, setModelsCollapsed] = useState(true);

  const fetchAiConfig = useCallback(async () => {
    if (!authHeader) return;
    try {
      const res = await fetch('/api/admin/ai-config', {
        headers: { Authorization: authHeader },
      });
      if (res.ok) {
        const data = await res.json();
        const fallbackRec = (id: AiModelArea) => ({
          ollama: DEFAULT_AI_MODELS.ollama[id],
          deepseek: DEFAULT_AI_MODELS.deepseek[id],
          mistral: DEFAULT_AI_MODELS.mistral[id],
          gemini: DEFAULT_AI_MODELS.gemini[id],
        });
        const defaultAreas: AiAreaMeta[] = (
          ['coach_workout', 'coach_nutrition', 'meal', 'meal_vision', 'workout_template'] as AiModelArea[]
        ).map((id) => ({
          id,
          label:
            id === 'coach_workout'
              ? 'Coach – Workout'
              : id === 'coach_nutrition'
                ? 'Coach – Ernährung'
                : id === 'meal'
                  ? 'Ernährung – Textanalyse'
                  : id === 'meal_vision'
                    ? 'Ernährung – Bildanalyse'
                    : 'Workout-Vorlagen',
          recommended: {
            ollama: { model: DEFAULT_AI_MODELS.ollama[id], hint: '' },
            deepseek: { model: DEFAULT_AI_MODELS.deepseek[id], hint: '' },
            mistral: { model: DEFAULT_AI_MODELS.mistral[id], hint: '' },
            gemini: { model: DEFAULT_AI_MODELS.gemini[id], hint: '' },
          },
        }));
        const areas: AiAreaMeta[] = (data.areas?.length ? data.areas : defaultAreas).map(
          (a: Partial<AiAreaMeta> & { id: AiModelArea; label: string }) => ({
            id: a.id,
            label: a.label,
            recommended: a.recommended ?? {
              ollama: {
                model: data.recommendations?.ollama?.[a.id]?.model ?? fallbackRec(a.id).ollama,
                hint: data.recommendations?.ollama?.[a.id]?.hint ?? '',
              },
              deepseek: {
                model: data.recommendations?.deepseek?.[a.id]?.model ?? fallbackRec(a.id).deepseek,
                hint: data.recommendations?.deepseek?.[a.id]?.hint ?? '',
              },
              mistral: {
                model: data.recommendations?.mistral?.[a.id]?.model ?? fallbackRec(a.id).mistral,
                hint: data.recommendations?.mistral?.[a.id]?.hint ?? '',
              },
              gemini: {
                model: data.recommendations?.gemini?.[a.id]?.model ?? fallbackRec(a.id).gemini,
                hint: data.recommendations?.gemini?.[a.id]?.hint ?? '',
              },
            },
            options: a.options,
          }),
        );
        setAiConfig({
          active: data.active ?? 'none',
          ollamaConfigured: !!data.ollamaConfigured,
          deepseekConfigured: !!data.deepseekConfigured,
          geminiConfigured: !!data.geminiConfigured,
          mistralConfigured: !!data.mistralConfigured,
          ollama: data.ollama,
          keys: {
            deepseek: { configured: !!data.keys?.deepseek?.configured, masked: data.keys?.deepseek?.masked ?? null },
            mistral: { configured: !!data.keys?.mistral?.configured, masked: data.keys?.mistral?.masked ?? null },
            gemini: { configured: !!data.keys?.gemini?.configured, masked: data.keys?.gemini?.masked ?? null },
          },
          models: { ...DEFAULT_AI_MODELS, ...data.models },
          areas,
        });
      }
    } catch {}
  }, [authHeader]);

  const fetchUsers = useCallback(async () => {
    if (!authHeader) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: authHeader },
      });
      if (res.status === 401) {
        setAuthHeader(null);
        sessionStorage.removeItem('vrtx_admin_auth');
        return;
      }
      const data = await res.json();
      setUsers(data);
    } catch {
      setError(t('admin.err.loadUsers'));
    } finally {
      setLoading(false);
    }
  }, [authHeader, t]);

  useEffect(() => {
    fetchUsers();
    fetchAiConfig();
  }, [fetchUsers, fetchAiConfig]);

  const [aiSwitchModal, setAiSwitchModal] = useState<{
    provider: 'ollama' | 'deepseek' | 'gemini' | 'mistral';
    phase: 'testing' | 'ok' | 'error';
    message?: string;
  } | null>(null);

  const toggleAiProvider = async (provider: 'ollama' | 'deepseek' | 'gemini' | 'mistral') => {
    if (!authHeader || !aiConfig) return;
    if (aiConfig.active === provider) return;

    setAiSwitchModal({ provider, phase: 'testing' });
    setError('');

    try {
      const res = await fetch('/api/admin/ai-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
        body: JSON.stringify({ provider }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        active?: 'ollama' | 'deepseek' | 'gemini' | 'mistral' | 'none';
        error?: string;
        reverted?: boolean;
      };

      const nextActive =
        data.active === 'ollama' || data.active === 'deepseek' || data.active === 'gemini' || data.active === 'mistral'
          ? data.active
          : aiConfig.active;

      if (res.ok && data.ok) {
        setAiConfig(prev => (prev ? { ...prev, active: provider } : null));
        setAiSwitchModal({ provider, phase: 'ok' });
        window.setTimeout(() => setAiSwitchModal(null), 1600);
        return;
      }

      setAiConfig(prev =>
        prev
          ? {
              ...prev,
              active:
                nextActive === 'ollama' || nextActive === 'gemini' || nextActive === 'mistral'
                  ? nextActive
                  : prev.active,
            }
          : null,
      );
      setAiSwitchModal({
        provider,
        phase: 'error',
        message:
          data.error ||
          (data.reverted
            ? 'Test fehlgeschlagen — vorherige KI-Einstellung wurde wiederhergestellt.'
            : 'KI-Wechsel fehlgeschlagen.'),
      });
    } catch (err: unknown) {
      setAiSwitchModal({
        provider,
        phase: 'error',
        message: err instanceof Error ? err.message : 'Verbindung zum Server fehlgeschlagen',
      });
      void fetchAiConfig();
    }
  };

  const handleLogin = (auth: string) => {
    sessionStorage.setItem('vrtx_admin_auth', auth);
    setAuthHeader(auth);
  };

  const handleLogout = () => {
    sessionStorage.removeItem('vrtx_admin_auth');
    setAuthHeader(null);
    setUsers([]);
  };

  const handleDelete = async (id: number) => {
    if (!authHeader) return;
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'DELETE',
        headers: { Authorization: authHeader },
      });
      if (!res.ok) throw new Error(t('admin.err.delete'));
      setDeleteConfirm(null);
      fetchUsers();
    } catch (err: any) {
      setError(err.message || t('admin.err.delete'));
    }
  };

  const handleSuspend = async (id: number) => {
    if (!authHeader) return;
    try {
      const res = await fetch(`/api/admin/users/${id}/suspend`, {
        method: 'POST',
        headers: { Authorization: authHeader },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Sperren fehlgeschlagen');
      fetchUsers();
    } catch (err: any) {
      setError(err.message || 'Sperren fehlgeschlagen');
    }
  };

  if (!authHeader) {
    return <AdminLogin onLogin={handleLogin} />;
  }

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(locale === 'de' ? 'de-DE' : 'en-US', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });

  const aktiv = users.filter((u) => u.is_active).length;
  const mitPasswort = users.filter((u) => u.has_password).length;
  const aktiverAnbieter: AnbieterId = aiConfig && aiConfig.active !== 'none' ? aiConfig.active : 'ollama';
  const anbieterListe: Array<{ id: AnbieterId; label: string; konfiguriert: boolean; aktiv: boolean }> = [
    {
      id: 'ollama',
      label: 'Ollama (lokal)',
      konfiguriert: !!aiConfig?.ollamaConfigured,
      aktiv: aiConfig?.active === 'ollama',
    },
    {
      id: 'deepseek',
      label: 'DeepSeek',
      konfiguriert: !!aiConfig?.deepseekConfigured,
      aktiv: aiConfig?.active === 'deepseek',
    },
    {
      id: 'mistral',
      label: 'Mistral',
      konfiguriert: !!aiConfig?.mistralConfigured,
      aktiv: aiConfig?.active === 'mistral',
    },
    {
      id: 'gemini',
      label: 'Gemini',
      konfiguriert: !!aiConfig?.geminiConfigured,
      aktiv: aiConfig?.active === 'gemini',
    },
  ];
  const bereitAnzahl = anbieterListe.filter((a) => a.konfiguriert).length;
  const coachBereiche = aiConfig
    ? aiConfig.areas.filter((a) => a.id === 'coach_workout' || a.id === 'coach_nutrition')
    : [];

  return (
    <>
      {/* Löschen bestätigen */}
      {deleteConfirm !== null
        ? overlayPortal(
            <div className={mobileSheetOverlayClass()}>
              <div
                className="p-sheet"
                style={{ maxWidth: 420, textAlign: 'center' }}
                role="dialog"
                aria-modal="true"
                aria-label={t('admin.delete.title')}
              >
                <div className="p-sheet__griff" aria-hidden />
                <span
                  aria-hidden
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 52,
                    height: 52,
                    margin: '0 auto 12px',
                    borderRadius: 'var(--radius-pill)',
                    background: 'var(--danger-soft)',
                    color: 'var(--danger)',
                  }}
                >
                  <Trash2 size={22} />
                </span>
                <h2 style={{ margin: 0, fontSize: 19, fontWeight: 620, letterSpacing: '-0.03em' }}>
                  {t('admin.delete.title')}
                </h2>
                <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>
                  {t('admin.delete.body')}
                </p>
                <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                  <Knopf variante="rand" weit onClick={() => setDeleteConfirm(null)}>
                    {t('admin.delete.cancel')}
                  </Knopf>
                  <Knopf variante="tinte" weit onClick={() => void handleDelete(deleteConfirm)}>
                    {t('admin.delete.confirm')}
                  </Knopf>
                </div>
              </div>
            </div>,
          )
        : null}

      {/* KI-Wechsel: Test-Dialog */}
      {aiSwitchModal
        ? overlayPortal(
            <div className={mobileSheetOverlayClass()}>
              <div
                className="p-sheet"
                style={{ maxWidth: 420 }}
                role="dialog"
                aria-modal="true"
                aria-label="KI-Wechsel"
              >
                <div className="p-sheet__griff" aria-hidden />
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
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
                      color:
                        aiSwitchModal.phase === 'error'
                          ? 'var(--danger)'
                          : aiSwitchModal.phase === 'ok'
                            ? 'var(--success)'
                            : 'var(--muted)',
                    }}
                  >
                    {aiSwitchModal.phase === 'testing' ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : aiSwitchModal.phase === 'ok' ? (
                      <CheckCircle2 size={20} />
                    ) : (
                      <AlertTriangle size={20} />
                    )}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 620, letterSpacing: '-0.02em' }}>
                      {aiSwitchModal.phase === 'testing'
                        ? `${anbieterName(aiSwitchModal.provider)} wird getestet…`
                        : aiSwitchModal.phase === 'ok'
                          ? 'KI-Wechsel erfolgreich'
                          : 'KI-Wechsel abgebrochen'}
                    </p>
                    <p style={{ margin: '4px 0 0', fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
                      {aiSwitchModal.phase === 'testing'
                        ? aiSwitchModal.provider === 'ollama'
                          ? 'Verbindung zum lokalen Ollama-Daemon auf dem NAS wird geprüft…'
                          : 'Kurzer API-Test mit dem gespeicherten Key.'
                        : aiSwitchModal.phase === 'ok'
                          ? 'Der Anbieter ist aktiv und antwortet.'
                          : 'Die vorherige Einstellung wurde wiederhergestellt.'}
                    </p>
                  </div>
                </div>

                {aiSwitchModal.message ? (
                  <p
                    style={{ ...meldung(aiSwitchModal.phase === 'error' ? 'fehler' : 'gut'), marginTop: 12 }}
                    role="status"
                  >
                    {aiSwitchModal.message}
                  </p>
                ) : null}

                {aiSwitchModal.phase !== 'testing' ? (
                  <Knopf variante="voll" weit onClick={() => setAiSwitchModal(null)} style={{ marginTop: 14 }}>
                    Schließen
                  </Knopf>
                ) : null}
              </div>
            </div>,
          )
        : null}

      {/* Nutzer bearbeiten */}
      {editUser ? (
        <EditModal
          user={editUser}
          authHeader={authHeader}
          onClose={() => setEditUser(null)}
          onSaved={fetchUsers}
        />
      ) : null}

      <VerwaltungsRahmen
        unter={t('admin.controlPanel')}
        titel="Verwaltung"
        aktionen={
          <>
            {loading ? <Badge ton="warn">lädt…</Badge> : null}
            <Knopf
              variante="still"
              onClick={() => void fetchUsers()}
              aria-label={t('admin.header.refreshTitle')}
              style={{ minHeight: 44, minWidth: 44, padding: 0 }}
            >
              <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
            </Knopf>
            <Knopf variante="rand" onClick={handleLogout} style={{ padding: '0 14px' }}>
              <LogOut size={15} />
              {t('admin.header.logout')}
            </Knopf>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Segmentleiste<Bereich>
            ziele={BEREICHE}
            aktiv={bereich}
            onChange={setBereich}
            label="Bereiche der Verwaltung"
          />

          {error ? (
            <Karte variante="zwei" style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2, color: 'var(--danger)' }} aria-hidden />
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620 }}>Aktion fehlgeschlagen</p>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--muted)' }}>{error}</p>
              </div>
              <Knopf
                variante="still"
                onClick={() => setError('')}
                aria-label="Meldung schließen"
                style={{ minHeight: 44, minWidth: 44, padding: 0 }}
              >
                <X size={16} />
              </Knopf>
            </Karte>
          ) : null}

          {/* --- Nutzer -------------------------------------------------- */}
          {bereich === 'nutzer' ? (
            <>
              <div className="p-raster p-raster--2">
                <Karte>
                  <Kennzahl label="Registriert" wert={users.length} fuss="Konten insgesamt" />
                </Karte>
                <Karte>
                  <Kennzahl label="Aktiv" wert={aktiv} fuss={`${users.length - aktiv} gesperrt`} />
                </Karte>
                <Karte>
                  <Kennzahl label="Passwort" wert={mitPasswort} fuss="lokale Anmeldung" />
                </Karte>
                <Karte>
                  <Kennzahl label="Google SSO" wert={users.length - mitPasswort} fuss="ohne Passwort" />
                </Karte>
              </div>

              <Abschnitt
                titel="Nutzerliste"
                aktion={
                  <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {users.length} Einträge
                  </span>
                }
              />

              {loading && users.length === 0 ? (
                <div className="p-raster p-raster--2">
                  <Skelett hoehe={164} radius={18} />
                  <Skelett hoehe={164} radius={18} />
                  <Skelett hoehe={164} radius={18} />
                  <Skelett hoehe={164} radius={18} />
                </div>
              ) : users.length === 0 ? (
                <Karte variante="gross">
                  <Leer
                    symbol={<Users size={20} />}
                    titel="Keine Nutzer sichtbar"
                    text={
                      error
                        ? 'Die Liste kam nicht vom Server. Deine Daten sind gespeichert — es fehlt die Verbindung.'
                        : 'Sobald sich jemand registriert, erscheint das Konto hier.'
                    }
                    aktion={
                      <Knopf variante="rand" onClick={() => void fetchUsers()}>
                        <RefreshCw size={15} /> Erneut versuchen
                      </Knopf>
                    }
                  />
                </Karte>
              ) : (
                <div style={KARTENRASTER}>
                  {users.map((u) => {
                    const names = adminUserNames(u);
                    const voll = `${names.firstName} ${names.lastName}`.trim();
                    return (
                      <Karte key={u.id} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <p
                              style={{
                                margin: 0,
                                fontSize: 15,
                                fontWeight: 620,
                                letterSpacing: '-0.02em',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {voll || u.name || '—'}
                            </p>
                            <p
                              style={{
                                margin: '2px 0 0',
                                fontSize: 12.5,
                                color: 'var(--muted)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {u.email}
                            </p>
                          </div>
                          <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--muted)' }}>
                            #{u.id}
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <Badge ton={u.is_active ? 'gut' : 'schlecht'}>
                            {u.is_active ? 'aktiv' : 'gesperrt'}
                          </Badge>
                          <Badge>{u.has_password ? t('admin.table.password') : t('admin.table.sso')}</Badge>
                          <span className="p-badge tabular-nums">{formatDate(u.created_at)}</span>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'auto' }}>
                          <Knopf variante="rand" onClick={() => setEditUser(u)} style={{ padding: '0 14px' }}>
                            <Pencil size={14} /> {t('admin.table.edit')}
                          </Knopf>
                          <Knopf
                            variante="still"
                            onClick={() => void handleSuspend(u.id)}
                            disabled={!u.is_active}
                            style={{ padding: '0 12px' }}
                          >
                            <X size={14} /> Sperren
                          </Knopf>
                          <Knopf
                            variante="tinte"
                            onClick={() => setDeleteConfirm(u.id)}
                            style={{ padding: '0 14px' }}
                          >
                            <Trash2 size={14} /> {t('admin.table.delete')}
                          </Knopf>
                        </div>
                      </Karte>
                    );
                  })}
                </div>
              )}

              <Karte variante="zwei">
                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
                  Anmeldung über E-Mail und Passwort oder Google. Gesperrte Konten können sich nicht anmelden,
                  gelöschte sind endgültig entfernt.
                </p>
              </Karte>
            </>
          ) : null}

          {/* --- KI-Modelle ---------------------------------------------- */}
          {bereich === 'ki' ? (
            aiConfig ? (
              <>
                <Abschnitt
                  titel="KI-Engine"
                  aktion={<Badge ton="akzent">{anbieterName(aiConfig.active)}</Badge>}
                />
                <Karte style={SPALTE}>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--muted)' }}>
                    Ein Wechsel testet den Anbieter mit dem gespeicherten Schlüssel und wird bei Fehlern
                    zurückgenommen.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {anbieterListe.map((a) => (
                      <Knopf
                        key={a.id}
                        variante={a.aktiv ? 'voll' : 'rand'}
                        onClick={() => void toggleAiProvider(a.id)}
                        disabled={!a.konfiguriert || a.aktiv}
                        aria-pressed={a.aktiv}
                      >
                        {a.aktiv ? <CheckCircle2 size={14} /> : null}
                        {a.label}
                        {!a.konfiguriert ? <KeyRound size={13} /> : null}
                      </Knopf>
                    ))}
                  </div>
                  {anbieterListe.some((a) => !a.konfiguriert) ? (
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                      Anbieter ohne Schlüssel lassen sich nicht umschalten — Schlüssel unten eintragen.
                    </p>
                  ) : null}
                </Karte>

                <KiKarte>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 12,
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 10.5,
                          fontWeight: 650,
                          letterSpacing: '0.07em',
                          textTransform: 'uppercase',
                          color: 'var(--ki-muted)',
                        }}
                      >
                        Lokales Modell
                      </p>
                      <p style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 560, letterSpacing: '-0.02em' }}>
                        Ollama · privat im Docker-Netz
                      </p>
                    </div>
                    <Badge ton={aiConfig.active === 'ollama' ? 'gut' : 'akzent'}>
                      {aiConfig.active === 'ollama' ? 'aktiver Standard' : 'bereit'}
                    </Badge>
                  </div>
                  <div className="p-raster p-raster--2" style={{ marginTop: 14 }}>
                    <Kennzahl
                      label="Server"
                      wert={
                        <span style={{ fontSize: 14, fontWeight: 600 }}>
                          {aiConfig.ollama?.baseUrl || 'http://ollama:11434'}
                        </span>
                      }
                    />
                    <Kennzahl
                      label="Modell"
                      wert={
                        <span style={{ fontSize: 14, fontWeight: 600 }}>
                          {aiConfig.ollama?.model || 'gemma4:e2b'}
                        </span>
                      }
                    />
                  </div>
                  <p style={{ margin: '12px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--ki-muted)' }}>
                    Kein Schlüssel nötig, keine Daten verlassen das NAS.
                  </p>
                </KiKarte>

                <Abschnitt
                  titel="API-Schlüssel"
                  aktion={<span style={{ fontSize: 12, color: 'var(--muted)' }}>nur überschreiben</span>}
                />
                <div className="p-raster" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
                  <ApiKeyEditor
                    provider="deepseek"
                    label="DeepSeek API-Key"
                    configured={aiConfig.deepseekConfigured}
                    masked={aiConfig.keys?.deepseek?.masked}
                    authHeader={authHeader}
                    onSaved={fetchAiConfig}
                  />
                  <ApiKeyEditor
                    provider="mistral"
                    label="Mistral API-Key"
                    configured={aiConfig.mistralConfigured}
                    masked={aiConfig.keys?.mistral?.masked}
                    authHeader={authHeader}
                    onSaved={fetchAiConfig}
                  />
                  <ApiKeyEditor
                    provider="gemini"
                    label="Gemini API-Key"
                    configured={aiConfig.geminiConfigured}
                    masked={aiConfig.keys?.gemini?.masked}
                    authHeader={authHeader}
                    onSaved={fetchAiConfig}
                  />
                </div>

                <Abschnitt
                  titel="Modell-Mapping"
                  aktion={
                    <Knopf
                      variante="still"
                      onClick={() => setModelsCollapsed((v) => !v)}
                      aria-expanded={!modelsCollapsed}
                      style={{ padding: '0 12px' }}
                    >
                      {modelsCollapsed ? 'Ausklappen' : 'Einklappen'}
                    </Knopf>
                  }
                />
                {modelsCollapsed ? (
                  <Karte variante="zwei">
                    <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
                      Pro Bereich ({aiConfig.areas.length}) ist ein Modell hinterlegt. Ausklappen, wenn du eines
                      ändern willst — die Änderung landet in der .env.
                    </p>
                  </Karte>
                ) : (
                  <ModelConfigPanel aiConfig={aiConfig} authHeader={authHeader} onSaved={fetchAiConfig} />
                )}
              </>
            ) : (
              <Karte variante="gross">
                <Leer
                  symbol={<KeyRound size={20} />}
                  titel="KI-Konfiguration nicht geladen"
                  text="Der Server hat keine Modell- und Schlüsselangaben zurückgegeben."
                  aktion={
                    <Knopf variante="rand" onClick={() => void fetchAiConfig()}>
                      <RefreshCw size={15} /> Erneut versuchen
                    </Knopf>
                  }
                />
              </Karte>
            )
          ) : null}

          {/* --- Coach-Kennzahlen ---------------------------------------- */}
          {bereich === 'coach' ? (
            aiConfig ? (
              <>
                <div className="p-raster p-raster--3">
                  <Karte>
                    <Kennzahl label="Coach-Bereiche" wert={coachBereiche.length} fuss="Workout und Ernährung" />
                  </Karte>
                  <Karte>
                    <Kennzahl label="Anbieter bereit" wert={`${bereitAnzahl}/4`} fuss="Schlüssel hinterlegt" />
                  </Karte>
                  <Karte>
                    <Kennzahl
                      label="Aktive Engine"
                      wert={
                        <span style={{ fontSize: 15, fontWeight: 600 }}>{anbieterName(aiConfig.active)}</span>
                      }
                    />
                  </Karte>
                </div>

                <Abschnitt
                  titel="Modelle im Coach"
                  aktion={<Sparkles size={15} style={{ color: 'var(--muted)' }} aria-hidden />}
                />

                {coachBereiche.length === 0 ? (
                  <Karte variante="gross">
                    <Leer
                      symbol={<Sparkles size={20} />}
                      titel="Noch keine Coach-Bereiche"
                      text="Der Server hat keine Coach-Bereiche gemeldet. Sobald sie konfiguriert sind, stehen hier die Modelle."
                      aktion={
                        <Knopf variante="rand" onClick={() => void fetchAiConfig()}>
                          <RefreshCw size={15} /> Erneut laden
                        </Knopf>
                      }
                    />
                  </Karte>
                ) : (
                  <div className="p-raster p-raster--2">
                    {coachBereiche.map((area) => (
                      <Karte key={area.id} style={SPALTE}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'baseline',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <span style={{ fontSize: 15, fontWeight: 620, letterSpacing: '-0.02em' }}>
                            {area.label}
                          </span>
                          <Badge ton="akzent">{anbieterName(aiConfig.active)}</Badge>
                        </div>
                        <div>
                          {anbieterListe.map((a) => {
                            const modell =
                              aiConfig.models[a.id]?.[area.id] ?? area.recommended[a.id]?.model ?? '—';
                            const passt = modell === area.recommended[a.id]?.model;
                            return (
                              <div className="p-zeile" key={a.id} style={{ minHeight: 44 }}>
                                <span className="p-zeile__haupt">
                                  <span className="p-zeile__titel">{a.label}</span>
                                  <span
                                    className="p-zeile__neben"
                                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                  >
                                    {modell}
                                  </span>
                                </span>
                                <Badge ton={passt ? 'gut' : 'warn'}>
                                  {passt ? 'Empfehlung' : 'abweichend'}
                                </Badge>
                              </div>
                            );
                          })}
                        </div>
                      </Karte>
                    ))}
                  </div>
                )}

                <Karte variante="zwei">
                  <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
                    Diese Werte sind gelesen, nicht geschätzt: Sie zeigen, welches Modell der Coach je Bereich
                    benutzt und ob es der Empfehlung entspricht. Ändern lässt sich das unter KI-Modelle.
                  </p>
                </Karte>
              </>
            ) : (
              <Karte variante="gross">
                <Leer
                  symbol={<Sparkles size={20} />}
                  titel="Coach-Kennzahlen nicht geladen"
                  text="Ohne Antwort vom Server gibt es hier nichts zu zeigen."
                  aktion={
                    <Knopf variante="rand" onClick={() => void fetchAiConfig()}>
                      <RefreshCw size={15} /> Erneut versuchen
                    </Knopf>
                  }
                />
              </Karte>
            )
          ) : null}

          {/* --- Systemwerte --------------------------------------------- */}
          {bereich === 'system' ? (
            aiConfig ? (
              <>
                <div className="p-raster p-raster--2">
                  <Karte>
                    <Kennzahl
                      label="KI-Engine"
                      wert={
                        <span style={{ fontSize: 15, fontWeight: 600 }}>{anbieterName(aiConfig.active)}</span>
                      }
                      fuss={`${bereitAnzahl} von 4 Anbietern bereit`}
                    />
                  </Karte>
                  <Karte>
                    <Kennzahl
                      label="Ollama"
                      wert={
                        <span style={{ fontSize: 14, fontWeight: 600 }}>
                          {aiConfig.ollama?.baseUrl || 'http://ollama:11434'}
                        </span>
                      }
                      fuss={aiConfig.ollama?.model || 'gemma4:e2b'}
                    />
                  </Karte>
                </div>

                <Abschnitt titel="Zugänge" />
                <Karte>
                  <Zeile
                    titel="Ollama (lokal)"
                    neben="kein Schlüssel nötig"
                    wert={
                      <Badge ton={aiConfig.ollamaConfigured ? 'gut' : 'warn'}>
                        {aiConfig.ollamaConfigured ? 'bereit' : 'fehlt'}
                      </Badge>
                    }
                  />
                  {(['deepseek', 'mistral', 'gemini'] as const).map((id) => (
                    <Zeile
                      key={id}
                      titel={anbieterName(id)}
                      neben={aiConfig.keys[id]?.masked ?? 'kein Schlüssel hinterlegt'}
                      wert={
                        <Badge ton={aiConfig.keys[id]?.configured ? 'gut' : 'warn'}>
                          {aiConfig.keys[id]?.configured ? 'gesetzt' : 'fehlt'}
                        </Badge>
                      }
                    />
                  ))}
                </Karte>

                <Abschnitt
                  titel="Modelle je Bereich"
                  aktion={
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      für {anbieterName(aiConfig.active)}
                    </span>
                  }
                />
                <Karte>
                  {aiConfig.areas.map((area) => (
                    <Zeile
                      key={area.id}
                      titel={area.label}
                      neben={aiConfig.models[aktiverAnbieter]?.[area.id] ?? '—'}
                      wert={
                        aiConfig.models[aktiverAnbieter]?.[area.id] ===
                        area.recommended[aktiverAnbieter]?.model ? (
                          <Badge ton="gut">Empfehlung</Badge>
                        ) : (
                          <Badge ton="warn">abweichend</Badge>
                        )
                      }
                    />
                  ))}
                </Karte>

                <Karte variante="zwei">
                  <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
                    Schlüssel und Serveradressen stehen in der .env des Hosts. Änderungen brauchen einen Neustart
                    des Containers.
                  </p>
                </Karte>
              </>
            ) : (
              <Karte variante="gross">
                <Leer
                  symbol={<Database size={20} />}
                  titel="Systemwerte nicht geladen"
                  text="Der Server hat die Konfiguration nicht zurückgegeben."
                  aktion={
                    <Knopf variante="rand" onClick={() => void fetchAiConfig()}>
                      <RefreshCw size={15} /> Erneut versuchen
                    </Knopf>
                  }
                />
              </Karte>
            )
          ) : null}

          {/* --- Eingriffe ----------------------------------------------- */}
          {bereich === 'eingriffe' ? (
            <Karte variante="gross">
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <span
                  aria-hidden
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 44,
                    height: 44,
                    flexShrink: 0,
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--warn-soft)',
                    color: 'var(--warn)',
                  }}
                >
                  <AlertTriangle size={20} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 620, letterSpacing: '-0.02em' }}>
                    Eingriffe wirken sofort
                  </p>
                  <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.55, color: 'var(--muted)' }}>
                    Löschen entfernt ein Konto samt Daten endgültig (mit Rückfrage), Sperren nimmt den Zugang,
                    die Migration schreibt Datenbank-Inhalte um. Nichts davon lässt sich zurücknehmen.
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                <Knopf variante="rand" onClick={() => setBereich('nutzer')}>
                  <Users size={15} /> Zu den Nutzern
                </Knopf>
                <Knopf variante="rand" onClick={() => setBereich('system')}>
                  <Database size={15} /> Systemwerte prüfen
                </Knopf>
              </div>
            </Karte>
          ) : null}

          {/* Migration bleibt geladen, auch wenn der Bereich zu ist — die Statusabfrage läuft weiter. */}
          {authHeader ? (
            <div style={{ display: bereich === 'eingriffe' ? 'block' : 'none' }}>
              <DataMigrationPanel authHeader={authHeader} />
            </div>
          ) : null}
        </div>
      </VerwaltungsRahmen>
    </>
  );
}
