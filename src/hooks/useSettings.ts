import { create } from 'zustand';
import { db } from '@/database/db';
import type { Activity, Goal, RunGoal } from '@/features/profile/targets';
import type { TrainingAge } from '@/features/profile/forecast';
import type { WeightGoal } from '@/features/profile/weightGoal';
import type { AccentKey } from '@/components/theme';

export type Units = { weight: 'kg' | 'lb'; distance: 'km' | 'mi'; length: 'cm' | 'in' };
export type Settings = {
  profile: { heightCm: number | null; birthYear: number | null; sex: 'male' | 'female' | null; goal: Goal; activity: Activity; runGoal: RunGoal; trainingAge: TrainingAge };
  onboarded: boolean;
  goals: {
    kcal: number; protein: number; carbs: number; fat: number; fibre: number;
    waterMl: number; steps: number; weeklyRunKm: number; weeklyGym: number;
    weightGoal: WeightGoal | null;
  };
  units: Units;
  theme: 'dark' | 'light' | 'system';
  accent: AccentKey; // colour theme (Kin gold default); the app icon follows it when iconFollowsTheme
  iconFollowsTheme: boolean;
  healthEnabled: boolean;
  notify: {
    enabled: boolean; tone: 'hard' | 'gentle';
    weighIn: string | null; meals: boolean;
    waterEveryH: number; waterFrom: string; waterTo: string; // 0 = off
    custom: { id: string; label: string; time: string; days: number[] }[];
    workoutDays: number[]; workoutTime: string; eveningCheck: string | null; // times are HH:MM local, days 0=Sun
    holidayUntil: string | null; // YYYY-MM-DD: fitness reminders paused through this day
  };
};

export const DEFAULT_SETTINGS: Settings = {
  profile: { heightCm: null, birthYear: null, sex: null, goal: 'fit', activity: 'light', runGoal: 'none', trainingAge: 'new' },
  onboarded: false,
  goals: { kcal: 2200, protein: 140, carbs: 250, fat: 70, fibre: 30, waterMl: 3000, steps: 8000, weeklyRunKm: 15, weeklyGym: 3, weightGoal: null },
  units: { weight: 'kg', distance: 'km', length: 'cm' },
  theme: 'dark',
  accent: 'kin',
  iconFollowsTheme: true,
  healthEnabled: false,
  notify: { enabled: false, tone: 'hard', weighIn: '07:30', meals: true, waterEveryH: 2, waterFrom: '09:00', waterTo: '21:00', custom: [], workoutDays: [1, 3, 5], workoutTime: '18:00', eveningCheck: '20:30', holidayUntil: null },
};

type Store = Settings & { loaded: boolean; load: () => Promise<void>; update: (patch: Partial<Settings>) => Promise<void> };

export const useSettings = create<Store>((set, get) => ({
  ...DEFAULT_SETTINGS,
  loaded: false,
  load: async () => {
    const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'app'");
    const saved = row ? (JSON.parse(row.value) as Partial<Settings>) : {};
    // shallow-merge nested groups so new fields get defaults after upgrades
    set({
      ...DEFAULT_SETTINGS, ...saved,
      profile: { ...DEFAULT_SETTINGS.profile, ...saved.profile },
      goals: { ...DEFAULT_SETTINGS.goals, ...saved.goals },
      units: { ...DEFAULT_SETTINGS.units, ...saved.units },
      notify: { ...DEFAULT_SETTINGS.notify, ...saved.notify },
      loaded: true,
    });
  },
  update: async (patch) => {
    set(patch);
    const { profile, goals, units, theme, accent, iconFollowsTheme, healthEnabled, notify, onboarded } = get();
    await db.runAsync(
      "INSERT INTO settings (key, value) VALUES ('app', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      JSON.stringify({ profile, goals, units, theme, accent, iconFollowsTheme, healthEnabled, notify, onboarded }),
    );
  },
}));

/** For non-React code (background task, calorie estimates). */
export const getSettings = () => useSettings.getState();
