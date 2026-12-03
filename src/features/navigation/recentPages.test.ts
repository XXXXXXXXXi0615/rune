import { describe, expect, it } from 'vitest';
import { eligibleRecentPage, projectRecentPages, rememberRecentPage, RECENT_PAGE_IDS, type RecentPageRecord } from './recentPages';
import { useRuneUtilityStore } from '@/store/useRuneUtilityStore';
describe('recent root pages', () => {
  it('accepts only exact registry roots', () => {
    for (const route of ['/', '/music', '/chat', '/calendar', '/settings', '/tidewatch']) expect(eligibleRecentPage(route)).toBeTruthy();
    for (const route of ['/music/listen/private', '/chat/private', '/settings/about', '/objects', '/music?q=secret', '//evil.test', 'javascript:alert(1)']) expect(eligibleRecentPage(route)).toBeUndefined();
  });
  it('deduplicates StrictMode visits and bounds MRU by identities', () => {
    let rows: RecentPageRecord[] = [];
    RECENT_PAGE_IDS.forEach((id, index) => { rows = rememberRecentPage(rows, id, index, 100); });
    expect(rows).toHaveLength(6);
    expect(rememberRecentPage(rows, 'tidewatch', 9, 500)).toBe(rows);
    rows = rememberRecentPage(rows, 'home', 10, 500);
    expect(rows[0].routeIdentity).toBe('home'); expect(new Set(rows.map(r => r.routeIdentity)).size).toBe(6);
    expect(Object.keys(rows[0]).sort()).toEqual(['lastVisitOrder', 'lastVisitedAt', 'routeIdentity']);
    expect(projectRecentPages(rows, '/')[0]).toMatchObject({ to: '/', isCurrent: true });
  });
  it('keeps one mutually exclusive nonpersisted UI owner, and dismissal is idempotent', () => {
    const s = useRuneUtilityStore; s.getState().resetSession(); s.getState().rememberPage('music');
    s.getState().openLauncher(); s.getState().openSwitcher(); expect(s.getState().open).toBe(false);
    s.getState().dismissPage('music'); s.getState().dismissPage('music'); expect(s.getState().recentPages).toEqual([]);
    s.getState().closeSwitcher(); s.getState().openSwitcher(); expect(s.getState().recentPages).toEqual([]);
    s.getState().resetSession(); expect(s.getState().switcherOpen).toBe(false);
  });
});
