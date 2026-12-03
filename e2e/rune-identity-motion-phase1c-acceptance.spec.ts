import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const evidenceDir = path.resolve('docs/reports/evidence/rune-identity-motion-phase1c');

async function boot(page: Page, theme: 'light' | 'dark' = 'dark') {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: ': identity motion phase 1c\n\n',
  }));
  await page.addInitScript((value) => {
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return;
    const persisted = JSON.parse(raw);
    persisted.state = {
      ...persisted.state,
      theme: value,
      userName: '島鄉',
      profile: { displayName: '島鄉', avatarInitial: '島', avatarColor: 'user', status: '', signature: 'Moonlit profile', bio: '' },
      partner: { id: 'agent-default', name: 'agent', displayName: '智能體', avatarInitial: '智', avatarColor: 'char', status: '', bio: '', personalityNote: '克制、溫柔。', signature: '' },
    };
    localStorage.setItem('lunartide_data', JSON.stringify(persisted));
  }, theme);
  await page.goto('http://127.0.0.1:5173/');
  await prepareInteractiveApp(page);
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.locator('.home-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
  return errors;
}

async function recordDesktop(browser: Browser, projectName: string) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: evidenceDir, size: { width: 1440, height: 900 } },
  });
  const page = await context.newPage();
  const video = page.video();
  const errors = await boot(page, 'dark');

  await page.getByTestId('user-avatar').click();
  await page.getByTestId('profile-popover-user').click();
  let panel = page.locator('.uid-panel');
  await expect(panel).toHaveAttribute('data-motion-phase', 'open');
  await expect(page.getByTestId('identity-motion-card')).toContainText('島鄉');
  await expect(page.getByTestId('identity-card-title')).toHaveText('我的資料');
  await page.locator('#uid-pane-user input[type="text"]').fill('島鄉已保存');
  await page.locator('#uid-pane-user button[type="submit"]').click();
  await expect(panel).toHaveAttribute('data-motion-phase', 'closing');
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('user-avatar')).toBeFocused();

  await page.getByTestId('agent-avatar-button').click();
  await page.getByTestId('profile-popover-agent').click();
  panel = page.locator('.uid-panel');
  await expect(panel).toHaveAttribute('data-motion-phase', 'open');
  await expect(page.getByTestId('identity-motion-card')).toContainText('智能體');
  await expect(page.getByTestId('identity-card-title')).toHaveText('智能體');
  await page.locator('#uid-pane-agent input[type="text"]').fill('Phase 1C dirty draft');
  await page.locator('#uid-pane-agent').getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: '未儲存的修改' })).toBeVisible();
  await page.getByRole('button', { name: '繼續編輯' }).click();
  await expect(page.locator('#uid-pane-agent input[type="text"]')).toHaveValue('Phase 1C dirty draft');
  await page.locator('#uid-pane-agent').getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '捨棄修改' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('agent-avatar-button')).toBeFocused();

  await page.getByTestId('user-avatar').click();
  await page.getByTestId('profile-popover-user').click();
  panel = page.locator('.uid-panel');
  await expect(panel).toHaveAttribute('data-motion-phase', 'opening');
  await page.getByRole('button', { name: '關閉' }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
    button.click();
  });
  await expect(panel).toHaveAttribute('data-motion-phase', 'closing');
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('user-avatar')).toBeFocused();

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors.filter(text => !/ERR_|Could not connect|Importing a module script failed/.test(text))).toEqual([]);
  await context.close();
  await video?.saveAs(path.join(evidenceDir, `${projectName}-desktop-open-close.webm`));
}

test.describe('Rune Identity Motion Phase 1C runtime acceptance', () => {
  test('real production editor records open, save, dirty cancel, reverse close and focus return', async ({ browser }, testInfo) => {
    mkdirSync(evidenceDir, { recursive: true });
    await recordDesktop(browser, testInfo.project.name);
  });

  for (const width of [360, 390, 430, 1440] as const) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${width}px ${theme}: real viewport has recognizable identity and no clipping`, async ({ page }, testInfo) => {
        mkdirSync(evidenceDir, { recursive: true });
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
        const errors = await boot(page, theme);
        await page.getByTestId('agent-avatar-button').click();
        await page.getByTestId('profile-popover-agent').click();
        const panel = page.locator('.uid-panel');
        await expect(panel).toHaveAttribute('data-motion-phase', 'open');
        await expect(page.getByTestId('identity-motion-card')).toContainText('智能體');

        const layout = await page.evaluate(() => {
          const box = (selector: string) => {
            const rect = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
            return { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: rect.width, height: rect.height };
          };
          return {
            viewport: { width: innerWidth, height: innerHeight },
            documentOverflow: document.documentElement.scrollWidth - innerWidth,
            panel: box('.uid-panel'),
            head: box('.uid-head'),
            card: box('.uid-motion-card'),
            stage: box('.uid-motion-stage'),
            input: box('#uid-pane-agent input[type="text"]'),
            footer: box('#uid-pane-agent .uid-footer'),
          };
        });

        expect(layout.documentOverflow).toBeLessThanOrEqual(0);
        expect(layout.panel.left).toBeGreaterThanOrEqual(0);
        expect(layout.panel.right).toBeLessThanOrEqual(layout.viewport.width);
        expect(layout.panel.top).toBeGreaterThanOrEqual(0);
        expect(layout.panel.bottom).toBeLessThanOrEqual(layout.viewport.height);
        expect(layout.card.top).toBeGreaterThanOrEqual(layout.stage.top);
        expect(layout.card.bottom).toBeLessThanOrEqual(layout.stage.bottom);
        expect(layout.card.bottom).toBeLessThanOrEqual(layout.input.top);
        expect(layout.footer.bottom).toBeLessThanOrEqual(layout.panel.bottom + 1);

        await page.screenshot({
          path: path.join(evidenceDir, `${testInfo.project.name}-${width}-${theme}.png`),
          fullPage: false,
        });

        if (width === 390) {
          await page.locator('#uid-pane-agent input[type="text"]').focus();
          await page.setViewportSize({ width, height: 620 });
          await expect(panel).toHaveAttribute('data-motion-phase', 'open');
          await expect(page.getByTestId('identity-motion-card')).toHaveCount(1);
        }
        expect(errors.pageErrors).toEqual([]);
        expect(errors.consoleErrors.filter(text => !/ERR_|Could not connect|Importing a module script failed/.test(text))).toEqual([]);
      });
    }
  }
});
