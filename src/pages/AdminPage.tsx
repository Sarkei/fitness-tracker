import { Abschnitt, Badge, Karte, Kennzahl, KiKarte, Knopf, Leer, Segmentleiste, Skelett, Zeile } from '@/src/components/kit/kit';
import { useI18n } from '@/src/lib/i18n';
import { mobileSheetOverlayClass, overlayPortal } from '@/src/lib/mobileViewport';
import { AlertTriangle, CheckCircle2, Database, KeyRound, Loader2, LogOut, Pencil, RefreshCw, Sparkles, Trash2, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminUser, AiAreaMeta, AiConfigState, AiModelArea, AnbieterId, BEREICHE, Bereich, DEFAULT_AI_MODELS } from './adminKonfigTypes';
import { ApiKeyEditor, DataMigrationPanel, ModelConfigPanel } from './adminPanels';
import { AdminLogin, EditModal, KARTENRASTER, SPALTE, VerwaltungsRahmen, adminAuthHeaders, adminUserNames, anbieterName, meldung } from './adminUi';

/** Admin-Seite; Typen, UI-Bausteine und Panels liegen seit Phase 0 in adminKonfigTypes/adminUi/adminPanels. */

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
        headers: adminAuthHeaders(authHeader),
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
        headers: adminAuthHeaders(authHeader),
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
        headers: { 'Content-Type': 'application/json', ...adminAuthHeaders(authHeader) },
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
    void fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    sessionStorage.removeItem('vrtx_admin_auth');
    setAuthHeader(null);
    setUsers([]);
  };

  const handleDelete = async (id: number) => {
    if (!authHeader) return;
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'DELETE',
        headers: adminAuthHeaders(authHeader),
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
        headers: adminAuthHeaders(authHeader),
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
