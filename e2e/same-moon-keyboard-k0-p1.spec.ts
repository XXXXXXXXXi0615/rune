import { expect, test, type Page } from '@playwright/test';
const url = '/playgrounds/same-moon-keyboard/';
const editor = (p: Page) => p.getByRole('textbox', { name: '試寫文字' });
const key = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function range(page: Page, start: number, end = start) {
  await editor(page).evaluate((node, args) => { (node as HTMLTextAreaElement).setSelectionRange(args[0], args[1]); node.dispatchEvent(new Event('select', { bubbles: true })); }, [start, end]);
}
async function watchWrites(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __smWrites: string[] };
    w.__smWrites = [];
    for (const method of ['setItem', 'removeItem', 'clear'] as const) {
      const original = Storage.prototype[method];
      Object.defineProperty(Storage.prototype, method, { configurable: true, value: function (...args: unknown[]) { w.__smWrites.push(`Storage.${method}`); return Reflect.apply(original, this, args); } });
    }
    for (const method of ['put', 'add', 'delete', 'clear'] as const) {
      const original = IDBObjectStore.prototype[method];
      Object.defineProperty(IDBObjectStore.prototype, method, { configurable: true, value: function (...args: unknown[]) { w.__smWrites.push(`IndexedDB.${method}`); return Reflect.apply(original, this, args); } });
    }
  });
}
test.beforeEach(async ({ page }) => { await watchWrites(page); });
test.afterEach(async ({ page }) => {
  if (!page.isClosed() && page.url() !== 'about:blank') expect(await page.evaluate(() => (window as unknown as { __smWrites: string[] }).__smWrites)).toEqual([]);
});

test('letters, Shift, space, enter, delete and symbols; native and virtual coexist', async ({ page }) => {
  await page.goto(url);
  await key(page, 'q').click(); await expect(editor(page)).toHaveValue('q'); await expect(editor(page)).toBeFocused();
  await key(page, 'Shift').click(); await key(page, 'W').click(); await key(page, 'Space').click(); await key(page, 'Enter').click();
  await expect(editor(page)).toHaveValue('qW \n'); await key(page, 'Backspace').click(); await expect(editor(page)).toHaveValue('qW ');
  await key(page, '切換數字與符號').click(); await key(page, '1').click(); await key(page, '@').click();
  await editor(page).press('End'); await editor(page).pressSequentially('native'); await expect(editor(page)).toHaveValue('qW 1@native');
});
test('middle caret insertion, selection replacement and Unicode Backspace', async ({ page }) => {
  await page.goto(url); await editor(page).fill('ac'); await range(page, 1); await key(page, 'b').click(); await expect(editor(page)).toHaveValue('abc');
  await range(page, 0, 2); await key(page, 'z').click(); await expect(editor(page)).toHaveValue('zc');
  for (const cluster of ['👨‍👩‍👧‍👦', '🇹🇼', 'e\u0301', '😀', 'か\u3099']) {
    await editor(page).fill('a' + cluster + 'z'); await range(page, 1 + cluster.length); await key(page, 'Backspace').click(); await expect(editor(page)).toHaveValue('az');
  }
});
test('synthetic composition boundary blocks virtual input; not a native IME certification', async ({ page }) => {
  await page.goto(url); await editor(page).fill('中文かな');
  await editor(page).dispatchEvent('compositionstart', { data: 'に' });
  await expect(key(page, 'q')).toBeDisabled(); await expect(key(page, 'Backspace')).toBeDisabled();
  await key(page, 'q').dispatchEvent('click'); await expect(editor(page)).toHaveValue('中文かな');
  await editor(page).dispatchEvent('compositionend', { data: 'に' });
  await expect(key(page, 'q')).toBeEnabled(); await range(page, 4); await key(page, 'q').click(); await expect(editor(page)).toHaveValue('中文かなq');
});
for (const width of [320, 375, 390, 430, 1440]) {
  test(`full keyboard visible and touch operable at ${width}`, async ({ browser }, info) => {
    const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: { width, height: 1000 }, hasTouch: true });
    const page = await context.newPage(); await watchWrites(page); await page.goto(url); await key(page, 'q').tap(); await key(page, 'p').tap(); await expect(editor(page)).toHaveValue('qp');
    const geometry = await page.locator('.sm-row-0 .sm-key').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height }; }));
    expect(geometry).toHaveLength(10);
    for (let i = 0; i < geometry.length; i++) { expect(geometry[i].left).toBeGreaterThanOrEqual(0); expect(geometry[i].right).toBeLessThanOrEqual(width); expect(geometry[i].width).toBeGreaterThanOrEqual(24); expect(geometry[i].height).toBeGreaterThanOrEqual(44); if (i) expect(geometry[i].left).toBeGreaterThanOrEqual(geometry[i - 1].right); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (width === 390 || width === 1440) {
      await page.locator('.sm-art img').evaluateAll(nodes => Promise.all(nodes.map(n => (n as HTMLImageElement).decode())));
      await page.screenshot({ path: info.outputPath(`same-moon-${width}.png`), fullPage: true });
    }
    expect(await page.evaluate(() => (window as unknown as { __smWrites: string[] }).__smWrites)).toEqual([]);
    await context.close();
  });
}
test('keyboard activation keeps visible focus and no cross-field takeover', async ({ page }) => {
  await page.goto(url); await key(page, 'q').focus(); await expect(key(page, 'q')).toBeFocused(); await page.keyboard.press('Enter'); await expect(editor(page)).toHaveValue('q'); await expect(key(page, 'q')).toBeFocused();
  expect(await key(page, 'q').evaluate(n => getComputedStyle(n).outlineStyle)).not.toBe('none');
});
test('reduced motion, missing artwork fallback and refresh discards text', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.route('**/assets/*', r => r.request().resourceType() === 'image' ? r.abort() : r.continue());
  await page.goto(url); await key(page, 'q').click(); await expect(editor(page)).toHaveValue('q');
  expect(await key(page, 'q').evaluate(n => getComputedStyle(n).transitionDuration)).toBe('0s');
  await page.reload(); await expect(editor(page)).toHaveValue(''); await key(page, 'w').click(); await expect(editor(page)).toHaveValue('w');
});


for (const width of [320, 375, 390, 430]) for (const scale of [0.85, 1, 1.25]) {
  test(`P1A text scale ${scale} at ${width}: targets, edge taps and earlier keyboard`, async ({ browser }, info) => {
    const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', viewport: { width, height: 844 }, hasTouch: true });
    const page = await context.newPage(); await watchWrites(page); await page.goto(url);
    await key(page, 'q').waitFor();
    await page.evaluate(factor => {
      const nodes = [...document.querySelectorAll<HTMLElement>('.sm-lab, .sm-lab *')];
      const sizes = nodes.map(node => parseFloat(getComputedStyle(node).fontSize));
      nodes.forEach((node, i) => { node.style.fontSize = `${sizes[i] * factor}px`; });
    }, scale);
    const boxes = await page.locator('.sm-row-0 .sm-key').evaluateAll(ns => ns.map(n => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }));
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]; expect(b.width).toBeGreaterThanOrEqual(24); expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width);
      if (i) expect(b.x - boxes[i - 1].x - boxes[i - 1].width).toBeGreaterThanOrEqual(2.9);
      await page.touchscreen.tap(b.x + 2, b.y + b.height / 2);
      await page.touchscreen.tap(b.x + b.width - 2, b.y + b.height / 2);
    }
    await expect(editor(page)).toHaveValue('qqwweerrttyyuuiioopp');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (scale === 1) {
      const b = await page.locator('.sm-keyboard').boundingBox(); expect(b!.y + b!.height).toBeLessThanOrEqual(844);
      await page.locator('.sm-art img').evaluateAll(nodes => Promise.all(nodes.map(n => (n as HTMLImageElement).decode())));
      await page.screenshot({ path: info.outputPath(`P1A-${width}.png`), fullPage: true });
    }
    expect(await page.evaluate(() => (window as unknown as { __smWrites: string[] }).__smWrites)).toEqual([]);
    await context.close();
  });
}
