import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { toLocalDateString } from '@/utils/date';
import type { WaterData } from '@/types';
import {
  type DrinkDef,
  type DrinkId,
  HYDRATION_DEFAULT_SIZE_ML,
  defaultDrinks,
  findDrink,
  hydrateVolume,
  mergeDrinks,
  clampRatio,
} from '@/features/home/hydrationDrinks';

/**
 * Daily Hydration data layer (persist v4).
 *
 * - Entries are grouped by local-timezone `dateKey` (YYYY-MM-DD).
 * - Totals are ALWAYS derived from entries (never persisted).
 * - v4 entries store raw `amountMl`, a frozen `ratioPercent`, and `hydratedMl`.
 * - Legacy v1–v3 records migrate as water at 100%.
 */

export interface HydrationEntry {
  id: string;
  dateKey: string;
  amountMl: number;
  recordedAt: number;
  source: 'quick_add' | 'custom' | 'migration' | 'picker';
  drinkId?: DrinkId;
  ratioPercent?: number;
  hydratedMl?: number;
}

export interface HydrationSettings {
  dailyGoalMl: number;
  quickAmounts: number[];
  drinks?: DrinkDef[];
  selectedDrinkId?: DrinkId;
  selectedAmountMl?: number;
}

export const HYDRATION_DEFAULT_GOAL_ML = 2000;
export const HYDRATION_MIN_GOAL_ML = 250;
export const HYDRATION_MAX_GOAL_ML = 6000;
export const HYDRATION_MAX_ENTRY_ML = 3000;
export const HYDRATION_DEFAULT_QUICK_AMOUNTS = [100, 200, 250, 500];

interface HydrationState {
  entries: HydrationEntry[];
  settings: HydrationSettings;
  legacyAppWaterMigrationVersion: number;
  addEntry: (amountMl: number, source?: 'quick_add' | 'custom') => boolean;
  addEntryForDate: (amountMl: number, dateKey: string, source?: 'quick_add' | 'custom') => boolean;
  addDrinkEntry: (input: { amountMl: number; drinkId?: DrinkId; dateKey?: string; source?: HydrationEntry['source'] }) => boolean;
  removeEntry: (entryId: string) => void;
  undoLastEntry: () => void;
  setDailyGoal: (goalMl: number) => void;
  setQuickAmounts: (amounts: number[]) => void;
  setSelectedDrink: (drinkId: DrinkId) => void;
  setSelectedAmount: (amountMl: number) => void;
  setDrinkRatio: (drinkId: DrinkId, ratioPercent: number) => void;
  addCustomDrink: (input: { label: string; ratioPercent: number; color?: string }) => DrinkDef | null;
  removeCustomDrink: (drinkId: DrinkId) => void;
  resetSettings: () => void;
  migrateLegacyAppWater: (legacy: WaterData | null | undefined) => void;
}

const roundMl = (value: number) => Math.round(Number(value) || 0);

export function getDailyEntries(entries: HydrationEntry[], dateKey: string): HydrationEntry[] {
  return entries
    .filter((entry) => entry.dateKey === dateKey)
    .sort((a, b) => a.recordedAt - b.recordedAt);
}

/** Prefer the frozen hydrated amount; fall back to raw ml for pre-v4 records. */
export function getEntryHydratedMl(entry: HydrationEntry): number {
  if (Number.isFinite(entry.hydratedMl)) return Math.max(0, Math.round(Number(entry.hydratedMl)));
  const ratio = Number.isFinite(entry.ratioPercent) ? Number(entry.ratioPercent) : 100;
  return hydrateVolume(entry.amountMl, ratio);
}

/** Derived hydrated total for one local day — used by the goal meter and readers. */
export function getDailyTotal(entries: HydrationEntry[], dateKey: string): number {
  return getDailyEntries(entries, dateKey).reduce((sum, entry) => sum + getEntryHydratedMl(entry), 0);
}

export function getDailyRawTotal(entries: HydrationEntry[], dateKey: string): number {
  return getDailyEntries(entries, dateKey).reduce((sum, entry) => sum + entry.amountMl, 0);
}

export function getLatestEntryOfDay(entries: HydrationEntry[], dateKey: string): HydrationEntry | null {
  const dayEntries = getDailyEntries(entries, dateKey);
  return dayEntries.length > 0 ? dayEntries[dayEntries.length - 1] : null;
}

export function getResolvedDrinks(settings: HydrationSettings): DrinkDef[] {
  return mergeDrinks(settings.drinks);
}

export function getSelectedDrink(settings: HydrationSettings): DrinkDef {
  return findDrink(getResolvedDrinks(settings), settings.selectedDrinkId);
}

export function getSelectedAmountMl(settings: HydrationSettings): number {
  const amount = roundMl(settings.selectedAmountMl ?? HYDRATION_DEFAULT_SIZE_ML);
  if (amount <= 0 || amount > HYDRATION_MAX_ENTRY_ML) return HYDRATION_DEFAULT_SIZE_ML;
  return amount;
}

function unwrapPersisted(persisted: unknown): Record<string, unknown> {
  if (persisted && typeof persisted === 'object') {
    const asRecord = persisted as Record<string, unknown>;
    if (asRecord.state && typeof asRecord.state === 'object' && !Array.isArray(asRecord.state)) {
      return asRecord.state as Record<string, unknown>;
    }
    return asRecord;
  }
  return {};
}

interface LegacyHydrationLog {
  id?: string;
  amountMl: number;
  createdAt?: number;
  date?: string;
}

interface LegacyHydrationState {
  logs?: LegacyHydrationLog[];
  dailyTargetMl?: number;
}

function stampWater(entry: Omit<HydrationEntry, 'drinkId' | 'ratioPercent' | 'hydratedMl'> & Partial<HydrationEntry>): HydrationEntry {
  const amountMl = Math.min(HYDRATION_MAX_ENTRY_ML, Math.max(0, roundMl(entry.amountMl)));
  const drinkId = entry.drinkId ?? 'water';
  const ratioPercent = clampRatio(entry.ratioPercent ?? 100);
  return {
    ...entry,
    amountMl,
    drinkId,
    ratioPercent,
    hydratedMl: Number.isFinite(entry.hydratedMl) ? Math.max(0, roundMl(Number(entry.hydratedMl))) : hydrateVolume(amountMl, ratioPercent),
  };
}

function createEntry(
  amountMl: number,
  dateKey: string,
  source: HydrationEntry['source'],
  drink: DrinkDef,
): HydrationEntry {
  const now = Date.now();
  const ratioPercent = clampRatio(drink.ratioPercent);
  return {
    id: `water_${now}_${Math.random().toString(36).slice(2, 7)}`,
    dateKey,
    amountMl,
    recordedAt: now,
    source,
    drinkId: drink.id,
    ratioPercent,
    hydratedMl: hydrateVolume(amountMl, ratioPercent),
  };
}

function defaultSettings(): HydrationSettings {
  return {
    dailyGoalMl: HYDRATION_DEFAULT_GOAL_ML,
    quickAmounts: [...HYDRATION_DEFAULT_QUICK_AMOUNTS],
    drinks: defaultDrinks(),
    selectedDrinkId: 'water',
    selectedAmountMl: HYDRATION_DEFAULT_SIZE_ML,
  };
}

function normalizeSettings(settings: Partial<HydrationSettings> | undefined): HydrationSettings {
  const fallback = defaultSettings();
  const drinks = mergeDrinks(settings?.drinks);
  const selected = findDrink(drinks, settings?.selectedDrinkId);
  const selectedAmount = roundMl(settings?.selectedAmountMl ?? fallback.selectedAmountMl ?? HYDRATION_DEFAULT_SIZE_ML);
  return {
    dailyGoalMl: Number.isFinite(Number(settings?.dailyGoalMl))
      ? Math.max(HYDRATION_MIN_GOAL_ML, Math.min(HYDRATION_MAX_GOAL_ML, roundMl(Number(settings?.dailyGoalMl))))
      : fallback.dailyGoalMl,
    quickAmounts: Array.isArray(settings?.quickAmounts) && settings.quickAmounts.length
      ? settings.quickAmounts.map(roundMl).filter((n) => n > 0 && n <= HYDRATION_MAX_ENTRY_ML).slice(0, 6)
      : fallback.quickAmounts,
    drinks,
    selectedDrinkId: selected.id,
    selectedAmountMl: selectedAmount > 0 && selectedAmount <= HYDRATION_MAX_ENTRY_ML ? selectedAmount : HYDRATION_DEFAULT_SIZE_ML,
  };
}

export const useHydrationStore = create<HydrationState>()(persist((set, get) => ({
  entries: [],
  settings: defaultSettings(),
  legacyAppWaterMigrationVersion: 0,
  addEntry: (amountMl, source = 'quick_add') => {
    return get().addDrinkEntry({ amountMl, drinkId: 'water', source: source === 'custom' ? 'custom' : 'quick_add' });
  },
  addEntryForDate: (amountMl, dateKey, source = 'quick_add') => {
    return get().addDrinkEntry({
      amountMl,
      dateKey,
      drinkId: 'water',
      source: source === 'custom' ? 'custom' : 'quick_add',
    });
  },
  addDrinkEntry: ({ amountMl, drinkId, dateKey, source = 'picker' }) => {
    const safeAmount = roundMl(amountMl);
    const key = dateKey ?? toLocalDateString();
    if (dateKey && !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Number.isFinite(safeAmount) || safeAmount <= 0 || safeAmount > HYDRATION_MAX_ENTRY_ML) return false;
    const drink = findDrink(getResolvedDrinks(get().settings), drinkId);
    const entry = createEntry(safeAmount, key, source, drink);
    set((state) => ({ entries: [...state.entries, entry] }));
    return true;
  },
  removeEntry: (entryId) => set((state) => ({ entries: state.entries.filter((entry) => entry.id !== entryId) })),
  undoLastEntry: () => {
    const { entries } = get();
    const latest = getLatestEntryOfDay(entries, toLocalDateString());
    if (!latest) return;
    set({ entries: entries.filter((entry) => entry.id !== latest.id) });
  },
  setDailyGoal: (goalMl) => {
    const rawGoal = Number(goalMl);
    if (!Number.isFinite(rawGoal)) return;
    set((state) => ({
      settings: {
        ...normalizeSettings(state.settings),
        dailyGoalMl: Math.max(HYDRATION_MIN_GOAL_ML, Math.min(HYDRATION_MAX_GOAL_ML, roundMl(rawGoal))),
      },
    }));
  },
  setQuickAmounts: (amounts) =>
    set((state) => ({
      settings: {
        ...normalizeSettings(state.settings),
        quickAmounts: amounts
          .map(roundMl)
          .filter((n) => Number.isFinite(n) && n > 0 && n <= HYDRATION_MAX_ENTRY_ML)
          .slice(0, 6),
      },
    })),
  setSelectedDrink: (drinkId) =>
    set((state) => {
      const settings = normalizeSettings(state.settings);
      return { settings: { ...settings, selectedDrinkId: findDrink(settings.drinks ?? defaultDrinks(), drinkId).id } };
    }),
  setSelectedAmount: (amountMl) => {
    const safeAmount = roundMl(amountMl);
    if (!Number.isFinite(safeAmount) || safeAmount <= 0 || safeAmount > HYDRATION_MAX_ENTRY_ML) return;
    set((state) => ({ settings: { ...normalizeSettings(state.settings), selectedAmountMl: safeAmount } }));
  },
  setDrinkRatio: (drinkId, ratioPercent) =>
    set((state) => {
      const settings = normalizeSettings(state.settings);
      const drinks = (settings.drinks ?? defaultDrinks()).map((drink) => (
        drink.id === drinkId ? { ...drink, ratioPercent: clampRatio(ratioPercent) } : drink
      ));
      return { settings: { ...settings, drinks } };
    }),
  addCustomDrink: ({ label, ratioPercent, color }) => {
    const name = label.trim();
    if (!name) return null;
    const drink: DrinkDef = {
      id: `custom:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      label: name.slice(0, 16),
      color: color && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : '#c9b3dd',
      ratioPercent: clampRatio(ratioPercent),
      custom: true,
    };
    set((state) => {
      const settings = normalizeSettings(state.settings);
      const current = settings.drinks ?? defaultDrinks();
      if (current.filter((item) => item.custom).length >= 12) return state;
      return { settings: { ...settings, drinks: [...current, drink], selectedDrinkId: drink.id } };
    });
    return drink;
  },
  removeCustomDrink: (drinkId) =>
    set((state) => {
      if (!String(drinkId).startsWith('custom:')) return state;
      const settings = normalizeSettings(state.settings);
      const drinks = (settings.drinks ?? defaultDrinks()).filter((drink) => drink.id !== drinkId);
      const selectedDrinkId = settings.selectedDrinkId === drinkId ? 'water' : settings.selectedDrinkId;
      return { settings: { ...settings, drinks, selectedDrinkId } };
    }),
  resetSettings: () => set({ settings: defaultSettings() }),
  migrateLegacyAppWater: (legacy) => set((state) => migrateLegacyAppWaterState(state, legacy)),
}), {
  name: 'lunartide-hydration-v1',
  version: 4,
  migrate: (persisted, version) => migrateHydrationState(persisted, version),
}));

export type HydrationPersistedState = Pick<HydrationState, 'entries' | 'settings' | 'legacyAppWaterMigrationVersion'>;

function upgradeEntries(entries: unknown): HydrationEntry[] {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((entry) => entry && typeof entry === 'object' && Number(entry.amountMl) > 0 && typeof entry.dateKey === 'string')
    .map((entry) => stampWater(entry as HydrationEntry));
}

function upgradeV3ToV4(current: Partial<HydrationPersistedState>): HydrationPersistedState {
  return {
    entries: upgradeEntries(current.entries),
    settings: normalizeSettings(current.settings),
    legacyAppWaterMigrationVersion: current.legacyAppWaterMigrationVersion ?? 0,
  };
}

/**
 * Persisted-state migration through v4. v3 and earlier entries become water
 * at 100%. Custom drinks and ratio edits begin at v4.
 */
export function migrateHydrationState(persisted: unknown, version: number): HydrationPersistedState {
  if (version >= 4) {
    const current = unwrapPersisted(persisted) as Partial<HydrationPersistedState>;
    return upgradeV3ToV4(current);
  }
  if (version === 3 || version === 2) {
    const current = unwrapPersisted(persisted) as Partial<HydrationPersistedState>;
    return upgradeV3ToV4({
      entries: Array.isArray(current.entries) ? current.entries : [],
      settings: current.settings,
      legacyAppWaterMigrationVersion: current.legacyAppWaterMigrationVersion ?? 0,
    });
  }
  const old = unwrapPersisted(persisted) as LegacyHydrationState;
  const legacyLogs = Array.isArray(old.logs) ? old.logs : [];
  const entries: HydrationEntry[] = legacyLogs
    .filter(
      (log) =>
        log &&
        typeof log.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(log.date) &&
        Number.isFinite(Number(log.amountMl)) &&
        Number(log.amountMl) > 0,
    )
    .map((log) => stampWater({
      id: log.id ?? `migrated_${Number(log.createdAt) || 0}_${Math.random().toString(36).slice(2, 7)}`,
      dateKey: log.date as string,
      amountMl: Math.min(HYDRATION_MAX_ENTRY_ML, Math.round(Number(log.amountMl))),
      recordedAt: Number.isFinite(Number(log.createdAt)) ? Number(log.createdAt) : Date.now(),
      source: 'migration',
    }));
  const goal = Number(old.dailyTargetMl);
  return upgradeV3ToV4({
    entries,
    settings: {
      dailyGoalMl:
        Number.isFinite(goal) && goal >= HYDRATION_MIN_GOAL_ML
          ? Math.min(HYDRATION_MAX_GOAL_ML, Math.round(goal))
          : HYDRATION_DEFAULT_GOAL_ML,
      quickAmounts: HYDRATION_DEFAULT_QUICK_AMOUNTS,
    },
    legacyAppWaterMigrationVersion: 0,
  });
}

/**
 * One-way compatibility import from AppData.water aggregate totals.
 * Existing canonical dates always win; the legacy aggregate remains in AppData
 * as recovery evidence because individual legacy event times never existed.
 */
export function migrateLegacyAppWaterState(
  current: Pick<HydrationPersistedState, 'entries' | 'settings' | 'legacyAppWaterMigrationVersion'>,
  legacy: WaterData | null | undefined,
): HydrationPersistedState {
  if (!legacy || current.legacyAppWaterMigrationVersion >= 1) return current;
  const totals = new Map<string, number>();
  for (const [dateKey, rawAmount] of Object.entries(legacy.dailyLogs ?? {})) {
    const amount = roundMl(rawAmount);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && amount > 0) totals.set(dateKey, amount);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(legacy.updatedDate) && roundMl(legacy.todayMl) > 0 && !totals.has(legacy.updatedDate)) {
    totals.set(legacy.updatedDate, roundMl(legacy.todayMl));
  }
  const occupiedDates = new Set(current.entries.map((entry) => entry.dateKey));
  const imported = [...totals.entries()]
    .filter(([dateKey]) => !occupiedDates.has(dateKey))
    .map(([dateKey, amountMl]) => stampWater({
      id: `legacy_app_water_${dateKey}`,
      dateKey,
      amountMl,
      recordedAt: new Date(`${dateKey}T00:00:00`).getTime(),
      source: 'migration',
    }));
  const looksPristine = current.entries.length === 0
    && current.settings.dailyGoalMl === HYDRATION_DEFAULT_GOAL_ML
    && (current.settings.quickAmounts ?? []).join(',') === HYDRATION_DEFAULT_QUICK_AMOUNTS.join(',');
  const legacyGoal = roundMl(legacy.goalMl);
  const legacyCup = roundMl(legacy.cupMl);
  const nextSettings = looksPristine ? {
    ...current.settings,
    dailyGoalMl: legacyGoal > 0
      ? Math.max(HYDRATION_MIN_GOAL_ML, Math.min(HYDRATION_MAX_GOAL_ML, legacyGoal))
      : current.settings.dailyGoalMl,
    quickAmounts: legacyCup > 0 && legacyCup <= HYDRATION_MAX_ENTRY_ML
      ? [legacyCup, ...HYDRATION_DEFAULT_QUICK_AMOUNTS.filter((amount) => amount !== legacyCup)].slice(0, 6)
      : current.settings.quickAmounts,
  } : current.settings;
  return { entries: [...current.entries, ...imported], settings: nextSettings, legacyAppWaterMigrationVersion: 1 };
}
