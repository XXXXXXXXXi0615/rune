import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

async function waitForFonts(page: Page) { await page.evaluate(async()=>{ await document.fonts.ready; }); }

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];
// Calendar C2 retired the 結算 rail surface.
const UTILITIES = ['日程', '紀念日', '生活'];
/** Phone frames present the Day Inspector in a sheet; ≥1024 viewports dock it. */
const SHEET_WIDTHS = new Set([360, 390, 430]);

async function boot(page: Page, viewport = VIEWPORTS[1], reducedMotion: 'no-preference' | 'reduce' = 'no-preference') {
  const errors = { console: [] as string[], page: [] as string[] };
  await page.addInitScript(() => {
    (window as Window & { __calendarUnhandled?: string[] }).__calendarUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __calendarUnhandled?: string[] }).__calendarUnhandled?.push(String(event.reason)));
  });
  page.on('console', (message) => { if (message.type() === 'error') errors.console.push(message.text()); });
  page.on('pageerror', (error) => errors.page.push(error.message));
  await page.emulateMedia({ reducedMotion });
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-09-12', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  return errors;
}

function intersects(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

async function canonicalSnapshot(page: Page) {
  return page.evaluate(() => Object.fromEntries(['lunartide_data', 'lunartide-health-v1', 'lunartide-hydration-v1', 'lunartide_period_records_v1', 'lunartide_exchange_rates_v2'].map((key) => [key, localStorage.getItem(key)])));
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: calendar-first rail and shared inspector geometry`, async ({ page }, testInfo) => {
    const errors = await boot(page, viewport);
    const canonicalBefore = await canonicalSnapshot(page);
    await expect(page.locator('.calendar-workspace-tabs')).toHaveCount(0);
    await expect(page.getByTestId('calendar-notebook')).toHaveCount(0);
    await expect(page.locator('.timehub-calendar-card')).toBeVisible();
    let rail = page.getByRole('navigation', { name: '日曆工具' });
    if (!SHEET_WIDTHS.has(viewport.width)) {
      await expect(rail.getByRole('button')).toHaveCount(UTILITIES.length);
      expect(await rail.getByRole('button').allTextContents()).toEqual(UTILITIES);
      const targets = await rail.getByRole('button').evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return [box.width, box.height]; }));
      expect(targets.every(([width, height]) => width >= 44 && height >= 44)).toBe(true);
    }
    if (viewport.width === 390 || viewport.width === 1440) { await waitForFonts(page); await page.screenshot({ path: `e2e/screenshots/calendar-3a-default-${viewport.width}-${testInfo.project.name}.png` }); }

    if (SHEET_WIDTHS.has(viewport.width)) {
      // Compact frame: date selection opens the shared Inspector as a dialog.
      await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
      for (const [label, workspace] of [['生活', 'life-workspace']] as const) {
        await page.locator('.cal-day[aria-pressed="true"]').click();
        rail = page.getByRole('navigation', { name: '日曆工具' });
        await rail.getByRole('button', { name: label }).click();
        const sheet = page.locator('.mobile-shell-overlay--dialog.calendar-inspector-modal');
        await expect(sheet).toBeVisible();
        const panel = sheet.getByTestId('calendar-utility-panel');
        await expect(panel).toHaveAttribute('data-presentation', 'modal');
        await expect(panel.getByTestId(workspace)).toBeVisible();
        await page.waitForTimeout(260);
        if (viewport.width === 390) { await waitForFonts(page); await page.screenshot({ path: `e2e/screenshots/calendar-3a-life-${viewport.width}-${testInfo.project.name}.png` }); }
        await panel.getByRole('button', { name: `關閉${label}面板` }).click();
        await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
        await expect(page.locator('.cal-day[aria-pressed="true"]')).toBeFocused();
      }
    } else {
      // Docked workspace: one persistent inspector pane, in-place mode switching.
      const panel = page.getByTestId('calendar-utility-panel');
      await expect(panel).toBeVisible();
      await expect(panel).toHaveAttribute('data-presentation', 'docked');
      await expect(panel.locator('[data-calendar-utility]').last()).toHaveAttribute('data-calendar-utility', 'schedule');
      await panel.evaluate((node) => { node.dataset.instanceProof = 'shared-calendar-shell'; });
      for (const [label, workspace] of [['生活', 'life-workspace']] as const) {
        await rail.getByRole('button', { name: label }).click();
        await expect(panel).toHaveAttribute('data-instance-proof', 'shared-calendar-shell');
        await expect(panel.getByTestId(workspace)).toBeVisible();
        await page.waitForTimeout(260);
        if (viewport.width === 1440) { await waitForFonts(page); await page.screenshot({ path: `e2e/screenshots/calendar-3a-life-${viewport.width}-${testInfo.project.name}.png` }); }
      }
      // A docked inspector is a persistent workspace pane — Escape must not tear it down.
      await page.keyboard.press('Escape');
      await expect(panel).toBeVisible();
      await expect(panel.locator('[data-calendar-utility]').last()).toHaveAttribute('data-calendar-utility', 'life');
    }

    if (SHEET_WIDTHS.has(viewport.width)) {
      // Re-open the sheet so the cross-presentation checks below run against a live panel.
      await page.locator('.cal-day[aria-pressed="true"]').click();
      await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '生活' }).click();
      await expect(page.getByTestId('calendar-utility-panel')).toBeVisible();
    }

    expect(await page.evaluate(() => ({ horizontal: document.documentElement.scrollWidth - document.documentElement.clientWidth, bodyTop: document.body.scrollTop, documentTop: document.documentElement.scrollTop }))).toEqual({ horizontal: 0, bodyTop: 0, documentTop: 0 });
    const panel = page.getByTestId('calendar-utility-panel');
    expect(await panel.locator('.calendar-utility-panel__body').evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    const dock = page.locator('.mobile-tab-bar');
    if (await dock.isVisible()) {
      const panelBox = await panel.boundingBox();
      const dockBox = await dock.boundingBox();
      expect(panelBox).not.toBeNull(); expect(dockBox).not.toBeNull();
      const panelBottom = await page.evaluate(() => {
        const node = document.querySelector('[data-testid="calendar-utility-panel"]') as HTMLElement;
        const body = node?.querySelector('.calendar-utility-panel__body') as HTMLElement;
        return Math.max(node.getBoundingClientRect().bottom, body ? body.getBoundingClientRect().bottom : 0);
      });
      expect(panelBottom).toBeLessThanOrEqual(dockBox!.y + 1);
    }
    const rune = page.getByTestId('route-status-island');
    if (await rune.isVisible().catch(() => false)) {
      const runeBox = await rune.boundingBox();
      const actionBoxes = await panel.locator('button:visible, a:visible').evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
      expect(actionBoxes.some((box) => intersects(runeBox!, box))).toBe(false);
    }
    await waitForFonts(page);
    await page.screenshot({ path: `e2e/screenshots/calendar-3a-life-${viewport.width}-${testInfo.project.name}.png` });
    expect(await canonicalSnapshot(page)).toEqual(canonicalBefore);
    expect(errors.console).toEqual([]); expect(errors.page).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __calendarUnhandled?: string[] }).__calendarUnhandled ?? [])).toEqual([]);
  });
}

test('all utilities toggle through the sheet, legacy queries hydrate, and reduced motion keeps the same behavior', async ({ page }) => {
  const errors = await boot(page, VIEWPORTS[1], 'reduce');
  for (const label of UTILITIES) {
    await page.locator('.cal-day[aria-pressed="true"]').click();
    const rail = page.getByRole('navigation', { name: '日曆工具' });
    const panel = page.getByTestId('calendar-utility-panel');
    await expect(panel).toBeVisible();
    if (label !== '日程') await rail.getByRole('button', { name: label }).click();
    await expect(panel).toHaveAttribute('data-presentation', 'modal');
    await panel.getByRole('button', { name: `關閉${label}面板` }).click();
    await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
    await expect(page.locator('.cal-day[aria-pressed="true"]')).toBeFocused();
  }
  for (const [query, utility] of [['view=body', 'schedule'], ['view=anniversary', 'anniversary'], ['view=canvas', 'schedule'], ['tab=countdowns', 'schedule']] as const) {
    await page.goto(`/calendar?date=2026-09-12&${query}`, { waitUntil: 'commit' });
    await expect(page.getByTestId('calendar-utility-panel').locator('[data-calendar-utility]').last()).toHaveAttribute('data-calendar-utility', utility);
    if (query === 'view=body') await expect(page).toHaveURL(/view=schedule/);
  }
  await page.goto('/calendar?date=2026-09-12&view=diet', { waitUntil: 'commit' });
  await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
  await page.goto('/calendar?date=2026-09-12&view=life&sub=ledger', { waitUntil: 'commit' });
  await expect(page.getByTestId('calendar-utility-panel').getByTestId('life-workspace')).toBeVisible();
  await expect(page.getByTestId('calendar-utility-panel')).toContainText('生命週期');
  await expect(page.getByTestId('calendar-utility-panel')).not.toContainText('潮汐账本');
  expect(errors.console).toEqual([]); expect(errors.page).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __calendarUnhandled?: string[] }).__calendarUnhandled ?? [])).toEqual([]);
});
