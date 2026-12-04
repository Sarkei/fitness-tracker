import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  Dumbbell,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  Salad,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '@/src/lib/AuthContext';
import { useI18n } from '@/src/lib/i18n';
import { api } from '@/src/lib/api';
import { formatUserError } from '@/src/lib/formatUserError';
import { cn } from '@/src/lib/utils';
import { getStoredTheme, persistTheme, type ThemeMode } from '@/src/lib/themePreference';

type Ansicht = 'anmelden' | 'registrieren';

/** Beispielwerte für die Vorschau — bewusst fest im Markup, keine Datenquelle. */
const WOCHENBALK = [62, 38, 84, 0, 71, 46, 92] as const;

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

  /** Pfeiltasten und Pos1/Ende im Reiterverbund (Muster der ARIA-Tabs). */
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
    setIsSubmitting(true);
    try {
      await registerWithEmail(authEmail, authPassword, first, last);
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

  /* ---------------------------------------------------------- Markenpanel */

  const marke = (
    <div className="marken-panel__kopf">
      <span className="app-brand__mark" aria-hidden>
        <Dumbbell size={20} />
      </span>
      <div>
        <div className="marken-panel__name">Fitness-Tracker</div>
        <span className="marken-panel__unterzeile">Training · Ernährung · Fortschritt</span>
      </div>
    </div>
  );

  const panel = (
    <aside className="marken-panel">
      {marke}

      <div className="marken-panel__koerper">
        <p className="marken-panel__zeile">{t('auth.eyebrow')}</p>

        <h2 className="marken-panel__titel">{t('auth.markenTitel')}</h2>
        <p className="marken-panel__text">{t('auth.markenText')}</p>

        <ul className="nutzen">
          <li className="nutzen__punkt">
            <span className="nutzen__symbol" aria-hidden>
              <Dumbbell size={16} />
            </span>
            <div>
              <p className="nutzen__titel">{t('auth.nutzenTraining')}</p>
              <p className="nutzen__text">{t('auth.nutzenTrainingText')}</p>
            </div>
          </li>
          <li className="nutzen__punkt">
            <span className="nutzen__symbol" aria-hidden>
              <Salad size={16} />
            </span>
            <div>
              <p className="nutzen__titel">{t('auth.nutzenErnaehrung')}</p>
              <p className="nutzen__text">{t('auth.nutzenErnaehrungText')}</p>
            </div>
          </li>
          <li className="nutzen__punkt">
            <span className="nutzen__symbol" aria-hidden>
              <TrendingUp size={16} />
            </span>
            <div>
              <p className="nutzen__titel">{t('auth.nutzenFortschritt')}</p>
              <p className="nutzen__text">{t('auth.nutzenFortschrittText')}</p>
            </div>
          </li>
        </ul>

        {/* Wochenvorschau: Balken und Zahlen sind reines Markup, keine Abfrage. */}
        <div className="vorschau">
          <div className="vorschau__kopf">
            <span className="vorschau__titel">{t('auth.vorschauTitel')}</span>
            <span className="vorschau__marke">{t('auth.vorschauMarke')}</span>
          </div>

          <div className="vorschau__werte">
            <div>
              <div className="vorschau__wert">
                4<span className="vorschau__einheit">/5</span>
              </div>
              <div className="vorschau__label">{t('auth.vorschauEinheiten')}</div>
            </div>
            <div>
              <div className="vorschau__wert vorschau__wert--akzent">
                12,4<span className="vorschau__einheit">t</span>
              </div>
              <div className="vorschau__label">{t('auth.vorschauVolumen')}</div>
            </div>
            <div>
              <div className="vorschau__wert">
                2 180<span className="vorschau__einheit">kcal</span>
              </div>
              <div className="vorschau__label">{t('auth.vorschauKalorien')}</div>
            </div>
          </div>

          <div className="vorschau__diagramm" aria-hidden>
            {WOCHENBALK.map((hoehe, i) => (
              <div className="vorschau__saeule" key={`balken-${i}`}>
                <div
                  className={cn(
                    'vorschau__balken',
                    hoehe === 0 && 'vorschau__balken--leer',
                    hoehe >= 84 && 'vorschau__balken--hoch',
                  )}
                  style={hoehe === 0 ? undefined : { height: `${hoehe}%` }}
                />
                <span className="vorschau__tag">
                  {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][i]}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );

  /* ------------------------------------------------------- Passwortfeld */

  const passwortfeld = (id: string, autoComplete: string, required: boolean) => (
    <div className="auth-feld">
      <label className="auth-feld__label" htmlFor={id}>
        {t('auth.password')}
      </label>
      <div className="auth-feld__passwort">
        <input
          id={id}
          type={passwortSichtbar ? 'text' : 'password'}
          autoComplete={autoComplete}
          required={required}
          minLength={isAuthLogin ? undefined : 8}
          value={authPassword}
          onChange={e => setAuthPassword(e.target.value)}
          placeholder={t('auth.placeholderPassword')}
        />
        <button
          type="button"
          className="auth-feld__auge"
          onClick={() => setPasswortSichtbar(v => !v)}
          aria-label={passwortSichtbar ? t('auth.hidePassword') : t('auth.showPassword')}
          aria-pressed={passwortSichtbar}
          aria-controls={id}
        >
          {passwortSichtbar ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {!isAuthLogin && passwordStrength && (
        <p className={cn('auth-staerke', `auth-staerke--${passwordStrength}`)}>
          <span className="auth-staerke__balken" aria-hidden />
          {t(`auth.passwordStrength.${passwordStrength}`)}
        </p>
      )}
    </div>
  );

  /* ----------------------------------------------------------- Fußleiste */

  const fuss = (
    <footer className="anmeldung__fuss">
      <div className="anmeldung__fuss-inhalt">
        <span className="anmeldung__fuss-marke">Fitness-Tracker · VRTX</span>
        <span className="anmeldung__fuss-notiz">
          {t('auth.fussLinks')} — {t('auth.fussRechts')}
        </span>
        <span className="anmeldung__fuss-kurz">{t('auth.fussLinks')}</span>
      </div>
    </footer>
  );

  /* ------------------------------------------------------ Passwort vergessen */

  if (showForgot) {
    return (
      <div className="anmeldung">
        <div className="anmeldung__inhalt anmeldung__inhalt--schmal">
          <div className="anmeldung__spalte">
            <div className="anmeldung__markenkopf">{marke}</div>

            <div className="anmeldung__karte">
              <button
                type="button"
                className="auth-link"
                onClick={() => setShowForgot(false)}
                style={{ display: 'inline-flex', gap: 6, marginBottom: 16 }}
              >
                <ArrowLeft size={14} aria-hidden /> {t('auth.backToSignIn')}
              </button>

              <h1 className="anmeldung__karte-titel">{t('auth.forgotTitle')}</h1>
              <p className="anmeldung__karte-text">{t('auth.forgotHint')}</p>

              <form onSubmit={handleForgot} className="auth-formular" noValidate>
                <div className="auth-feld">
                  <label className="auth-feld__label" htmlFor="forgot-email">
                    {t('auth.email')}
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={forgotEmail}
                    onChange={e => setForgotEmail(e.target.value)}
                    placeholder={t('auth.placeholderEmail')}
                  />
                </div>

                {forgotMsg && (
                  <p className="auth-hinweis" role="status">
                    {forgotMsg}
                  </p>
                )}
                {forgotDevLink && (
                  <a href={forgotDevLink} className="auth-link" style={{ wordBreak: 'break-all' }}>
                    {forgotDevLink}
                  </a>
                )}

                <button type="submit" className="auth-knopf" disabled={isSubmitting} aria-busy={isSubmitting}>
                  {isSubmitting && <Loader2 size={16} className="animate-spin" aria-hidden />}
                  {isSubmitting ? t('auth.submitting') : t('auth.forgotSubmit')}
                </button>
              </form>
            </div>
          </div>
        </div>
        {fuss}
      </div>
    );
  }

  /* ------------------------------------------------------------ Anmeldung */

  /** Ein Panel für beide Reiter: es tauscht nur den Inhalt, damit Feld-IDs eindeutig bleiben. */
  const PANEL_ID = 'auth-panel';

  return (
    <div className="anmeldung">
      <div className="anmeldung__inhalt">
        {panel}

        <section className="anmeldung__karte" aria-labelledby="auth-karten-titel">
          <div
            className="auth-tabs"
            role="tablist"
            aria-label={t('auth.tabsLabel')}
          >
            <button
              ref={tabAnmelden}
              type="button"
              role="tab"
              id="auth-tab-anmelden"
              className="auth-tab"
              aria-selected={isAuthLogin}
              aria-controls={PANEL_ID}
              tabIndex={isAuthLogin ? 0 : -1}
              onClick={() => wechsleAnsicht('anmelden')}
              onKeyDown={tabTasten}
            >
              {t('auth.signIn')}
            </button>
            <button
              ref={tabRegistrieren}
              type="button"
              role="tab"
              id="auth-tab-registrieren"
              className="auth-tab"
              aria-selected={!isAuthLogin}
              aria-controls={PANEL_ID}
              tabIndex={isAuthLogin ? -1 : 0}
              onClick={() => wechsleAnsicht('registrieren')}
              onKeyDown={tabTasten}
            >
              {t('auth.register')}
            </button>
          </div>

          <h1 className="anmeldung__karte-titel" id="auth-karten-titel">
            {isAuthLogin ? t('auth.welcomeBack') : t('auth.createAccount')}
          </h1>
          <p className="anmeldung__karte-text">
            {isAuthLogin ? t('auth.signInSubtitle') : t('auth.registerSubtitle')}
          </p>

          <div
            role="tabpanel"
            id={PANEL_ID}
            aria-labelledby={isAuthLogin ? 'auth-tab-anmelden' : 'auth-tab-registrieren'}
            tabIndex={-1}
          >
            <form
              onSubmit={isAuthLogin ? handleLogin : handleRegister}
              className="auth-formular"
              noValidate
              aria-busy={isSubmitting}
            >
              {!isAuthLogin && (
                <div className="auth-feld__reihe">
                  <div className="auth-feld">
                    <label className="auth-feld__label" htmlFor="auth-first">
                      {t('auth.firstName')}
                    </label>
                    <input
                      id="auth-first"
                      type="text"
                      autoComplete="given-name"
                      required
                      minLength={2}
                      value={authFirstName}
                      onChange={e => setAuthFirstName(e.target.value)}
                      placeholder={t('auth.placeholderFirstName')}
                    />
                  </div>
                  <div className="auth-feld">
                    <label className="auth-feld__label" htmlFor="auth-last">
                      {t('auth.lastName')}
                    </label>
                    <input
                      id="auth-last"
                      type="text"
                      autoComplete="family-name"
                      required
                      minLength={2}
                      value={authLastName}
                      onChange={e => setAuthLastName(e.target.value)}
                      placeholder={t('auth.placeholderLastName')}
                    />
                  </div>
                </div>
              )}

              <div className="auth-feld">
                <label className="auth-feld__label" htmlFor="auth-email">
                  {t('auth.email')}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  value={authEmail}
                  onChange={e => setAuthEmail(e.target.value)}
                  placeholder={t('auth.placeholderEmail')}
                />
              </div>

              {passwortfeld(
                'auth-password',
                isAuthLogin ? 'current-password' : 'new-password',
                true,
              )}

              {authError && authError !== '__email_in_use__' && (
                <p className="auth-fehler" role="alert">
                  {authError}
                </p>
              )}

              {authError === '__email_in_use__' && (
                <div className="auth-hinweis">
                  <div>
                    <span>{t('auth.emailInUse')}</span>
                    <button
                      type="button"
                      className="auth-hinweis__knopf"
                      onClick={() => wechsleAnsicht('anmelden')}
                    >
                      {t('auth.switchToSignIn')}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="auth-knopf"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
              >
                {isSubmitting && <Loader2 size={16} className="animate-spin" aria-hidden />}
                <span className="auth-knopf__text">
                  {isSubmitting
                    ? t('auth.submitting')
                    : isAuthLogin
                      ? t('auth.submitSignIn')
                      : t('auth.submitRegister')}
                </span>
              </button>
            </form>

            {isAuthLogin && (
              <button
                type="button"
                className="auth-link auth-nebenweg"
                onClick={() => {
                  setForgotEmail(authEmail);
                  setShowForgot(true);
                }}
              >
                {t('auth.forgotLink')}
              </button>
            )}
          </div>

          <div className="auth-regler">
            <div className="auth-segmente" role="group" aria-label={t('auth.lang')}>
              <button
                type="button"
                className="auth-segment"
                aria-pressed={locale === 'de'}
                onClick={() => void setLocale('de')}
              >
                DE
              </button>
              <button
                type="button"
                className="auth-segment"
                aria-pressed={locale === 'en'}
                onClick={() => void setLocale('en')}
              >
                EN
              </button>
            </div>

            <div className="auth-segmente" role="group" aria-label={t('auth.darstellung')}>
              <button
                type="button"
                className="auth-segment auth-segment--symbol"
                aria-pressed={theme === 'light'}
                aria-label={t('profile.theme.light')}
                onClick={() => setThemeMode('light')}
              >
                <Sun size={15} aria-hidden />
              </button>
              <button
                type="button"
                className="auth-segment auth-segment--symbol"
                aria-pressed={theme === 'dark'}
                aria-label={t('profile.theme.dark')}
                onClick={() => setThemeMode('dark')}
              >
                <Moon size={15} aria-hidden />
              </button>
            </div>
          </div>
        </section>
      </div>

      {fuss}
    </div>
  );
}
