import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const evidence = fileURLToPath(new URL('../reports/activity-micro-island-2026-11-14/', import.meta.url));

async function seedUsage(page: import('@playwright/test').Page, totalDurationMs = 3_000_000) {
  await page.evaluate(async (duration) => {
    const source = await (await fetch('/src/hooks/useUsageTracker.ts')).text();
    const modulePath = source.match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)?.[1];
    if (!modulePath) throw new Error('Unable to resolve canonical usage store');
    const { useUsageStore } = await import(/* @vite-ignore */ modulePath);
    const date = new Date();
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    useUsageStore.getState().pauseSession();
    useUsageStore.setState({
      isTracking: false,
      currentSession: null,
      dailyRecords: [{ dateKey, totalDurationMs: duration, moduleDurationsMs: { other: duration } }],
    });
    (window as Window & { __activityUsage?: typeof useUsageStore }).__activityUsage = useUsageStore;
    document.dispatchEvent(new Event('visibilitychange'));
  }, totalDurationMs);
}

test('capture production before', async ({ page }, testInfo) => {
  test.skip(process.env.ACTIVITY_BEFORE !== '1', 'Before evidence is captured once, before the authorized replacement.');
  mkdirSync(evidence, { recursive: true });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await seedUsage(page);
  await expect(page.getByTestId('activity-preview-usage')).toHaveText('50 分');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${evidence}before-${testInfo.project.name}-390.png`, fullPage: false });
});

for (const width of [360, 390, 430, 1200]) test(`ring and capsule ${width}`, async ({ page }, testInfo) => {
  test.skip(process.env.ACTIVITY_BEFORE === '1', 'After acceptance is not part of the one-time before capture.');
  mkdirSync(evidence, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.startsWith('http://127.0.0.1:47832/')) errors.push(message.text());
  });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height: width < 500 ? 844 : 820 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await seedUsage(page);

  const island = page.getByTestId('activity-micro-island');
  await expect(island).toHaveAttribute('aria-expanded', 'false');
  await expect(island).toHaveAccessibleName('今日活動，50 分，展開');
  const collapsed = await island.boundingBox();
  expect(collapsed?.width).toBeGreaterThanOrEqual(44);
  expect(collapsed?.width).toBeLessThanOrEqual(49);
  expect(collapsed?.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: `${evidence}after-${testInfo.project.name}-${width}-ring.png` });

  await island.focus();
  await page.keyboard.press('Enter');
  await expect(island).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('activity-preview-usage')).toHaveText('50 分');
  await page.waitForTimeout(350);
  const expanded = await island.boundingBox();
  expect(expanded?.width).toBeGreaterThanOrEqual(120);
  expect(expanded?.width).toBeLessThanOrEqual(150);
  expect(expanded?.height).toBeGreaterThanOrEqual(44);
  expect(await page.locator('.home-activity-island-host').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: `${evidence}after-${testInfo.project.name}-${width}-capsule.png` });

  await page.keyboard.press('Escape');
  await expect(island).toHaveAttribute('aria-expanded', 'false');
  await island.click();
  await page.locator('.home-view').click({ position: { x: 8, y: 120 } });
  await expect(island).toHaveAttribute('aria-expanded', 'false');
  expect(errors).toEqual([]);
});

test('UI interactions do not rewrite records and canonical duration updates remain live', async ({ page }) => {
  test.skip(process.env.ACTIVITY_BEFORE === '1');
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await seedUsage(page, 300_000);
  const island = page.getByTestId('activity-micro-island');
  await island.click();
  await expect(page.getByTestId('activity-preview-usage')).toHaveText('5 分');
  const before = await page.evaluate(() => JSON.stringify((window as Window & { __activityUsage: { getState(): { dailyRecords: unknown[] } } }).__activityUsage.getState().dailyRecords));
  await island.click();
  await island.click();
  expect(await page.evaluate(() => JSON.stringify((window as Window & { __activityUsage: { getState(): { dailyRecords: unknown[] } } }).__activityUsage.getState().dailyRecords))).toBe(before);
  await page.evaluate(() => {
    const store = (window as Window & { __activityUsage: { getState(): { dailyRecords: Array<{ dateKey: string; totalDurationMs: number; moduleDurationsMs: Record<string, number> }> }; setState(value: unknown): void } }).__activityUsage;
    const record = store.getState().dailyRecords[0];
    store.setState({ dailyRecords: [{ ...record, totalDurationMs: 600_000, moduleDurationsMs: { other: 600_000 } }] });
  });
  await expect(page.getByTestId('activity-preview-usage')).toHaveText('10 分');
});

test.describe('motion and theme fallbacks', () => {
  test.use({ reducedMotion: 'reduce' });
  test('reduced motion and dark theme remain operable', async ({ page }) => {
    test.skip(process.env.ACTIVITY_BEFORE === '1');
    await unlockWithDefaults(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await prepareInteractiveApp(page);
    await seedUsage(page);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const island = page.getByTestId('activity-micro-island');
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    await island.click();
    await expect(island).toHaveAttribute('aria-expanded', 'true');
    expect(await island.evaluate(node => getComputedStyle(node).transitionDuration)).toBe('0s');
  });
});

for (const theme of ['light', 'dark'] as const) test(`${theme} theme and wallpaper contrast`, async ({ page }, testInfo) => {
  test.skip(process.env.ACTIVITY_BEFORE === '1');
  mkdirSync(evidence, { recursive: true });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await seedUsage(page);
  await page.evaluate(value => {
    document.documentElement.setAttribute('data-theme', value);
    document.body.style.backgroundImage = 'linear-gradient(135deg, rgb(31, 53, 81), rgb(178, 196, 214), rgb(68, 43, 82))';
  }, theme);
  const island = page.getByTestId('activity-micro-island');
  await island.click();
  await page.waitForTimeout(350);
  await expect(island).toHaveAccessibleName('今日活動，50 分，收合');
  const style = await island.evaluate(node => ({ color: getComputedStyle(node).color, border: getComputedStyle(node).borderTopColor }));
  expect(style.color).not.toBe('rgba(0, 0, 0, 0)');
  expect(style.border).not.toBe('rgba(0, 0, 0, 0)');
  await page.screenshot({ path: `${evidence}after-${testInfo.project.name}-${theme}-wallpaper.png` });
});

test('forced-colors pearl fallback remains readable', async ({ page }, testInfo) => {
  test.skip(process.env.ACTIVITY_BEFORE === '1' || testInfo.project.name === 'webkit', 'WebKit does not expose forced-colors emulation.');
  await page.emulateMedia({ forcedColors: 'active' });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await seedUsage(page);
  const island = page.getByTestId('activity-micro-island');
  await island.click();
  expect(await island.evaluate(node => getComputedStyle(node).backdropFilter)).toBe('none');
  await expect(island).toHaveAccessibleName('今日活動，50 分，收合');
});

test('records a real ring-to-capsule interaction', async ({ browser }, testInfo) => {
  test.skip(process.env.ACTIVITY_BEFORE === '1' || testInfo.project.name !== 'chromium');
  mkdirSync(evidence, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, recordVideo: { dir: evidence, size: { width: 390, height: 844 } } });
  const page = await context.newPage();
  await unlockWithDefaults(page);
  await page.goto('http://127.0.0.1:5173/');
  await prepareInteractiveApp(page);
  await seedUsage(page);
  const video = page.video();
  await page.waitForTimeout(350);
  await page.getByTestId('activity-micro-island').click();
  await page.waitForTimeout(650);
  await page.getByTestId('activity-micro-island').click();
  await page.waitForTimeout(400);
  await page.close();
  if (video) copyFileSync(await video.path(), `${evidence}activity-micro-island-interaction.webm`);
  await context.close();
});
