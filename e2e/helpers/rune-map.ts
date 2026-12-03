import { existsSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './unlock';

export const mapOrigin = 'http://127.0.0.1:5173';
export const provider = 'https://tiles.openfreemap.org/**';
export const placesKey = 'rune.personalPlaces.v1';
export const mapStyle = { version: 8, sources: {}, layers: [{ id: 'fixture', type: 'background', paint: { 'background-color': '#e6e9ec' } }] };

export function mapScreen(page: Page) {
  return page.getByRole('region', { name: 'Rune Map', exact: true });
}

export async function prepareMapPage(page: Page) {
  const dist = process.env.RUNE_MAP_TEST_DIST && resolve(process.env.RUNE_MAP_TEST_DIST);
  if (dist) {
    // Serve the built candidate inside the isolated Playwright context so the
    // canonical development server can stay assigned to the owner's worktree.
    await page.context().route(`${mapOrigin}/**`, async route => {
      const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
      const file = resolve(dist, `.${pathname}`);
      if (!file.startsWith(dist + sep) && file !== dist) return route.abort();
      if (existsSync(file) && statSync(file).isFile()) return route.fulfill({ path: file });
      if (!extname(pathname)) return route.fulfill({ path: resolve(dist, 'index.html') });
      return route.fulfill({ status: 404 });
    });
  }
  await unlockWithDefaults(page);
}

export async function bootMap(page: Page, live = false) {
  await prepareMapPage(page);
  if (!live) await page.route(provider, route => route.fulfill({ json: mapStyle }));
  await page.goto('/map');
  await prepareInteractiveApp(page);
}

export async function expectMapReady(page: Page) {
  await expect(mapScreen(page)).toHaveAttribute('data-map-status', 'ready', { timeout: 17000 });
}

export async function openMapDraft(page: Page, kind: 'pin' | 'circle' = 'pin') {
  await page.getByRole('button', { name: '新增地點', exact: true }).click();
  await page.getByRole('button', { name: kind === 'pin' ? '插旗保存' : '圈選區域' }).click();
  await page.getByRole('button', { name: '使用這個位置' }).click();
}

export function drawerToggle(page: Page) {
  return page.getByRole('button', { name: /^我的地點\s*\d+$/ });
}

export function placeRow(page: Page, name: string) {
  return page.locator('.rune-map-row').filter({ has: page.getByText(name, { exact: true }) });
}

export async function openMapMore(page: Page) {
  await page.getByRole('button', { name: '更多地圖選項' }).click();
}

export async function openPlaceDelete(page: Page) {
  await page.getByRole('button', { name: '更多地點操作' }).click();
  await page.getByRole('button', { name: '刪除', exact: true }).click();
}
