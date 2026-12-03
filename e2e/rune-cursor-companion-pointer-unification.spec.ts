import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/rune-cursor-companion-unification';
const PACK_KEY = 'lunartide-rune-cursor-v1';

interface CursorRuntimeWindow extends Window {
  __runeCursorStore: {
    getState: () => {
      installPack: (pack: unknown) => void;
      setActivePack: (id: string) => boolean;
    };
  };
}

mkdirSync(EVIDENCE, { recursive: true });

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

async function boot(page: Page, width = 430, height = 932) {
  await page.addInitScript(() => {
    const native = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const forced = query === '(pointer: fine)' ? true : query === '(hover: none)' ? false : undefined;
      if (forced === undefined) return native(query);
      return new Proxy(native(query), {
        get(target, property) {
          if (property === 'matches') return forced;
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
  });
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/stash');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('tab', { name: '指針', exact: true }).click();
}

async function saveProbeAsset(page: Page) {
  await page.evaluate(async () => {
    const data = await fetch('/src/assets/rune-cursor/rune-cursor-default.png').then(response => response.arrayBuffer());
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('lunartide-assets', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('assets')) request.result.createObjectStore('assets', { keyPath: 'id' });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('assets', 'readwrite');
        transaction.objectStore('assets').put({ id: 'retired-pack-probe', data, fileType: 'image/png', createdAt: new Date().toISOString() });
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => { db.close(); reject(transaction.error); };
      };
    });
  });
}

async function assetKeys(page: Page) {
  return page.evaluate(() => new Promise<IDBValidKey[]>((resolve, reject) => {
    const request = indexedDB.open('lunartide-assets', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const keys = db.transaction('assets', 'readonly').objectStore('assets').getAllKeys();
      keys.onsuccess = () => { db.close(); resolve(keys.result); };
      keys.onerror = () => { db.close(); reject(keys.error); };
    };
  }));
}

test('retires custom-pack UI and makes companion mutually exclusive with replacement cursor', async ({ page, browserName }) => {
  await boot(page);

  await expect(page.getByRole('button', { name: '匯入指針' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '我的指針' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '目前使用' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: /匯入指針|預覽指針/ })).toHaveCount(0);
  await expect(page.getByPlaceholder('搜尋內容、名稱或標籤')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '指針模式', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rune Pixel Cursor Pack V1', exact: true })).toBeVisible();
  await expect(page.getByAltText('Default 指針')).toHaveJSProperty('naturalWidth', 32);
  await expect(page.getByAltText('Pointer 指針')).toHaveJSProperty('naturalWidth', 48);
  await expect(page.getByAltText('Wait 指針')).toHaveJSProperty('naturalWidth', 48);
  expect(sha256('src/assets/rune-cursor/rune-cursor-default.png')).toBe('0907ce5bdeb4f6a93ca9d5c2c3bb1322530d10dd5b3ec7980764fec2d1d8b8e0');
  expect(sha256('src/assets/rune-cursor/rune-cursor-pointer.png')).toBe('3d7e004fa98c0547d045db5f6da9307081e5fd3a115e3c88d05c4a65368ce6ff');
  expect(sha256('src/assets/rune-cursor/rune-cursor-wait.png')).toBe('fadfa95972290458fdea650e5d2a84f498fddb29ca7fdde52c7a57e9314c1a59');
  const bundled = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      default: root.getPropertyValue('--rune-cursor-bundled-default'),
      pointer: root.getPropertyValue('--rune-cursor-bundled-pointer'),
      wait: root.getPropertyValue('--rune-cursor-bundled-wait'),
    };
  });
  expect(bundled.default).toContain('4 4');
  expect(bundled.pointer).toContain('6 25');
  expect(bundled.wait).toContain('24 24');

  await saveProbeAsset(page);
  await page.evaluate(() => {
    const store = (window as CursorRuntimeWindow).__runeCursorStore;
    store.getState().installPack({
      id: 'pack:retired-probe', name: 'Retired Probe', installedAt: 1,
      default: { assetId: 'retired-pack-probe', mimeType: 'image/png', hotspotX: 0, hotspotY: 0 },
    });
    store.getState().setActivePack('pack:retired-probe');
  });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', 'pack:retired-probe');
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-enabled', '');
  const packStorageBefore = await page.evaluate(key => localStorage.getItem(key), PACK_KEY);
  const assetsBefore = await assetKeys(page);

  const companion = page.locator('.stash-cursor-companion');
  await companion.getByRole('button', { name: '使用陪伴', exact: true }).click();
  await expect(companion).toHaveAttribute('data-cursor-companion', 'on');
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-companion-enabled', '');
  await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled', '');
  await expect(page.locator('body')).not.toHaveCSS('cursor', /blob:|rune-cursor/);
  expect(await page.evaluate(key => localStorage.getItem(key), PACK_KEY)).toBe(packStorageBefore);
  expect(await assetKeys(page)).toEqual(assetsBefore);

  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('tab', { name: '指針', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-companion-enabled', '');
  await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled', '');
  expect(await page.evaluate(key => localStorage.getItem(key), PACK_KEY)).toBe(packStorageBefore);

  await page.mouse.move(0, 0);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: `${EVIDENCE}/${browserName}-companion-only-430-dark.png`, fullPage: true, animations: 'disabled' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await page.screenshot({ path: `${EVIDENCE}/${browserName}-companion-only-430-light.png`, fullPage: true, animations: 'disabled' });
  await page.locator('[data-cursor-mode="pixel"]').getByRole('button', { name: '使用指針', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-enabled', '');
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', 'pack:retired-probe');
  expect(await page.evaluate(key => localStorage.getItem(key), PACK_KEY)).toBe(packStorageBefore);
});

test('companion-only page has no horizontal overflow at supported mobile widths', async ({ page, browserName }) => {
  await boot(page);
  for (const viewport of [
    { width: 360, height: 800 },
    { width: 390, height: 500 },
    { width: 430, height: 932 },
  ]) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const card = await page.locator('.stash-cursor-companion').boundingBox();
    expect(card).not.toBeNull();
    expect(card!.x).toBeGreaterThanOrEqual(0);
    expect(card!.x + card!.width).toBeLessThanOrEqual(viewport.width);
  }
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `${EVIDENCE}/${browserName}-companion-only-390x500.png`, fullPage: true, animations: 'disabled' });
});
