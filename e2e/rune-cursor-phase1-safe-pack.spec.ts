import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { unlockWithDefaults } from './helpers/unlock';
import type { CursorPack } from '../src/features/cursor/useRuneCursorStore';

type CursorStoreState = {
  activePackId: string;
  installedPacks: Record<string, CursorPack>;
  installPack: (pack: CursorPack) => void;
};

type CursorStoreApi = { getState: () => CursorStoreState };
type CompanionStoreApi = { getState: () => { enabled: boolean } };
type CursorRuntimeWindow = Window & {
  __runeCursorStore: CursorStoreApi;
  __runeCursorCompanionStore: CompanionStoreApi;
};

const DEFAULT_PATH = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/rune-cursor-phase0a/rune-cursor-default-32-v1.png';
const POINTER_PATH = '/Users/shidaoxiang/Desktop/rune-cursor-pointer 23.33.24.png';
const WAIT_PATH = '/Users/shidaoxiang/Desktop/rune-cursor-wait 22.25.34.png';
const EVIDENCE = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/rune-cursor-phase1-evidence';
const BUILTIN = 'builtin:rune-default';

mkdirSync(EVIDENCE, { recursive: true });

async function boot(page: Page, width = 1440, height = 900) {
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const result = matchMedia(query);
      const forced = query === '(pointer: fine)' ? true : query === '(hover: none)' ? false : undefined;
      if (forced === undefined) return result;
      return new Proxy(result, {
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

async function openImport(page: Page, name: string) {
  await page.getByRole('button', { name: '匯入指針', exact: true }).first().click();
  await page.getByRole('dialog').getByLabel('名稱').fill(name);
  await page.getByLabel('DEFAULT PNG').setInputFiles(DEFAULT_PATH);
  await page.getByLabel('POINTER PNG').setInputFiles(POINTER_PATH);
  await page.getByLabel('WAIT PNG').setInputFiles(WAIT_PATH);
  await page.getByRole('button', { name: '預覽', exact: true }).click();
  await expect(page.getByRole('heading', { name: '預覽指針' })).toBeVisible();
}

async function setApprovedHotspots(page: Page) {
  await page.getByLabel('DEFAULT Hotspot X').fill('4');
  await page.getByLabel('DEFAULT Hotspot Y').fill('4');
  await page.getByLabel('POINTER Hotspot X').fill('6');
  await page.getByLabel('POINTER Hotspot Y').fill('25');
  await page.getByLabel('WAIT Hotspot X').fill('24');
  await page.getByLabel('WAIT Hotspot Y').fill('24');
}

async function assetIds(page: Page) {
  return page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const request = indexedDB.open('lunartide-assets', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('assets')) request.result.createObjectStore('assets', { keyPath: 'id' });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const keys = db.transaction('assets', 'readonly').objectStore('assets').getAllKeys();
      keys.onsuccess = () => { db.close(); resolve(keys.result as string[]); };
      keys.onerror = () => { db.close(); reject(keys.error); };
    };
  }));
}

test('approved three-state pack persists exact hotspots, preserves legacy metadata and reloads', async ({ page, browserName }) => {
  await boot(page);
  await page.evaluate(() => {
    const store = (window as CursorRuntimeWindow).__runeCursorStore;
    store.getState().installPack({
      id: 'legacy:zero-hotspot', name: 'Legacy Zero', installedAt: 1,
      default: { assetId: 'legacy-asset', mimeType: 'image/png', hotspotX: 0, hotspotY: 0 },
    });
  });
  const legacyBefore = await page.evaluate(() => (window as CursorRuntimeWindow).__runeCursorStore.getState().installedPacks['legacy:zero-hotspot']);
  const companionBefore = await page.evaluate(() => ({
    state: (window as CursorRuntimeWindow).__runeCursorCompanionStore.getState().enabled,
    storage: localStorage.getItem('lunartide-rune-cursor-companion-v1'),
  }));
  const stashBefore = await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'));
  const assetsBefore = await assetIds(page);

  await openImport(page, 'Rune Pixel Cursor Pack V1');
  await expect(page.getByLabel('DEFAULT Hotspot X')).toHaveValue('0');
  await expect(page.getByLabel('POINTER Hotspot X')).toHaveValue('0');
  await expect(page.getByLabel('WAIT Hotspot X')).toHaveValue('24');
  await expect(page.getByAltText('default 預覽')).toHaveJSProperty('naturalWidth', 32);
  await expect(page.getByAltText('pointer 預覽')).toHaveJSProperty('naturalWidth', 48);
  await expect(page.getByAltText('wait 預覽')).toHaveJSProperty('naturalWidth', 48);

  await page.getByLabel('DEFAULT Hotspot X').fill('32');
  await expect(page.getByRole('alert')).toContainText('DEFAULT Hotspot 必須位於 32×32 圖片範圍內');
  await expect(page.getByRole('button', { name: '儲存到素材庫' })).toBeDisabled();
  expect(await assetIds(page)).toEqual(assetsBefore);
  await setApprovedHotspots(page);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await page.screenshot({ path: `${EVIDENCE}/${browserName}-import-preview-light.png`, fullPage: true, animations: 'disabled' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: `${EVIDENCE}/${browserName}-import-preview-dark.png`, fullPage: true, animations: 'disabled' });

  await page.getByRole('button', { name: '儲存到素材庫' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const saved = await page.evaluate(() => Object.values((window as CursorRuntimeWindow).__runeCursorStore.getState().installedPacks).find(pack => pack.name === 'Rune Pixel Cursor Pack V1'));
  expect(saved).toBeTruthy();
  expect([saved.default.hotspotX, saved.default.hotspotY]).toEqual([4, 4]);
  expect([saved.pointer.hotspotX, saved.pointer.hotspotY]).toEqual([6, 25]);
  expect([saved.wait.hotspotX, saved.wait.hotspotY]).toEqual([24, 24]);
  expect(await page.evaluate(() => (window as CursorRuntimeWindow).__runeCursorStore.getState().installedPacks['legacy:zero-hotspot'])).toEqual(legacyBefore);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'))).toBe(stashBefore);
  expect(await page.evaluate(() => ({ state: (window as CursorRuntimeWindow).__runeCursorCompanionStore.getState().enabled, storage: localStorage.getItem('lunartide-rune-cursor-companion-v1') }))).toEqual(companionBefore);
  expect((await assetIds(page)).filter(id => !assetsBefore.includes(id))).toHaveLength(3);

  const card = page.locator(`[data-cursor-pack="${saved.id}"]`);
  await card.getByRole('button', { name: '套用' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', saved.id);
  const cursorCss = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      default: root.getPropertyValue('--rune-cursor-default'),
      pointer: root.getPropertyValue('--rune-cursor-pointer'),
      wait: root.getPropertyValue('--rune-cursor-wait'),
    };
  });
  expect(cursorCss.default).toContain('4 4');
  expect(cursorCss.pointer).toContain('6 25');
  expect(cursorCss.wait).toContain('24 24');

  await page.locator('body').evaluate(body => body.insertAdjacentHTML('beforeend', '<input id="phase1-text"><div id="phase1-grab" data-rune-cursor="native" style="cursor:grab">grab</div><div id="phase1-resize" data-rune-cursor="native" style="cursor:nwse-resize">resize</div><button id="phase1-disabled" disabled>disabled</button><div id="phase1-wait" data-rune-cursor="wait">wait</div>'));
  await expect(page.locator('#phase1-text')).toHaveCSS('cursor', 'text');
  await expect(page.locator('#phase1-grab')).toHaveCSS('cursor', 'grab');
  await expect(page.locator('#phase1-resize')).toHaveCSS('cursor', 'nwse-resize');
  await expect(page.locator('#phase1-disabled')).toHaveCSS('cursor', 'not-allowed');
  await expect(page.locator('#phase1-wait')).toHaveCSS('cursor', /24 24/);

  await page.screenshot({ path: `${EVIDENCE}/${browserName}-library-applied-dark.png`, fullPage: true, animations: 'disabled' });
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', saved.id);
  const reloaded = await page.evaluate((id) => (window as CursorRuntimeWindow).__runeCursorStore.getState().installedPacks[id], saved.id);
  expect([reloaded.default.hotspotX, reloaded.default.hotspotY]).toEqual([4, 4]);
  expect([reloaded.pointer.hotspotX, reloaded.pointer.hotspotY]).toEqual([6, 25]);
  expect([reloaded.wait.hotspotX, reloaded.wait.hotspotY]).toEqual([24, 24]);
  expect(reloaded.id).toBe(saved.id);
  expect(await page.evaluate(() => (window as CursorRuntimeWindow).__runeCursorStore.getState().installedPacks['legacy:zero-hotspot'])).toEqual(legacyBefore);

  await page.getByRole('tab', { name: '指針', exact: true }).click();
  await page.getByRole('button', { name: '使用 Rune Default' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN);
  expect(await page.evaluate((id) => Boolean((window as CursorRuntimeWindow).__runeCursorStore.getState().installedPacks[id]), saved.id)).toBe(true);
});

test('cancel leaves the isolated store and assets unchanged', async ({ page }) => {
  await boot(page, 390, 844);
  const storeBefore = await page.evaluate(() => localStorage.getItem('lunartide-rune-cursor-v1'));
  const companionBefore = await page.evaluate(() => localStorage.getItem('lunartide-rune-cursor-companion-v1'));
  const before = await assetIds(page);
  await openImport(page, 'Cancelled Rune Pixel Cursor Pack');
  await setApprovedHotspots(page);
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await assetIds(page)).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-cursor-v1'))).toBe(storeBefore);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-cursor-companion-v1'))).toBe(companionBefore);
});

test('hotspot editor remains reachable across responsive, theme, shell and reduced-motion cases', async ({ page, browserName }) => {
  await boot(page);
  await openImport(page, 'Responsive Rune Pixel Cursor Pack');
  await setApprovedHotspots(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const viewport of [
    { name: '360', width: 360, height: 800 },
    { name: '390', width: 390, height: 844 },
    { name: '430', width: 430, height: 932 },
    { name: 'desktop', width: 1440, height: 900 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      const dialog = await page.getByRole('dialog').boundingBox();
      expect(dialog).not.toBeNull();
      expect(dialog!.x).toBeGreaterThanOrEqual(0);
      expect(dialog!.x + dialog!.width).toBeLessThanOrEqual(viewport.width);
      for (const state of ['DEFAULT', 'POINTER', 'WAIT']) {
        await expect(page.getByLabel(`${state} Hotspot X`)).toBeVisible();
        await expect(page.getByLabel(`${state} Hotspot Y`)).toBeVisible();
      }
      if ((viewport.name === '390' && theme === 'dark') || (viewport.name === 'desktop' && theme === 'light')) {
        await page.screenshot({ path: `${EVIDENCE}/${browserName}-responsive-${viewport.name}-${theme}.png`, fullPage: true, animations: 'disabled' });
      }
    }
  }

  await page.setViewportSize({ width: 1200, height: 800 });
  await page.addStyleTag({ content: 'html,body,#root{width:430px!important;max-width:430px!important;margin-inline:auto!important}' });
  const shellDialog = await page.getByRole('dialog').boundingBox();
  expect(shellDialog).not.toBeNull();
  expect(shellDialog!.width).toBeLessThanOrEqual(430);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: `${EVIDENCE}/${browserName}-wide-viewport-430-shell.png`, fullPage: true, animations: 'disabled' });
  await expect(page.getByTestId('rune-cursor-trail')).toBeHidden();
});

test('touch context never enables replacement cursor', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await unlockWithDefaults(page);
  await page.goto('/stash');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled', '');
  await context.close();
});
