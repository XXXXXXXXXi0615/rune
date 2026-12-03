import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, width: number, theme: 'light' | 'dark') {
  const errors = collectErrors(page);
  const unhandled: string[] = [];
  page.on('unhandledrejection', (error) => unhandled.push(String(error)));
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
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
    test(`canonical pair capsule at ${width}px in ${theme}`, async ({ page }) => {
      const runtime = await boot(page, width, theme);
      const pair = page.getByTestId('pair-identity-capsule');
      await expect(pair).toBeVisible();
      await expect(pair).toHaveAttribute('data-connection-state', 'unknown');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByTestId('route-status-island')).toHaveCount(1);
      await expect(page.getByTestId('agent-avatar-button')).toHaveCount(1);
      await expect(page.locator('.route-status-island')).toHaveCount(1);
      await expect(pair.getByRole('img')).toHaveCount(2);
      await expect(page.getByTestId('home-presence-pill')).toHaveCount(0);
      await expect(page.locator('[data-home-widget-id="presence"]')).toHaveCount(0);
      await expect(page.getByTestId('top-utility-main')).toBeVisible();
      await expect(page.locator('.usage-ctrl-water-entry, .usage-ctrl-orb')).toHaveCount(0);
      if (width === 1440) await page.screenshot({ path: `test-results/home-status-bar-pair-${theme}-${test.info().project.name}.png` });

      const geometry = await page.evaluate(() => {
        const top = document.querySelector<HTMLElement>('.system-top-bar')!.getBoundingClientRect();
        const pair = document.querySelector<HTMLElement>('[data-testid="pair-identity-capsule"]')!.getBoundingClientRect();
        const avatars = [...document.querySelectorAll<HTMLElement>('.pair-identity-capsule__avatar')].map((node) => node.getBoundingClientRect());
        return { top: top.height, pair: pair.height, avatars: avatars.map((box) => box.height), scrollWidth: document.documentElement.scrollWidth, width: innerWidth };
      });
      expect(geometry.pair).toBeLessThanOrEqual(geometry.top);
      expect(geometry.avatars.every((height) => height >= 38 && height <= geometry.top)).toBe(true);
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width);
      expect(runtime.unhandled).toEqual([]);
      expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
    });
  }
}

test('header separates launcher, Agent profile, User profile and Daily Status entries', async ({ page }) => {
  const runtime = await boot(page, 1440, 'dark');
  const rune = page.getByTestId('route-status-island');
  await rune.click();
  await expect(page.getByRole('menu', { name: 'Rune 快捷工具' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rune).toBeFocused();

  /* Both avatars open the single unified identity editor, differing only in the
     tab it lands on (consolidation: `agent-quick-editor` retired). */
  const agent = page.getByTestId('agent-avatar-button');
  await agent.click();
  const agentEditor = page.getByRole('dialog', { name: '編輯智能體' });
  await expect(agentEditor).toHaveAttribute('data-identity-target', 'agent');
  await expect(page.getByTestId('identity-tab-agent')).toHaveAttribute('aria-selected', 'true');
  await agentEditor.getByRole('button', { name: '關閉' }).click();
  await expect(agentEditor).toHaveCount(0);
  await expect(agent).toBeFocused();

  const user = page.getByTestId('user-avatar');
  await user.click();
  const editor = page.getByRole('dialog', { name: '編輯個人資料' });
  await expect(editor).toHaveAttribute('data-identity-target', 'user');
  await expect(page.getByTestId('identity-tab-user')).toHaveAttribute('aria-selected', 'true');
  await editor.getByRole('button', { name: '關閉' }).click();
  await expect(editor).toHaveCount(0);
  await expect(user).toBeFocused();

  const report = page.getByTestId('top-utility-main');
  await report.click();
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toBeVisible();
  await expect(page.getByTestId('report-streak')).toBeVisible();
  expect(runtime.unhandled).toEqual([]);
  expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
});
