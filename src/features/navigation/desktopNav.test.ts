import { describe, expect, it } from 'vitest';
import {
  DESKTOP_MIN_VIEWPORT,
  buildDesktopRailModel,
  isDesktopBleedRoute,
  resolveDesktopRailActiveId,
  resolveViewportTier,
} from './desktopNav';

describe('desktop tier', () => {
  it('switches to desktop exactly at 1024px; tablet band stays phone', () => {
    expect(DESKTOP_MIN_VIEWPORT).toBe(1024);
    expect(resolveViewportTier(390)).toBe('phone');
    expect(resolveViewportTier(800)).toBe('phone');
    expect(resolveViewportTier(1023)).toBe('phone');
    expect(resolveViewportTier(1024)).toBe('desktop');
    expect(resolveViewportTier(1440)).toBe('desktop');
  });

  it('only map and music bleed out of the content column', () => {
    expect(isDesktopBleedRoute('/map')).toBe(true);
    expect(isDesktopBleedRoute('/music/library')).toBe(true);
    expect(isDesktopBleedRoute('/')).toBe(false);
    expect(isDesktopBleedRoute('/moonlex')).toBe(false);
    expect(isDesktopBleedRoute('/musical')).toBe(false);
  });
});

describe('desktop rail model', () => {
  it('derives primary, secondary and footer items from the registry', () => {
    const model = buildDesktopRailModel();
    expect(model.primary.map((item) => item.id)).toEqual(['home', 'chat', 'music', 'calendar']);
    expect(model.secondary.map((item) => item.id)).toContain('moonlex');
    expect(model.secondary.map((item) => item.id)).not.toContain('objects');
    expect(model.footer.map((item) => item.id)).toEqual(['settings']);
    expect(model.primary[0].icon).toBe('home');
  });

  it('honours hidden modules and visibility overrides', () => {
    expect(buildDesktopRailModel(['works']).secondary.map((item) => item.id)).not.toContain('works');
    expect(buildDesktopRailModel([], ['tidewatch']).secondary.map((item) => item.id)).toContain('tidewatch');
  });

  it('marks one active item, most specific prefix first', () => {
    const model = buildDesktopRailModel();
    expect(resolveDesktopRailActiveId(model, '/')).toBe('home');
    expect(resolveDesktopRailActiveId(model, '/calendar/countdowns')).toBe('calendar');
    expect(resolveDesktopRailActiveId(model, '/moonlex')).toBe('moonlex');
    expect(resolveDesktopRailActiveId(model, '/settings')).toBe('settings');
    expect(resolveDesktopRailActiveId(model, '/settings/data/storage')).toBe('storage');
    expect(resolveDesktopRailActiveId(model, '/quests/tiderail')).toBe('quests');
    expect(resolveDesktopRailActiveId(model, '/exchange')).toBeNull();
  });
});
