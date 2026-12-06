import type { AppIconName } from '@/components/icons/AppIcon';
import { getDesktopSidebarModules, getModuleById } from './appModuleRegistry';
import { resolveAppModuleIconName } from './appModuleIcon';
import type { AppModuleDefinition, AppModuleId } from './types';

/**
 * Desktop tier contract.
 *
 * At a viewport of DESKTOP_MIN_VIEWPORT px or wider the app leaves the 430px
 * phone frame: a global left icon rail replaces the bottom Dock and normal
 * pages sit in a centered DESKTOP_CONTENT_MAX_WIDTH column. Below it (phones
 * and the 768–1023px tablet band) the phone frame is unchanged.
 */
export const DESKTOP_MIN_VIEWPORT = 1024;
export const DESKTOP_CONTENT_MAX_WIDTH = 720;
export const DESKTOP_MEDIA_QUERY = `(min-width: ${DESKTOP_MIN_VIEWPORT}px)`;

export type ViewportTier = 'phone' | 'desktop';

export function resolveViewportTier(viewportWidth: number): ViewportTier {
  return viewportWidth >= DESKTOP_MIN_VIEWPORT ? 'desktop' : 'phone';
}

/** Routes whose page owns the full content area instead of the 720px column. */
const BLEED_PREFIXES = ['/map', '/music'] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isDesktopBleedRoute(pathname: string): boolean {
  return BLEED_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix));
}

export interface DesktopRailItem {
  id: AppModuleId;
  label: string;
  route: string;
  icon: AppIconName;
  activePrefixes: readonly string[];
}

export interface DesktopRailModel {
  primary: DesktopRailItem[];
  secondary: DesktopRailItem[];
  footer: DesktopRailItem[];
}

const RAIL_ICON_OVERRIDES: Partial<Record<AppModuleId, AppIconName>> = {
  home: 'home',
  storage: 'database',
};

function toRailItem(module: AppModuleDefinition): DesktopRailItem {
  return {
    id: module.id,
    label: module.label,
    route: module.route,
    icon: RAIL_ICON_OVERRIDES[module.id] ?? resolveAppModuleIconName(module.id),
    activePrefixes: module.activePrefixes ?? [module.route],
  };
}

/** Rail content, derived only from the App Module Registry and the user's module preferences. */
export function buildDesktopRailModel(
  hiddenIds: readonly AppModuleId[] = [],
  visibleOverrides: readonly AppModuleId[] = [],
): DesktopRailModel {
  const { primary, secondary } = getDesktopSidebarModules(hiddenIds, visibleOverrides);
  const settings = getModuleById('settings');
  return {
    primary: primary.map(toRailItem),
    secondary: secondary.map(toRailItem),
    footer: settings?.enabled ? [toRailItem(settings)] : [],
  };
}

/**
 * The single rail item that is active for a pathname: the most specific
 * matching prefix wins, so /settings/data/storage lights Storage, not Settings.
 * Home ('/') only matches the root itself.
 */
export function resolveDesktopRailActiveId(model: DesktopRailModel, pathname: string): AppModuleId | null {
  let best: { id: AppModuleId; length: number } | null = null;
  for (const item of [...model.primary, ...model.secondary, ...model.footer]) {
    for (const prefix of item.activePrefixes) {
      const prefixPath = prefix.split('?')[0];
      const hit = prefixPath === '/' ? pathname === '/' : matchesPrefix(pathname, prefixPath);
      if (hit && (!best || prefixPath.length > best.length)) best = { id: item.id, length: prefixPath.length };
    }
  }
  return best?.id ?? null;
}
