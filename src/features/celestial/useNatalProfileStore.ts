import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { NatalProfile } from './natalProfile';

export const CELESTIAL_STORE_KEY = 'lunartide-celestial-profile-v1';

export interface CelestialPreferences {
  dailyBulletinEnabled: boolean;
  bulletinTime: string;
  solarTermReminder: boolean;
  lunarMonthReminder: boolean;
  aiExtendedInterpretation: boolean;
}

export const DEFAULT_CELESTIAL_PREFERENCES: CelestialPreferences = {
  dailyBulletinEnabled: false,
  bulletinTime: '08:00',
  solarTermReminder: false,
  lunarMonthReminder: false,
  aiExtendedInterpretation: false,
};

interface NatalProfileState {
  profiles: Record<string, NatalProfile>;
  preferences: Record<string, CelestialPreferences>;
  lastReadBulletinKey: Record<string, string>;
  saveProfile: (profile: NatalProfile) => void;
  deleteProfile: (profileId: string) => void;
  updatePreferences: (profileId: string, patch: Partial<CelestialPreferences>) => void;
  markBulletinRead: (profileId: string, bulletinKey: string) => void;
}

function normalizePreferences(value?: Partial<CelestialPreferences>): CelestialPreferences {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(value?.bulletinTime ?? '') ? value!.bulletinTime! : '08:00';
  return {
    dailyBulletinEnabled: value?.dailyBulletinEnabled === true,
    bulletinTime: time,
    solarTermReminder: value?.solarTermReminder === true,
    lunarMonthReminder: value?.lunarMonthReminder === true,
    aiExtendedInterpretation: value?.aiExtendedInterpretation === true,
  };
}

export const useNatalProfileStore = create<NatalProfileState>()(persist(
  (set) => ({
    profiles: {},
    preferences: {},
    lastReadBulletinKey: {},
    saveProfile: (profile) => set((state) => ({ profiles: { ...state.profiles, [profile.profileId]: profile } })),
    deleteProfile: (profileId) => set((state) => {
      const profiles = { ...state.profiles };
      delete profiles[profileId];
      const lastReadBulletinKey = { ...state.lastReadBulletinKey };
      delete lastReadBulletinKey[profileId];
      return { profiles, lastReadBulletinKey };
    }),
    updatePreferences: (profileId, patch) => set((state) => ({
      preferences: {
        ...state.preferences,
        [profileId]: normalizePreferences({ ...(state.preferences[profileId] ?? DEFAULT_CELESTIAL_PREFERENCES), ...patch }),
      },
    })),
    markBulletinRead: (profileId, bulletinKey) => set((state) => ({
      lastReadBulletinKey: { ...state.lastReadBulletinKey, [profileId]: bulletinKey },
    })),
  }),
  {
    name: CELESTIAL_STORE_KEY,
    version: 1,
    partialize: (state) => ({ profiles: state.profiles, preferences: state.preferences, lastReadBulletinKey: state.lastReadBulletinKey }),
    merge: (persisted, current) => {
      const stored = (persisted ?? {}) as Partial<NatalProfileState>;
      const preferences = Object.fromEntries(Object.entries(stored.preferences ?? {}).map(([id, value]) => [id, normalizePreferences(value)]));
      return { ...current, profiles: stored.profiles ?? {}, preferences, lastReadBulletinKey: stored.lastReadBulletinKey ?? {} };
    },
  },
));

export function celestialPreferencesFor(state: NatalProfileState, profileId: string): CelestialPreferences {
  return state.preferences[profileId] ?? DEFAULT_CELESTIAL_PREFERENCES;
}
