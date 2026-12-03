import { expect, test, type Page } from '@playwright/test';

const evidenceRoot = 'docs/reports/evidence/rune-interactive-frost-phase0';

async function unlock(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: true, username: 'Frost QA', passwordHash: 'test', isUnlocked: false },
        profile: { displayName: 'Frost QA' }, partner: { name: 'agent' }, conversations: [], activeConversationId: null,
      },
      version: 0,
    }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
}

function captureRuntimeErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

test('desktop compares original and Rune frost, then lets the RAF go idle', async ({ page }, testInfo) => {
  const errors = captureRuntimeErrors(page);
  await unlock(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/__dev/interactive-frost');

  const reveal = page.getByTestId('interactive-blur-reveal');
  await expect(reveal).toHaveAttribute('data-runtime-state', 'webgl');
  await expect(reveal).toHaveAttribute('data-render-state', 'stopped');
  await expect(page.locator('.interactive-blur-reveal__art')).toHaveAttribute('alt', /Rune portrait/);
  await expect(page.locator('.interactive-blur-reveal__canvas')).toHaveCSS('pointer-events', 'none');

  const box = await reveal.boundingBox();
  expect(box).not.toBeNull();
  await reveal.hover({ position: { x: box!.width * .22, y: box!.height * .35 } });
  await page.mouse.move(box!.x + box!.width * .22, box!.y + box!.height * .35);
  await page.mouse.move(box!.x + box!.width * .72, box!.y + box!.height * .62, { steps: 10 });
  await expect(reveal).toHaveAttribute('data-render-state', 'running');
  await page.mouse.move(10, 10);
  await expect(reveal).toHaveAttribute('data-render-state', 'stopped', { timeout: 2500 });
  const settledFrames = Number(await reveal.getAttribute('data-frame-count'));
  await page.waitForTimeout(300);
  expect(Number(await reveal.getAttribute('data-frame-count'))).toBe(settledFrames);

  await page.getByRole('button', { name: /Original/ }).click();
  await expect(page.locator('.interactive-frost-prototype__mode')).toHaveText('Original');
  await page.screenshot({ path: `${evidenceRoot}/original-baseline-${testInfo.project.name}.png` });
  await page.getByRole('button', { name: /Rune Frost/ }).click();
  await expect(page.locator('.interactive-frost-prototype__mode')).toHaveText('Rune Frost');
  const runeBox = await reveal.boundingBox();
  await page.mouse.move(runeBox!.x + runeBox!.width * .25, runeBox!.y + runeBox!.height * .35);
  await page.mouse.move(runeBox!.x + runeBox!.width * .68, runeBox!.y + runeBox!.height * .55, { steps: 12 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${evidenceRoot}/rune-reveal-${testInfo.project.name}.png` });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('mobile coarse-pointer presentation is static and does not overflow', async ({ page }, testInfo) => {
  const errors = captureRuntimeErrors(page);
  await unlock(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/__dev/interactive-frost');
  const reveal = page.getByTestId('interactive-blur-reveal');
  await expect.poll(async () => reveal.getAttribute('data-runtime-state')).not.toBe('initializing');
  const runtimeState = await reveal.getAttribute('data-runtime-state');
  expect(['coarse-pointer', 'webgl']).toContain(runtimeState);
  await page.getByRole('button', { name: /Reduced Motion/ }).click();
  await expect(reveal).toHaveAttribute('data-runtime-state', 'reduced-motion');
  await expect(reveal).toHaveAttribute('data-render-state', 'stopped');
  await expect(page.locator('.interactive-blur-reveal__art')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${evidenceRoot}/mobile-390-${testInfo.project.name}.png`, fullPage: true });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('forced fallback and unavailable WebGL2 retain the artwork', async ({ page }, testInfo) => {
  await unlock(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patched(type: string, ...args: unknown[]) {
      if (type === 'webgl2') return null;
      return original.call(this, type, ...(args as []));
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto('/__dev/interactive-frost');
  const reveal = page.getByTestId('interactive-blur-reveal');
  await expect(reveal).toHaveAttribute('data-runtime-state', 'fallback');
  await expect(page.locator('.interactive-blur-reveal__art')).toBeVisible();
  await expect(page.locator('.interactive-blur-reveal__static-frost')).toBeVisible();
  await expect(page.locator('.interactive-blur-reveal__canvas')).toHaveCSS('opacity', '0');
  await page.screenshot({ path: `${evidenceRoot}/webgl-fallback-${testInfo.project.name}.png` });
});

test('DPR 2 is bounded; reduced motion and coarse touch do not start WebGL rendering', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await unlock(page);
  await page.goto('/__dev/interactive-frost');
  const reveal = page.getByTestId('interactive-blur-reveal');
  await expect(reveal).toHaveAttribute('data-runtime-state', 'webgl');
  await expect(reveal).toHaveAttribute('data-dpr', '1.5');
  await page.getByRole('button', { name: /Reduced Motion/ }).click();
  await expect(reveal).toHaveAttribute('data-runtime-state', 'reduced-motion');
  await expect(reveal).toHaveAttribute('data-frame-count', '0');
  await expect(page.locator('.interactive-blur-reveal__art')).toBeVisible();
  await context.close();

  const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const touchPage = await touchContext.newPage();
  await unlock(touchPage);
  await touchPage.goto('/__dev/interactive-frost');
  await expect(touchPage.getByTestId('interactive-blur-reveal')).toHaveAttribute('data-runtime-state', 'coarse-pointer');
  await expect(touchPage.getByTestId('interactive-blur-reveal')).toHaveAttribute('data-frame-count', '0');
  await touchContext.close();
});
