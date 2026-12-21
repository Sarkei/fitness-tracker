import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { UserProfile } from '../types';
import { api, getToken, clearToken, hasSession, markSession } from './api';
import { applyTheme, getStoredTheme, persistTheme, resolveTheme } from './themePreference';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuthContextType {
  user: { id: number; email: string; uid: string } | null;
  profile: UserProfile | null;
  loading: boolean;
  logout: () => void;
  /** Löscht Account + Session, nur wenn Onboarding noch nicht abgeschlossen. */
  cancelRegistration: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (data: Partial<UserProfile> & Record<string, unknown>) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    firstName: string,
    lastName: string,
    healthDataConsent: boolean,
  ) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  logout: () => {},
  cancelRegistration: async () => {},
  deleteAccount: async () => {},
  refreshProfile: async () => {},
  updateProfile: async () => {},
  loginWithEmail: async () => {},
  registerWithEmail: async () => {},
  loginWithGoogle: async () => {},
});

// ─── Provider ────────────────────────────────────────────────────────────────

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthContextType['user']>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const applyProfile = (p: UserProfile & { id?: number }) => {
    const uid = p.uid || String((p as any).id || '');
    const numId = parseInt(uid);
    setUser({ id: numId, email: p.email, uid });
    setProfile({ ...p, uid });
    const mode = resolveTheme(p.themePreference);
    applyTheme(mode);
    if (p.themePreference === 'light' || p.themePreference === 'dark') {
      persistTheme(mode);
    }
  };

  const refreshProfile = useCallback(async () => {
    if (!hasSession()) return;
    try {
      const p = await api<UserProfile>('/api/profile');
      applyProfile(p);
    } catch {
      clearToken();
      setUser(null);
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    const bereit = async () => {
      if (!hasSession()) {
        setLoading(false);
        return;
      }
      if (getToken()) {
        // Migration: altes localStorage-Token gegen httpOnly-Cookie tauschen.
        try {
          await api('/api/auth/swap', { method: 'POST' });
        } catch {
          /* Cookie ist vielleicht schon da; der Profilabruf zeigt das Ergebnis. */
        }
        clearToken();
        markSession();
      }
      refreshProfile().finally(() => setLoading(false));
    };
    void bereit();
  }, [refreshProfile]);

  const clearSession = () => {
    clearToken();
    setUser(null);
    setProfile(null);
    applyTheme(getStoredTheme());
  };

  const logout = () => {
    // httpOnly-Cookie nur serverseitig loeschbar; Netzwerkfehler ignorierbar.
    void fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    clearSession();
  };

  const deleteAccount = async (password: string) => {
    await api<{ ok?: boolean }>('/api/auth/delete-account', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    clearSession();
  };

  const updateProfile = async (data: Partial<UserProfile> & Record<string, unknown>) => {
    const updated = await api<UserProfile>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    applyProfile(updated);
  };

  const loginWithEmail = async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const { profile: p } = await api<{ profile: UserProfile }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ email: normalizedEmail, password }) }
    );
    markSession();
    applyProfile(p);
    const localTheme = getStoredTheme();
    if (p.themePreference !== localTheme) {
      try {
        const updated = await api<UserProfile>('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({ themePreference: localTheme }),
        });
        applyProfile(updated);
      } catch {
        applyTheme(localTheme);
        persistTheme(localTheme);
      }
    }
  };

  const registerWithEmail = async (
    email: string,
    password: string,
    firstName: string,
    lastName: string,
    healthDataConsent: boolean,
  ) => {
    const first = firstName.trim();
    const last = lastName.trim();
    const displayName = `${first} ${last}`.trim();
    const { profile: p } = await api<{ profile: UserProfile }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({
          name: displayName,
          firstName: first,
          lastName: last,
          email: email.trim().toLowerCase(),
          password,
          healthDataConsent,
          themePreference: getStoredTheme(),
        }),
      }
    );
    markSession();
    applyProfile(p);
  };

  const loginWithGoogle = async () => {
    throw new Error('Google-Anmeldung ist für diese App nicht konfiguriert.');
  };

  const cancelRegistration = async () => {
    await api<{ ok?: boolean }>('/api/auth/cancel-registration', { method: 'POST' });
    clearSession();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        logout,
        cancelRegistration,
        deleteAccount,
        refreshProfile,
        updateProfile,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

/**
 * Ladezustand beim Start (Token-Refresh).
 *
 * Zeigt dieselbe Form wie das Gerüst in index.html: Kopfzeile, Held-Karte, zwei
 * Zeilen. Vorher stand hier ein Spinner auf leerer Fläche — beim Wechsel vom
 * HTML-Gerüst zu React war das ein sichtbarer Sprung.
 */
export function AuthBootLoader() {
  return (
    <div className="a-buehne">
      <div className="a-inhalt" role="status" aria-label="App lädt">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="a-skelett" style={{ height: 30, width: '55%' }} />
          <div className="a-skelett" style={{ height: 208, borderRadius: 34 }} />
          <div className="a-skelett" style={{ height: 92, borderRadius: 26 }} />
          <div className="a-skelett" style={{ height: 92, borderRadius: 26, width: '62%' }} />
        </div>
      </div>
    </div>
  );
}
