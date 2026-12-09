import { useState, type FormEvent } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { api } from '@/src/lib/api';
import { useI18n } from '@/src/lib/i18n';
import { formatUserError } from '@/src/lib/formatUserError';
import { Feld, Karte, Knopf } from '@/src/components/kit/kit';

/**
 * Passwort zurücksetzen — gleiche Bühne wie die Anmeldung, nur eine Karte,
 * weil hier nichts zu erklären ist. Der Token kommt aus der URL.
 */
export default function ResetPasswordScreen() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { t } = useI18n();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) {
      setError(t('auth.passwordTooWeak'));
      return;
    }
    if (password !== confirm) {
      setError(t('auth.passwordMismatch'));
      return;
    }
    if (!token) {
      setError(t('auth.resetInvalidToken'));
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
    } catch (err: unknown) {
      setError(formatUserError(err, t, 'auth.resetFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'var(--bg)',
      }}
    >
      <Karte variante="gross" style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <img src="/icon-192.png?v=3" alt="" width={34} height={34} style={{ borderRadius: 10 }} />
          <span style={{ fontSize: 13, fontWeight: 650, letterSpacing: '0.04em' }}>Fitness</span>
        </div>

        <h1 style={{ margin: 0, fontSize: 'var(--fs-h1)', letterSpacing: '-0.03em', fontWeight: 620 }}>
          {t('auth.resetTitle')}
        </h1>
        <p style={{ margin: '6px 0 20px', fontSize: 14, lineHeight: 1.5, color: 'var(--muted)' }}>
          {t('auth.resetSubtitle')}
        </p>

        {done ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p
              style={{
                margin: 0,
                padding: '12px 14px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--success-soft)',
                color: 'var(--success)',
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              {t('auth.resetSuccess')}
            </p>
            <Link
              to="/"
              className="p-knopf p-knopf--voll p-knopf--weit"
              style={{ textDecoration: 'none' }}
            >
              {t('auth.submitSignIn')}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Feld
              label={t('auth.newPassword')}
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Feld
              label={t('auth.confirmPassword')}
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            {error ? (
              <p
                role="alert"
                style={{
                  margin: 0,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {error}
              </p>
            ) : null}
            <Knopf type="submit" variante="voll" gross weit disabled={busy || !token}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : null}
              {t('auth.resetSubmit')}
            </Knopf>
            <Link
              to="/"
              style={{
                textAlign: 'center',
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--muted)',
                textDecoration: 'none',
                padding: '10px 0',
              }}
            >
              {t('auth.backToSignIn')}
            </Link>
          </form>
        )}
      </Karte>
    </div>
  );
}
