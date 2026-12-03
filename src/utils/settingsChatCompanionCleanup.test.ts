import { describe, expect, it } from 'vitest';
import {
  SETTINGS_COMPATIBILITY_ROWS,
  SETTINGS_GROUPS,
  resolveLegacySettingsRoute,
  searchSettingsRows,
} from '@/features/settings/settingsRegistry';
import { getSettingsParentRoute } from '@/components/settings/SettingsNavigation';

describe('settings chat & companion cleanup contract', () => {
  it('shows only AI connection and memory rows in the chat group', () => {
    const chat = SETTINGS_GROUPS.find((group) => group.key === 'chat');
    expect(chat?.rows.map((row) => row.key)).toEqual(['ai-connection', 'memory-worldbook']);
    expect(chat?.rows.map((row) => row.title)).toEqual(['AI 連線與模型', '記憶與世界書']);
    expect(chat?.rows.map((row) => row.subtitle)).toEqual([
      '管理 API 連線、提供者與聊天模型',
      '管理既有記憶與世界書內容',
    ]);
    expect(chat?.rows.map((row) => row.route)).toEqual([
      '/settings/chat/ai-connection',
      '/settings/lunaris/memory',
    ]);
  });

  it('retires visible entries without deleting their deep-link owners', () => {
    const visible = SETTINGS_GROUPS.flatMap((group) => group.rows);
    expect(visible.some((row) => row.key === 'rune-profile')).toBe(false);
    expect(visible.some((row) => row.key === 'companion')).toBe(false);
    expect(visible.some((row) => row.key === 'providers' || row.key === 'models')).toBe(false);
    expect(searchSettingsRows('Rune 的資料')).toEqual([]);
    expect(searchSettingsRows('桌寵')).toEqual([]);
    expect(SETTINGS_COMPATIBILITY_ROWS).toContainEqual(expect.objectContaining({ route: '/settings/us/rune' }));
    expect(SETTINGS_COMPATIBILITY_ROWS).toContainEqual(expect.objectContaining({ route: '/settings/companion' }));
  });

  it('keeps parent routes and redirects old provider/model links', () => {
    for (const route of ['/settings/chat/ai-connection', '/settings/lunaris/memory']) {
      expect(getSettingsParentRoute(route)).toBe('/settings/chat');
    }
    for (const route of ['/settings/us/rune', '/settings/companion', '/settings/advanced/providers', '/settings/advanced/models']) {
      expect(getSettingsParentRoute(route)).toBe('/settings/chat');
    }
    for (const route of [
      '/settings/advanced/providers',
      '/settings/advanced/models',
      '/settings/ai/providers',
      '/settings/ai/models',
    ]) {
      expect(resolveLegacySettingsRoute(route)).toBe('/settings/chat/ai-connection');
    }
  });

  it('returns every visible detail to its owning category', () => {
    for (const group of SETTINGS_GROUPS) {
      for (const row of group.rows) expect(getSettingsParentRoute(row.route!)).toBe(`/settings/${group.key}`);
      expect(getSettingsParentRoute(`/settings/${group.key}`)).toBe('/settings');
    }
  });
});
