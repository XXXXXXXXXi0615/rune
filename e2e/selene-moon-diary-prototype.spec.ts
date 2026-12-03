import { expect, test, type Page } from '@playwright/test';

const url = '/selene-moon-diary-prototype.html';

async function openPrototype(page: Page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await page.goto(url);
  await expect(page.getByRole('main', { name: 'Selene 月光手帳隔離原型' })).toBeVisible();
}

test.describe('Selene moon diary isolated prototype', () => {
  test('keeps production storage untouched and exposes the first-view story', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('selene-prototype-sentinel', 'keep');
      sessionStorage.setItem('selene-prototype-session-sentinel', 'keep');
    });
    await openPrototype(page);

    await expect(page.getByText('SYNTHETIC FIXTURE')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Selene' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /第 12 天 · 卵泡期/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '記一下今天' })).toBeVisible();

    const state = await page.evaluate(() => ({
      localKeys: Object.keys(localStorage),
      sessionKeys: Object.keys(sessionStorage),
      localSentinel: localStorage.getItem('selene-prototype-sentinel'),
      sessionSentinel: sessionStorage.getItem('selene-prototype-session-sentinel'),
    }));
    expect(state.localKeys).toEqual(['selene-prototype-sentinel']);
    expect(state.sessionKeys).toEqual(['selene-prototype-session-sentinel']);
    expect(state.localSentinel).toBe('keep');
    expect(state.sessionSentinel).toBe('keep');
  });

  test('switches both visual directions and light/dark without losing function', async ({ page }) => {
    await openPrototype(page);
    await page.getByRole('button', { name: '更多' }).click();
    await page.getByRole('button', { name: 'Moonlit Letter' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-selene-variant', 'letter');
    await page.getByRole('button', { name: '切換至深色模式' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('button', { name: '記一下今天' })).toBeEnabled();
    await page.getByRole('button', { name: 'Strawberry Moon' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-selene-variant', 'strawberry');
  });

  test('supports period and feeling records, deselection, retained draft and focus return', async ({ page }) => {
    await openPrototype(page);
    const opener = page.getByRole('button', { name: '記一下今天' });
    await opener.click();
    await expect(page.getByRole('dialog', { name: 'Selene · 記一下' })).toBeVisible();
    await expect(page.getByRole('button', { name: '關閉記錄' })).toBeFocused();

    const lightFlow = page.getByRole('button', { name: '輕', exact: true });
    await lightFlow.click();
    await expect(lightFlow).toHaveAttribute('aria-pressed', 'true');
    await lightFlow.click();
    await expect(lightFlow).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: '中', exact: true }).click();

    await page.getByRole('tab', { name: '今天的感受' }).click();
    await page.getByRole('button', { name: '疲倦' }).click();
    await page.getByPlaceholder('留一句給今天的自己').fill('合成測試草稿');
    await page.getByRole('tab', { name: '經期' }).click();
    await page.getByRole('tab', { name: '今天的感受' }).click();
    await expect(page.getByPlaceholder('留一句給今天的自己')).toHaveValue('合成測試草稿');
    await expect(page.getByRole('button', { name: '疲倦' })).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Selene · 記一下' })).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test('keeps failed save editable and gates unreviewed medical copy', async ({ page }) => {
    await openPrototype(page);
    await page.getByRole('button', { name: '更多' }).click();
    await page.getByLabel('原型狀態').selectOption('error');
    await page.getByRole('button', { name: '記一下今天' }).click();
    await page.getByRole('button', { name: '點滴' }).click();
    await page.getByRole('button', { name: '記下開始' }).click();
    await expect(page.getByRole('alert')).toContainText('內容仍留在這裡');
    await expect(page.getByRole('button', { name: '點滴' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '關閉記錄' }).click();

    await page.getByRole('button', { name: /Selene 月亮小圖鑑/ }).click();
    await expect(page.getByText('內容準備中').first()).toBeVisible();
    await page.getByRole('button', { name: /什麼時候可以去看醫生/ }).click();
    await expect(page.getByText('醫療內容需由 Owner')).toBeVisible();
    await expect(page.getByText('尚未核准')).toBeVisible();
  });

  test('covers unknown, ongoing, completed, successful save and history edit states', async ({ page }) => {
    await openPrototype(page);
    await page.getByRole('button', { name: '更多' }).click();
    const scenario = page.getByLabel('原型狀態');
    await scenario.selectOption('unknown');
    await expect(page.getByText('月亮正在認識你')).toBeVisible();
    await scenario.selectOption('ongoing');
    await expect(page.getByRole('heading', { name: /第 2 天 · 月經期/ })).toBeVisible();
    await scenario.selectOption('completed');
    await expect(page.getByRole('heading', { name: /第 22 天 · 黃體期/ })).toBeVisible();
    await page.getByRole('button', { name: '更多' }).click();

    await page.getByRole('button', { name: /11月16日 – 11月17日/ }).click();
    await expect(page.getByRole('dialog', { name: 'Selene · 記一下' })).toBeVisible();
    await expect(page.getByRole('button', { name: /2026 年 11 月 16 日/ })).toBeVisible();
    await page.getByRole('button', { name: '關閉記錄' }).click();

    await page.getByRole('button', { name: '記一下今天' }).click();
    const none = page.getByRole('button', { name: '無', exact: true });
    await expect(none).toHaveAttribute('aria-pressed', 'false');
    await none.click();
    await expect(none).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '記下開始' }).click();
    await expect(page.getByRole('dialog', { name: 'Selene · 記一下' })).toHaveCount(0);
    await expect(page.getByText('內容準備中').first()).toBeVisible();
  });

  for (const viewport of [
    { width: 320, height: 800 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 1440, height: 900 },
  ]) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${viewport.width}px ${theme} has no horizontal overflow`, async ({ page }) => {
        await openPrototype(page, viewport.width, viewport.height);
        if (theme === 'dark') await page.getByRole('button', { name: '切換至深色模式' }).click();
        const geometry = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          recordBottom: document.querySelector('.primary-record')?.getBoundingClientRect().bottom ?? 0,
          viewportHeight: innerHeight,
        }));
        expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth);
        if (viewport.width <= 430) expect(geometry.recordBottom).toBeLessThanOrEqual(geometry.viewportHeight);
      });
    }
  }

  test('reduced motion disables ambient stars and preserves controls', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPrototype(page);
    await expect(page.locator('.ambient-stars')).toHaveCSS('display', 'none');
    await page.getByRole('button', { name: '記一下今天' }).click();
    await expect(page.getByRole('dialog', { name: 'Selene · 記一下' })).toBeVisible();
  });
});
