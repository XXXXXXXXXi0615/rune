import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const LAYOUT_KEY = 'lunartide-home-widget-layout-v1';
const PRESENCE_KEY = 'lunartide-home-presence-layout-v1';

async function openHome(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('home-widget-stack')).toBeVisible();
}

test('v6 freeform and Presence placement migrate once into the semantic owner', async ({ page }) => {
  await page.addInitScript(({ layoutKey, presenceKey }) => {
    if (sessionStorage.getItem('home-layout-v6-seeded')) return;
    sessionStorage.setItem('home-layout-v6-seeded', '1');
    localStorage.setItem(layoutKey, JSON.stringify({ version: 6, state: {
      desktop: [
        { widgetId: 'home-checkin', x: 8, y: 8, w: 12, h: 9, size: 'small', hidden: true, order: 0 },
        { widgetId: 'home-lunaris', x: 0, y: 1, w: 2, h: 7, size: 'small', hidden: true, order: 1 },
        { widgetId: 'home-moonlex', x: 999, y: 999, w: 99, h: 99, size: 'full', hidden: false, order: 2 },
      ],
      tablet: [], mobile: [], schemaVersion: 6, version: 6, layoutMode: 'free', userEdited: true,
    } }));
    localStorage.setItem(presenceKey, JSON.stringify({ version: 1, state: {
      desktop: { xRatio: 0.1, y: 90, anchor: 'left', hidden: false },
      tablet: { xRatio: 0.4, y: 40, anchor: 'center', hidden: false },
      mobile: { xRatio: 0.9, y: 80, anchor: 'right', hidden: false },
    } }));
  }, { layoutKey: LAYOUT_KEY, presenceKey: PRESENCE_KEY });

  await openHome(page);
  const first = await page.evaluate(({ layoutKey, presenceKey }) => ({
    layout: localStorage.getItem(layoutKey),
    presence: localStorage.getItem(presenceKey),
  }), { layoutKey: LAYOUT_KEY, presenceKey: PRESENCE_KEY });
  expect(first.presence).toBeNull();
  const parsed = JSON.parse(first.layout!);
  expect(parsed.version).toBe(7);
  expect(parsed.state.version).toBe(7);
  expect(parsed.state.widgets.map((widget: { id: string }) => widget.id)).toEqual([
    'moon-clock', 'presence', 'daily-checkin', 'pixel-world',
  ]);
  expect(parsed.state.widgets.find((widget: { id: string }) => widget.id === 'presence')).toMatchObject({ visible: true, preset: 'island' });
  expect(parsed.state.widgets.find((widget: { id: string }) => widget.id === 'daily-checkin')).toMatchObject({ visible: false, preset: 'island' });
  expect(first.layout).not.toMatch(/"(?:x|y|w|h|size|hidden|layoutMode)"/);

  await page.reload();
  await prepareInteractiveApp(page);
  expect(await page.evaluate((key) => localStorage.getItem(key), LAYOUT_KEY)).toBe(first.layout);
  await expect(page.getByTestId('home-presence-pill')).toBeVisible();
});

test('corrupt legacy data falls back without crashing and does not awaken edit UI', async ({ page }) => {
  await page.addInitScript(({ layoutKey, presenceKey }) => {
    if (sessionStorage.getItem('home-layout-corrupt-seeded')) return;
    sessionStorage.setItem('home-layout-corrupt-seeded', '1');
    localStorage.setItem(layoutKey, '{broken');
    localStorage.setItem(presenceKey, '{also-broken');
  }, { layoutKey: LAYOUT_KEY, presenceKey: PRESENCE_KEY });
  await openHome(page);
  await expect(page.locator('[data-home-widget-shell]')).toHaveCount(4);
  await expect(page.getByTestId('moon-glass-clock')).toHaveCount(1);
  await expect(page.getByTestId('home-presence-pill')).toBeVisible();
  // Phase 2B: the edit entry exists, but corrupt data must not activate edit mode.
  await expect(page.getByTestId('home-widget-stack')).toHaveAttribute('data-home-edit-mode', 'off');
  await expect(page.locator('.hv-widget-bar, [data-home-editable-grid], .hwg-drag-handle')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '編輯首頁' })).toHaveCount(1);
});
