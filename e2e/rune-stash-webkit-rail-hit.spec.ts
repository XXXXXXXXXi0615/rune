import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/** WebKit desktop rail hit-testing regression (Phase 0.1A):
 *  Every visible rail tab must be the elementFromPoint hit target at its own
 *  center — no ghost geometry — and clicking it must switch the category. */
const RAIL_TABS = ['全部', '收藏', '色彩', '顏文字', '符號', '文字'];

async function boot(page: Page) {
  await page.route('**/*', (r) => { const u = r.request().url(); if (u.includes('fonts.g')) return r.abort(); return r.continue(); });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [
      { id: 'c1', type: 'color', title: 'A', value: '#F4E9DC', tags: [], favorite: false, createdAt: 1, updatedAt: 1 },
      { id: 'k1', type: 'kaomoji', title: 'K', value: '( ˶ˆᗜˆ˵ )', tags: [], favorite: true, createdAt: 2, updatedAt: 2 },
    ] }, version: 1 }));
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/stash', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId('rune-stash-page')).toBeVisible();
  await expect(page.locator('.stash-tabs')).toBeVisible();
}

test('WebKit desktop: every rail tab is the hit target at its center and is clickable', async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit', 'regression targets the WebKit desktop paint/hit divergence');
  await boot(page);
  for (const name of RAIL_TABS) {
    const tab = page.getByRole('tab', { name, exact: true });
    const geometry = await tab.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return { count: document.querySelectorAll('[role="tab"]').length, w: Math.round(rect.width), h: Math.round(rect.height), x: Math.round(rect.x), hitSelf: hit === el || (hit !== null && el.contains(hit)) };
    });
    expect(geometry.w, `${name} valid width`).toBeGreaterThan(20);
    expect(geometry.h, `${name} valid height`).toBeGreaterThan(20);
    expect(geometry.hitSelf, `${name} center belongs to the tab`).toBe(true);
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
  await page.screenshot({ path: 'e2e/screenshots/rune-stash-webkit-rail-hit-1280-light.png', fullPage: false });
});
