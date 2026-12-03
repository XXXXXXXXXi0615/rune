import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * W1 Home Weather — production Home strip (deterministic mocked API).
 * The real API proof lives in e2e/home-weather-w1-live.spec.ts.
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-home-weather-production');
mkdirSync(EVIDENCE, { recursive: true });

const GEO = {
  results: [
    { id: 1, name: '台北市', admin1: '臺北市', country: '台灣', latitude: 25.05306, longitude: 121.52639, timezone: 'Asia/Taipei' },
    { id: 2, name: '東京', admin1: '東京都', country: '日本', latitude: 35.6895, longitude: 139.6917, timezone: 'Asia/Tokyo' },
  ],
};

function forecast(lat: number) {
  const tokyo = lat > 30;
  const tz = tokyo ? 'Asia/Tokyo' : 'Asia/Taipei';
  const base = tokyo ? 12.4 : 22.3;
  const hours = Array.from({ length: 24 }, (_, index) => `2026-11-29T${String(index).padStart(2, '0')}:00`);
  return {
    timezone: tz,
    utc_offset_seconds: tokyo ? 32400 : 28800,
    current: {
      time: '2026-11-29T10:30',
      temperature_2m: base,
      relative_humidity_2m: 70,
      apparent_temperature: base + 0.8,
      is_day: 1,
      precipitation: 0,
      weather_code: 2,
      wind_speed_10m: 8.4,
    },
    hourly: {
      time: hours,
      temperature_2m: hours.map((_, index) => base + Math.sin(index / 3) * 3),
      precipitation_probability: hours.map((_, index) => (index >= 10 && index <= 12 ? 74 : 18)),
      precipitation: hours.map(() => 0),
      weather_code: hours.map(() => 2),
    },
    daily: {
      time: ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'],
      weather_code: [2, 61, 3, 2, 1, 0, 2],
      temperature_2m_max: [25, 24, 23, 26, 27, 28, 26],
      temperature_2m_min: [18, 17, 16, 18, 19, 20, 19],
      precipitation_probability_max: [74, 80, 30, 20, 10, 0, 15],
      sunrise: ['2026-11-29T06:12', '2026-11-30T06:12', '2026-12-01T06:12', '2026-12-02T06:12', '2026-12-03T06:12', '2026-12-04T06:12', '2026-12-05T06:12'],
      sunset: ['2026-11-29T17:20', '2026-11-30T17:20', '2026-12-01T17:20', '2026-12-02T17:20', '2026-12-03T17:20', '2026-12-04T17:20', '2026-12-05T17:20'],
    },
  };
}

async function mockApi(page: Page, state: { failForecast: boolean; delayTaipei: number; calls: string[] }) {
  await page.route('https://geocoding-api.open-meteo.com/**', async (route) => {
    state.calls.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(GEO) });
  });
  await page.route('https://api.open-meteo.com/**', async (route) => {
    state.calls.push(route.request().url());
    if (state.failForecast) return route.abort();
    const url = new URL(route.request().url());
    const lat = Number(url.searchParams.get('latitude'));
    if (lat < 30 && state.delayTaipei > 0) await new Promise((resolve) => setTimeout(resolve, state.delayTaipei));
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(forecast(lat)) });
  });
}

async function openHome(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  const closeDailyTide = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await closeDailyTide.isVisible().catch(() => false)) await closeDailyTide.click();
  await expect(page.getByTestId('home-weather-strip')).toBeVisible();
}

async function selectCity(page: Page, name: string) {
  await page.getByTestId('home-weather-strip').click();
  const sheet = page.getByTestId('home-weather-sheet');
  await expect(sheet).toBeVisible();
  await page.getByTestId('home-weather-city-input').fill(name);
  await page.getByTestId(`home-weather-city-${name}`).waitFor({ timeout: 10_000 });
  await page.getByTestId(`home-weather-city-${name}`).click();
  await page.waitForTimeout(1500);
  console.log('STRIP ' + await page.getByTestId('home-weather-strip').innerHTML());
  console.log('ATTRS ' + JSON.stringify(await page.getByTestId('home-weather-strip').evaluate((n)=>({state:n.getAttribute('data-weather-state'),stale:n.getAttribute('data-weather-stale')}))));
  await expect(page.getByTestId('home-weather-compact')).toContainText(name, { timeout: 10_000 });
}

test('A · no city means no API call and an explicit prompt', async ({ page }) => {
  const state = { failForecast: false, delayTaipei: 0, calls: [] as string[] };
  await mockApi(page, state);
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByTestId('home-weather-empty')).toContainText('選擇城市以查看天氣');
  await page.waitForTimeout(500);
  expect(state.calls).toEqual([]);

  await selectCity(page, '台北市');
  const compact = page.getByTestId('home-weather-compact');
  await expect(compact).toContainText('22°');
  await expect(compact).toContainText('台北市');
  await expect(page.getByTestId('home-weather-hourly').locator('article')).toHaveCount(12);
  await expect(page.getByTestId('home-weather-daily').locator('article')).toHaveCount(7);
  await expect(page.getByTestId('home-weather-sheet')).toContainText('Asia/Taipei');
  await expect(page.getByTestId('home-weather-alert')).toContainText('6 小時內可能下雨');
  expect(state.calls.length).toBeGreaterThanOrEqual(2);
});

test('B · rapid city switch cannot be overwritten by a stale response', async ({ page }) => {
  const state = { failForecast: false, delayTaipei: 900, calls: [] as string[] };
  await mockApi(page, state);
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);

  await page.getByTestId('home-weather-strip').click();
  await page.getByTestId('home-weather-city-input').fill('台北市');
  await page.getByTestId('home-weather-city-台北市').waitFor();
  await page.getByTestId('home-weather-city-台北市').click();
  await page.getByTestId('home-weather-city-input').fill('東京');
  await page.getByTestId('home-weather-city-東京').waitFor();
  await page.getByTestId('home-weather-city-東京').click();

  await expect(page.getByTestId('home-weather-compact')).toContainText('東京', { timeout: 10_000 });
  await page.waitForTimeout(1200);
  await expect(page.getByTestId('home-weather-compact')).toContainText('東京');
  await expect(page.getByTestId('home-weather-compact')).not.toContainText('台北市');
  await expect(page.getByTestId('home-weather-sheet')).toContainText('Asia/Tokyo');
});

test('C · rain reminder toggle is session-local and stale data never alerts', async ({ page }) => {
  const state = { failForecast: false, delayTaipei: 0, calls: [] as string[] };
  await mockApi(page, state);
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await selectCity(page, '台北市');
  await expect(page.getByTestId('home-weather-alert')).toBeVisible();

  await page.getByTestId('home-weather-rain-toggle').uncheck();
  await expect(page.getByTestId('home-weather-alert')).toHaveCount(0);
  await page.getByRole('button', { name: '關閉天氣' }).click();
  await page.getByTestId('home-weather-strip').click();
  await expect(page.getByTestId('home-weather-rain-toggle')).not.toBeChecked();
  await page.getByTestId('home-weather-rain-toggle').check();
  await expect(page.getByTestId('home-weather-alert')).toBeVisible();

  // Refresh failure with a cached snapshot → stale, and the alert is suppressed.
  state.failForecast = true;
  await page.getByTestId('home-weather-refresh').click();
  await expect(page.getByTestId('home-weather-stale')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('home-weather-alert')).toHaveCount(0);
  await expect(page.getByTestId('home-weather-strip')).toHaveAttribute('data-weather-stale', 'true');
  await expect(page.getByRole('button', { name: '關閉天氣' })).toBeVisible();
});

test('D · error without cache is explicit and retryable', async ({ page }) => {
  const state = { failForecast: true, delayTaipei: 0, calls: [] as string[] };
  await mockApi(page, state);
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await page.getByTestId('home-weather-strip').click();
  await page.getByTestId('home-weather-city-input').fill('台北市');
  await page.getByTestId('home-weather-city-台北市').waitFor();
  await page.getByTestId('home-weather-city-台北市').click();
  await expect(page.getByTestId('home-weather-sheet-error')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('home-weather-sheet-error')).toContainText('天氣暫時不可用');
  state.failForecast = false;
  await page.getByTestId('home-weather-sheet-error').getByRole('button', { name: '再試一次' }).click();
  await expect(page.getByTestId('home-weather-compact')).toContainText('台北市');
});

test('E · production matrix 320/360/390/430/1440 × Light/Dark', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const state = { failForecast: false, delayTaipei: 0, calls: [] as string[] };
  await mockApi(page, state);
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await selectCity(page, '台北市');
  await page.getByRole('button', { name: '關閉天氣' }).click();

  for (const [width, height] of [[320, 720], [360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((value) => {
        (window as unknown as { __store: { getState: () => { setTheme: (t: string) => void } } }).__store.getState().setTheme(value);
      }, theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await expect(page.getByTestId('home-weather-strip')).toBeVisible();
      const png = await page.screenshot({
        path: path.join(EVIDENCE, `matrix-${width}-${theme}-${testInfo.project.name}.png`),
        animations: 'disabled',
        scale: 'css',
      });
      expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual({ width, height });
    }
  }
});


test('F · weather strip coexists with the reserved Daily Orb anchor', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const state = { failForecast: false, delayTaipei: 0, calls: [] as string[] };
  await mockApi(page, state);
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await selectCity(page, '台北市');
  await page.getByRole('button', { name: '關閉天氣' }).click();

  for (const [width, height] of [[320, 720], [390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const metrics = await page.evaluate(() => {
      const frame = document.querySelector('#app')!.getBoundingClientRect();
      const weather = document.querySelector('[data-testid="home-weather-strip"]')!.getBoundingClientRect();
      const dock = document.querySelector('.mobile-tab-bar, .mobile-dock-reveal')?.getBoundingClientRect();
      const orb = { left: frame.right - 16 - 72, right: frame.right - 16, top: frame.bottom - 94 - 72, bottom: frame.bottom - 94 };
      return {
        frame: { left: frame.left, right: frame.right, bottom: frame.bottom },
        weather: { left: weather.left, right: weather.right, top: weather.top, bottom: weather.bottom },
        dock: dock ? { top: dock.top } : null,
        orb,
        overlap: !(weather.right <= orb.left || weather.left >= orb.right || weather.bottom <= orb.top || weather.top >= orb.bottom),
      };
    });
    expect(metrics.overlap).toBe(false);
    expect(metrics.orb.top).toBeGreaterThan(metrics.weather.bottom);
    expect(metrics.orb.right).toBeLessThanOrEqual(metrics.frame.right);
    expect(metrics.orb.left).toBeGreaterThanOrEqual(metrics.frame.left);
    if (metrics.dock) expect(metrics.orb.bottom).toBeLessThanOrEqual(metrics.dock.top - 16);

    await page.evaluate(() => {
      const app = document.querySelector('#app')!;
      const old = document.getElementById('zz-orb-anchor');
      old?.remove();
      const marker = document.createElement('div');
      marker.id = 'zz-orb-anchor';
      marker.setAttribute('aria-hidden', 'true');
      marker.style.cssText = 'position:fixed;width:72px;height:72px;border:1px dashed rgba(63,111,180,.8);border-radius:50%;z-index:2147483646;pointer-events:none;display:grid;place-items:center;color:#3f6fb4;font:600 9px/1.2 sans-serif;text-align:center;background:rgba(255,255,255,.18)';
      marker.textContent = 'Daily Orb';
      const frame = app.getBoundingClientRect();
      marker.style.left = `${frame.right - 16 - 72}px`;
      marker.style.top = `${frame.bottom - 94 - 72}px`;
      document.body.appendChild(marker);
    });
    await page.screenshot({ path: path.join(EVIDENCE, `coexist-orb-anchor-${width}-${testInfo.project.name}.png`), animations: 'disabled' });
    await page.evaluate(() => document.getElementById('zz-orb-anchor')?.remove());
  }
});

test('G · a failed city switch never keeps the previous city forecast', async ({ page }) => {
  const state = { failForecast: false, delayTaipei: 0, calls: [] as string[] };
  await mockApi(page, state);
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await selectCity(page, '台北市');
  await expect(page.getByTestId('home-weather-compact')).toContainText('台北市');

  state.failForecast = true;
  await page.getByTestId('home-weather-city-input').fill('東京');
  await page.getByTestId('home-weather-city-東京').waitFor();
  await page.getByTestId('home-weather-city-東京').click();
  await expect(page.getByTestId('home-weather-sheet-error')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('home-weather-compact')).toHaveCount(0);
  await expect(page.getByTestId('home-weather-strip')).not.toContainText('台北市');
  await expect(page.getByTestId('home-weather-sheet')).toContainText('東京');
  await expect(page.getByTestId('home-weather-sheet')).not.toContainText('台北市');
});
