import { expect, test, type Page } from '@playwright/test';
import { expectClean, isEnvironmentalNoise, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Cursor Companion V1.
 *
 * 這一支在**真實瀏覽器**裡驗證 V1 的行為契約：跟隨、讓位、不攔截、reduced motion、
 * 開關持久化，以及「已有替換式指針在使用時必須先明確告知」。
 *
 * 幾何在這裡**獨立重算**（不 import app 模組），否則測試只是抄實作、無法否證實作。
 * 業主提供的 RuneCursorCompanionIdle.png 可見範圍裁切為 712×1082；
 * 52px 高時寬 34.1978px；跟隨間隙固定 16×12px。
 */

interface CompanionWindow extends Window {
  __companionUnhandled?: string[];
  __runeCursorCompanionStore: { getState: () => { setEnabled: (value: boolean) => void } };
  __runeCursorStore: {
    getState: () => {
      activePackId: string;
      installPack: (pack: unknown) => void;
      setActivePack: (id: string) => boolean;
    };
  };
  __hits: { click: number; down: number; move: number; up: number };
}

const OFFSET = { x: 16, y: 12 };
const COMPANION_KEY = 'lunartide-rune-cursor-companion-v1';
const PACK_KEY = 'lunartide-rune-cursor-v1';
const ASSET_MARKER = 'RuneCursorCompanionIdle.runtime-';

const companionBox = (x: number, y: number) => ({
  x: x + OFFSET.x,
  y: y + OFFSET.y,
});

/**
 * 共享 helper 的 regex 未涵蓋兩個真實噪聲：Chromium 的 `ERR_CONNECTION_REFUSED`
 * 與 WebKit 的 `Could not connect to the server.`（兩者都來自離線 Codex relay
 * `127.0.0.1:47832`）。依既有決定**不動共享 helper**（那只會靜默放鬆整個 suite），
 * 改在本檔本地補上，並保留 helper 原本的判定。
 */
const isNoise = (text: string) =>
  isEnvironmentalNoise(text)
  || /ERR_CONNECTION_REFUSED/.test(text)
  || /Could not connect to the server/.test(text);

function collectLocalErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error' && !isNoise(message.text())) consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => { if (!isNoise(error.message)) pageErrors.push(error.message); });
  return { consoleErrors, pageErrors };
}

async function boot(page: Page, { reducedMotion = false, path = '/' }: { reducedMotion?: boolean; path?: string } = {}) {
  const { consoleErrors, pageErrors } = collectLocalErrors(page);
  await page.addInitScript(({ reduced }) => {
    const runtime = window as unknown as CompanionWindow;
    runtime.__companionUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => runtime.__companionUnhandled!.push(String(event.reason)));
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const forced = query === '(pointer: fine)' ? true
        : query === '(hover: none)' ? false
        : query === '(prefers-reduced-motion: reduce)' ? reduced
        : undefined;
      if (forced === undefined) return original(query);
      return new Proxy(original(query), {
        get(target, property) {
          if (property === 'matches') return forced;
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
  }, { reduced: reducedMotion });
  await unlockWithDefaults(page);
  await page.goto(path);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  return async () => {
    expect(await page.evaluate(() => (window as unknown as CompanionWindow).__companionUnhandled ?? [])).toEqual([]);
    expectClean(pageErrors, consoleErrors);
  };
}

const setEnabled = (page: Page, enabled: boolean) =>
  page.evaluate((value) => { (window as unknown as CompanionWindow).__runeCursorCompanionStore.getState().setEnabled(value); }, enabled);

const readActivePack = (page: Page) =>
  page.evaluate(() => (window as unknown as CompanionWindow).__runeCursorStore.getState().activePackId);

async function appBox(page: Page) {
  return page.evaluate(() => {
    const el = document.getElementById('app');
    if (!el) throw new Error('#app missing');
    const rect = el.getBoundingClientRect();
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
  });
}

/** 位於 app frame 內、且精靈有足夠右／下空間的位置。 */
async function insidePoint(page: Page, rx = 0.5, ry = 0.45) {
  const app = await appBox(page);
  return { x: Math.round(app.left + app.width * rx), y: Math.round(app.top + app.height * ry) };
}

async function companionTransform(page: Page) {
  return page.getByTestId('rune-cursor-companion').evaluate((node) => {
    const match = /matrix\(([^)]+)\)/.exec(getComputedStyle(node).transform);
    const parts = (match?.[1] ?? '').split(',').map((value) => Number(value.trim()));
    return { x: parts[4] ?? Number.NaN, y: parts[5] ?? Number.NaN };
  });
}

/** 走過 N 個影格後仍距目標多遠 —— 用來區分「平滑跟隨」與「reduced motion 直接貼齊」。 */
async function lagAfterFrames(page: Page, x: number, y: number, frames: number) {
  await page.mouse.move(x, y);
  await page.evaluate((count) => new Promise<void>((resolve) => {
    let remaining = count;
    const step = () => { remaining -= 1; if (remaining <= 0) resolve(); else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), frames);
  const measured = await companionTransform(page);
  const expected = companionBox(x, y);
  return Math.hypot(measured.x - expected.x, measured.y - expected.y);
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

test('ships OFF, suppresses the replacement pointer while enabled, and never intercepts events', async ({ page }) => {
  const clean = await boot(page);
  const cursorBefore = await page.locator('body').evaluate((node) => getComputedStyle(node).cursor);
  expect(cursorBefore).toMatch(/rune-cursor-default/);
  expect(cursorBefore).not.toBe('none');

  await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-companion-enabled');
  expect(await page.getByTestId('rune-cursor-companion').count()).toBe(0);

  await setEnabled(page, true);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-companion-enabled', '');
  const companion = page.getByTestId('rune-cursor-companion');
  await expect(companion).toHaveCount(1);

  // 精靈必須來自業主提供資產的 runtime 派生圖，不是 Rune Room 圖集。
  expect(await page.getByTestId('rune-cursor-companion-sprite').evaluate((node) => (node as HTMLImageElement).currentSrc))
    .toContain(ASSET_MARKER);
  await expect(companion).toHaveAttribute('data-companion-frame', 'idle');

  // 陪伴與替換式指針互斥；開啟後退回原生系統指針，避免畫面出現兩個 Rune。
  expect(await page.locator('body').evaluate((node) => getComputedStyle(node).cursor)).toBe('auto');
  await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled', '');

  const point = await insidePoint(page);
  await page.mouse.move(point.x, point.y);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');

  for (const selector of ['[data-testid="rune-cursor-companion"]', '[data-testid="rune-cursor-companion-sprite"]']) {
    expect(await page.locator(selector).evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
  }
  await clean();
});

test('follows the pointer with a fixed offset, uses the supplied sprite, and persists', async ({ page }) => {
  const clean = await boot(page);
  await setEnabled(page, true);
  const companion = page.getByTestId('rune-cursor-companion');
  await expect(companion).toHaveAttribute('data-companion-visible', 'false');

  // 使用業主提供的 RuneCursorCompanionIdle.png，而不是既有 Rune Room 動畫圖集。
  expect(await page.getByTestId('rune-cursor-companion-sprite').evaluate((node) => (node as HTMLImageElement).currentSrc))
    .toContain(ASSET_MARKER);
  await expect(companion).toHaveAttribute('data-companion-frame', 'idle');

  const point = await insidePoint(page);
  await page.mouse.move(point.x, point.y);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');
  const expected = companionBox(point.x, point.y);
  await expect.poll(async () => {
    const { x, y } = await companionTransform(page);
    return Math.max(Math.abs(x - expected.x), Math.abs(y - expected.y));
  }, { timeout: 5_000, message: 'companion should converge on pointer + offset' }).toBeLessThan(1);

  const settled = await companionTransform(page);
  expect(settled.x - point.x).toBeCloseTo(OFFSET.x, 0);
  expect(settled.y - point.y).toBeCloseTo(OFFSET.y, 0);

  // 未開啟 reduced motion 時必須是平滑跟隨，不是瞬移。
  const far = await insidePoint(page, 0.8, 0.78);
  expect(await lagAfterFrames(page, far.x, far.y, 2)).toBeGreaterThan(20);

  // 貼近 app frame 右下緣時，精靈翻面並留在 app 內，不被裁切。
  const app = await appBox(page);
  await page.mouse.move(app.right - 5, app.bottom - 5);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');
  await expect.poll(async () => {
    const box = await companion.boundingBox();
    if (!box) return false;
    return box.x >= app.left && box.y >= app.top
      && box.x + box.width <= app.right && box.y + box.height <= app.bottom;
  }, { timeout: 5_000, message: 'companion should stay inside #app near the edge' }).toBe(true);

  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-companion-enabled', '');
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.enabled, COMPANION_KEY)).toBe(true);
  // 陪伴偏好不得寫進指針 pack 的 key。
  expect(await page.evaluate((key) => localStorage.getItem(key), PACK_KEY)).toBeNull();
  await clean();
});

test('never blocks clicks or drags underneath it', async ({ page }) => {
  const clean = await boot(page);
  const app = await appBox(page);
  const probe = { x: Math.round(app.left + app.width / 2 - 120), y: Math.round(app.top + app.height / 2 - 120) };
  await page.evaluate((position) => {
    const runtime = window as unknown as CompanionWindow;
    runtime.__hits = { click: 0, down: 0, move: 0, up: 0 };
    const node = document.createElement('div');
    node.id = 'companion-probe';
    node.style.cssText = `position:fixed;left:${position.x}px;top:${position.y}px;width:240px;height:240px;z-index:2147483000;`;
    node.addEventListener('click', () => { runtime.__hits.click += 1; });
    node.addEventListener('pointerdown', () => { runtime.__hits.down += 1; });
    node.addEventListener('pointermove', () => { runtime.__hits.move += 1; });
    node.addEventListener('pointerup', () => { runtime.__hits.up += 1; });
    document.body.appendChild(node);
  }, probe);

  await setEnabled(page, true);
  const center = { x: probe.x + 120, y: probe.y + 120 };
  await page.mouse.move(center.x, center.y);
  await expect(page.getByTestId('rune-cursor-companion')).toHaveAttribute('data-companion-visible', 'true');

  // 指針熱點與陪伴自身的不透明區域都必須命中頁面內容。
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, center)).toBe('companion-probe');
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x + 24, y + 24)?.id, center)).toBe('companion-probe');

  await page.mouse.click(center.x, center.y);
  expect(await page.evaluate(() => (window as unknown as CompanionWindow).__hits.click)).toBe(1);

  // 拖曳：以增量斷言，因為上面的 click 已經產生過一組 down/up。
  const before = await page.evaluate(() => (window as unknown as CompanionWindow).__hits);
  await page.mouse.down();
  await page.mouse.move(center.x + 50, center.y + 50, { steps: 5 });
  await page.mouse.up();
  const after = await page.evaluate(() => (window as unknown as CompanionWindow).__hits);
  expect(after.down - before.down).toBe(1);
  expect(after.up - before.up).toBe(1);
  expect(after.move - before.move).toBeGreaterThan(0);
  await clean();
});

test('steps aside during text input and whenever the pointer leaves the app frame', async ({ page }) => {
  const clean = await boot(page);
  const app = await appBox(page);
  await page.evaluate((position) => {
    const field = document.createElement('input');
    field.id = 'companion-text';
    field.style.cssText = `position:fixed;left:${position.x}px;top:${position.y}px;width:200px;height:40px;z-index:2147483000;`;
    document.body.appendChild(field);
  }, { x: Math.round(app.left + 60), y: Math.round(app.top + 180) });
  await setEnabled(page, true);
  const companion = page.getByTestId('rune-cursor-companion');

  const center = await insidePoint(page);
  await page.mouse.move(center.x, center.y);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');

  // 指標移到文字欄位時讓位。
  await page.mouse.move(Math.round(app.left + 100), Math.round(app.top + 195));
  await expect(companion).toHaveAttribute('data-companion-visible', 'false');

  await page.mouse.move(center.x, center.y);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');

  // 焦點在文字欄位時，即使滑鼠移開也要讓位。
  await page.locator('#companion-text').focus();
  await page.mouse.move(center.x + 20, center.y + 20);
  await expect(companion).toHaveAttribute('data-companion-visible', 'false');

  await page.locator('#companion-text').blur();
  await page.mouse.move(center.x + 30, center.y + 30);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');

  // 離開 app frame（但仍在瀏覽器文件內）必須隱藏；回到 app 內才恢復。
  await page.mouse.move(Math.round(app.left - 40), Math.round(app.top + 200));
  await expect(companion).toHaveAttribute('data-companion-visible', 'false');
  await page.mouse.move(Math.round(app.right + 40), Math.round(app.top + 200));
  await expect(companion).toHaveAttribute('data-companion-visible', 'false');
  await page.mouse.move(center.x, center.y);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');

  await page.evaluate(() => document.dispatchEvent(new MouseEvent('mouseleave')));
  await expect(companion).toHaveAttribute('data-companion-visible', 'false');

  await page.mouse.move(center.x, center.y);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(companion).toHaveAttribute('data-companion-visible', 'false');
  await clean();
});

test('Reduce Motion snaps instead of gliding, and does not disable the companion', async ({ page }) => {
  const clean = await boot(page, { reducedMotion: true });
  await setEnabled(page, true);
  const companion = page.getByTestId('rune-cursor-companion');

  const point = await insidePoint(page, 0.6, 0.5);
  await page.mouse.move(point.x, point.y);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');
  const expected = companionBox(point.x, point.y);
  await expect.poll(async () => {
    const { x, y } = await companionTransform(page);
    return Math.max(Math.abs(x - expected.x), Math.abs(y - expected.y));
  }, { timeout: 3_000 }).toBeLessThan(0.5);

  // 長距離跳躍後只過兩個影格：reduced motion 必須已經貼齊。
  const far = await insidePoint(page, 0.3, 0.8);
  expect(await lagAfterFrames(page, far.x, far.y, 2)).toBeLessThan(1);
  await expect(companion).toHaveAttribute('data-companion-visible', 'true');
  await clean();
});

test('retires custom-pack controls and temporarily suppresses an active replacement cursor', async ({ page }) => {
  const clean = await boot(page, { path: '/stash' });
  await page.getByRole('tab', { name: '指針', exact: true }).click();
  const toggle = page.locator('.stash-cursor-companion');
  await expect(toggle).toHaveAttribute('data-cursor-companion', 'off');

  await savePng(page, 'v1-probe');
  await page.evaluate(() => {
    const store = (window as unknown as CompanionWindow).__runeCursorStore;
    store.getState().installPack({
      id: 'pack:v1-probe', name: 'V1 Probe', installedAt: Date.now(),
      default: { assetId: 'v1-probe', mimeType: 'image/png', hotspotX: 7, hotspotY: 2 },
    });
    store.getState().setActivePack('pack:v1-probe');
  });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', 'pack:v1-probe');

  const packStorage = await page.evaluate(key => localStorage.getItem(key), PACK_KEY);
  await expect(page.getByRole('button', { name: '匯入指針' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '我的指針' })).toHaveCount(0);
  await toggle.getByRole('button', { name: '使用陪伴', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-companion-enabled', '');
  await expect(toggle).toHaveAttribute('data-cursor-companion', 'on');
  await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled', '');
  await expect(page.locator('body')).toHaveCSS('cursor', 'auto');
  // Pack owner 與持久化內容保留，只暫停 runtime 呈現。
  expect(await readActivePack(page)).toBe('pack:v1-probe');
  expect(await page.evaluate(key => localStorage.getItem(key), PACK_KEY)).toBe(packStorage);

  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-companion-enabled', '');
  await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled', '');
  expect(await readActivePack(page)).toBe('pack:v1-probe');
  expect(await page.evaluate(key => localStorage.getItem(key), PACK_KEY)).toBe(packStorage);

  await page.getByRole('tab', { name: '指針', exact: true }).click();
  await page.locator('[data-cursor-mode="pixel"]').getByRole('button', { name: '使用指針', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-enabled', '');
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', 'pack:v1-probe');
  await clean();
});
