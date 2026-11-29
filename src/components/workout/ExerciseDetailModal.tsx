/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Play, Loader2 } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import type { LibraryExercise } from '@/src/lib/exerciseLibrary';
import ExerciseMediaView from '@/src/components/workout/ExerciseMediaView';
import { ExerciseResolveError, resolveExerciseForDetail } from '@/src/services/exerciseDbService';
import { findeLokaleUebung, findeLokaleUebungDeutsch } from '@/src/lib/exerciseCatalogLocal';
import { useAuth } from '@/src/lib/AuthContext';
import { api } from '@/src/lib/api';
import { useI18n } from '@/src/lib/i18n';
import { formatMuscleSummary, labelBodyPart, labelTargetMuscle } from '@/src/lib/exerciseMuscleLabels';
import {
  mobileSheetOverlayClass,
  overlayPortal,
  useMobileOverlaySheet,
} from '@/src/lib/mobileViewport';

export default function ExerciseDetailModal({
  open,
  exercise,
  onClose,
  onPick,
}: {
  open: boolean;
  exercise: LibraryExercise | null;
  onClose: () => void;
  onPick?: (ex: LibraryExercise) => void;
}) {
  const { t } = useI18n();
  useMobileOverlaySheet(open);
  const { profile } = useAuth();
  const gender =
    profile?.measurements?.gender === 'female'
      ? 'female'
      : profile?.measurements?.gender === 'male'
        ? 'male'
        : undefined;
  const [detail, setDetail] = useState<LibraryExercise | null>(exercise);
  const [loading, setLoading] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  /**
   * Frühere Sätze zu dieser Übung — „mit wie viel Gewicht habe ich das letzte Mal
   * gedrückt?". Kommt aus den gespeicherten Workouts, nicht aus Garmin.
   */
  const [historie, setHistorie] = useState<{
    anzahl: number;
    verlauf: Array<{
      date: string;
      workout: string;
      saetze: Array<{ reps: number | null; weight: number | null }>;
      bestesGewicht: number | null;
      volumen: number;
      estimiertesMax: number | null;
    }>;
    rekord: number | null;
    rekordMax: number | null;
  } | null>(null);
  const [historieLaedt, setHistorieLaedt] = useState(false);
  useEffect(() => {
    setDetail(exercise);
    setResolveError(null);
  }, [exercise]);

  useEffect(() => {
    if (open) return;
    setDetail(null);
    setResolveError(null);
    setLoading(false);
  }, [open]);

  // Verlauf laden, sobald der Dialog mit einer Übung offen ist.
  useEffect(() => {
    if (!open || !exercise?.key) {
      setHistorie(null);
      return;
    }
    let abgebrochen = false;
    setHistorieLaedt(true);
    api<typeof historie>(`/api/exercises/history?key=${encodeURIComponent(exercise.key)}&limit=10`)
      .then((r) => {
        if (!abgebrochen) setHistorie(r);
      })
      .catch(() => {
        if (!abgebrochen) setHistorie(null);
      })
      .finally(() => {
        if (!abgebrochen) setHistorieLaedt(false);
      });
    return () => {
      abgebrochen = true;
    };
  }, [open, exercise?.key]);

  useEffect(() => {
    if (!open || !exercise) return;
    let cancelled = false;
    setLoading(true);
    setResolveError(null);
    resolveExerciseForDetail({
      exercise,
      exerciseKey: exercise.key,
      name: exercise.name,
    })
      .then(full => {
        if (!cancelled) {
          setDetail(full);
          setResolveError(null);
        }
      })
      .catch(err => {
        if (cancelled) return;
        /*
         * ExerciseDB ist nicht konfiguriert (kein RapidAPI-Key). Statt „Details
         * nicht verfügbar" greift der lokale Katalog mit 317 Übungen — inklusive
         * Videos, Schrittfolge, Formhinweisen und typischen Fehlern.
         */
        const lokal =
          findeLokaleUebungDeutsch(exercise.name) ??
          findeLokaleUebungDeutsch(exercise.key) ??
          findeLokaleUebung(exercise.name);
        if (lokal) {
          setDetail({
            key: exercise.key,
            exerciseId: lokal.id,
            name: lokal.name,
            category: 'strength',
            source: 'local',
            bodyPart: lokal.bodyPart,
            targetMuscle: lokal.target,
            secondaryMuscles: lokal.secondaryMuscles,
            equipment: lokal.equipment,
            difficulty: lokal.difficulty,
            overview: lokal.shortDescription,
            instructions: lokal.steps?.length ? lokal.steps : [lokal.instructions].filter(Boolean),
            exerciseTips: lokal.formCues,
            variations: [],
            // Medien muessen als videoUrl/imageUrl stehen — so liest sie ExerciseMediaView.
            videoUrl: lokal.videos?.male || lokal.videos?.female || undefined,
            imageUrl: lokal.thumbnails?.male || lokal.thumbnails?.female || undefined,
            commonMistakes: lokal.commonMistakes,
            breathing: lokal.breathing,
          } as unknown as LibraryExercise);
          setResolveError(null);
        } else {
          const msg =
            err instanceof ExerciseResolveError
              ? err.message
              : err instanceof Error
                ? err.message
                : String(err);
          setResolveError(msg);
          setDetail(exercise);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, exercise?.key, exercise?.name, exercise?.exerciseId]);

  const ex = detail;
  const muscleLine = ex ? formatMuscleSummary(ex) : '';

  if (!open || !ex) return null;

  return overlayPortal(
        <motion.div
          key={ex.key}
          className={mobileSheetOverlayClass()}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button type="button" className="absolute inset-0 bg-black/70 backdrop-blur-sm" aria-label="Schließen" onClick={onClose} />
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            className="relative z-10 flex max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--border-muted)] bg-[var(--card-bg)] shadow-2xl lg:max-h-[88dvh] lg:rounded-3xl"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-muted)] p-4 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-4">
              <h3 className="text-sm font-semibold  uppercase tracking-tight text-[var(--text-primary)] pr-2 line-clamp-2">
                {ex.name}
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="flex min-h-[44px] min-w-[44px] touch-manipulation items-center justify-center rounded-xl p-2 hover:bg-[var(--background)]"
                aria-label="Schließen"
              >
                <X size={20} />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4 space-y-4 [-webkit-overflow-scrolling:touch]">
              {loading && (
                <p className="text-center text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)] flex items-center justify-center gap-2">
                  <Loader2 size={14} className="animate-spin" />
                  {t('exercise.detail.loading')}
                </p>
              )}

              {resolveError && !loading && (
                <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-3 space-y-1">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-orange-600">
                    {t('exercise.detail.unavailable')}
                  </p>
                  <p className="text-xs text-[var(--text-primary)] leading-relaxed">{resolveError}</p>
                </div>
              )}

              {ex && <ExerciseMediaView exercise={ex} gender={gender} />}

              {muscleLine && (
                <div className="rounded-xl border border-brand/25 bg-brand/5 p-3">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-brand mb-1">
                    {t('exercise.detail.muscles')}
                  </p>
                  <p className="text-sm font-bold text-[var(--text-primary)]">{muscleLine}</p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {ex.bodyPart && (
                  <span className="rounded-lg bg-[var(--background)] px-2 py-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] border border-[var(--border-muted)]">
                    {labelBodyPart(ex.bodyPart)}
                  </span>
                )}
                {ex.targetMuscle && (
                  <span className="rounded-lg bg-brand/15 px-2 py-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-brand">
                    {labelTargetMuscle(ex.targetMuscle)}
                  </span>
                )}
                {ex.equipment && (
                  <span className="rounded-lg bg-[var(--background)] px-2 py-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] border border-[var(--border-muted)]">
                    {ex.equipment}
                  </span>
                )}
                {ex.difficulty && (
                  <span className="rounded-lg bg-orange-500/15 px-2 py-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-orange-600">
                    {ex.difficulty}
                  </span>
                )}
              </div>

              {ex.secondaryMuscles && ex.secondaryMuscles.length > 0 && (
                <p className="text-xs text-[var(--text-muted)]">
                  <span className="font-semibold uppercase tracking-[0.12em] text-[9px]">
                    {t('exercise.detail.secondary')}:{' '}
                  </span>
                  {ex.secondaryMuscles.map(m => labelTargetMuscle(m) || m).join(', ')}
                </p>
              )}

              {ex.overview && (
                <p className="text-sm text-[var(--text-primary)] leading-relaxed">{ex.overview}</p>
              )}

              {ex.instructions && ex.instructions.length > 0 && (
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] mb-2">
                    {t('exercise.detail.instructions')}
                  </p>
                  <ol className="list-decimal list-inside space-y-2 text-sm text-[var(--text-primary)]">
                    {ex.instructions.map((step, i) => (
                      <li key={i} className="leading-snug">
                        {step.replace(/^Step:\d+\s*/i, '')}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {ex.exerciseTips && ex.exerciseTips.length > 0 && (
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] mb-2">
                    {t('exercise.detail.tips')}
                  </p>
                  <ul className="space-y-1.5 text-sm text-[var(--text-primary)]">
                    {ex.exerciseTips.map((tip, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-brand shrink-0">•</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(ex as { commonMistakes?: string[] }).commonMistakes?.length ? (
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] mb-2">
                    Häufige Fehler
                  </p>
                  <ul className="space-y-1.5 text-sm text-[var(--text-primary)]">
                    {((ex as { commonMistakes?: string[] }).commonMistakes ?? []).map((fehler, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="shrink-0 text-orange-500">×</span>
                        <span>{fehler}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {(ex as { breathing?: string }).breathing ? (
                <div className="rounded-xl border border-[var(--border-muted)] bg-[var(--background)] p-3">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] mb-1">
                    Atmung
                  </p>
                  <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                    {(ex as { breathing?: string }).breathing}
                  </p>
                </div>
              ) : null}

              {/* Verlauf: mit wie viel Gewicht zuletzt trainiert wurde */}
              {historieLaedt && (
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-3 w-3 animate-spin" /> Verlauf wird geladen …
                </div>
              )}
              {!historieLaedt && historie && historie.anzahl > 0 && (
                <div>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      Dein Verlauf
                    </p>
                    {historie.rekord != null && (
                      <span className="text-[10px] font-semibold text-brand">
                        Rekord {historie.rekord} kg
                        {historie.rekordMax != null ? ` · max. ${historie.rekordMax} kg` : ''}
                      </span>
                    )}
                  </div>
                  <div className="overflow-hidden rounded-xl border border-[var(--border-muted)]">
                    <table className="w-full text-[11.5px]">
                      <thead>
                        <tr className="bg-[var(--background)] text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                          <th className="px-2 py-1.5 text-left font-semibold">Datum</th>
                          <th className="px-2 py-1.5 text-left font-semibold">Sätze</th>
                          <th className="px-2 py-1.5 text-right font-semibold">Bestes</th>
                          <th className="px-2 py-1.5 text-right font-semibold">Volumen</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historie.verlauf.map((e) => (
                          <tr key={`${e.date}-${e.workout}`} className="border-t border-[var(--border-muted)]">
                            <td className="px-2 py-1.5 tabular-nums text-[var(--text-muted)]">
                              {e.date.slice(8, 10)}.{e.date.slice(5, 7)}.
                            </td>
                            <td className="px-2 py-1.5 tabular-nums">
                              {e.saetze
                                .map((s) => `${s.weight ?? 0}×${s.reps ?? 0}`)
                                .join(' · ')}
                            </td>
                            <td className="px-2 py-1.5 text-right font-semibold tabular-nums">
                              {e.bestesGewicht != null ? `${e.bestesGewicht} kg` : '—'}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-[var(--text-muted)]">
                              {e.volumen > 0 ? `${e.volumen}` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                    Sätze als Gewicht × Wiederholungen. Volumen = Gewicht × Wiederholungen gesamt.
                  </p>
                </div>
              )}
              {!historieLaedt && historie && historie.anzahl === 0 && (
                <p className="rounded-xl border border-[var(--border-muted)] bg-[var(--background)] px-3 py-2 text-[11.5px] text-[var(--text-muted)]">
                  Noch kein Verlauf — sobald du diese Übung einmal abgeschlossen hast, steht hier,
                  mit wie viel Gewicht du trainiert hast.
                </p>
              )}

              {ex.variations && ex.variations.length > 0 && (
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)] mb-2">
                    {t('exercise.detail.variations')}
                  </p>
                  <ul className="space-y-1 text-sm text-[var(--text-muted)]">
                    {ex.variations.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="shrink-0 border-t border-[var(--border-muted)] p-4 flex flex-col gap-2">
              {onPick && (
                <button
                  type="button"
                  onClick={() => {
                    onPick(ex);
                    onClose();
                  }}
                  className={cn(
                    'w-full min-h-[52px] rounded-2xl font-semibold uppercase tracking-[0.12em] text-[10px]',
                    'ui-btn-brand flex items-center justify-center gap-2 touch-manipulation active:opacity-90',
                  )}
                >
                  <Play size={16} />
                  {t('exercise.detail.pick')}
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>,
  );
}
