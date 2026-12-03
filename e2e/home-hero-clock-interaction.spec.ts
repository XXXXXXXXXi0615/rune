import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

type RuntimeErrors = { console: string[]; page: string[]; rejection: string[] };

async function boot(page: Page) {
  const errors: RuntimeErrors = { console: [], page: [], rejection: [] };
  page.on('console', (message) => { if (message.type() === 'error') errors.console.push(message.text()); });
  page.on('pageerror', (error) => errors.page.push(error.message));
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  const close = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await close.isVisible().catch(() => false)) await close.click();
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  return errors;
}

async function expectNoRuntimeErrors(page: Page, errors: RuntimeErrors) {
  errors.rejection = await page.evaluate(() => (window as typeof window & { __clockRejections?: string[] }).__clockRejections ?? []);
  expect(errors).toEqual({ console: [], page: [], rejection: [] });
}

test.describe('Home Hero Clock — static presentation', () => {
  test('four pillars render with gold typography and independent glass capsules', async ({ page }) => {
    const errors = await boot(page);
    const clock = page.getByTestId('moon-glass-clock');
    await expect(clock.locator('[data-pillar]')).toHaveCount(4);
    await expect(clock.locator('.fdc-char-text')).toHaveCount(8);
    await expect(clock.locator('.fdc-glass-capsule')).toHaveCount(4);
    await expect(clock.locator('.fdc-capsule-divider')).toHaveCount(4);
    await expect(clock.locator('.fdc-digital-clock-wrapper')).toHaveCount(1);
    // Transparent hero surface: no cream card, no hairline, no halo — the page shows through.
    const outerStyle = await clock.evaluate((node) => ({
      background: getComputedStyle(node).backgroundColor,
      backgroundImage: getComputedStyle(node).backgroundImage,
      borderRadius: getComputedStyle(node).borderRadius,
      borderStyle: getComputedStyle(node).borderStyle,
      borderWidth: getComputedStyle(node).borderWidth,
      boxShadow: getComputedStyle(node).boxShadow,
    }));
    expect(outerStyle.background).toBe('rgba(0, 0, 0, 0)');
    expect(outerStyle.borderRadius).toBe('0px');
    expect(outerStyle.borderStyle).toBe('none');
    expect(outerStyle.borderWidth).toBe('0px');
    expect(outerStyle.boxShadow).toBe('none');
    expect(outerStyle.backgroundImage).toContain('radial-gradient');
    expect(outerStyle.backgroundImage).not.toContain('linear-gradient');
    // Each chip is fully transparent type, not a glass pill (transparent-hero contract)
    const capsuleStyle = await clock.locator('.fdc-glass-capsule').first().evaluate((node) => ({
      backdropFilter: getComputedStyle(node).backdropFilter,
      background: getComputedStyle(node).backgroundColor,
      borderWidth: getComputedStyle(node).borderWidth,
      boxShadow: getComputedStyle(node).boxShadow,
      borderRadius: getComputedStyle(node).borderRadius,
      width: getComputedStyle(node).width,
      height: getComputedStyle(node).height,
    }));
    expect(capsuleStyle.backdropFilter).toBe('none');
    expect(capsuleStyle.background).toBe('rgba(0, 0, 0, 0)');
    expect(capsuleStyle.borderWidth).toBe('0px');
    expect(capsuleStyle.boxShadow).toBe('none');
    expect(parseFloat(capsuleStyle.borderRadius)).toBe(0);
    expect(parseFloat(capsuleStyle.height)).toBeLessThanOrEqual(60);
    await expectNoRuntimeErrors(page, errors);
  });

  test('390px remains overflow-safe and utility/pet layers do not cover the clock', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const errors = await boot(page);
    const clock = page.getByTestId('moon-glass-clock');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const box = await clock.boundingBox();
    if (!box) throw new Error('clock has no box');
    const top = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="moon-glass-clock"]')?.getAttribute('data-testid'), { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    expect(top).toBe('moon-glass-clock');
    await expectNoRuntimeErrors(page, errors);
  });
});
