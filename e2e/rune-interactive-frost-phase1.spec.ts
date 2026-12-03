import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const EVIDENCE = path.resolve('docs/reports/evidence/rune-interactive-frost-phase1');
const ACCESS_STRING = 'moon1234';
const ACCESS_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

async function seedReturning(page: Page) {
  await page.addInitScript((hash) => {
    sessionStorage.clear();
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: true, onboardingComplete: true, username: 'Frost QA', passwordHash: hash, isUnlocked: false },
        theme: 'light',
        todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [],
      },
      version: 1,
    }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, ACCESS_HASH);
}

async function openGate(page: Page) {
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
}

function runtimeErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return { consoleErrors, pageErrors };
}

test('desktop light/dark uses one decorative canvas and never intercepts auth controls', async ({ page }, testInfo) => {
  const errors = runtimeErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedReturning(page);
  await openGate(page);

  const portrait = page.getByTestId('rune-login-portrait');
  const reveal = portrait.getByTestId('interactive-blur-reveal');
  const input = page.getByTestId('rune-access-input');
  await expect(reveal).toHaveAttribute('data-runtime-state', 'webgl');
  await expect(page.locator('.rune-login-gate canvas.interactive-blur-reveal__canvas')).toHaveCount(1);
  await expect(page.locator('.interactive-blur-reveal__canvas')).toHaveCSS('pointer-events', 'none');

  await input.click();
  await expect(input).toBeFocused();
  await page.getByTestId('rune-access-visibility').click();
  await expect(page.getByTestId('rune-access-visibility')).toHaveAttribute('aria-pressed', 'true');

  const box = await portrait.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width * .28, box!.y + box!.height * .28);
  await page.mouse.move(box!.x + box!.width * .72, box!.y + box!.height * .58, { steps: 12 });
  await expect(reveal).toHaveAttribute('data-render-state', 'running');
  await page.screenshot({ path: path.join(EVIDENCE, `desktop-light-reveal-${testInfo.project.name}.png`) });
  await page.mouse.move(8, 8);
  await expect(reveal).toHaveAttribute('data-render-state', 'stopped', { timeout: 2500 });
  const settled = await reveal.getAttribute('data-frame-count');
  await page.waitForTimeout(250);
  expect(await reveal.getAttribute('data-frame-count')).toBe(settled);

  await page.getByTestId('rune-login-theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: path.join(EVIDENCE, `desktop-dark-${testInfo.project.name}.png`) });

  await input.fill(ACCESS_STRING);
  await page.getByTestId('rune-enter').click();
  await expect(page).not.toHaveURL(/login$/, { timeout: 10000 });
  await expect(page.getByTestId('rune-login-gate')).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('reduced motion keeps static artwork, zero RAF, and working validation', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = runtimeErrors(page);
  await seedReturning(page);
  await openGate(page);
  const reveal = page.getByTestId('interactive-blur-reveal');
  await expect(reveal).toHaveAttribute('data-runtime-state', 'reduced-motion');
  await expect(reveal).toHaveAttribute('data-frame-count', '0');
  await expect(page.locator('.interactive-blur-reveal__art')).toBeVisible();
  await page.getByTestId('rune-access-input').fill('wrong');
  await page.getByTestId('rune-enter').click();
  await expect(page.getByText('Access Key 不正確')).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE, `reduced-motion-${testInfo.project.name}.png`) });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  await context.close();
});

test('forced WebGL2 failure preserves artwork and login interaction', async ({ page }, testInfo) => {
  const errors = runtimeErrors(page);
  await seedReturning(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patched(type: string, ...args: unknown[]) {
      if (type === 'webgl2') return null;
      return original.call(this, type, ...(args as []));
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await openGate(page);
  const reveal = page.getByTestId('interactive-blur-reveal');
  await expect(reveal).toHaveAttribute('data-runtime-state', 'fallback');
  await expect(page.locator('.interactive-blur-reveal__art')).toBeVisible();
  await expect(page.locator('.interactive-blur-reveal__canvas')).toHaveCSS('opacity', '0');
  await page.getByTestId('rune-access-input').click();
  await expect(page.getByTestId('rune-access-input')).toBeFocused();
  await page.screenshot({ path: path.join(EVIDENCE, `webgl-fallback-${testInfo.project.name}.png`) });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('390x844 coarse touch stays static, stable, and keyboard-safe', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = runtimeErrors(page);
  await seedReturning(page);
  await openGate(page);
  const reveal = page.getByTestId('interactive-blur-reveal');
  await expect(reveal).toHaveAttribute('data-runtime-state', 'coarse-pointer');
  await expect(reveal).toHaveAttribute('data-frame-count', '0');
  await page.getByTestId('rune-access-input').tap();
  await expect(page.getByTestId('rune-access-input')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('rune-enter')).toBeInViewport();
  await page.screenshot({ path: path.join(EVIDENCE, `mobile-390-${testInfo.project.name}.png`), fullPage: true });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  await context.close();
});
