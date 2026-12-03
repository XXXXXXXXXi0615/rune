import { test, expect, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function openRoom(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('home-map-entry').click();
  await expect(page.getByTestId('moonlit-room')).toBeVisible();
  await expect(page.getByTestId('moonlit-room')).toHaveAttribute('data-art-state', 'ready', { timeout: 15000 });
}

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`room ${w}`, async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await openRoom(page, w, h);
    await page.waitForTimeout(500);
    console.log(`GEO${w} ` + JSON.stringify(await page.evaluate(() => {
      const box = (sel: string) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
      return {
        overlay: box('.map-overlay-inner'), stage: box('.moonlit-room__stage'), scene: box('.moonlit-room__scene'),
        art: box('.moonlit-room__art'), rune: box('.moonlit-room__rune'),
        scrollW: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        cursor: getComputedStyle(document.querySelector('.moonlit-room__stage')!).cursor,
      };
    })));
    await page.screenshot({ path: `/tmp/moonlit-${w}.png` });
    expect(errors.pageErrors).toEqual([]);
    console.log(`ERR${w} ` + JSON.stringify(errors.consoleErrors.slice(0, 4)));
    expect(errors.consoleErrors).toEqual([]);
    void testInfo;
  });
}
