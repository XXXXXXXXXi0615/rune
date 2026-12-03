/**
 * @vitest-environment jsdom
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { getSettingsParentRoute, rememberSettingsReturnRoute } from './SettingsNavigation';
import { contrastRatio } from './SettingsAppearancePanels';

describe('settings navigation', () => {
  beforeEach(() => sessionStorage.clear());

  it('returns root settings to the remembered safe route', () => {
    rememberSettingsReturnRoute('/calendar');
    expect(getSettingsParentRoute('/settings')).toBe('/calendar');
  });

  it('falls back to app home without history state', () => {
    expect(getSettingsParentRoute('/settings')).toBe('/');
  });

  it('returns deep links to their parent settings route', () => {
    expect(getSettingsParentRoute('/settings/appearance/colors')).toBe('/settings/appearance');
    expect(getSettingsParentRoute('/settings/companion/appearance')).toBe('/settings/companion');
    expect(getSettingsParentRoute('/settings/companion')).toBe('/settings/chat');
    expect(getSettingsParentRoute('/settings/advanced/providers')).toBe('/settings/chat');
    expect(getSettingsParentRoute('/settings/advanced/models')).toBe('/settings/chat');
    expect(getSettingsParentRoute('/settings/chat/ai-connection')).toBe('/settings/chat');
    expect(getSettingsParentRoute('/settings/privacy/agent-capabilities')).toBe('/settings/data');
    expect(getSettingsParentRoute('/settings/us/rune')).toBe('/settings/chat');
    expect(getSettingsParentRoute('/settings/us/user')).toBe('/settings');
    expect(getSettingsParentRoute('/settings/chat')).toBe('/settings');
    expect(getSettingsParentRoute('/settings/desktop-pet')).toBe('/settings');
  });

  it('never stores a settings route as the return destination', () => {
    rememberSettingsReturnRoute('/journal');
    rememberSettingsReturnRoute('/settings/companion');
    expect(getSettingsParentRoute('/settings')).toBe('/journal');
  });

  it('does not turn a legacy Stash redirect into a settings back loop', () => {
    rememberSettingsReturnRoute('/calendar');
    for (const path of ['/stash', '/chat/theme-studio', '/moonread', '/reading/old']) {
      rememberSettingsReturnRoute(path);
      expect(getSettingsParentRoute('/settings')).toBe('/calendar');
    }
    sessionStorage.setItem('lunartide_settings_return_route_v1', '/stash');
    expect(getSettingsParentRoute('/settings')).toBe('/');
  });
});

describe('accent contrast guard', () => {
  it('accepts readable text and rejects low contrast text', () => {
    expect(contrastRatio('#2c2825', '#faf9f5')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#f6f5f1', '#faf9f5')).toBeLessThan(4.5);
  });
});
