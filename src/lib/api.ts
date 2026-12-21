const LEGACY_TOKEN_KEY = "vrtx_jwt";
export const SESSION_FLAG = "vrtx_session";

/** Nur noch fuer die Migration alter Sitzungen: Bearer-Token aus localStorage. */
export function getToken(): string | null {
  return localStorage.getItem(LEGACY_TOKEN_KEY);
}
export function setToken(token: string): void {
  localStorage.setItem(LEGACY_TOKEN_KEY, token);
}
export function clearToken(): void {
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem(SESSION_FLAG);
}

/**
 * Sitzungs-Hinweis. Das echte Token liegt seit Phase 1 im httpOnly-Cookie und
 * ist fuer JavaScript (und damit fuer XSS) unlesbar; dieses Flag sagt der App
 * nur, ob ueberhaupt eine Sitzung versucht werden soll.
 */
export function hasSession(): boolean {
  return localStorage.getItem(SESSION_FLAG) === "1" || getToken() !== null;
}
export function markSession(): void {
  localStorage.setItem(SESSION_FLAG, "1");
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  // Migration: altes localStorage-Token mitschicken, bis der Cookie-Tausch lief.
  const legacyToken = getToken();
  if (legacyToken) headers["Authorization"] = `Bearer ${legacyToken}`;

  const res = await fetch(path, { ...options, headers, credentials: "same-origin" });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    if (body.code === "REAUTH_REQUIRED" || body.error === "session-expired") {
      clearToken();
    }
    throw new Error(body.message || body.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}
