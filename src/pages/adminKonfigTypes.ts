/** adminKonfigTypes: aus AdminPage.tsx herausgetrennt (Phase 0). */

export type AiModelArea = 'coach_workout' | 'coach_nutrition' | 'meal' | 'meal_vision' | 'workout_template';

export type AnbieterId = 'ollama' | 'deepseek' | 'mistral' | 'gemini';

export type Bereich = 'nutzer' | 'ki' | 'coach' | 'system' | 'eingriffe';

export interface AiModelRecommendation {
  model: string;
  hint: string;
}

export interface AiModelOptionDto {
  id: string;
  label: string;
}

export interface AiAreaMeta {
  id: AiModelArea;
  label: string;
  recommended: {
    ollama: AiModelRecommendation;
    deepseek: AiModelRecommendation;
    mistral: AiModelRecommendation;
    gemini: AiModelRecommendation;
  };
  options?: {
    ollama: AiModelOptionDto[];
    deepseek: AiModelOptionDto[];
    mistral: AiModelOptionDto[];
    gemini: AiModelOptionDto[];
  };
}

export interface AiConfigState {
  active: 'ollama' | 'deepseek' | 'gemini' | 'mistral' | 'none';
  ollamaConfigured: boolean;
  deepseekConfigured: boolean;
  geminiConfigured: boolean;
  mistralConfigured: boolean;
  ollama?: {
    baseUrl: string;
    model: string;
    configured: boolean;
  };
  keys: {
    deepseek: { configured: boolean; masked?: string | null };
    mistral: { configured: boolean; masked?: string | null };
    gemini: { configured: boolean; masked?: string | null };
  };
  models: {
    ollama: Record<AiModelArea, string>;
    deepseek: Record<AiModelArea, string>;
    mistral: Record<AiModelArea, string>;
    gemini: Record<AiModelArea, string>;
  };
  areas: AiAreaMeta[];
}

export const DEFAULT_AI_MODELS: AiConfigState['models'] = {
  deepseek: {
    coach_workout: 'deepseek-chat',
    coach_nutrition: 'deepseek-chat',
    meal: 'deepseek-chat',
    meal_vision: 'deepseek-chat',
    workout_template: 'deepseek-chat',
  },
  ollama: {
    coach_workout: 'gemma4:e2b',
    coach_nutrition: 'gemma4:e2b',
    meal: 'gemma4:e2b',
    meal_vision: 'gemma4:e2b',
    workout_template: 'gemma4:e2b',
  },
  mistral: {
    coach_workout: 'mistral-large-latest',
    coach_nutrition: 'mistral-large-latest',
    meal: 'mistral-small-latest',
    meal_vision: 'pixtral-large-latest',
    workout_template: 'mistral-large-latest',
  },
  gemini: {
    coach_workout: 'gemini-2.5-flash',
    coach_nutrition: 'gemini-2.5-flash',
    meal: 'gemini-2.5-flash',
    meal_vision: 'gemini-2.5-flash',
    workout_template: 'gemini-2.5-flash',
  },
};

export const ANBIETER: Array<{ id: AnbieterId; label: string }> = [
  { id: 'ollama', label: 'Ollama (lokal)' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'mistral', label: 'Mistral' },
  { id: 'gemini', label: 'Gemini' },
];

export const BEREICHE: Array<{ id: Bereich; label: string }> = [
  { id: 'nutzer', label: 'Nutzer' },
  { id: 'ki', label: 'KI-Modelle' },
  { id: 'coach', label: 'Coach-Kennzahlen' },
  { id: 'system', label: 'Systemwerte' },
  { id: 'eingriffe', label: 'Eingriffe' },
];

export interface AdminUser {
  id: number;
  name: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  has_password: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type MigrationStatusDto = {
  targetVersion: number;
  pendingUsers: number;
  upToDateUsers: number;
  totalActiveUsers: number;
  exerciseDbConfigured: boolean;
  exerciseDbSource?: string | null;
  exerciseDbHost?: string;
  exerciseDbEnvHints?: string[];
  envFilePath?: string;
  envFileProblem?: string | null;
  keyLength?: number | null;
};

export type BatchMigrationDto = {
  ok: boolean;
  targetVersion: number;
  usersMigrated: number;
  usersSkipped: number;
  usersFailed: number;
  exercisesUpdated: number;
  nutritionUpdated: number;
  coachWeeksUpdated: number;
  errors: string[];
};

export type MigrationJobDto = {
  jobId: string;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'completed' | 'failed';
  totalUsers: number;
  processedUsers: number;
  force: boolean;
  logs: Array<{
    ts: string;
    userId: number;
    status: 'started' | 'skipped' | 'success' | 'failed';
    message: string;
  }>;
  result: BatchMigrationDto | null;
};
