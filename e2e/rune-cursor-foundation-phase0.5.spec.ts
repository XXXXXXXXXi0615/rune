import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const BUILTIN = 'builtin:rune-default';

async function boot(page: Page) {
  const runtime: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') runtime.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => runtime.push(`pageerror:${error.message}`));
  await page.addInitScript(() => {
    const original = URL.revokeObjectURL.bind(URL);
    (window as typeof window & { __cursorRevoked?: string[]; __cursorUnhandled?: string[] }).__cursorRevoked = [];
    (window as typeof window & { __cursorRevoked?: string[] }).URL.revokeObjectURL = (url: string) => {
      (window as typeof window & { __cursorRevoked?: string[] }).__cursorRevoked!.push(url);
      original(url);
    };
    window.addEventListener('unhandledrejection', (event) => {
      (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled ??= [];
      (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled!.push(String(event.reason));
    });
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const result = originalMatchMedia(query);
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
  await unlockWithDefaults(page);
  await page.goto('/');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-enabled', '');
  return runtime;
}

async function savePng(page: Page, id: string) {
  await page.evaluate(async (assetId) => {
    const blob = await fetch('/src/assets/rune-cursor/rune-cursor-default.png').then((response) => response.blob());
    const data = await blob.arrayBuffer();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('lunartide-assets', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('assets', { keyPath: 'id' });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('assets', 'readwrite');
        transaction.objectStore('assets').put({ id: assetId, data, fileType: 'image/png', createdAt: new Date().toISOString() });
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => { db.close(); reject(transaction.error); };
      };
    });
  }, id);
}

async function installAndActivate(page: Page, id: string, assetId: string) {
  return page.evaluate(({ packId, frameAssetId }) => {
    const store = (window as typeof window & { __runeCursorStore: { getState: () => { installPack: (pack: unknown) => void; setActivePack: (id: string) => boolean } } }).__runeCursorStore;
    store.getState().installPack({
      id: packId, name: packId, installedAt: Date.now(),
      default: { assetId: frameAssetId, mimeType: 'image/png', hotspotX: 7, hotspotY: 2 },
    });
    return store.getState().setActivePack(packId);
  }, { packId: id, frameAssetId: assetId });
}

test('canonical selection, persistence, fallback, reset and URL lifecycle', async ({ page }) => {
  const runtime = await boot(page);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN);
  await expect(page.locator('body')).toHaveCSS('cursor', /rune-cursor-default/);

  await savePng(page, 'cursor-a');
  await savePng(page, 'cursor-b');
  expect(await installAndActivate(page, 'pack:a', 'cursor-a')).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', 'pack:a');
  const firstUrl = await page.locator('html').evaluate((node) => getComputedStyle(node).getPropertyValue('--rune-cursor-default'));
  expect(firstUrl).toContain('blob:');

  expect(await installAndActivate(page, 'pack:b', 'cursor-b')).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', 'pack:b');
  await expect.poll(() => page.evaluate((value) => (window as typeof window & { __cursorRevoked?: string[] }).__cursorRevoked?.some((url) => value.includes(url)), firstUrl)).toBe(true);

  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', 'pack:b');

  await page.evaluate(() => {
    const store = (window as typeof window & { __runeCursorStore: { getState: () => { installPack: (pack: unknown) => void; setActivePack: (id: string) => boolean } } }).__runeCursorStore;
    store.getState().installPack({ id: 'pack:broken', name: 'broken', installedAt: 1, default: { assetId: 'missing', mimeType: 'image/png', hotspotX: 0, hotspotY: 0 } });
    store.getState().setActivePack('pack:broken');
  });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-cursor-v1')!).state.activePackId)).toBe(BUILTIN);
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN);


  await page.evaluate(() => {
    const store = (window as typeof window & { __runeCursorStore: { setState: (state: { activePackId: string }) => void } }).__runeCursorStore;
    store.setState({ activePackId: 'missing-pack' });
  });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN);

  await page.evaluate(() => {
    const store = (window as typeof window & { __runeCursorStore: { getState: () => { resetToBundledCursor: () => void } } }).__runeCursorStore;
    store.getState().resetToBundledCursor();
  });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN);

  await page.locator('body').evaluate((body) => {
    body.insertAdjacentHTML('beforeend', '<input id="cursor-text" value="text"><div id="cursor-grab" data-rune-cursor="native" style="cursor:grab">grab</div><div id="cursor-resize" data-rune-cursor="native" style="cursor:nwse-resize">resize</div>');
  });
  await expect(page.locator('#cursor-text')).toHaveCSS('cursor', 'text');
  await expect(page.locator('#cursor-grab')).toHaveCSS('cursor', 'grab');
  await expect(page.locator('#cursor-resize')).toHaveCSS('cursor', 'nwse-resize');
  expect(runtime).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled ?? [])).toEqual([]);
});

for (const failure of ['mime', 'decode', 'bounds']) test(`foundation fallback synchronizes ${failure} failure and reload`, async ({ page }) => {
  const runtime = await boot(page);
  await savePng(page, 'failure-frame');
  if (failure !== 'bounds') await page.evaluate(async (kind) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('lunartide-assets', 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('assets', 'readwrite');
        tx.objectStore('assets').put({ id: 'failure-frame', data: new TextEncoder().encode('not png').buffer, fileType: kind === 'mime' ? 'image/jpeg' : 'image/png' });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
    });
  }, failure);
  if (failure === 'bounds') await page.evaluate(() => {
    const store = (window as any).__runeCursorStore;
    store.getState().installPack({ id: 'pack:invalid', name: 'invalid', installedAt: 1, default: { assetId: 'failure-frame', mimeType: 'image/png', hotspotX: 48, hotspotY: 0 } });
    store.getState().setActivePack('pack:invalid');
  });
  else await installAndActivate(page, 'pack:invalid', 'failure-frame');
  await expect.poll(() => page.evaluate(() => (window as any).__runeCursorStore.getState().activePackId)).toBe(BUILTIN);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-cursor-v1')!).state.activePackId)).toBe(BUILTIN);
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN);
  expect(runtime).toEqual([]);
  expect(await page.evaluate(() => (window as any).__cursorUnhandled ?? [])).toEqual([]);
});

for (const next of ['pack:b', BUILTIN]) test(`late pack A failure preserves ${next}`, async ({ page }) => {
  const runtime = await boot(page);
  await savePng(page, 'cursor-a');
  await savePng(page, 'cursor-b');
  await page.evaluate(() => {
    const original = HTMLImageElement.prototype.decode;
    let armed = true;
    HTMLImageElement.prototype.decode = function () {
      if (armed && this.src.startsWith('blob:')) {
        armed = false;
        return new Promise<void>((_resolve, reject) => { (window as any).__releaseCursorFailure = () => reject(new Error('delayed asset failure')); });
      }
      return original.call(this);
    };
  });
  await installAndActivate(page, 'pack:a', 'cursor-a');
  await expect.poll(() => page.evaluate(() => typeof (window as any).__releaseCursorFailure)).toBe('function');
  if (next === BUILTIN) await page.evaluate(() => (window as any).__runeCursorStore.getState().resetToBundledCursor());
  else await installAndActivate(page, next, 'cursor-b');
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', next);
  await page.evaluate(async () => {
    (window as any).__releaseCursorFailure();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  expect(await page.evaluate(() => (window as any).__runeCursorStore.getState().activePackId)).toBe(next);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', next);
  expect(runtime).toEqual([]);
  expect(await page.evaluate(() => (window as any).__cursorUnhandled ?? [])).toEqual([]);
});
