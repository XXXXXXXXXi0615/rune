import { describe, it, expect } from 'vitest';
import { SETTINGS_GROUPS, SETTINGS_COMPATIBILITY_ROWS, resolveLegacySettingsRoute, searchSettingsRows } from './settingsRegistry';
import { getSettingsParentRoute } from '@/components/settings/SettingsNavigation';

const chatRoutes = ['/settings/chat/ai-connection', '/settings/lunaris/memory'];

describe('Settings chat & companion cleanup contract', () => {
  it('shows only AI connection and memory in chat, in that order', () => {
    const chat = SETTINGS_GROUPS.find((group) => group.key === 'chat');
    expect(chat?.rows.map((row) => row.key)).toEqual(['ai-connection', 'memory-worldbook']);
    expect(chat?.rows.map((row) => row.title)).toEqual(['AI 連線與模型', '記憶與世界書']);
    expect(chat?.rows.map((row) => row.subtitle)).toEqual([
      '管理 API 連線、提供者與聊天模型',
      '管理既有記憶與世界書內容',
    ]);
    expect(chat?.rows.map((row) => row.route)).toEqual(chatRoutes);
  });

  it('removes retired visible entries without deleting their deep-link destinations', () => {
    const visible = SETTINGS_GROUPS.flatMap((group) => group.rows);
    expect(visible.some((row) => row.key === 'rune-profile')).toBe(false);
    expect(visible.some((row) => row.key === 'companion')).toBe(false);
    expect(visible.some((row) => row.key === 'providers' || row.key === 'models')).toBe(false);
    expect(searchSettingsRows('桌寵')).toEqual([]);
    expect(searchSettingsRows('Rune 的資料')).toEqual([]);
    expect(SETTINGS_COMPATIBILITY_ROWS).toContainEqual(expect.objectContaining({ route: '/settings/us/rune' }));
    expect(SETTINGS_COMPATIBILITY_ROWS).toContainEqual(expect.objectContaining({ route: '/settings/companion' }));
    expect(new Set(visible.map((row) => row.route!)).size).toBe(visible.length);
  });

  it('returns every visible detail to its owning category, then the category to settings', () => {
    for (const group of SETTINGS_GROUPS) {
      for (const row of group.rows) expect(getSettingsParentRoute(row.route!)).toBe(`/settings/${group.key}`);
      expect(getSettingsParentRoute(`/settings/${group.key}`)).toBe('/settings');
    }
  });

  it('redirects old provider and model links to the merged page', () => {
    for (const route of [
      '/settings/advanced/providers',
      '/settings/advanced/models',
      '/settings/ai/providers',
      '/settings/ai/models',
    ]) {
      expect(resolveLegacySettingsRoute(route)).toBe('/settings/chat/ai-connection');
    }
  });

  it('keeps retired appearance shortcuts compatible with the shared appearance owner', () => {
    expect(resolveLegacySettingsRoute('/settings/appearance/dock')).toBe('/settings/appearance/wallpaper');
    expect(resolveLegacySettingsRoute('/settings/chat/activity')).toBe('/settings/appearance/wallpaper');
    expect(resolveLegacySettingsRoute('/settings/appearance/typography')).toBe('/settings/appearance/fonts');
  });
});
