import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Dumbbell, Eye, EyeOff, Loader2, Moon, Sun } from 'lucide-react';
import { useAuth } from '@/src/lib/AuthContext';
import { useI18n } from '@/src/lib/i18n';
import { api } from '@/src/lib/api';
import { formatUserError } from '@/src/lib/formatUserError';
import { getStoredTheme, persistTheme, type ThemeMode } from '@/src/lib/themePreference';

type Ansicht = 'anmelden' | 'registrieren';

const PANEL_ID = 'auth-panel';
const WOCHENBALK = [58, 34, 82, 0, 68, 44, 92] as const;

/**
 * Anmeldung und Registrierung.
 *
 * Links die Bühne: was die App tut, mit einer Vorschau aus Ring und Woche.
 * Rechts die Formkarte. Auf dem Handy steht die Bühne als knapper Kopf oben,
 * die Karte darunter — kein zweites Layout, nur eine andere Reihenfolge.
 */
export default function LoginScreen() {
  const { loginWithEmail, registerWithEmail } = useAuth();
  const { t, locale, setLocale } = useI18n();

  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFirstName, setAuthFirstName] = useState('');
  const [authLastName, setAuthLastName] = useState('');
  const [authError, setAuthError] = useState('');
  const [ansicht, setAnsicht] = useState<Ansicht>('anmelden');
  const [passwortSichtbar, setPasswortSichtbar] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMsg, setForgotMsg] = useState('');
  const [forgotDevLink, setForgotDevLink] = useState<string | null>(null);
  const [gesundheitsEinwilligung, setGesundheitsEinwilligung] = useState(false);

  const tabAnmelden = useRef<HTMLButtonElement>(null);
  const tabRegistrieren = useRef<HTMLButtonElement>(null);

  const isAuthLogin = ansicht === 'anmelden';

  const passwordStrength = useMemo(() => {
    const p = authPassword;
    if (!p) return null;
    if (p.length < 8) return 'weak' as const;
    const strong = p.length >= 12 && /[A-Z]/.test(p) && /[0-9]/.test(p);
    return strong ? ('strong' as const) : ('ok' as const);
  }, [authPassword]);

  useEffect(() => {
    persistTheme(theme);
  }, [theme]);

  const setThemeMode = (mode: ThemeMode) => {
    if (mode === theme) return;
    setTheme(mode);
    persistTheme(mode);
  };

  const wechsleAnsicht = (neu: Ansicht) => {
    setAnsicht(neu);
    setAuthError('');
    setPasswortSichtbar(false);
  };

  const tabTasten = (e: KeyboardEvent<HTMLButtonElement>) => {
    const zu: Record<string, Ansicht> = {
      ArrowLeft: 'anmelden',
      ArrowRight: 'registrieren',
      Home: 'anmelden',
      End: 'registrieren',
    };
    const ziel = zu[e.key];
    if (!ziel) return;
    e.preventDefault();
    wechsleAnsicht(ziel);
    (ziel === 'anmelden' ? tabAnmelden : tabRegistrieren).current?.focus();
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setAuthError('');
    setIsSubmitting(true);
    try {
      await loginWithEmail(authEmail, authPassword);
      setAuthEmail('');
      setAuthPassword('');
    } catch (err: unknown) {
      setAuthError(formatUserError(err, t, 'auth.loginFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setAuthError('');
    const first = authFirstName.trim();
    const last = authLastName.trim();
    if (first.length < 2 || last.length < 2) {
      setAuthError(t('auth.nameRequired'));
      return;
    }
    if (authPassword.length < 8) {
      setAuthError(t('auth.passwordTooWeak'));
      return;
    }
    if (!gesundheitsEinwilligung) {
      setAuthError(t('auth.consentRequired'));
      return;
    }
    setIsSubmitting(true);
    try {
      await registerWithEmail(authEmail, authPassword, first, last, gesundheitsEinwilligung);
      setAuthEmail('');
      setAuthPassword('');
      setAuthFirstName('');
      setAuthLastName('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'auth/email-already-in-use') setAuthError('__email_in_use__');
      else setAuthError(formatUserError(err, t, 'auth.registerFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setForgotMsg('');
    setForgotDevLink(null);
    setIsSubmitting(true);
    try {
      const res = await api<{ ok: boolean; devResetUrl?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim().toLowerCase() }),
      });
      setForgotMsg(t('auth.forgotSent'));
      if (res.devResetUrl) setForgotDevLink(res.devResetUrl);
    } catch (err: unknown) {
      setForgotMsg(formatUserError(err, t, 'auth.forgotFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        gridTemplateColumns: '1fr',
        background: 'var(--bg)',
      }}
      className="auth-puls"
    >
      <style>{`
        @media (min-width: 960px) {
          .auth-puls { grid-template-columns: minmax(0, 1.1fr) minmax(380px, 0.9fr) !important; }
          .auth-puls__buehne { padding: 48px 56px !important; }
        }
      `}</style>

      {/* Bühne */}
      <div
        className="auth-puls__buehne"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 26,
          padding: '28px 20px 20px',
          background:
            'radial-gradient(120% 100% at 100% 0%, color-mix(in srgb, var(--akzent-flaeche) 22%, transparent) 0%, transparent 55%), var(--bg)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          <span
            aria-hidden
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 38,
              height: 38,
              borderRadius: 13,
              background: 'var(--akzent-flaeche)',
              color: 'var(--auf-akzent)',
            }}
          >
            <Dumbbell size={19} />
          </span>
          <div>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em' }}>Fitness-Tracker</p>
            <p style={{ margin: 0, fontSize: 11.5, color: 'var(--muted)' }}>Training · Ernährung · Fortschritt</p>
          </div>
        </div>

        <div style={{ maxWidth: 520, marginTop: 8 }}>
          <p style={{ margin: 0, fontSize: 11, fontWeight: 650, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--accent)' }}>
            Dein Tag in einem Bild
          </p>
          <h1 style={{ margin: '8px 0 0', fontSize: 'clamp(30px, 5vw, 44px)', fontWeight: 560, letterSpacing: '-0.04em', lineHeight: 1.05 }}>
            Wissen, was heute geht. Und was du gegessen hast.
          </h1>
          <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.55, color: 'var(--muted)', maxWidth: '46ch' }}>
            Tagesform aus Schlaf und Puls, Training mit jedem Satz, Ernährung mit Foto oder Barcode.
            Alles an einem Ort, ohne Zettel.
          </p>
        </div>

        {/* Vorschau — bewusst Beispielwerte */}
        <div
          className="p-karte"
          style={{ maxWidth: 460, display: 'flex', gap: 18, alignItems: 'center', borderRadius: 26 }}
          aria-hidden
        >
          <div style={{ position: 'relative', width: 96, height: 96, flexShrink: 0 }}>
            <svg viewBox="0 0 96 96" width={96} height={96} className="-rotate-90">
              <circle cx="48" cy="48" r="40" fill="none" stroke="var(--surface-3)" strokeWidth="9" />
              <circle
                cx="48"
                cy="48"
                r="40"
                fill="none"
                stroke="var(--akzent-flaeche)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray="251 251"
                strokeDashoffset="55"
              />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
              <div style={{ textAlign: 'center' }}>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 500, letterSpacing: '-0.04em' }}>78</p>
                <p style={{ margin: 0, fontSize: 9.5, color: 'var(--muted)' }}>Tagesform</p>
              </div>
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 11, color: 'var(--muted)' }}>Diese Woche</p>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 44, marginTop: 6 }}>
              {WOCHENBALK.map((h, i) => (
                <span
                  key={i}
                  style={{
                    flex: 1,
                    maxWidth: 12,
                    height: `${Math.max(6, h)}%`,
                    borderRadius: 4,
                    background: i === 6 ? 'var(--akzent-flaeche)' : 'var(--surface-3)',
                  }}
                />
              ))}
            </div>
            <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--muted)' }}>5 Einheiten · 12.400 kg Volumen</p>
          </div>
        </div>

        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 460 }}>
          {[
            'Tagesform-Ring aus Schlaf, Ruhepuls und Belastung',
            'Satz für Satz: Gewicht, Wiederholungen, Pause',
            'Ernährung per Foto, Barcode oder Suche',
          ].map((text) => (
            <li key={text} style={{ display: 'flex', gap: 9, fontSize: 13.5, color: 'var(--muted)' }}>
              <span style={{ display: 'grid', placeItems: 'center', width: 20, height: 20, borderRadius: 999, background: 'var(--accent-soft)', color: 'var(--accent)', flexShrink: 0 }}>
                <Check size={12} strokeWidth={3} />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>

      {/* Formkarte */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px 20px calc(28px + env(safe-area-inset-bottom))',
        }}
      >
        <section
          style={{
            width: '100%',
            maxWidth: 430,
            background: 'var(--surface)',
            border: '1px solid var(--kante)',
            borderRadius: 26,
            padding: 22,
            boxShadow: 'var(--ds-shadow)',
          }}
          aria-labelledby="auth-karten-titel"
        >
          {showForgot ? (
            <div>
              <button type="button" className="p-knopf p-knopf--still" style={{ paddingLeft: 0 }} onClick={() => setShowForgot(false)}>
                <ArrowLeft size={16} /> Zurück
              </button>
              <h1 id="auth-karten-titel" style={{ margin: '10px 0 0', fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em' }}>
                {t('auth.forgotTitle')}
              </h1>
              <p style={{ margin: '6px 0 16px', fontSize: 13, color: 'var(--muted)' }}>{t('auth.forgotText')}</p>
              <form onSubmit={handleForgot} noValidate>
                <label className="p-feld-label" htmlFor="forgot-email">{t('auth.email')}</label>
                <input
                  id="forgot-email"
                  className="p-feld"
                  type="email"
                  autoComplete="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder={t('auth.placeholderEmail')}
                />
                {forgotMsg ? (
                  <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--muted)' }} role="status">{forgotMsg}</p>
                ) : null}
                {forgotDevLink ? (
                  <a href={forgotDevLink} style={{ display: 'block', marginTop: 8, fontSize: 12.5, color: 'var(--accent)' }}>
                    {forgotDevLink}
                  </a>
                ) : null}
                <button type="submit" className="p-knopf p-knopf--voll p-knopf--gross p-knopf--weit" style={{ marginTop: 16 }} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : null}
                  {t('auth.forgotSubmit')}
                </button>
              </form>
            </div>
          ) : (
            <>
              <div
                role="tablist"
                aria-label={t('auth.tabsLabel')}
                style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--surface-2)', borderRadius: 999, marginBottom: 20 }}
              >
                <button
                  ref={tabAnmelden}
                  type="button"
                  role="tab"
                  id="auth-tab-anmelden"
                  aria-selected={isAuthLogin}
                  aria-controls={PANEL_ID}
                  tabIndex={isAuthLogin ? 0 : -1}
                  onKeyDown={tabTasten}
                  onClick={() => wechsleAnsicht('anmelden')}
                  style={{
                    flex: 1,
                    minHeight: 36,
                    border: 0,
                    borderRadius: 999,
                    font: 'inherit',
                    fontSize: 13,
                    fontWeight: 620,
                    cursor: 'pointer',
                    background: isAuthLogin ? 'var(--ink)' : 'transparent',
                    color: isAuthLogin ? 'var(--bg)' : 'var(--muted)',
                  }}
                >
                  {t('auth.signIn')}
                </button>
                <button
                  ref={tabRegistrieren}
                  type="button"
                  role="tab"
                  id="auth-tab-registrieren"
                  aria-selected={!isAuthLogin}
                  aria-controls={PANEL_ID}
                  tabIndex={isAuthLogin ? -1 : 0}
                  onKeyDown={tabTasten}
                  onClick={() => wechsleAnsicht('registrieren')}
                  style={{
                    flex: 1,
                    minHeight: 36,
                    border: 0,
                    borderRadius: 999,
                    font: 'inherit',
                    fontSize: 13,
                    fontWeight: 620,
                    cursor: 'pointer',
                    background: !isAuthLogin ? 'var(--ink)' : 'transparent',
                    color: !isAuthLogin ? 'var(--bg)' : 'var(--muted)',
                  }}
                >
                  {t('auth.register')}
                </button>
              </div>

              <h1 id="auth-karten-titel" style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em' }}>
                {isAuthLogin ? t('auth.welcomeBack') : t('auth.createAccount')}
              </h1>
              <p style={{ margin: '6px 0 18px', fontSize: 13, color: 'var(--muted)' }}>
                {isAuthLogin ? t('auth.signInSubtitle') : t('auth.registerSubtitle')}
              </p>

              <div role="tabpanel" id={PANEL_ID} aria-labelledby={isAuthLogin ? 'auth-tab-anmelden' : 'auth-tab-registrieren'} tabIndex={-1}>
                <form onSubmit={isAuthLogin ? handleLogin : handleRegister} noValidate aria-busy={isSubmitting} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {!isAuthLogin ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <label className="p-feld-label" htmlFor="auth-first">{t('auth.firstName')}</label>
                        <input
                          id="auth-first"
                          className="p-feld"
                          type="text"
                          autoComplete="given-name"
                          required
                          minLength={2}
                          value={authFirstName}
                          onChange={(e) => setAuthFirstName(e.target.value)}
                          placeholder={t('auth.placeholderFirstName')}
                        />
                      </div>
                      <div>
                        <label className="p-feld-label" htmlFor="auth-last">{t('auth.lastName')}</label>
                        <input
                          id="auth-last"
                          className="p-feld"
                          type="text"
                          autoComplete="family-name"
                          required
                          minLength={2}
                          value={authLastName}
                          onChange={(e) => setAuthLastName(e.target.value)}
                          placeholder={t('auth.placeholderLastName')}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div>
                    <label className="p-feld-label" htmlFor="auth-email">{t('auth.email')}</label>
                    <input
                      id="auth-email"
                      className="p-feld"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      required
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder={t('auth.placeholderEmail')}
                    />
                  </div>

                  <div>
                    <label className="p-feld-label" htmlFor="auth-password">{t('auth.password')}</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        id="auth-password"
                        className="p-feld"
                        style={{ paddingRight: 48 }}
                        type={passwortSichtbar ? 'text' : 'password'}
                        autoComplete={isAuthLogin ? 'current-password' : 'new-password'}
                        required
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder={t('auth.placeholderPassword')}
                      />
                      <button
                        type="button"
                        onClick={() => setPasswortSichtbar((v) => !v)}
                        aria-label={passwortSichtbar ? t('auth.hidePassword') : t('auth.showPassword')}
                        style={{
                          position: 'absolute',
                          right: 6,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          width: 38,
                          height: 38,
                          display: 'grid',
                          placeItems: 'center',
                          border: 0,
                          borderRadius: 999,
                          background: 'transparent',
                          color: 'var(--muted)',
                          cursor: 'pointer',
                        }}
                      >
                        {passwortSichtbar ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {!isAuthLogin && passwordStrength ? (
                      <p style={{ margin: '6px 0 0', fontSize: 11.5, color: passwordStrength === 'weak' ? 'var(--danger)' : passwordStrength === 'strong' ? 'var(--success)' : 'var(--muted)' }}>
                        {passwordStrength === 'weak' ? 'Zu kurz — mindestens 8 Zeichen' : passwordStrength === 'strong' ? 'Starkes Passwort' : 'Geht — länger ist besser'}
                      </p>
                    ) : null}
                  </div>

                  {authError && authError !== '__email_in_use__' ? (
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--danger)' }} role="alert">{authError}</p>
                  ) : null}

                  {authError === '__email_in_use__' ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '10px 12px', borderRadius: 14, background: 'var(--warn-soft)', color: 'var(--warn)', fontSize: 13 }}>
                      {t('auth.emailInUse')}
                      <button type="button" className="p-pille" onClick={() => wechsleAnsicht('anmelden')}>
                        {t('auth.switchToSignIn')}
                      </button>
                    </div>
                  ) : null}

                  {!isAuthLogin ? (
                    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 11.5, lineHeight: 1.5, color: 'var(--muted)', cursor: 'pointer', margin: '12px 0 0' }}>
                      <input
                        type="checkbox"
                        checked={gesundheitsEinwilligung}
                        onChange={(e) => setGesundheitsEinwilligung(e.target.checked)}
                        style={{ marginTop: 2 }}
                      />
                      <span>
                        {t('auth.healthConsent')}{' '}
                        <Link to="/datenschutz" style={{ color: 'inherit', textDecoration: 'underline' }}>
                          {t('auth.privacy')}
                        </Link>
                      </span>
                    </label>
                  ) : null}

                  <button type="submit" className="p-knopf p-knopf--voll p-knopf--gross p-knopf--weit" disabled={isSubmitting} aria-busy={isSubmitting}>
                    {isSubmitting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
                    {isSubmitting ? t('auth.submitting') : isAuthLogin ? t('auth.submitSignIn') : t('auth.submitRegister')}
                  </button>
                </form>

                {isAuthLogin ? (
                  <button
                    type="button"
                    className="p-knopf p-knopf--still"
                    style={{ marginTop: 8, width: '100%', fontSize: 12.5 }}
                    onClick={() => {
                      setForgotEmail(authEmail);
                      setShowForgot(true);
                    }}
                  >
                    {t('auth.forgotLink')}
                  </button>
                ) : null}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
                <div style={{ display: 'flex', gap: 4 }} role="group" aria-label={t('auth.lang')}>
                  {(['de', 'en'] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      className="p-pille"
                      aria-pressed={locale === l}
                      onClick={() => void setLocale(l)}
                      style={locale === l ? { background: 'var(--surface-2)', color: 'var(--ink)' } : undefined}
                    >
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 4 }} role="group" aria-label={t('auth.darstellung')}>
                  <button
                    type="button"
                    className="p-pille"
                    aria-pressed={theme === 'light'}
                    aria-label={t('profile.theme.light')}
                    onClick={() => setThemeMode('light')}
                    style={theme === 'light' ? { background: 'var(--surface-2)', color: 'var(--ink)' } : undefined}
                  >
                    <Sun size={14} />
                  </button>
                  <button
                    type="button"
                    className="p-pille"
                    aria-pressed={theme === 'dark'}
                    aria-label={t('profile.theme.dark')}
                    onClick={() => setThemeMode('dark')}
                    style={theme === 'dark' ? { background: 'var(--surface-2)', color: 'var(--ink)' } : undefined}
                  >
                    <Moon size={14} />
                  </button>
                </div>
              </div>
            </>
          )}

              <p style={{ margin: '14px 0 0', textAlign: 'center', fontSize: 11.5, color: 'var(--muted)' }}>
                <Link to="/impressum" style={{ color: 'inherit' }}>{t('auth.imprint')}</Link>
                <span style={{ margin: '0 6px' }}>·</span>
                <Link to="/datenschutz" style={{ color: 'inherit' }}>{t('auth.privacy')}</Link>
              </p>
        </section>
      </div>
    </div>
  );
}
