import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const NOW = new Date(2026, 9, 16, 12, 0, 0);

async function ready(page: Page, reducedMotion = false) {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': transport fixture\n\n',
  }));
  if (reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: NOW });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.evaluate(async () => {
    const tracker = await (await fetch('/src/hooks/useUsageTracker.ts')).text();
    const storePath = tracker.match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)?.[1];
    if (!storePath) throw new Error('Usage store import path not found');
    (window as typeof window & { __usage?: unknown }).__usage = (await import(storePath)).useUsageStore;
  });
  await page.evaluate(() => {
    const usage = (window as typeof window & { __usage?: { setState: (state: unknown) => void } }).__usage;
    usage?.setState({
      currentSession: null,
      dailyRecords: [
        { dateKey: '2026-10-10', totalDurationMs: 10 * 60_000, moduleDurationsMs: { chat: 10 * 60_000 } },
        { dateKey: '2026-10-11', totalDurationMs: 0, moduleDurationsMs: {} },
        { dateKey: '2026-10-12', totalDurationMs: 30 * 60_000, moduleDurationsMs: { calendar: 30 * 60_000 } },
        { dateKey: '2026-10-13', totalDurationMs: 45 * 60_000, moduleDurationsMs: { chat: 45 * 60_000 } },
        { dateKey: '2026-10-14', totalDurationMs: 60 * 60_000, moduleDurationsMs: { music: 60 * 60_000 } },
        { dateKey: '2026-10-15', totalDurationMs: 90 * 60_000, moduleDurationsMs: { chat: 90 * 60_000 } },
        { dateKey: '2026-10-16', totalDurationMs: 120 * 60_000, moduleDurationsMs: { chat: 120 * 60_000 } },
      ],
    });
  });
}

async function openHeatmap(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await dialog.locator('.dt-dock-tab[aria-label="作息"]').click();
  const section = dialog.locator('#usage-last-7-days-trigger').locator('..');
  await section.locator('.app-accordion__trigger').click();
  await expect(section).toHaveAttribute('data-open', 'true');
  const grid = section.getByRole('grid', { name: '最近七天每日使用分鐘' });
  await expect(grid).toBeVisible();
  return { dialog, section, grid };
}

for (const width of [360, 390, 430]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width}px ${theme} — seven real days, semantics, and no horizontal page overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await ready(page);
      await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
      const { dialog, grid } = await openHeatmap(page);
      await expect(grid.getByRole('gridcell')).toHaveCount(7);
      await expect(grid.locator('[data-index="6"]')).toHaveAttribute('aria-label', /120 分鐘/);
      await expect(dialog.getByText('今日 2 小時', { exact: true })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
}

test('keyboard navigation, selection, legend semantics, and reduced motion remain available', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await ready(page, true);
  const { section, grid } = await openHeatmap(page);
  const cells = grid.getByRole('gridcell');
  await grid.locator('[data-index="6"]').focus();
  await page.keyboard.press('ArrowUp');
  await expect(grid.locator('[data-index="5"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(grid.locator('[data-index="5"]')).toHaveAttribute('aria-selected', 'true');
  const legend = section.getByRole('group', { name: 'Highlight days by level' });
  await expect(legend.getByRole('button')).toHaveCount(5);
  await expect(legend.getByRole('button').first()).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
});
