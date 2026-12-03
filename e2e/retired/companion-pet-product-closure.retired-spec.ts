import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Closure QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
  });
}

async function ready(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

test.beforeEach(async ({ page }) => seed(page));

test('canonical generic Settings owner has one host and isolated non-overlapping preview', async ({ page }) => {
  await ready(page, '/settings/companion');
  await expect(page).toHaveURL(/\/settings\/companion$/);
  await expect(page.getByTestId('companion-pet-settings-view')).toBeVisible();
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(1);
  await expect(page.getByTestId('clawd-preview-well').getByTestId('companion-pet-host')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '桌寵' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'CLAWD' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'logos' })).toBeVisible();
  const boxes = await page.evaluate(() => {
    const slider = document.querySelector<HTMLInputElement>('input[aria-label="桌寵大小"]')!.getBoundingClientRect();
    const preview = document.querySelector<HTMLElement>('[data-testid="companion-live-preview"]')!.getBoundingClientRect();
    return { sliderBottom: slider.bottom, previewTop: preview.top };
  });
  expect(boxes.previewTop).toBeGreaterThanOrEqual(boxes.sliderBottom);
  await page.screenshot({ path: 'artifacts/companion-pet-closure-desktop.png', fullPage: true });
});

test('legacy route redirects and local pack palette follows the selection', async ({ page }) => {
  await ready(page, '/settings/clawd');
  await expect(page).toHaveURL(/\/settings\/companion$/);
  await page.getByRole('radio', { name: 'logos' }).click();
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-pet-pack', 'logos');
  await ready(page, '/stash');
  await page.getByRole('button', { name: /手動陪伴寵物/ }).click({ button: 'right' });
  const palette = page.getByTestId('companion-manual-palette');
  await expect(palette).toContainText('揮手');
  await expect(palette).not.toContainText('生氣');
});

test('390px generic Settings is overflow-safe and runtime-clean', async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') runtimeErrors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => runtimeErrors.push(`pageerror:${error.message}`));
  await page.addInitScript(() => {
    (window as Window & { __closureUnhandled?: string[] }).__closureUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __closureUnhandled: string[] }).__closureUnhandled.push(String(event.reason)));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, '/settings/companion');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const boxes = await page.evaluate(() => {
    const slider = document.querySelector<HTMLInputElement>('input[aria-label="桌寵大小"]')!.getBoundingClientRect();
    const preview = document.querySelector<HTMLElement>('[data-testid="companion-live-preview"]')!.getBoundingClientRect();
    return { sliderBottom: slider.bottom, previewTop: preview.top };
  });
  expect(boxes.previewTop).toBeGreaterThanOrEqual(boxes.sliderBottom);
  expect(runtimeErrors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __closureUnhandled?: string[] }).__closureUnhandled ?? [])).toEqual([]);
  await page.screenshot({ path: 'artifacts/companion-pet-closure-mobile-390.png', fullPage: true });
});
