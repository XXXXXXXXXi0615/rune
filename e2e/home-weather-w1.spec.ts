import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * W1 Home Weather — isolated prototype acceptance (synthetic fixtures only).
 * No production route, store or API is touched. External APIs are blocked; the
 * live API is covered by the separate opt-in spec + prove script.
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-home-weather-w1');
mkdirSync(EVIDENCE, { recursive: true });

const VIEWPORTS = [
  [320, 720],
  [360, 800],
  [390, 844],
  [430, 932],
  [1440, 900],
] as const;

async function blockExternal(page: Page) {
  const calls: string[] = [];
  await page.route('https://api.open-meteo.com/**', (route) => { calls.push(route.request().url()); return route.abort(); });
  await page.route('https://geocoding-api.open-meteo.com/**', (route) => { calls.push(route.request().url()); return route.abort(); });
  return calls;
}

async function openFixture(page: Page, query: string) {
  await page.goto(`/home-weather-prototype.html?${query}`);
  await page.getByTestId('hw-root').waitFor();
  await expect(page.locator('[data-testid="hw-root"][data-hw-state="ready"]')).toBeVisible({ timeout: 10_000 });
}

test('A · capsule A renders the current weather, rain rule, hourly and daily forecast', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls = await blockExternal(page);
  await openFixture(page, 'mode=fixture&scenario=success&palette=light&variant=a');

  const root = page.getByTestId('hw-root');
  await expect(root).toHaveAttribute('data-hw-source', 'fixture');
  await expect(root).toHaveAttribute('data-hw-stale', 'false');
  const capsule = page.getByTestId('hw-capsule');
  await expect(capsule).toBeVisible();
  await expect(capsule).toContainText('°');
  await expect(capsule).toContainText('多雲');
  await expect(page.getByTestId('hw-alert')).toContainText('6 小時內可能下雨');
  await expect(page.getByTestId('hw-hourly').locator('article')).toHaveCount(12);
  await expect(page.getByTestId('hw-daily').locator('article')).toHaveCount(7);
  await expect(page.getByTestId('hw-details')).toContainText('當地');
  await expect(page.getByTestId('hw-details')).toContainText('Asia/Taipei');
  expect(calls).toEqual([]);

  await capsule.click();
  await expect(page.getByTestId('hw-details')).toBeInViewport();
  await page.screenshot({ path: path.join(EVIDENCE, `A-capsule-390-light-${testInfo.project.name}.png`), animations: 'disabled' });
  await page.getByTestId('hw-details').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(EVIDENCE, `A-details-390-light-${testInfo.project.name}.png`), animations: 'disabled' });
});

test('B · info row B shows the compact summary and stays overflow-free', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blockExternal(page);
  await openFixture(page, 'mode=fixture&scenario=success&palette=dark&variant=b');
  const row = page.getByTestId('hw-row');
  await expect(row).toBeVisible();
  await expect(row).toContainText('降雨');
  await expect(page.getByTestId('hw-capsule')).toHaveCount(0);
  await expect(page.getByTestId('hw-alert')).toContainText('6 小時內可能下雨');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: path.join(EVIDENCE, `B-row-390-dark-${testInfo.project.name}.png`), animations: 'disabled' });
});

test('C · loading, error, stale and offline states are distinct', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blockExternal(page);

  await page.goto('/home-weather-prototype.html?mode=fixture&scenario=loading&palette=light&variant=a');
  await page.getByTestId('hw-root').waitFor();
  await expect(page.getByTestId('hw-root')).toHaveAttribute('data-hw-state', 'loading');
  await expect(page.locator('.hw-skeleton').first()).toBeVisible();

  await page.goto('/home-weather-prototype.html?mode=fixture&scenario=error&palette=light&variant=a');
  await expect(page.getByTestId('hw-error').first()).toBeVisible({ timeout: 5_000 });
  await expect(page.getByTestId('hw-error').first()).toContainText('天氣暫時不可用');
  await expect(page.getByTestId('hw-retry')).toBeVisible();

  await openFixture(page, 'mode=fixture&scenario=stale&palette=light&variant=a');
  await expect(page.getByTestId('hw-stale-banner')).toContainText('資料可能過期');
  await expect(page.getByTestId('hw-root')).toHaveAttribute('data-hw-stale', 'true');

  await openFixture(page, 'mode=fixture&scenario=offline&palette=light&variant=a');
  await expect(page.getByTestId('hw-stale-banner')).toContainText('離線');
  await expect(page.getByTestId('hw-stale-banner')).toHaveAttribute('data-reason', 'offline');

  await openFixture(page, 'mode=fixture&scenario=rain-now&palette=light&variant=a');
  await expect(page.getByTestId('hw-alert')).toContainText('現在有雨');
  await expect(page.getByTestId('hw-alert')).toHaveAttribute('data-alert-kind', 'now');
});

test('D · city search, selection and timezone update', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blockExternal(page);
  await openFixture(page, 'mode=fixture&scenario=success&palette=light&variant=a');

  await page.getByTestId('hw-city-input').fill('東京');
  await page.getByTestId('hw-city-option-東京').waitFor({ timeout: 5_000 });
  await page.getByTestId('hw-city-option-東京').click();
  await expect(page.getByTestId('hw-root')).toHaveAttribute('data-hw-state', 'ready');
  await expect(page.getByTestId('hw-details')).toContainText('東京');
  await expect(page.getByTestId('hw-details')).toContainText('Asia/Tokyo');
  await expect(page.getByTestId('hw-city-input')).toHaveValue('東京');

  await page.getByTestId('hw-preset-高雄').click();
  await expect(page.getByTestId('hw-details')).toContainText('高雄');
  await expect(page.getByTestId('hw-details')).toContainText('Asia/Taipei');
});

test('E · palette and variant controls update the prototype without a new storage key', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blockExternal(page);
  await openFixture(page, 'mode=fixture&scenario=success&palette=light&variant=a');

  for (const palette of ['dark', 'pearl', 'light']) {
    await page.getByTestId(`hw-palette-${palette}`).click();
    await expect(page.getByTestId('hw-root')).toHaveAttribute('data-hw-palette', palette);
    await expect(page.locator(`html[data-hw-palette="${palette}"]`)).toHaveCount(1);
    if (palette === 'pearl') {
      const surface = await page.getByTestId('hw-capsule').evaluate((node) => {
        const style = getComputedStyle(node);
        return { background: style.backgroundColor, backdrop: style.backdropFilter };
      });
      expect(surface.backdrop).toBe('none');
      expect(surface.background.startsWith('rgb(')).toBe(true);
    }
  }
  await page.getByTestId('hw-variant-b').click();
  await expect(page.getByTestId('hw-root')).toHaveAttribute('data-hw-variant', 'b');
  await expect(page.getByTestId('hw-row')).toBeVisible();
  await page.getByTestId('hw-variant-a').click();
  await expect(page.getByTestId('hw-capsule')).toBeVisible();

  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys.filter((key) => /weather|open-?meteo|hw-/i.test(key))).toEqual([]);
  await page.screenshot({ path: path.join(EVIDENCE, `E-pearl-a-390-${testInfo.project.name}.png`), animations: 'disabled' });
});

test('F · responsive matrix 320/360/390/430/1440 × Light/Dark/Pearl × A/B', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await blockExternal(page);
  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height });
    for (const palette of ['light', 'dark', 'pearl'] as const) {
      for (const variant of ['a', 'b'] as const) {
        await openFixture(page, `mode=fixture&scenario=success&palette=${palette}&variant=${variant}`);
        expect(page.viewportSize()).toEqual({ width, height });
        const root = page.getByTestId('hw-root');
        await expect(root).toHaveAttribute('data-hw-palette', palette);
        await expect(root).toHaveAttribute('data-hw-variant', variant);
        await expect(variant === 'a' ? page.getByTestId('hw-capsule') : page.getByTestId('hw-row')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        const control = page.getByTestId(`hw-palette-${palette}`);
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);

        const png = await page.screenshot({
          path: path.join(EVIDENCE, `matrix-${width}-${palette}-${variant}-${testInfo.project.name}.png`),
          animations: 'disabled',
          scale: 'css',
        });
        expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual({ width, height });
      }
    }
  }
});
