/** profileRechner: aus AdminPage.tsx herausgetrennt (Phase 0). */

export const ACTIVITY_MULTIPLIERS: Record<string, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export function calcTDEE(weight: number, height: number, age: number, gender: string, activity: string): number {
  const bmr =
    gender === 'female'
      ? 10 * weight + 6.25 * height - 5 * age - 161
      : 10 * weight + 6.25 * height - 5 * age + 5;
  return Math.round(bmr * (ACTIVITY_MULTIPLIERS[activity] ?? 1.55));
}

export function calcProtocolCalories(
  tdee: number,
  protocol: 'lose' | 'maintain' | 'gain'
): number {
  if (protocol === 'lose') return Math.max(1200, tdee - 500);
  if (protocol === 'gain') return tdee + 300;
  return tdee;
}

export function deriveProtocol(
  currentWeight: number | undefined,
  targetWeight: number | null | undefined
): 'lose' | 'maintain' | 'gain' {
  if (!targetWeight || !currentWeight) return 'maintain';
  if (targetWeight < currentWeight - 0.5) return 'lose';
  if (targetWeight > currentWeight + 0.5) return 'gain';
  return 'maintain';
}

export const PROTOCOL_TON: Record<'lose' | 'maintain' | 'gain', string> = {
  lose: 'var(--warn)',
  maintain: 'var(--accent)',
  gain: 'var(--success)',
};
