import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];
const THEMES = ['light', 'dark'] as const;
/** Phone frames present the Day Inspector in a sheet; ≥1024 viewports dock it. */
const SHEET_WIDTHS = new Set([360, 390, 430]);

async function boot(page: Page, viewport: { width: number; height: number }, theme: typeof THEMES[number], reducedMotion: 'no-preference' | 'reduce' = 'no-preference') {
  const errors = { console: [] as string[], page: [] as string[] };
  await page.addInitScript(() => {
    (window as Window & { __calendar3bUnhandled?: string[] }).__calendar3bUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __calendar3bUnhandled?: string[] }).__calendar3bUnhandled?.push(String(event.reason)));
  });
  page.on('console', (message) => { if (message.type() === 'error') errors.console.push(message.text()); });
  page.on('pageerror', (error) => errors.page.push(error.message));
  await page.emulateMedia({ reducedMotion });
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-09-12', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible();
  return errors;
}

async function panelMaterial(page: Page) {
  return page.getByTestId('calendar-utility-panel').evaluate((node) => {
    const style = getComputedStyle(node);
    const header = node.querySelector(':scope > header') as HTMLElement;
    const body = node.querySelector('.calendar-utility-panel__body') as HTMLElement;
    const railNode = document.querySelector('.calendar-utility-rail') as HTMLElement;
    const panelRect = node.getBoundingClientRect();
    const railRect = railNode.getBoundingClientRect();
    return {
      presentation: node.getAttribute('data-presentation'),
      background: style.backgroundImage,
      blur: style.backdropFilter,
      position: style.position,
      headerHeight: header.getBoundingClientRect().height,
      bodyPadding: getComputedStyle(body).padding,
      gap: railRect.left - panelRect.right,
      width: panelRect.width,
      bottom: panelRect.bottom,
      inSheet: Boolean(node.closest('.mobile-shell-overlay--sheet')),
    };
  });
}

for (const theme of THEMES) for (const viewport of VIEWPORTS) {
  test(`${theme} ${viewport.width}x${viewport.height}: Rune glass rail, panel density and ownership`, async ({ page }, testInfo) => {
    const errors = await boot(page, viewport, theme);
    const rail = page.getByRole('navigation', { name: '日曆工具' });
    const bodyButton = rail.getByRole('button', { name: '身體' });
    if (viewport.width === 390 || viewport.width === 1440) await page.screenshot({ path: `e2e/screenshots/calendar-3b-default-${viewport.width}-${theme}-${testInfo.project.name}.png` });

    if (SHEET_WIDTHS.has(viewport.width)) {
      // Phone frame: sheet presentation, bottom-anchored, full frame width.
      await rail.getByRole('button', { name: '畫布' }).click();
      const panel = page.getByTestId('calendar-utility-panel');
      await expect(panel).toBeVisible();
      // Wait for the sheet entrance to settle (bottom-anchored) before measuring.
      await expect.poll(async () => panel.evaluate((node, height) => Math.abs(node.getBoundingClientRect().bottom - height) <= 1, viewport.height), { timeout: 3_000 }).toBe(true);
      const material = await panelMaterial(page);
      expect(material.presentation).toBe('sheet');
      expect(material.inSheet).toBe(true);
      expect(material.position).toBe('static');
      expect(material.background).toContain('linear-gradient');
      expect(material.background).toMatch(/\/ 0\.[0-9]+|rgba\([^)]*, 0\.[0-9]+\)/);
      expect(material.blur).toContain('blur(24px)');
      expect(material.headerHeight).toBeLessThanOrEqual(62);
      expect(material.bodyPadding).toBe('12px');
      expect(Math.abs(material.width - viewport.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(material.bottom - viewport.height)).toBeLessThanOrEqual(1);
      await expect(panel.locator('.calendar-day-canvas-shell')).toBeVisible();
      if (viewport.width === 390) await page.screenshot({ path: `e2e/screenshots/calendar-3b-canvas-${viewport.width}-${theme}-${testInfo.project.name}.png` });

      // Mode switching on a phone frame is close-then-open (one panel at a time).
      await panel.getByRole('button', { name: '關閉畫布面板' }).click();
      await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
      await bodyButton.click();
      await expect(panel.getByTestId('body-workspace')).toBeVisible();
      // Interact only after the entrance settles: a portaled sheet lives outside
      // `.app-main`, so clicking mid-animation makes Playwright scroll the body.
      await expect.poll(async () => panel.evaluate((node, height) => Math.abs(node.getBoundingClientRect().bottom - height) <= 1, viewport.height), { timeout: 3_000 }).toBe(true);
      if (viewport.width === 390) await page.screenshot({ path: `e2e/screenshots/calendar-3b-body-${viewport.width}-${theme}-${testInfo.project.name}.png` });
      await panel.getByRole('button', { name: '關閉身體面板' }).click();
      await rail.getByRole('button', { name: '生活' }).click();
      await expect(panel.getByTestId('life-workspace')).toBeVisible();
      await expect.poll(async () => panel.evaluate((node, height) => Math.abs(node.getBoundingClientRect().bottom - height) <= 1, viewport.height), { timeout: 3_000 }).toBe(true);
      if (viewport.width === 390) await page.screenshot({ path: `e2e/screenshots/calendar-3b-life-${viewport.width}-${theme}-${testInfo.project.name}.png` });
      expect(await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, bodyTop: document.body.scrollTop, documentTop: document.documentElement.scrollTop }))).toEqual({ overflow: 0, bodyTop: 0, documentTop: 0 });
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(rail.getByRole('button', { name: '生活' })).toBeFocused();
    } else {
      // Docked workspace: one persistent panel instance reskinned in place.
      // (C2 retired the 結算 utility — 身體 keeps the same docked contract.)
      await expect(page.getByTestId('calendar-utility-panel')).toBeVisible();
      await rail.getByRole('button', { name: '身體' }).click();
      await expect(page.getByTestId('calendar-utility-panel').getByTestId('body-workspace')).toBeVisible();
      const panel = page.getByTestId('calendar-utility-panel');
      await expect(panel).toBeVisible();
      await panel.evaluate((node) => { node.dataset.phase3bInstance = 'stable'; });
      const material = await panelMaterial(page);
      expect(material.presentation).toBe('docked');
      expect(material.background).toContain('linear-gradient');
      expect(material.background).toMatch(/\/ 0\.[0-9]+|rgba\([^)]*, 0\.[0-9]+\)/);
      expect(material.blur).toContain('blur(24px)');
      expect(material.headerHeight).toBeLessThanOrEqual(62);
      expect(material.bodyPadding).toBe('12px');
      expect(Math.abs(material.gap)).toBeLessThanOrEqual(0.5);
      expect(material.width).toBeLessThanOrEqual(380.5);
      if (viewport.width === 1440) await page.screenshot({ path: `e2e/screenshots/calendar-3b-docked-body-${viewport.width}-${theme}-${testInfo.project.name}.png` });

      await rail.getByRole('button', { name: '生活' }).click();
      await expect(panel).toHaveAttribute('data-phase3b-instance', 'stable');
      await expect(panel.getByTestId('life-workspace')).toBeVisible();
      if (viewport.width === 1440) await page.screenshot({ path: `e2e/screenshots/calendar-3b-life-${viewport.width}-${theme}-${testInfo.project.name}.png` });
      expect(await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, bodyTop: document.body.scrollTop, documentTop: document.documentElement.scrollTop }))).toEqual({ overflow: 0, bodyTop: 0, documentTop: 0 });
      const dock = page.locator('.mobile-tab-bar');
      if (await dock.isVisible()) {
        const panelBox = await panel.boundingBox(); const dockBox = await dock.boundingBox();
        expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(dockBox!.y + 1);
      }
      // Persistent pane: Escape does not tear down the docked Day Inspector.
      await page.keyboard.press('Escape');
      await expect(panel).toBeVisible();
      // The docked pane is a tab-like switcher and never steals focus into itself
      // (WebKit does not focus buttons on pointer clicks, so no rail-focus assert).
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="calendar-utility-panel"]')))).toBe(false);
    }
    expect(errors.console).toEqual([]); expect(errors.page).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __calendar3bUnhandled?: string[] }).__calendar3bUnhandled ?? [])).toEqual([]);
  });
}

test('reduced motion uses opacity without geometry morph', async ({ page }) => {
  await boot(page, VIEWPORTS[1], 'dark', 'reduce');
  await page.getByRole('button', { name: '生活' }).click();
  const panel = page.getByTestId('calendar-utility-panel');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((node) => ({ clipPath: getComputedStyle(node).clipPath, transition: getComputedStyle(node).transitionDuration }))).toEqual({ clipPath: 'none', transition: '0.1s' });
});
