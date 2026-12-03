import type { AppIconName } from '@/components/icons/AppIcon';
import { APP_MODULES, getEnabledModules, getModuleById } from './appModuleRegistry';
import type { AppModuleId } from './types';

export const TAB_SLOTS_STORAGE_KEY = 'rune.tabSlots.v1';
export const TAB_SLOTS_VERSION = 1 as const;

export const TAB_SLOT_IDS = ['0', '1', '2', '3'] as const;
export type TabSlotId = (typeof TAB_SLOT_IDS)[number];

export const TAB_SLOT_ICONS = [
  'plus', 'home', 'chat', 'sparkle', 'music', 'calendar', 'search', 'settings', 'mapPinned',
  'quest', 'timeline', 'water', 'focus', 'diary', 'food', 'memory', 'sleep',
  'todo', 'bookOpen', 'archiveBox', 'database', 'dictionary', 'info', 'lightbulb',
  'palette', 'portfolio', 'user', 'check', 'checkCircle', 'listChecks',
  'calendarHeart', 'orbit', 'chartActivity', 'tidewatch', 'tideclock',
  'dailyCache', 'more', 'moreHorizontal', 'copy', 'arrowLeft', 'circleSlash',
] as const satisfies readonly AppIconName[];

export type TabSlotIconName = (typeof TAB_SLOT_ICONS)[number];

export type TabSlotTarget =
  | { type: 'route'; moduleId: string; path: string }
  | { type: 'action'; id: 'collapse' };

export interface TabSlotAssignment {
  icon: TabSlotIconName;
  target: TabSlotTarget;
}

export interface TabSlotsState {
  version: typeof TAB_SLOTS_VERSION;
  slots: Partial<Record<TabSlotId, TabSlotAssignment>>;
}

export const EMPTY_TAB_SLOTS: TabSlotsState = { version: TAB_SLOTS_VERSION, slots: {} };

const ICON_SET = new Set<string>(TAB_SLOT_ICONS);

const TARGET_LABELS: Record<string, string> = {
  home: '首頁',
  chat: '對話',
  music: '音樂',
  calendar: '日曆',
  quests: '任務',
  moonlex: '月潮詞冊',
  collapse: '收合導覽列',
};

export function emptyTabSlots(): TabSlotsState {
  return { version: TAB_SLOTS_VERSION, slots: {} };
}

export function isTabSlotId(value: unknown): value is TabSlotId {
  return typeof value === 'string' && (TAB_SLOT_IDS as readonly string[]).includes(value);
}

export function isTabSlotIcon(value: unknown): value is TabSlotIconName {
  return typeof value === 'string' && ICON_SET.has(value);
}

function isAllowedRoute(moduleId: string, path: string): boolean {
  const module = getEnabledModules().find((item) => item.id === moduleId);
  return !!module && module.route === path;
}

export function sanitizeAssignment(input: unknown): TabSlotAssignment | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as { icon?: unknown; target?: unknown };
  if (!isTabSlotIcon(raw.icon)) return null;
  const target = raw.target;
  if (!target || typeof target !== 'object') return null;
  const t = target as { type?: unknown; moduleId?: unknown; path?: unknown; id?: unknown };
  if (t.type === 'action' && t.id === 'collapse') {
    return { icon: raw.icon, target: { type: 'action', id: 'collapse' } };
  }
  if (t.type === 'route' && typeof t.moduleId === 'string' && typeof t.path === 'string') {
    if (!isAllowedRoute(t.moduleId, t.path)) return null;
    return { icon: raw.icon, target: { type: 'route', moduleId: t.moduleId, path: t.path } };
  }
  return null;
}

export function parseTabSlots(raw: unknown): TabSlotsState {
  if (!raw || typeof raw !== 'object') return emptyTabSlots();
  const data = raw as { version?: unknown; slots?: unknown };
  if (data.version !== TAB_SLOTS_VERSION || !data.slots || typeof data.slots !== 'object' || Array.isArray(data.slots)) {
    return emptyTabSlots();
  }
  const slots: TabSlotsState['slots'] = {};
  for (const [key, value] of Object.entries(data.slots as Record<string, unknown>)) {
    if (!isTabSlotId(key)) continue;
    const assignment = sanitizeAssignment(value);
    if (assignment) slots[key] = assignment;
  }
  return { version: TAB_SLOTS_VERSION, slots };
}

export function loadTabSlots(): TabSlotsState {
  try {
    const text = localStorage.getItem(TAB_SLOTS_STORAGE_KEY);
    if (!text) return emptyTabSlots();
    return parseTabSlots(JSON.parse(text));
  } catch {
    return emptyTabSlots();
  }
}

export function saveTabSlots(state: TabSlotsState): boolean {
  try {
    const safe = parseTabSlots(state);
    localStorage.setItem(TAB_SLOTS_STORAGE_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

export function assignTabSlot(state: TabSlotsState, id: TabSlotId, assignment: TabSlotAssignment): TabSlotsState {
  const safe = sanitizeAssignment(assignment);
  if (!safe) return parseTabSlots(state);
  return parseTabSlots({
    version: TAB_SLOTS_VERSION,
    slots: { ...state.slots, [id]: safe },
  });
}

export function clearTabSlot(state: TabSlotsState, id: TabSlotId): TabSlotsState {
  const slots = { ...parseTabSlots(state).slots };
  delete slots[id];
  return { version: TAB_SLOTS_VERSION, slots };
}

export interface TabSlotDestination {
  id: string;
  label: string;
  target: TabSlotTarget;
  defaultIcon: TabSlotIconName;
}

export function listTabSlotDestinations(): TabSlotDestination[] {
  const routes = getEnabledModules().map((module) => ({
    id: module.id,
    label: TARGET_LABELS[module.id] ?? module.label,
    target: { type: 'route' as const, moduleId: module.id, path: module.route },
    defaultIcon: ICON_SET.has(resolveDefaultIcon(module.id))
      ? resolveDefaultIcon(module.id)
      : 'sparkle' as TabSlotIconName,
  }));
  return [
    ...routes,
    {
      id: 'collapse',
      label: TARGET_LABELS.collapse,
      target: { type: 'action', id: 'collapse' },
      defaultIcon: 'more',
    },
  ];
}

function resolveDefaultIcon(id: AppModuleId): TabSlotIconName {
  const mapped: Partial<Record<string, TabSlotIconName>> = {
    home: 'home',
    chat: 'chat',
    music: 'music',
    calendar: 'calendar',
    runeMap: 'mapPinned',
    stash: 'archiveBox',
    quests: 'quest',
    works: 'portfolio',
    settings: 'settings',
    lifeLedger: 'listChecks',
    inspiration: 'lightbulb',
    tidewatch: 'tidewatch',
    moonlex: 'dictionary',
    profile: 'user',
    about: 'info',
    storage: 'database',
    objects: 'archiveBox',
    focus: 'focus',
  };
  return mapped[id] ?? 'sparkle';
}

export function slotAriaLabel(id: TabSlotId, assignment: TabSlotAssignment | undefined): string {
  const index = Number(id) + 1;
  if (!assignment) return `新增捷徑，第 ${index} 格`;
  return `${destinationLabel(assignment.target)}，第 ${index} 格，長按可變更`;
}

export function destinationLabel(target: TabSlotTarget): string {
  if (target.type === 'action') return TARGET_LABELS[target.id] ?? target.id;
  return TARGET_LABELS[target.moduleId] ?? getModuleById(target.moduleId as AppModuleId)?.label ?? target.path;
}

export function isAssignmentActive(assignment: TabSlotAssignment, pathname: string): boolean {
  if (assignment.target.type !== 'route') return false;
  const module = getModuleById(assignment.target.moduleId as AppModuleId);
  const prefixes = module?.activePrefixes ?? (module ? [module.route] : [assignment.target.path]);
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Keep APP_MODULES referenced so route validation stays tied to the registry. */
export const TAB_SLOT_KNOWN_MODULE_COUNT = APP_MODULES.length;
