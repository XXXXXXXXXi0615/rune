import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const viewports = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

async function open(page: Page, route = '/') {
  await unlockWithDefaults(page);
  await page.goto(route);
  await prepareInteractiveApp(page);
}

async function effectiveInset(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;height:var(--dock-effective-inset);visibility:hidden';
    document.querySelector('#app')?.append(probe);
    const value = probe.getBoundingClientRect().height;
    probe.remove();
    return value;
  });
}

for (const viewport of viewports) {
  test(`${viewport.width}x${viewport.height} dock uses one expanded/collapsed owner`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(viewport);
    await open(page);

    const dock = page.getByTestId('mobile-dock-host');
    const expanded = dock.locator('.mobile-tab-bar');
    await expect(expanded).toBeVisible();
    await expect(expanded.locator('[data-tab-id]')).toHaveCount(5);
    await expect(expanded.locator('[data-tab-id="more"]')).toHaveCount(0);
    await expect(expanded.locator('[data-tab-id="chat"] img')).toHaveCount(1);
    const expandedInset = await effectiveInset(page);

    await expanded.getByRole('button', { name: '收合導覽列' }).click();
    const reveal = dock.getByRole('button', { name: '展開導覽列' });
    await expect(expanded).toHaveCount(0);
    await expect(reveal).toBeVisible();
    await expect(reveal).toBeFocused();
    const revealBox = await reveal.boundingBox();
    expect(revealBox?.width).toBeGreaterThanOrEqual(44);
    expect(revealBox?.height).toBeGreaterThanOrEqual(44);
    expect(await effectiveInset(page)).toBeLessThan(expandedInset);
    await expect(page.locator('#app')).toHaveAttribute('data-dock-collapsed', 'true');
    await expect(dock.locator('img[src*="rune-chat-moon-orb"]')).toHaveCount(0);

    await reveal.press('Enter');
    await expect(expanded).toBeVisible();
    await expect(expanded.getByRole('button', { name: '收合導覽列' })).toBeFocused();
    await expect(page.locator('#app')).toHaveAttribute('data-dock-collapsed', 'false');
    for (const theme of ['light', 'dark']) {
      await page.evaluate((nextTheme) => document.documentElement.dataset.theme = nextTheme, theme);
      await expanded.getByRole('button', { name: '收合導覽列' }).click();
      await expect(reveal).toBeVisible();
      await reveal.click();
      await expect(expanded).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('collapse uses the existing Dock preference owner and fresh state defaults expanded', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/calendar');
  await page.getByRole('button', { name: '收合導覽列' }).click();
  await expect(page.getByRole('button', { name: '展開導覽列' })).toBeVisible();

  for (const route of ['/music', '/calendar', '/chat', '/settings']) {
    await page.evaluate((nextRoute) => {
      window.history.pushState({}, '', nextRoute);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, route);
    await prepareInteractiveApp(page);
    await expect(page.getByRole('button', { name: '展開導覽列' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }

  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByRole('button', { name: '展開導覽列' })).toBeVisible();

  await page.evaluate(() => localStorage.removeItem('lunartide-dock-preferences'));
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('.mobile-tab-bar')).toBeVisible();
});

test('light, dark and reduced motion preserve compact reveal geometry', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 932 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((nextTheme) => document.documentElement.dataset.theme = nextTheme, theme);
    await page.getByRole('button', { name: '收合導覽列' }).click();
    const reveal = page.getByRole('button', { name: '展開導覽列' });
    await expect(reveal).toBeVisible();
    const style = await reveal.evaluate((node) => ({ pointerEvents: getComputedStyle(node).pointerEvents, transition: getComputedStyle(node).transitionDuration }));
    expect(style.pointerEvents).toBe('auto');
    expect(parseFloat(style.transition) || 0).toBeLessThanOrEqual(.1);
    await reveal.click();
  }
});
