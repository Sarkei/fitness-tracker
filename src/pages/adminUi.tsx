import { Badge, Feld, Karte, Knopf } from '@/src/components/kit/kit';
import { useI18n } from '@/src/lib/i18n';
import { mobileSheetOverlayClass, overlayPortal } from '@/src/lib/mobileViewport';
import { resolveUserNameFields } from '@/src/lib/userName';
import { ArrowLeft, Eye, EyeOff, ShieldCheck, Sparkles, X } from 'lucide-react';
import { CSSProperties, ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdminUser, AiConfigState, AiModelOptionDto, AiModelRecommendation } from './adminKonfigTypes';

/** adminUi: aus AdminPage.tsx herausgetrennt (Phase 0). */

export function anbieterName(id: AiConfigState['active']): string {
  if (id === 'ollama') return 'Ollama (lokal)';
  if (id === 'deepseek') return 'DeepSeek';
  if (id === 'mistral') return 'Mistral';
  if (id === 'gemini') return 'Gemini';
  return 'keine Engine';
}

export function logStatus(status: 'started' | 'skipped' | 'success' | 'failed'): string {
  if (status === 'started') return 'läuft';
  if (status === 'skipped') return 'übersprungen';
  if (status === 'success') return 'fertig';
  return 'Fehler';
}

export const SPALTE: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14 };

export const KARTENRASTER: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
  gap: 12,
};

export const FELDRASTER: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  gap: 10,
};

export function meldung(ton: 'fehler' | 'gut' | 'warn'): CSSProperties {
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

export function VerwaltungsRahmen({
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

export function ModelSelect({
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

export function ModelRecommendationHint({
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

export function PasswortFeld({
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

export function adminUserNames(u: AdminUser): { firstName: string; lastName: string; displayName: string } {
  return resolveUserNameFields({
    first_name: u.first_name,
    last_name: u.last_name,
    display_name: u.name,
    name: u.name,
  });
}

/**
 * Header fuer Admin-Anfragen. Seit Phase 1 laeuft die Sitzung ueber ein
 * httpOnly-Cookie ('cookie'-Marker); der Authorization-Header bleibt nur
 * fuer Uebergangs-/Skriptfaelle.
 */
export function adminAuthHeaders(auth: string): Record<string, string> {
  if (auth === 'cookie') return {};
  return { Authorization: auth };
}

export function AdminLogin({ onLogin }: { onLogin: (auth: string) => void }) {
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [totpRequired, setTotpRequired] = useState(false);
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
        credentials: 'same-origin',
        body: JSON.stringify({ username, password, totp }),
      });
      if (res.ok) {
        // Sitzung liegt im httpOnly-Cookie; Marker nur fuer den UI-Zustand.
        onLogin('cookie');
      } else {
        const body = (await res.json().catch(() => ({ error: '' }))) as { error?: string };
        if (body.error === 'totp-required') {
          setTotpRequired(true);
          setError(t('admin.login.totpRequired'));
        } else {
          setError(t('admin.login.badCreds'));
        }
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

            {totpRequired ? (
              <div>
                <label className="p-feld-label" htmlFor="admin-totp">
                  {t('admin.login.totp')}
                </label>
                <input
                  id="admin-totp"
                  className="p-feld"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={totp}
                  onChange={(e) => setTotp(e.target.value)}
                  autoComplete="one-time-code"
                  required
                />
              </div>
            ) : null}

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

export function EditModal({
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
