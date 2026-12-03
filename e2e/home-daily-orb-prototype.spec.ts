import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Rune Daily Orb — isolated prototype acceptance.
 * No production route, store, storage key or check-in write is involved.
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-home-daily-orb-prototype');
mkdirSync(EVIDENCE, { recursive: true });

const VIEWPORTS = [[320, 720], [360, 800], [390, 844], [430, 932], [1440, 900]] as const;

async function open(page: Page, query: string) {
  await page.goto(`/home-daily-orb-prototype.html?${query}`);
  await page.getByTestId('daily-orb').waitFor();
  await page.waitForTimeout(150);
}

test('A · unsigned orb opens the compact sheet, simulates signing and stays success', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'chrome=1&palette=light&variant=a&state=unsigned');
  const orb = page.getByTestId('daily-orb');
  expect(['(╹▽╹)', '(｡•ᴗ•｡)', '(≧▽≦)']).toContain((await page.getByTestId('orb-face').innerText()).trim());
  await expect(page.getByTestId('orb-label-sr')).toHaveText('未簽到');

  await orb.click();
  await expect(page.getByTestId('orb-dialog')).toBeVisible();
  await expect(page.getByTestId('orb-dialog')).toContainText('今天還沒報備');
  await page.getByTestId('orb-simulate').click();
  await expect(page.getByTestId('orb-root')).toHaveAttribute('data-orb-state', 'signing');
  await expect(page.getByTestId('orb-dialog').getByRole('button', { name: '報備中…' })).toBeDisabled();
  await expect(page.getByTestId('orb-root')).toHaveAttribute('data-orb-state', 'checked', { timeout: 5_000 });
  await expect(page.getByTestId('orb-dialog')).toContainText('今天已完成');
  await page.screenshot({ path: path.join(EVIDENCE, `A-checked-dialog-390-${testInfo.project.name}.png`), animations: 'disabled' });
  await page.getByTestId('orb-done-close').click();
  await expect(page.getByTestId('orb-label-sr')).toHaveText('今日已簽到');
  await expect(orb).toHaveAttribute('data-state', 'checked');

  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys.filter((key) => /orb|check-?in|daily/i.test(key))).toEqual([]);
});

test('B · failure stays failed, retry is explicit, unknown is neutral', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'chrome=1&palette=light&variant=a&state=unsigned');
  await page.getByTestId('orb-fail-next').check();
  await page.getByTestId('daily-orb').click();
  await page.getByTestId('orb-simulate').click();
  await expect(page.getByTestId('orb-root')).toHaveAttribute('data-orb-state', 'error', { timeout: 5_000 });
  await expect(page.getByTestId('orb-dialog')).toContainText('這次沒有完成');
  await expect(page.getByTestId('orb-dialog')).toContainText('沒有寫入成功');
  await page.getByTestId('orb-retry').click();
  await expect(page.getByTestId('orb-root')).toHaveAttribute('data-orb-state', 'checked', { timeout: 5_000 });
  await page.getByTestId('orb-done-close').click();

  await page.getByTestId('orb-reset').click();
  await page.getByTestId('orb-state-unknown').click();
  await expect(page.getByTestId('orb-label-sr')).toHaveText('資料未就緒');
  await page.getByTestId('daily-orb').click();
  await expect(page.getByTestId('orb-dialog')).toContainText('資料還沒準備好');
  await page.getByTestId('orb-unknown-retry').click();
  await expect(page.getByTestId('orb-root')).toHaveAttribute('data-orb-state', 'unsigned');
});

test('C · variant B adds the external label; variant A keeps only the SR label', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'chrome=1&palette=light&variant=a&state=unsigned');
  await expect(page.getByTestId('orb-label')).toHaveCount(0);
  await page.getByTestId('orb-variant-b').click();
  await expect(page.getByTestId('orb-label')).toHaveText('未簽到');
  await page.screenshot({ path: path.join(EVIDENCE, `C-variant-b-390-${testInfo.project.name}.png`), animations: 'disabled' });
  await page.getByTestId('orb-variant-a').click();
  await expect(page.getByTestId('orb-label')).toHaveCount(0);
});

test('D · keyboard opens the dialog, Escape closes and focus returns', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'chrome=0&palette=light&variant=a&state=unsigned');
  const orb = page.getByTestId('daily-orb');
  await orb.focus();
  await expect(orb).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('orb-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('orb-dialog')).toBeHidden();
  await expect(orb).toBeFocused();
});

test('E · reduced motion disables orb and ring animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'chrome=0&palette=dark&variant=a&state=unsigned');
  const styles = await page.getByTestId('daily-orb').evaluate((node) => ({
    orb: getComputedStyle(node).animationName,
    ring: getComputedStyle(node.querySelector('.orb-orb__ring')!).animationName,
  }));
  expect(styles.orb).toBe('none');
  expect(styles.ring).toBe('none');
});

test('F · responsive coexistence matrix with the W1 strip slot and Dock', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height });
    for (const palette of ['light', 'dark', 'pearl'] as const) {
      for (const variant of ['a', 'b'] as const) {
        await open(page, `chrome=0&palette=${palette}&variant=${variant}&state=unsigned`);
        expect(page.viewportSize()).toEqual({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        const orb = (await page.getByTestId('daily-orb').boundingBox())!;
        const dock = (await page.getByTestId('orb-dock').boundingBox())!;
        const weather = (await page.getByTestId('orb-weather-slot').boundingBox())!;
        const scene = (await page.getByTestId('orb-scene').boundingBox())!;
        expect(orb.width).toBeGreaterThanOrEqual(64);
        expect(orb.height).toBeGreaterThanOrEqual(64);
        expect(orb.y + orb.height).toBeLessThanOrEqual(dock.y - 16);
        expect(orb.y).toBeGreaterThan(weather.y + weather.height);
        expect(orb.y).toBeGreaterThan(scene.y + scene.height);
        expect(orb.x).toBeGreaterThanOrEqual(0);
        expect(orb.x + orb.width).toBeLessThanOrEqual(width + 1);
        if (variant === 'b') await expect(page.getByTestId('orb-label')).toBeVisible();
        else await expect(page.getByTestId('orb-label')).toHaveCount(0);

        const png = await page.screenshot({
          path: path.join(EVIDENCE, `matrix-${width}-${palette}-${variant}-${testInfo.project.name}.png`),
          animations: 'disabled',
          scale: 'css',
        });
        expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual({ width, height });
      }
    }
  }
});
