import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function openRulebook(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await page.getByRole('button', { name: '查看規則簿' }).click();
  return page.getByRole('dialog', { name: '規則簿' });
}

test.describe('TIDEWATCH Phase 2C.1 Rulebook compaction', () => {
  test('預設只有摘要，設定與次要內容按需展開', async ({ page }) => {
    const errors = collectErrors(page);
    const dialog = await openRulebook(page, 390, 844);
    await expect(dialog.getByRole('region', { name: '規則摘要' })).toBeVisible();
    await expect(dialog.getByLabel('稍後處理基礎難度')).not.toBeVisible();
    await dialog.getByRole('button', { name: '展開可調設定' }).click();
    await expect(dialog.getByLabel('稍後處理基礎難度')).toBeVisible();
    await expect(dialog.getByRole('slider', { name: '規則簿後果強度' })).toBeVisible();
    await dialog.getByText('安全例外', { exact: true }).click();
    await expect(dialog.getByText('緊急狀況')).toBeVisible();
    await dialog.getByRole('button', { name: '審核紀錄' }).click();
    await expect(dialog.getByTestId('tidewatch-rulebook-review-history')).toBeVisible();
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${viewport.width} ${theme} 浮窗尺寸、內層捲動與透明材質`, async ({ page }) => {
        const errors = collectErrors(page);
        const dialog = await openRulebook(page, viewport.width, viewport.height);
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        await expect.poll(() => dialog.evaluate((element) => getComputedStyle(element).overflow)).toBe('hidden');
        const geometry = await dialog.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          const scroll = element.querySelector('.tw-rulebook-scroll') as HTMLElement;
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, maxHeight: parseFloat(style.maxHeight), background: style.backgroundColor, overflow: style.overflow, scrollOverflow: getComputedStyle(scroll).overflowY };
        });
        expect(geometry.x).toBeGreaterThanOrEqual(0);
        expect(geometry.y).toBeGreaterThanOrEqual(0);
        expect(geometry.width).toBeLessThanOrEqual(viewport.width - (viewport.width <= 600 ? 32 : 48) + 1);
        expect(geometry.height).toBeLessThanOrEqual(viewport.height * (viewport.width <= 600 ? .76 : .78) + 1);
        expect(geometry.background).toMatch(/rgba\(|\/\s*0\./);
        expect(geometry.overflow).toBe('hidden');
        expect(geometry.scrollOverflow).toBe('auto');
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        await page.screenshot({ path: `e2e/screenshots/tidewatch-phase2c1-${viewport.width}-${theme}.png`, fullPage: false });
        expect(errors.consoleErrors).toEqual([]);
        expect(errors.pageErrors).toEqual([]);
      });
    }
  }

  test('按壓、focus 與暖金 slider 都有 Rune 回饋', async ({ page, browserName }) => {
    const dialog = await openRulebook(page, 1440, 900);
    if (browserName !== 'webkit') {
      await page.keyboard.press('Tab');
      const close = dialog.getByRole('button', { name: '收起規則簿' });
      await expect(close).toBeFocused();
      expect(await close.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
    }
    const reviews = dialog.getByRole('button', { name: '審核紀錄', exact: true });
    const box = await reviews.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await expect.poll(() => reviews.evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
    await page.mouse.up();
    await dialog.getByRole('button', { name: '規則', exact: true }).click();
    await dialog.getByRole('button', { name: '展開可調設定' }).click();
    const slider = dialog.getByRole('slider', { name: '規則簿後果強度' });
    const sliderStyle = await slider.evaluate((el) => ({ appearance: getComputedStyle(el).appearance, progress: el.getAttribute('style') }));
    expect(sliderStyle.appearance).toBe('none');
    expect(sliderStyle.progress).toContain('--tw-range-progress');
  });
});
