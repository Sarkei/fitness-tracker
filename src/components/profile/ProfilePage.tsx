/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/src/lib/AuthContext';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Camera,
  ChevronRight,
  Database,
  Download,
  FileText,
  Image,
  KeyRound,
  Languages,
  LogOut,
  Moon,
  Palette,
  Plug,
  Plus,
  Sun,
  Target,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useWorkouts } from '@/src/lib/useWorkouts';
import { useNutrition } from '@/src/lib/useNutrition';
import { generatePeriodFitnessReport, allowedReportRangeKeys, type ReportRangeKey } from '@/src/lib/periodReport';
import { api } from '@/src/lib/api';
import { formatUserError } from '@/src/lib/formatUserError';
import type { Post } from '@/src/lib/useSocial';
import ReportHistoryView from './ReportHistoryView';
import MealplannerConnect from './MealplannerConnect';
import SyncKarte from './SyncKarte';
import GarminLogin from './GarminLogin';
import {
  Abschnitt,
  Badge,
  Feld,
  Karte,
  Kennzahl,
  Knopf,
  Leer,
  Pille,
  Schalter,
  Seitenkopf,
  Sheet,
  Skelett,
  Zeile,
} from '@/src/components/kit/kit';
import { format } from 'date-fns';
import { de as dfDe, enUS as dfEnUS } from 'date-fns/locale';
import { useI18n } from '@/src/lib/i18n';
import { buildExportBundle, downloadCsvExport, downloadJsonExport } from '@/src/lib/dataExport';
import { persistTheme } from '@/src/lib/themePreference';
import { resolveUserNameFields, validateNameParts } from '@/src/lib/userName';
import { useMobileOverlaySheet } from '@/src/lib/mobileViewport';
import PushKarte from './PushKarte';
import UpdateKarte from './UpdateKarte';
import WidgetKarte from './WidgetKarte';
import FastingSettings from './FastingSettings';

/* Sprungmarken: die Seite ist lang, aber niemand soll suchen müssen. */
const SPRUNGZIELE = [
  { id: 'profil-konto', label: 'Konto' },
  { id: 'profil-ziele', label: 'Ziele' },
  { id: 'profil-koerper', label: 'Körper' },
  { id: 'profil-geraete', label: 'Geräte' },
  { id: 'profil-app', label: 'App' },
  { id: 'profil-daten', label: 'Daten' },
] as const;

/** Gemeinsames Maß der Abschnitte (Abstand nach oben, wenn angesprungen wird). */
const ABSCHNITT = {
  display: 'flex',
  flexDirection: 'column' as const,
  gap: 10,
  minWidth: 0,
  scrollMarginTop: 84,
};

// ─── TDEE Calculator (Mifflin-St-Jeor) ───────────────────────────────────────

const ACTIVITY_MULTIPLIERS: Record<string, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

function calcTDEE(weight: number, height: number, age: number, gender: string, activity: string): number {
  const bmr =
    gender === 'female'
      ? 10 * weight + 6.25 * height - 5 * age - 161
      : 10 * weight + 6.25 * height - 5 * age + 5;
  return Math.round(bmr * (ACTIVITY_MULTIPLIERS[activity] ?? 1.55));
}

function calcProtocolCalories(
  tdee: number,
  protocol: 'lose' | 'maintain' | 'gain'
): number {
  if (protocol === 'lose') return Math.max(1200, tdee - 500);
  if (protocol === 'gain') return tdee + 300;
  return tdee;
}

function deriveProtocol(
  currentWeight: number | undefined,
  targetWeight: number | null | undefined
): 'lose' | 'maintain' | 'gain' {
  if (!targetWeight || !currentWeight) return 'maintain';
  if (targetWeight < currentWeight - 0.5) return 'lose';
  if (targetWeight > currentWeight + 0.5) return 'gain';
  return 'maintain';
}

/*
 * Ton je Protokoll — als CSS-Variable, nicht als Tailwind-Farbklasse. Sonst
 * waere „abnehmen" orange und „aufbauen" gruen nur im Hellmodus lesbar.
 */
const PROTOCOL_TON: Record<'lose' | 'maintain' | 'gain', string> = {
  lose: 'var(--warn)',
  maintain: 'var(--accent)',
  gain: 'var(--success)',
};

/** Kleine Ueberschrift innerhalb einer Karte (feiner als ein Abschnitt). */
function KartenTitel({ children, neben }: { children: string; neben?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
      <p
        style={{
          margin: 0,
          fontSize: 11,
          fontWeight: 650,
          letterSpacing: '.07em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
        }}
      >
        {children}
      </p>
      {neben ? <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{neben}</span> : null}
    </div>
  );
}

/** Fehlerzeile im Klartext — nie nur ueber Farbe, immer mit Text. */
function FehlerZeile({ text }: { text: string }) {
  return (
    <p
      role="alert"
      style={{
        margin: 0,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        fontSize: 12.5,
        lineHeight: 1.5,
        color: 'var(--danger)',
      }}
    >
      <Badge ton="schlecht">!</Badge>
      <span style={{ minWidth: 0 }}>{text}</span>
    </p>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ProfilePage() {
  const location = useLocation();
  const {
    profile,
    loading: profilLaedt,
    refreshProfile: profilNeuLaden,
    logout,
    deleteAccount,
    updateProfile,
  } = useAuth();
  // Intervallfasten: Schalter im Profil blendet die Fasten-Box auf der Startseite ein/aus.
  const fastingGoals = (profile as unknown as { goals?: { fastingEnabled?: boolean } } | null)?.goals;
  const fastingEnabled = fastingGoals?.fastingEnabled !== false;
  const setFastingEnabled = async (on: boolean) => {
    const current = (profile as unknown as { goals?: Record<string, unknown> } | null)?.goals ?? {};
    await updateProfile({ goals: { ...current, fastingEnabled: on } } as never);
  };
  const { t, setLocale, locale } = useI18n();
  const dfLocale = locale === 'de' ? dfDe : dfEnUS;
  const { workouts } = useWorkouts();
  const { nutritionEntries } = useNutrition();
  const [zieleOffen, setZieleOffen] = useState(false);
  const [passwortOffen, setPasswortOffen] = useState(false);
  const [isAddingWeight, setIsAddingWeight] = useState(false);
  const [newWeight, setNewWeight] = useState('');
  const [socialMeta, setSocialMeta] = useState<{ followers: number; following: number } | null>(null);
  const [archive, setArchive] = useState<'transformation' | 'liked' | 'posts' | null>(null);
  const [archivePosts, setArchivePosts] = useState<Post[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const archivePanelRef = useRef<HTMLElement>(null);
  const [showCheckIn, setShowCheckIn] = useState(false);
  const checkInGalleryRef = useRef<HTMLInputElement>(null);
  const checkInCameraRef = useRef<HTMLInputElement>(null);
  const [checkInPhoto, setCheckInPhoto] = useState<{ preview: string; file: File } | null>(null);
  const [reportRange, setReportRange] = useState<ReportRangeKey>('7d');
  const [reportCustomDate, setReportCustomDate] = useState('');
  const [reportError, setReportError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deleteAccountStep, setDeleteAccountStep] = useState<'confirm' | 'password'>('confirm');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [nameFirst, setNameFirst] = useState('');
  const [nameLast, setNameLast] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');
  const [pwdCurrent, setPwdCurrent] = useState('');
  const [pwdNew, setPwdNew] = useState('');
  const [pwdMsg, setPwdMsg] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [nameSaving, setNameSaving] = useState(false);

  useMobileOverlaySheet(isAddingWeight || deleteAccountOpen || showCheckIn || zieleOffen || passwortOffen);

  useEffect(() => {
    const st = location.state as { quickAction?: string; tab?: string } | null;
    if (st?.quickAction === 'weight') {
      setIsAddingWeight(true);
      window.history.replaceState({}, document.title);
    }
    if (st?.tab === 'reports') {
      requestAnimationFrame(() => {
        document.getElementById('profile-weekly-reports')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  useEffect(() => {
    if (!profile) return;
    const names = resolveUserNameFields({
      first_name: profile.firstName,
      last_name: profile.lastName,
      display_name: profile.displayName,
    });
    setNameFirst(names.firstName);
    setNameLast(names.lastName);
    setNameError(null);
  }, [profile?.uid, profile?.firstName, profile?.lastName, profile?.displayName]);

  const handleSaveName = async () => {
    if (!profile) return;
    const first = nameFirst.trim();
    const last = nameLast.trim();
    if (!validateNameParts(first, last)) {
      setNameError(t('profile.settings.nameInvalid'));
      return;
    }
    setNameSaving(true);
    setNameError(null);
    try {
      await updateProfile({ firstName: first, lastName: last });
    } catch (error) {
      console.error(error);
      setNameError(formatUserError(error, t, 'profile.saveError'));
    } finally {
      setNameSaving(false);
    }
  };

  useEffect(() => {
    if (!profile?.uid) return;
    api<{ followers: number; following: number }>(`/api/users/${profile.uid}/social`)
      .then(d => setSocialMeta({ followers: d.followers, following: d.following }))
      .catch(() => setSocialMeta(null));
  }, [profile?.uid]);

  const clearCheckInPhoto = useCallback(() => {
    setCheckInPhoto(p => {
      if (p?.preview) URL.revokeObjectURL(p.preview);
      return null;
    });
    if (checkInGalleryRef.current) checkInGalleryRef.current.value = '';
    if (checkInCameraRef.current) checkInCameraRef.current.value = '';
  }, []);

  const closeCheckIn = useCallback(() => {
    clearCheckInPhoto();
    setShowCheckIn(false);
  }, [clearCheckInPhoto]);

  const onCheckInImageSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    setCheckInPhoto(prev => {
      if (prev?.preview) URL.revokeObjectURL(prev.preview);
      return { preview: URL.createObjectURL(file), file };
    });
  };

  const openArchive = async (kind: 'transformation' | 'liked' | 'posts') => {
    if (!profile) return;
    setArchive(kind);
    if (kind === 'transformation') {
      setArchivePosts([]);
      return;
    }
    setArchivePosts([]);
    setArchiveLoading(true);
    try {
      if (kind === 'liked') {
        const p = await api<Post[]>('/api/posts/liked');
        setArchivePosts(p);
      } else {
        const p = await api<Post[]>(`/api/users/${profile.uid}/posts`);
        setArchivePosts(p);
      }
    } catch {
      setArchivePosts([]);
    } finally {
      setArchiveLoading(false);
    }
  };

  useEffect(() => {
    if (!archive) return;
    requestAnimationFrame(() => {
      archivePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [archive]);

  const setThemeMode = async (mode: 'light' | 'dark') => {
    if (!profile || profile.themePreference === mode) return;
    persistTheme(mode);
    try {
      await updateProfile({ themePreference: mode });
    } catch (error) {
      console.error(error);
    }
  };

  // ── Derived protocol & TDEE ────────────────────────────────────────────────

  const currentWeight = profile?.measurements?.weight;
  const targetWeight = profile?.goals?.weight ?? null;
  const derivedProtocol = useMemo(
    () => deriveProtocol(currentWeight, targetWeight),
    [currentWeight, targetWeight]
  );

  const weightTrendVsLastLog = useMemo((): 'up' | 'down' | null => {
    const w = profile?.measurements?.weight;
    const hist = profile?.weightHistory ?? profile?.measurements?.weightHistory;
    if (w == null || !hist?.length) return null;
    const sorted = [...hist].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const lastLog = sorted[sorted.length - 1]?.value;
    if (lastLog == null) return null;
    const d = w - lastLog;
    if (Math.abs(d) < 0.05) return null;
    return d > 0 ? 'up' : 'down';
  }, [profile?.measurements?.weight, profile?.weightHistory, profile?.measurements?.weightHistory]);

  const tdee = useMemo(() => {
    const m = profile?.measurements;
    if (!m?.weight || !m?.height || !m?.age) return null;
    return calcTDEE(m.weight, m.height, m.age, m.gender || 'male', m.activityLevel || 'moderate');
  }, [profile?.measurements]);

  // ── Goals form state ───────────────────────────────────────────────────────

  const [goalsForm, setGoalsForm] = useState({
    weight: profile?.goals?.weight ?? null as number | null,
    dailyCalories: profile?.goals?.dailyCalories || (tdee ?? 2400),
    dailySteps: profile?.goals?.dailySteps ?? 10000,
    dailyWaterMl: profile?.goals?.dailyWaterMl ?? 2500,
    /*
     * Persönliche Wochenziele.
     *
     * Vorher zeigte die Trainingsseite nur, was der Plan vorsah — ohne Plan also
     * "0 / 0". Jetzt sind es eigene Ziele, unabhängig davon, ob ein Plan
     * existiert. `weeklySessions`/`weeklyMinutes` sind die Zahlen, gegen die
     * gemessen wird; `coachAdjustsWeeklyGoals` erlaubt der KI, sie zu ändern.
     */
    weeklySessions: Number(profile?.goals?.weeklySessions) || 3,
    weeklyMinutes: Number(profile?.goals?.weeklyMinutes) || 150,
    coachAdjustsWeeklyGoals: Boolean(profile?.goals?.coachAdjustsWeeklyGoals),
  });

  // Whenever user changes target weight, auto-update the calorie field
  const handleTargetWeightChange = (val: string) => {
    const parsed = val === '' ? null : parseFloat(val);
    const newProtocol = deriveProtocol(currentWeight, parsed);
    const newCalories = tdee ? calcProtocolCalories(tdee, newProtocol) : goalsForm.dailyCalories;
    setGoalsForm(prev => ({ ...prev, weight: parsed, dailyCalories: newCalories }));
  };

  const handleUpdateGoals = async () => {
    if (!profile) return;
    setSaving(true);
    setSaveError('');
    try {
      const newProtocol = deriveProtocol(currentWeight, goalsForm.weight);
      await updateProfile({
        goals: {
          ...profile.goals,
          weight: goalsForm.weight ?? undefined,
          type: newProtocol,
          dailyCalories: goalsForm.dailyCalories,
          dailySteps: Math.max(1000, Math.round(goalsForm.dailySteps)),
          dailyWaterMl: Math.max(500, Math.round(goalsForm.dailyWaterMl)),
          weeklySessions: Math.max(0, Math.round(goalsForm.weeklySessions)),
          weeklyMinutes: Math.max(0, Math.round(goalsForm.weeklyMinutes)),
          coachAdjustsWeeklyGoals: goalsForm.coachAdjustsWeeklyGoals,
        },
      });
      setZieleOffen(false);
    } catch (error) {
      console.error(error);
      setSaveError(formatUserError(error, t, 'profile.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (pwdNew.length < 8) {
      setPwdMsg(t('auth.passwordTooWeak'));
      return;
    }
    setPwdBusy(true);
    setPwdMsg('');
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: pwdCurrent, newPassword: pwdNew }),
      });
      setPwdCurrent('');
      setPwdNew('');
      setPwdMsg(t('profile.changePassword.ok'));
    } catch (err: unknown) {
      setPwdMsg(formatUserError(err, t, 'profile.saveError'));
    } finally {
      setPwdBusy(false);
    }
  };

  const handleAddWeight = async () => {
    if (!profile || !newWeight) return;
    setSaving(true);
    try {
      const newWeightVal = parseFloat(newWeight);
      const entry = { date: format(new Date(), 'yyyy-MM-dd'), value: newWeightVal };
      const currentHistory = profile.weightHistory ?? profile.measurements?.weightHistory ?? [];

      // Recalculate calories with new weight
      const m = profile.measurements;
      let newCalories = profile.goals?.dailyCalories;
      if (m?.height && m?.age) {
        const newTDEE = calcTDEE(newWeightVal, m.height, m.age, m.gender || 'male', m.activityLevel || 'moderate');
        const protocol = deriveProtocol(newWeightVal, targetWeight);
        newCalories = calcProtocolCalories(newTDEE, protocol);
      }

      await updateProfile({
        measurements: { ...(profile.measurements || {}), weight: newWeightVal },
        weightHistory: [...currentHistory, entry],
        goals: {
          ...profile.goals,
          type: deriveProtocol(newWeightVal, targetWeight),
          dailyCalories: newCalories,
        },
      } as any);
      setIsAddingWeight(false);
      setNewWeight('');
    } catch (error) {
      console.error(error);
      setSaveError(formatUserError(error, t, 'profile.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const onPhotoChange = (e: any) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const base64 = ev.target?.result as string;
        try {
          await updateProfile({ photoURL: base64 });
        } catch (error) {
          console.error(error);
          setSaveError(formatUserError(error, t, 'profile.saveError'));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleLogout = () => logout();

  /*
   * Ziele-Formular oeffnen/schliessen: dieselben Werte wie bisher, nur an einer
   * Stelle — der Knopf steht im Abschnittskopf und im Leerzustand.
   */
  const zieleBearbeiten = () => {
    setGoalsForm({
      weight: profile?.goals?.weight ?? null,
      dailyCalories: profile?.goals?.dailyCalories || (tdee ?? 2400),
      dailySteps: profile?.goals?.dailySteps ?? 10000,
      dailyWaterMl: profile?.goals?.dailyWaterMl ?? 2500,
      weeklySessions: Number(profile?.goals?.weeklySessions) || 3,
      weeklyMinutes: Number(profile?.goals?.weeklyMinutes) || 150,
      coachAdjustsWeeklyGoals: Boolean(profile?.goals?.coachAdjustsWeeklyGoals),
    });
    setSaveError('');
    setZieleOffen(true);
  };

  /*
   * Das Sheet hängt an `onClose` in einem Effekt, der beim Neu-Rendern erneut
   * Fokus setzt. Deshalb stabile Rueckrufe — sonst springt der Cursor beim
   * Tippen in das erste Feld zurueck.
   */
  const schliesseGewichtSheet = useCallback(() => setIsAddingWeight(false), []);
  const schliesseZieleSheet = useCallback(() => setZieleOffen(false), []);
  const deleteBusyRef = useRef(false);
  useEffect(() => {
    deleteBusyRef.current = deleteBusy;
  }, [deleteBusy]);
  const schliesseLoeschSheet = useCallback(() => {
    if (!deleteBusyRef.current) setDeleteAccountOpen(false);
  }, []);

  // ── Zustaende: laedt / leer / Fehler ───────────────────────────────────────

  if (!profile) {
    if (profilLaedt) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: 16,
              padding: '8px 2px 0',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Skelett hoehe={11} breite={92} />
              <Skelett hoehe={30} breite={150} />
              <Skelett hoehe={12} breite={210} />
            </div>
            <Skelett hoehe={52} breite={52} radius={999} />
          </div>
          <div className="p-raster lg:grid-cols-2">
            <Skelett hoehe={280} radius={18} />
            <Skelett hoehe={280} radius={18} />
            <Skelett hoehe={200} radius={18} />
            <Skelett hoehe={200} radius={18} />
          </div>
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Seitenkopf titel="Profil" hinweis="Konto, Ziele, Gesundheit und Darstellung." />
        <Karte>
          <Leer
            symbol={<User size={20} />}
            titel="Profil nicht geladen"
            text="Die Profildaten kamen nicht an. Prüf die Verbindung und versuch es noch einmal — gespeicherte Einstellungen bleiben erhalten."
            aktion={
              <Knopf variante="rand" onClick={() => void profilNeuLaden()}>
                Erneut versuchen
              </Knopf>
            }
          />
        </Karte>
      </div>
    );
  }

  const protocol = derivedProtocol;
  const anzeigeName =
    profile.displayName ||
    [profile.firstName, profile.lastName].filter(Boolean).join(' ') ||
    t('profile.elite');
  const initialen =
    `${(profile.firstName ?? '').charAt(0)}${(profile.lastName ?? '').charAt(0)}`.toUpperCase() ||
    anzeigeName.charAt(0).toUpperCase();
  const kcalAnzeige =
    profile.goals?.dailyCalories != null
      ? Number(profile.goals.dailyCalories).toLocaleString('de-DE')
      : '—';
  const pwdOk = pwdMsg === t('profile.changePassword.ok');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0, maxWidth: 880 }}>
      <Seitenkopf
        augenbraue="Konto & Einstellungen"
        titel="Profil"
        hinweis={`${anzeigeName} · ${t(`profile.protocol.${protocol}`)}`}
        aktion={
          <label
            title="Profilbild ändern"
            style={{
              position: 'relative',
              display: 'inline-grid',
              placeItems: 'center',
              width: 52,
              height: 52,
              flexShrink: 0,
              overflow: 'hidden',
              borderRadius: 'var(--radius-pill)',
              background: 'var(--surface-2)',
              border: '1px solid var(--kante-stark)',
              color: 'var(--muted)',
              fontSize: 15,
              fontWeight: 700,
              letterSpacing: '0.01em',
              cursor: 'pointer',
            }}
          >
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : initialen ? (
              <span aria-hidden>{initialen}</span>
            ) : (
              <User size={22} aria-hidden />
            )}
            <input
              type="file"
              accept="image/*"
              onChange={onPhotoChange}
              aria-label="Profilbild ändern"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
            />
          </label>
        }
      />

      {/* Sprungmarken — die Seite ist lang, der Weg zu einem Bereich kurz. */}
      <div
        role="navigation"
        aria-label="Bereiche im Profil"
        style={{
          display: 'flex',
          gap: 8,
          overflowX: 'auto',
          paddingBottom: 2,
          scrollbarWidth: 'none',
        }}
      >
        {SPRUNGZIELE.map(ziel => (
          <Pille
            key={ziel.id}
            onClick={() => {
              document.getElementById(ziel.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          >
            {ziel.label}
          </Pille>
        ))}
      </div>

      {/* ── Überblick ─────────────────────────────────────────────────────── */}
      <Karte variante="gross">
        <KartenTitel neben={anzeigeName}>{t('profile.tab.goals')}</KartenTitel>
        <div className="p-raster p-raster--3" style={{ marginTop: 10 }}>
          <Kennzahl
            label={t('profile.dailyCaloricLoad')}
            wert={kcalAnzeige}
            einheit="kcal"
            fuss={<span style={{ color: PROTOCOL_TON[protocol], fontWeight: 600 }}>{t(`profile.protocol.${protocol}`)}</span>}
          />
          <Kennzahl
            label={t('profile.missionObjective')}
            wert={profile.goals?.weight ?? '—'}
            einheit={profile.goals?.weight ? 'kg' : undefined}
            fuss={`${profile.measurements?.weight ?? '—'} kg ${t('profile.biologicalMass').toLowerCase()}`}
          />
          <Kennzahl
            label="Woche"
            wert={`${Number(profile.goals?.weeklySessions) || 3}`}
            einheit="/ Woche"
            fuss={`${Number(profile.goals?.weeklyMinutes) || 150} min geplant`}
          />
        </div>
      </Karte>

      {/* ── Konto ─────────────────────────────────────────────────────────── */}
      <section id="profil-konto" style={ABSCHNITT}>
        <Abschnitt
          titel={t('profile.account')}
          aktion={<Badge ton="akzent">{t(`profile.protocol.${protocol}`)}</Badge>}
        />
        <Karte>
          <div style={{ minWidth: 0 }}>
            <p
              style={{
                margin: 0,
                fontSize: 16,
                fontWeight: 620,
                letterSpacing: '-0.02em',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {anzeigeName}
            </p>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {profile.email}
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
            <div className="p-raster grid-cols-2">
              <Feld
                label={t('auth.firstName')}
                autoComplete="given-name"
                value={nameFirst}
                onChange={e => setNameFirst(e.target.value)}
              />
              <Feld
                label={t('auth.lastName')}
                autoComplete="family-name"
                value={nameLast}
                onChange={e => setNameLast(e.target.value)}
              />
            </div>
            {nameError ? <FehlerZeile text={nameError} /> : null}
            <Knopf variante="rand" disabled={nameSaving} onClick={() => void handleSaveName()}>
              {nameSaving ? t('profile.updating') : t('profile.settings.nameSave')}
            </Knopf>
          </div>
        </Karte>

        <Karte>
          <Zeile
            icon={<KeyRound size={15} />}
            titel={t('profile.changePassword.title')}
            neben="E-Mail und Passwort der Anmeldung"
            wert={<ChevronRight size={16} aria-hidden />}
            onClick={() => {
              setPwdMsg('');
              setPasswortOffen(true);
            }}
          />
        </Karte>
      </section>

      {/* ── Ziele ─────────────────────────────────────────────────────────── */}
      <section id="profil-ziele" style={ABSCHNITT}>
        <Abschnitt
          titel={t('profile.tab.goals')}
          aktion={
            <Knopf variante="still" onClick={zieleBearbeiten}>
              {t('profile.adjust')}
            </Knopf>
          }
        />
        <Karte>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="p-raster p-raster--2">
              <Kennzahl label={t('profile.dailyCaloricLoad')} wert={kcalAnzeige} einheit="kcal" />
              <Kennzahl
                label={t('profile.missionObjective')}
                wert={profile.goals?.weight ?? '—'}
                einheit={profile.goals?.weight ? 'kg' : undefined}
                fuss={
                  <span style={{ color: PROTOCOL_TON[protocol], fontWeight: 600 }}>
                    {t(`profile.protocol.${protocol}`)}
                  </span>
                }
              />
            </div>

            <div>
              <Zeile titel={t('nav.quick.steps')} wert={`${(profile.goals?.dailySteps ?? 10000).toLocaleString('de-DE')}`} />
              <Zeile titel={t('profile.dailyWater')} wert={`${(profile.goals?.dailyWaterMl ?? 2500).toLocaleString('de-DE')} ml`} />
              <Zeile titel="Einheiten / Woche" wert={`${Number(profile.goals?.weeklySessions) || 3}`} />
              <Zeile titel="Minuten / Woche" wert={`${Number(profile.goals?.weeklyMinutes) || 150}`} />
            </div>

            <div style={{ paddingTop: 12, borderTop: '1px solid var(--line)' }}>
              <KartenTitel>Makros</KartenTitel>
              {profile.goals?.macros ? (
                <div className="p-raster p-raster--3" style={{ marginTop: 10 }}>
                  <Kennzahl label={t('nut.label.protein')} wert={profile.goals.macros.protein} einheit="g" />
                  <Kennzahl label={t('nut.label.carbs')} wert={profile.goals.macros.carbs} einheit="g" />
                  <Kennzahl label={t('nut.label.fat')} wert={profile.goals.macros.fat} einheit="g" />
                </div>
              ) : (
                <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
                  Noch keine Makros hinterlegt — sie entstehen, sobald das Ziel steht.
                </p>
              )}
            </div>

            {Boolean(profile.goals?.coachAdjustsWeeklyGoals) ? (
              <Badge ton="akzent">Coach passt die Ziele an</Badge>
            ) : null}

            {!profile.goals?.weight && !profile.goals?.macros ? (
              <Leer
                symbol={<Target size={20} />}
                titel="Noch kein Ziel"
                text="Kalorien und Makros rechnet die App aus Zielgewicht und Aktivität. Trag ein Ziel ein — die Zahlen oben sind der Startwert."
                aktion={
                  <Knopf variante="rand" onClick={zieleBearbeiten}>
                    {t('profile.adjust')}
                  </Knopf>
                }
              />
            ) : null}

            {saveError ? <FehlerZeile text={saveError} /> : null}
          </div>
        </Karte>

        <FastingSettings />
      </section>

      {/* ── Körper ────────────────────────────────────────────────────────── */}
      <section id="profil-koerper" style={ABSCHNITT}>
        <Abschnitt titel={t('profile.tab.body')} />
        <Karte>
          <div className="p-raster p-raster--2">
            <Kennzahl
              label={t('profile.biologicalMass')}
              wert={profile.measurements?.weight ?? '—'}
              einheit="kg"
              fuss={
                weightTrendVsLastLog === 'up' ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--success)' }}>
                    <ArrowUpRight size={13} aria-hidden />
                    <span>{t('profile.weightTrendUp')}</span>
                  </span>
                ) : weightTrendVsLastLog === 'down' ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--danger)' }}>
                    <ArrowDownRight size={13} aria-hidden />
                    <span>{t('profile.weightTrendDown')}</span>
                  </span>
                ) : null
              }
            />
            <Kennzahl label={t('profile.cmHeight')} wert={profile.measurements?.height ?? '—'} einheit="cm" />
          </div>
          <Knopf variante="rand" weit style={{ marginTop: 14 }} onClick={() => setIsAddingWeight(true)}>
            {t('profile.updateWeight.open')}
          </Knopf>
        </Karte>

        <Karte>
          <KartenTitel>{t('profile.checkin')}</KartenTitel>
          <p style={{ margin: '6px 0 10px', fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
            Foto, Gewicht und Maße in einem Eintrag — der Verlauf zeigt, was sich verändert hat.
          </p>
          <Knopf variante="rand" weit onClick={() => setShowCheckIn(true)}>
            <Plus size={16} /> {t('profile.checkin')}
          </Knopf>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            {([
              ['transformation', t('profile.transformation')],
              ['posts', t('profile.myPosts')],
              ['liked', t('profile.liked')],
            ] as const).map(([id, label]) => (
              <Pille
                key={id}
                aktiv={archive === id}
                style={{ minHeight: 44 }}
                onClick={() => (archive === id ? setArchive(null) : void openArchive(id))}
              >
                {label}
              </Pille>
            ))}
          </div>
        </Karte>
      </section>

      {/* ── Geräte ────────────────────────────────────────────────────────── */}
      <section id="profil-geraete" style={ABSCHNITT}>
        <Abschnitt titel="Geräte & Verbindungen" aktion={<Plug size={15} style={{ color: 'var(--muted)' }} aria-hidden />} />
        <SyncKarte />
        <GarminLogin />
        <MealplannerConnect />
        <Karte>
          <Zeile
            zu="/health"
            icon={<Activity size={15} />}
            titel="Health-Daten ansehen"
            neben="Schlaf, Bewegung, Form"
            wert={<ArrowUpRight size={15} aria-hidden />}
          />
        </Karte>
      </section>

      {/* ── App ───────────────────────────────────────────────────────────── */}
      <section id="profil-app" style={ABSCHNITT}>
        <Abschnitt titel="App" aktion={<Palette size={15} style={{ color: 'var(--muted)' }} aria-hidden />} />
        <UpdateKarte />
        <Karte>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Palette size={16} style={{ color: 'var(--accent)' }} aria-hidden />
            <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620 }}>Erscheinungsbild</p>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
            Hell ist der Start. Dunkel gilt sofort und wird im Profil gespeichert.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <Pille
              aktiv={profile.themePreference !== 'dark'}
              style={{ minHeight: 44, padding: '0 16px', fontSize: 13.5 }}
              onClick={() => void setThemeMode('light')}
            >
              <Sun size={15} aria-hidden /> {t('profile.theme.light')}
            </Pille>
            <Pille
              aktiv={profile.themePreference === 'dark'}
              style={{ minHeight: 44, padding: '0 16px', fontSize: 13.5 }}
              onClick={() => void setThemeMode('dark')}
            >
              <Moon size={15} aria-hidden /> {t('profile.theme.dark')}
            </Pille>
          </div>

          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Languages size={16} style={{ color: 'var(--accent)' }} aria-hidden />
              <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620 }}>Sprache</p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {([
                ['de', 'Deutsch'],
                ['en', 'English'],
              ] as const).map(([id, label]) => (
                <Pille
                  key={id}
                  aktiv={locale === id}
                  style={{ minHeight: 44, padding: '0 16px', fontSize: 13.5 }}
                  onClick={() => void setLocale(id)}
                >
                  {label}
                </Pille>
              ))}
            </div>
          </div>
        </Karte>

        <Karte>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={16} style={{ color: 'var(--accent)' }} aria-hidden />
            <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620 }}>Benachrichtigungen</p>
          </div>
          <p style={{ margin: '6px 0 12px', fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
            Nachrichten aufs Handy, auch wenn die App geschlossen ist — und drei Widgets für den
            Startbildschirm.
          </p>
          <PushKarte beschreibung="Nachrichten aufs Handy, auch wenn die App geschlossen ist." />
          <div style={{ marginTop: 10 }}>
            <WidgetKarte />
          </div>
        </Karte>
      </section>

      {/* ── Daten ─────────────────────────────────────────────────────────── */}
      <section id="profil-daten" style={ABSCHNITT}>
        <Abschnitt titel="Daten & Berichte" aktion={<Database size={15} style={{ color: 'var(--muted)' }} aria-hidden />} />
        <Karte>
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
            {t('profile.export.sub')}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
            <Knopf
              variante="rand"
              weit
              onClick={() => downloadJsonExport(buildExportBundle(profile, workouts, nutritionEntries))}
            >
              <Download size={16} aria-hidden /> {t('profile.export.json')}
            </Knopf>
            <Knopf
              variante="rand"
              weit
              onClick={() => downloadCsvExport(buildExportBundle(profile, workouts, nutritionEntries))}
            >
              <Download size={16} aria-hidden /> {t('profile.export.csv')}
            </Knopf>
          </div>
          <p
            style={{
              margin: '12px 0 0',
              fontSize: 11,
              fontWeight: 650,
              letterSpacing: '.06em',
              textTransform: 'uppercase',
              color: 'var(--muted)',
            }}
          >
            {t('profile.privacy.exportHint')}
          </p>
          <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
            {t('profile.privacy.body')}
          </p>
        </Karte>

        <Karte>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={16} style={{ color: 'var(--accent)' }} aria-hidden />
            <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620 }}>{t('profile.reportTitle')}</p>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
            {t('profile.reportHint')}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
            <div>
              <label className="p-feld-label" htmlFor="profil-bericht-zeitraum">
                {t('profile.reportRange')}
              </label>
              <select
                id="profil-bericht-zeitraum"
                className="p-feld"
                value={reportRange}
                onChange={e => setReportRange(e.target.value as ReportRangeKey)}
              >
                {allowedReportRangeKeys(profile.accountCreatedAt).map(k => (
                  <option key={k} value={k}>
                    {k === '7d'
                      ? t('profile.report.7d')
                      : k === '28d'
                        ? t('profile.report.28d')
                        : k === '3m'
                          ? t('profile.report.3m')
                          : k === '6m'
                            ? t('profile.report.6m')
                            : k === '12m'
                              ? t('profile.report.12m')
                              : t('profile.report.custom')}
                  </option>
                ))}
              </select>
            </div>
            <Feld
              label={t('profile.reportCustomDate')}
              id="profil-bericht-stichtag"
              type="date"
              value={reportCustomDate}
              onChange={e => setReportCustomDate(e.target.value)}
            />
            <Knopf
              variante="rand"
              weit
              onClick={() => {
                setReportError('');
                const ok = generatePeriodFitnessReport({
                  profile,
                  workouts,
                  nutrition: nutritionEntries,
                  rangeKey: reportRange,
                  customDate: reportRange === 'custom' ? reportCustomDate : null,
                });
                if (!ok) setReportError(t('profile.report.popupBlocked'));
              }}
            >
              {t('profile.reportGenerate')}
            </Knopf>
            {reportError ? <FehlerZeile text={reportError} /> : null}
          </div>
        </Karte>
        <div id="profile-weekly-reports">
          <ReportHistoryView />
        </div>
      </section>

      {/* ── Gefahrenzone ──────────────────────────────────────────────────── */}
      <section id="profil-gefahrenzone" style={ABSCHNITT}>
        <Abschnitt titel="Gefahrenzone" />
        <Karte>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Knopf variante="rand" onClick={handleLogout}>
              <LogOut size={16} aria-hidden /> {t('profile.logout')}
            </Knopf>
            <Knopf
              variante="tinte"
              onClick={() => {
                setDeleteError(null);
                setDeletePassword('');
                setDeleteAccountStep('confirm');
                setDeleteAccountOpen(true);
              }}
            >
              <Trash2 size={16} aria-hidden /> {t('profile.deleteAccount')}
            </Knopf>
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
            Löschen entfernt Konto, Trainings- und Ernährungsdaten endgültig. Vorher fragen wir nach
            deinem Passwort.
          </p>
        </Karte>
      </section>

      {/* ── Ziele bearbeiten ─────────────────────────────────────────────── */}
      <Sheet offen={zieleOffen} onClose={schliesseZieleSheet} titel={t('profile.tab.goals')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <Feld
              label={t('profile.targetWeightLabel')}
              type="number"
              step="0.5"
              inputMode="decimal"
              value={goalsForm.weight ?? ''}
              onChange={e => handleTargetWeightChange(e.target.value)}
              placeholder={t('profile.targetWeightPlaceholder')}
            />
            {goalsForm.weight !== null ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <Pille
                  aria-label={t('profile.removeTargetTitle')}
                  style={{ minHeight: 44 }}
                  onClick={() => handleTargetWeightChange('')}
                >
                  <X size={13} /> {t('profile.removeTargetTitle')}
                </Pille>
                {currentWeight ? (
                  <Badge ton="akzent">
                    {t(`profile.protocol.${deriveProtocol(currentWeight, goalsForm.weight)}`)}
                  </Badge>
                ) : null}
              </div>
            ) : null}
          </div>

          <div>
            <Feld
              label={`${t('profile.dailyKcal')}${tdee ? ` ${t('profile.dailyKcalTdee', { tdee })}` : ''}`}
              type="number"
              inputMode="numeric"
              value={goalsForm.dailyCalories}
              onChange={e => setGoalsForm({ ...goalsForm, dailyCalories: parseInt(e.target.value) })}
            />
            {tdee ? (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {(['lose', 'maintain', 'gain'] as const).map(p => (
                  <Pille
                    key={p}
                    aktiv={goalsForm.dailyCalories === calcProtocolCalories(tdee, p)}
                    style={{ minHeight: 44 }}
                    onClick={() => setGoalsForm({ ...goalsForm, dailyCalories: calcProtocolCalories(tdee, p) })}
                  >
                    {p === 'lose'
                      ? t('profile.macroLose', { kcal: calcProtocolCalories(tdee, 'lose') })
                      : p === 'maintain'
                        ? t('profile.macroKeep', { kcal: tdee })
                        : t('profile.macroGain', { kcal: calcProtocolCalories(tdee, 'gain') })}
                  </Pille>
                ))}
              </div>
            ) : null}
          </div>

          <div className="p-raster grid-cols-2">
            <Feld
              label={t('profile.dailySteps')}
              type="number"
              min={1000}
              step={500}
              inputMode="numeric"
              value={goalsForm.dailySteps}
              onChange={e => setGoalsForm({ ...goalsForm, dailySteps: parseInt(e.target.value, 10) || 10000 })}
            />
            <Feld
              label={t('profile.dailyWater')}
              type="number"
              min={500}
              step={250}
              inputMode="numeric"
              value={goalsForm.dailyWaterMl}
              onChange={e => setGoalsForm({ ...goalsForm, dailyWaterMl: parseInt(e.target.value, 10) || 2500 })}
            />
          </div>

          <div style={{ paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <KartenTitel>Woche · persönliche Ziele</KartenTitel>
            <div className="p-raster grid-cols-2" style={{ marginTop: 10 }}>
              <Feld
                label="Einheiten"
                type="number"
                min={0}
                max={21}
                inputMode="numeric"
                value={goalsForm.weeklySessions}
                onChange={e => setGoalsForm({ ...goalsForm, weeklySessions: parseInt(e.target.value, 10) || 0 })}
              />
              <Feld
                label="Minuten"
                type="number"
                min={0}
                step={15}
                inputMode="numeric"
                value={goalsForm.weeklyMinutes}
                onChange={e => setGoalsForm({ ...goalsForm, weeklyMinutes: parseInt(e.target.value, 10) || 0 })}
              />
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
              Gilt für jede Woche, egal ob ein Plan aktiv ist. Die Trainingsseite misst dagegen.
            </p>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                marginTop: 12,
                padding: '12px 14px',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius)',
                background: 'var(--surface-2)',
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ margin: 0, fontSize: 13.5, fontWeight: 620 }}>Coach passt die Ziele an</p>
                <p style={{ margin: '3px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--muted)' }}>
                  Wöchentlich neu bewertet: mehr, wenn du zuverlässig dranbleibst; weniger, wenn
                  Erholung oder Zeit knapp sind. Die Zahlen oben sind dann der Startwert.
                </p>
              </div>
              <Schalter
                an={goalsForm.coachAdjustsWeeklyGoals}
                onChange={v => setGoalsForm({ ...goalsForm, coachAdjustsWeeklyGoals: v })}
                label="Coach passt die Ziele an"
              />
            </div>
          </div>

          {saveError ? <FehlerZeile text={saveError} /> : null}
          <Knopf variante="voll" gross weit disabled={saving} onClick={() => void handleUpdateGoals()}>
            {saving ? t('profile.updating') : t('profile.saveGoals')}
          </Knopf>
        </div>
      </Sheet>

      {/* ── Passwort ändern ──────────────────────────────────────────────── */}
      <Sheet offen={passwortOffen} onClose={() => setPasswortOffen(false)} titel={t('profile.changePassword.title')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Feld
            label={t('profile.changePassword.current')}
            type="password"
            autoComplete="current-password"
            value={pwdCurrent}
            onChange={e => setPwdCurrent(e.target.value)}
          />
          <Feld
            label={t('profile.changePassword.new')}
            type="password"
            autoComplete="new-password"
            value={pwdNew}
            onChange={e => setPwdNew(e.target.value)}
          />
          {pwdMsg ? (
            <p
              role="status"
              style={{
                margin: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                lineHeight: 1.5,
                color: pwdOk ? 'var(--success)' : 'var(--danger)',
              }}
            >
              <Badge ton={pwdOk ? 'gut' : 'schlecht'}>{pwdOk ? '✓' : '!'}</Badge>
              <span style={{ minWidth: 0 }}>{pwdMsg}</span>
            </p>
          ) : null}
          <Knopf
            variante="voll"
            gross
            weit
            disabled={pwdBusy || !pwdCurrent || !pwdNew}
            onClick={() => void handleChangePassword()}
          >
            {pwdBusy ? t('profile.updating') : t('profile.changePassword.submit')}
          </Knopf>
        </div>
      </Sheet>

      {/* ── Gewicht eintragen ────────────────────────────────────────────── */}
      <Sheet
        offen={isAddingWeight}
        onClose={schliesseGewichtSheet}
        titel={t('profile.biometricScan')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {tdee ? (
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
              {t('profile.caloriesRecalc')}
            </p>
          ) : null}
          <Feld
            label={t('profile.newMassEntry')}
            type="number"
            step="0.1"
            inputMode="decimal"
            value={newWeight}
            onChange={e => setNewWeight(e.target.value)}
            placeholder="85.5"
          />
          {newWeight && tdee ? (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius)',
                border: '1px solid var(--line)',
                background: 'var(--surface-2)',
              }}
            >
              {(() => {
                const m = profile.measurements;
                if (!m?.height || !m?.age) return null;
                const newW = parseFloat(newWeight);
                const newTDEE = calcTDEE(newW, m.height, m.age, m.gender || 'male', m.activityLevel || 'moderate');
                const p = deriveProtocol(newW, targetWeight);
                const cal = calcProtocolCalories(newTDEE, p);
                return (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>
                      {t(`profile.protocol.${p}`)}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 650, color: PROTOCOL_TON[p] }}>
                      {t('profile.kcalPerDay', { n: cal })}
                    </span>
                  </div>
                );
              })()}
            </div>
          ) : null}
          <Knopf
            variante="voll"
            gross
            weit
            disabled={saving || !newWeight}
            onClick={() => void handleAddWeight()}
          >
            {saving ? t('profile.updatingScan') : t('profile.confirmEntry')}
          </Knopf>
        </div>
      </Sheet>

      {/* ── Konto loeschen (Bestaetigung wie bisher) ─────────────────────── */}
      <Sheet
        offen={deleteAccountOpen}
        onClose={schliesseLoeschSheet}
        titel={deleteAccountStep === 'confirm' ? t('profile.deleteAccount.title') : t('profile.deleteAccount.passwordTitle')}
      >
        {deleteAccountStep === 'confirm' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
              {t('profile.deleteAccount.warning')}
            </p>
            <Knopf
              variante="tinte"
              gross
              weit
              disabled={deleteBusy}
              onClick={() => {
                setDeleteError(null);
                setDeleteAccountStep('password');
              }}
            >
              {t('profile.deleteAccount.continue')}
            </Knopf>
            <Knopf variante="rand" weit disabled={deleteBusy} onClick={() => setDeleteAccountOpen(false)}>
              {t('profile.cancel')}
            </Knopf>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
              {t('profile.deleteAccount.passwordHint')}
            </p>
            <Feld
              label={t('profile.deleteAccount.passwordPh')}
              type="password"
              autoComplete="current-password"
              value={deletePassword}
              onChange={e => {
                setDeletePassword(e.target.value);
                setDeleteError(null);
              }}
            />
            {deleteError ? <FehlerZeile text={deleteError} /> : null}
            <Knopf
              variante="tinte"
              gross
              weit
              disabled={deleteBusy || !deletePassword.trim()}
              onClick={async () => {
                setDeleteBusy(true);
                setDeleteError(null);
                try {
                  await deleteAccount(deletePassword);
                  setDeleteAccountOpen(false);
                } catch (e) {
                  const msg = e instanceof Error ? e.message : '';
                  if (msg.includes('invalid-password')) {
                    setDeleteError(t('profile.deleteAccount.invalidPassword'));
                  } else if (msg.includes('oauth-account-no-password')) {
                    setDeleteError(t('profile.deleteAccount.oauth'));
                  } else {
                    setDeleteError(msg || '—');
                  }
                } finally {
                  setDeleteBusy(false);
                }
              }}
            >
              {deleteBusy ? t('profile.updating') : t('profile.deleteAccount.submit')}
            </Knopf>
            <Knopf
              variante="rand"
              weit
              disabled={deleteBusy}
              onClick={() => {
                setDeleteError(null);
                setDeletePassword('');
                setDeleteAccountStep('confirm');
              }}
            >
              {t('profile.deleteAccount.back')}
            </Knopf>
          </div>
        )}
      </Sheet>

      {/* ── Check-in ─────────────────────────────────────────────────────── */}
      <Sheet offen={showCheckIn} onClose={closeCheckIn} titel={t('profile.checkin')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <input
            ref={checkInGalleryRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            aria-hidden
            onChange={onCheckInImageSelected}
          />
          <input
            ref={checkInCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            aria-hidden
            onChange={onCheckInImageSelected}
          />
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted)' }}>
            {t('profile.checkIn.hint')}
          </p>

          <div>
            <KartenTitel>{t('profile.checkIn.photo')}</KartenTitel>
            <div className="p-raster grid-cols-2" style={{ marginTop: 8 }}>
              <Knopf variante="rand" onClick={() => checkInGalleryRef.current?.click()}>
                <Image size={16} aria-hidden /> {t('profile.checkIn.gallery')}
              </Knopf>
              <Knopf variante="rand" onClick={() => checkInCameraRef.current?.click()}>
                <Camera size={16} aria-hidden /> {t('profile.checkIn.camera')}
              </Knopf>
            </div>
            {checkInPhoto ? (
              <div
                style={{
                  position: 'relative',
                  marginTop: 10,
                  borderRadius: 'var(--radius)',
                  overflow: 'hidden',
                  border: '1px solid var(--line)',
                  background: 'var(--surface-2)',
                }}
              >
                <img
                  src={checkInPhoto.preview}
                  alt=""
                  style={{ display: 'block', width: '100%', maxHeight: 208, objectFit: 'cover' }}
                />
                <button
                  type="button"
                  onClick={clearCheckInPhoto}
                  aria-label={t('profile.checkIn.removePhoto')}
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    display: 'grid',
                    placeItems: 'center',
                    width: 44,
                    height: 44,
                    border: 0,
                    borderRadius: 'var(--radius-pill)',
                    background: 'var(--ink)',
                    color: 'var(--bg)',
                    cursor: 'pointer',
                  }}
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
            ) : null}
          </div>

          <Feld
            id="ci-weight"
            label={t('profile.checkIn.weightPh')}
            type="number"
            step="0.1"
            inputMode="decimal"
            placeholder={t('profile.checkIn.weightPh')}
          />

          <div>
            <label className="p-feld-label" htmlFor="ci-note">
              {t('profile.checkIn.notePh')}
            </label>
            <textarea
              id="ci-note"
              placeholder={t('profile.checkIn.notePh')}
              className="p-feld"
              style={{ minHeight: 88, resize: 'vertical', lineHeight: 1.5 }}
            />
          </div>

          <div className="p-raster grid-cols-2">
            {(['chest', 'waist', 'hips', 'arms', 'thighs'] as const).map(field => (
              <Feld
                key={field}
                id={`ci-${field}`}
                label={t('profile.body.cm', { part: t(`profile.body.${field}`) })}
                type="number"
                step="0.5"
                inputMode="decimal"
                defaultValue={profile?.bodyMeasurements?.[field] ?? ''}
              />
            ))}
          </div>

          <Knopf
            variante="voll"
            gross
            weit
            onClick={async () => {
              const read = (id: string) => {
                const el = document.getElementById(id) as HTMLInputElement | null;
                const v = el?.value;
                return v === '' || v === undefined ? undefined : parseFloat(v);
              };
              const file = checkInPhoto?.file;
              let photoURL: string | undefined;
              if (file) {
                photoURL = await new Promise<string>((res, rej) => {
                  const r = new FileReader();
                  r.onload = () => res(String(r.result));
                  r.onerror = rej;
                  r.readAsDataURL(file);
                });
              }
              const w = read('ci-weight');
              const note = (document.getElementById('ci-note') as HTMLInputElement)?.value || '';
              const bodySnapshot = {
                chest: read('ci-chest'),
                waist: read('ci-waist'),
                hips: read('ci-hips'),
                arms: read('ci-arms'),
                thighs: read('ci-thighs'),
              };
              const hasAny = Object.values(bodySnapshot).some(v => v != null);
              const id = globalThis.crypto?.randomUUID?.() ?? `ci-${Date.now()}`;
              const prev = profile?.checkIns || [];
              await updateProfile({
                checkIns: [...prev, { id, date: format(new Date(), 'yyyy-MM-dd'), weight: w, photoURL, note, bodySnapshot: hasAny ? bodySnapshot : undefined }],
                bodyMeasurements: hasAny
                  ? {
                      ...(profile.bodyMeasurements || {}),
                      ...Object.fromEntries(Object.entries(bodySnapshot).filter(([, v]) => v != null)),
                      updatedAt: new Date().toISOString(),
                    }
                  : profile.bodyMeasurements,
              });
              closeCheckIn();
            }}
          >
            {t('profile.checkIn.save')}
          </Knopf>
        </div>
      </Sheet>
    </div>
  );
}
