import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'logos motion QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { version: 4, selectedPetPackId: 'logos', enabled: true } }, version: 4 }));
    (window as Window & { __logosMotionUnhandled?: string[] }).__logosMotionUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __logosMotionUnhandled: string[] }).__logosMotionUnhandled.push(String(event.reason)));
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

test('logos idle uses pack-specific fitted normalization on desktop and mobile', async ({ page }) => {
  await seed(page);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-pet-pack', 'logos');
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-idle');
  const sprite = host.locator('[data-companion-rendered-asset="logos-idle"]');
  await expect(sprite).toHaveAttribute('data-sprite-loop', 'true');
  expect(await sprite.locator('img').evaluate((node) => getComputedStyle(node).animationDuration)).toBe('1.5s');
  expect(await page.getByRole('button', { name: '月潮陪伴寵物' }).evaluate((node) => getComputedStyle(node).getPropertyValue('--clawd-visual-scale-y').trim())).toBe('1.02');
  await page.getByRole('button', { name: '月潮陪伴寵物' }).screenshot({ path: 'artifacts/logos-animation-correction/logos-idle-desktop.png' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(host).toHaveAttribute('data-breakpoint', 'mobile');
  expect(await page.getByRole('button', { name: '月潮陪伴寵物' }).evaluate((node) => getComputedStyle(node).getPropertyValue('--clawd-visual-scale-y').trim())).toBe('1.02');
  await page.getByRole('button', { name: '月潮陪伴寵物' }).screenshot({ path: 'artifacts/logos-animation-correction/logos-idle-mobile-390.png' });
});

test('logos reaction previews play once, hold, then restore by metadata policy', async ({ page }) => {
  await seed(page);
  const host = page.getByTestId('companion-pet-host');

  await page.evaluate(async () => (await import('/src/features/clawdAssets/clawdManualPreview.ts')).requestClawdManualPreview('logos-waving'));
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-waving');
  const waving = host.locator('[data-companion-rendered-asset="logos-waving"]');
  await expect(waving).toHaveAttribute('data-sprite-loop', 'false');
  await expect(waving).toHaveAttribute('data-sprite-hold-last', 'true');
  expect(await waving.locator('img').evaluate((node) => ({ duration: getComputedStyle(node).animationDuration, iterations: getComputedStyle(node).animationIterationCount, fill: getComputedStyle(node).animationFillMode }))).toEqual({ duration: '1s', iterations: '1', fill: 'forwards' });
  await page.waitForTimeout(1400);
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-waving');
  await page.waitForTimeout(1350);
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-idle');

  await page.evaluate(async () => (await import('/src/features/clawdAssets/clawdManualPreview.ts')).requestClawdManualPreview('logos-failed'));
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-failed');
  await page.waitForTimeout(2200);
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-failed');
  await page.waitForTimeout(1500);
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-idle');
});

test('logos correction remains runtime-error free', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror:${error.message}`));
  await seed(page);
  await page.waitForTimeout(1200);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __logosMotionUnhandled?: string[] }).__logosMotionUnhandled ?? [])).toEqual([]);
});
