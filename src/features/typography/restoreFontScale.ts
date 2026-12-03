/**
 * restoreFontScale — pre-paint restore of the canonical font-scale preference.
 *
 * Called from `main.tsx` before `createRoot(...).render(...)` so the very first
 * painted frame already carries the persisted scale. Without it the AppShell
 * effect (`useAppTheme`) only applies `--font-scale` after mount (~350ms), which
 * shows up as a 1.0 → target reflow on every hard load.
 *
 * Owner: `useAppStore.themeConfig.fontScale` (persisted in `lunartide_data` v3).
 * This module is a boot-time reader only — it never writes the store, never
 * normalizes into a new shape, and never creates a second preference source.
 */

import { normalizeFontScale } from '@/utils/themeConfig';
import { STORAGE_KEY } from '@/store/storage';

/** Apply the persisted font scale to `document.documentElement`. Safe to call once at boot. */
export function restoreFontScale(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { state?: { themeConfig?: { fontScale?: unknown } } };
    const persisted = parsed?.state?.themeConfig?.fontScale;
    if (persisted == null) return;

    const value = normalizeFontScale(persisted);
    const root = document.documentElement;
    if (value === 1) root.style.removeProperty('--font-scale');
    else root.style.setProperty('--font-scale', String(value));
  } catch {
    /* localStorage disabled or envelope unreadable — AppShell still restores after mount */
  }
}
