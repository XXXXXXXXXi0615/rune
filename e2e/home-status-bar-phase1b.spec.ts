import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, width: number, theme: 'light' | 'dark') {
  const errors = collectErrors(page);
  const unhandled: string[] = [];
  page.on('unhandledrejection', (error) => unhandled.push(String(error)));
  await page.setViewportSize({ width, height: width === 1440 ? 900 : width === 430 ? 932 : width === 390 ? 844 : 800 });
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': header baseline\n\n',
  }));
  await page.addInitScript((value) => {
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return;
    const persisted = JSON.parse(raw);
    persisted.state = { ...persisted.state, theme: value };
    localStorage.setItem('lunartide_data', JSON.stringify(persisted));
  }, theme);
  await page.goto('/');
  await prepareInteractiveApp(page);
  return { errors, unhandled };
}

for (const width of [360, 390, 430, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`single Daily Status entry at ${width}px in ${theme}`, async ({ page }) => {
      const runtime = await boot(page, width, theme);
      const pair = page.getByTestId('pair-identity-capsule');
      const connection = page.getByTestId('pair-connection-glyph');
      const daily = page.getByTestId('top-utility-main');
      const themeToggle = page.locator('.home-theme-toggle');

      await expect(pair).toBeVisible();
      await expect(connection).toBeVisible();
      await expect(connection).toHaveAttribute('aria-hidden', 'true');
      await expect(connection).not.toHaveAttribute('role', 'button');
      await expect(page.getByTestId('route-status-island')).toHaveCount(1);
      await expect(page.getByTestId('agent-avatar-button')).toHaveCount(1);
      await expect(page.getByTestId('user-avatar')).toHaveCount(1);
      await expect(daily).toHaveCount(1);
      await expect(daily).toHaveAttribute('aria-label', '開啟每日狀態');
      await expect(page.locator('.usage-ctrl-water-entry, .usage-ctrl-orb')).toHaveCount(0);
      await expect(themeToggle).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      if (test.info().project.name === 'chromium' && (width === 390 || width === 1440)) {
        await page.screenshot({ path: `test-results/home-status-bar-phase1b-${width}-${theme}.png` });
      }

      const geometry = await page.evaluate(() => {
        const bar = document.querySelector<HTMLElement>('.system-top-bar')!.getBoundingClientRect();
        const pair = document.querySelector<HTMLElement>('[data-testid="pair-identity-capsule"]')!.getBoundingClientRect();
        const daily = document.querySelector<HTMLElement>('[data-testid="top-utility-main"]')!.getBoundingClientRect();
        const theme = document.querySelector<HTMLElement>('.home-theme-toggle')!.getBoundingClientRect();
        return {
          bar: { top: bar.top, bottom: bar.bottom },
          centers: [pair, daily, theme].map((box) => box.top + box.height / 2),
          daily: { width: daily.width, height: daily.height },
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(geometry.daily.width).toBeGreaterThanOrEqual(44);
      expect(geometry.daily.height).toBeGreaterThanOrEqual(44);
      expect(Math.max(...geometry.centers) - Math.min(...geometry.centers)).toBeLessThanOrEqual(2);
      expect(geometry.overflow).toBeLessThanOrEqual(0);
      expect(runtime.unhandled).toEqual([]);
      expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
    });
  }
}

test('single entry opens the canonical window and all three existing tabs', async ({ page }) => {
  const runtime = await boot(page, 1440, 'dark');
  const daily = page.getByTestId('top-utility-main');
  await daily.click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  const tab = (name: '報備' | '飲水' | '作息') => dialog.locator('.dt-dock-tab').filter({ hasText: name });
  await expect(dialog).toBeVisible();
  await expect(tab('報備')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('report-streak')).toBeVisible();
  await tab('飲水').click();
  await expect(tab('飲水')).toHaveAttribute('aria-pressed', 'true');
  await tab('作息').click();
  await expect(tab('作息')).toHaveAttribute('aria-pressed', 'true');
  // Desktop canonical window closes through Escape/outside dismissal; the
  // explicit close button belongs to the mobile sheet only.
  await page.keyboard.press('Escape');
  await expect(daily).toBeFocused();

  const rune = page.getByTestId('route-status-island');
  await rune.click();
  await expect(page.getByRole('menu', { name: 'Rune 快捷工具' })).toBeVisible();
  await page.keyboard.press('Escape');
  const agent = page.getByTestId('agent-avatar-button');
  await agent.click();
  const agentEditor = page.getByRole('dialog', { name: '編輯智能體' });
  await expect(agentEditor).toBeVisible();
  await expect(agentEditor).toHaveAttribute('data-editor-kind', 'unified');
  await agentEditor.getByRole('button', { name: '關閉' }).click();
  const user = page.getByTestId('user-avatar');
  await user.click();
  const editor = page.getByRole('dialog', { name: '編輯個人資料' });
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: '關閉' }).click();
  const themeToggle = page.locator('.home-theme-toggle');
  await themeToggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(runtime.unhandled).toEqual([]);
  expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
});
