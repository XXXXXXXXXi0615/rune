import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { decodePng } from './helpers/png';

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/avatar-frame-workshop-mobile/', import.meta.url));

type Rgba = readonly [number, number, number, number];
const QUAD_TL: Rgba = [200, 40, 40, 255];
const QUAD_TR: Rgba = [40, 160, 60, 255];
const QUAD_BL: Rgba = [40, 80, 200, 255];
const QUAD_BR: Rgba = [220, 190, 40, 255];

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = -1;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(size: number, pixel: (x: number, y: number) => Rgba): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = pixel(x, y);
      const offset = row + 1 + x * 4;
      raw[offset] = r; raw[offset + 1] = g; raw[offset + 2] = b; raw[offset + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const avatarPng = encodePng(256, (x, y) => {
  if (x < 128 && y < 128) return QUAD_TL;
  if (x >= 128 && y < 128) return QUAD_TR;
  if (x < 128) return QUAD_BL;
  return QUAD_BR;
});

async function boot(page: Page) {
  mkdirSync(evidenceDir, { recursive: true });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
}

async function openStudio(page: Page) {
  await page.goto('/stash');
  await page.locator('[data-stash-tool="avatar-frame"]').click();
  await expect(page.locator('[data-avatar-frame-studio]')).toBeVisible();
  await expect(page.locator('[data-avatar-frame-canvas]')).toBeVisible();
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText(/已載入|已恢復/, { timeout: 15000 });
  await page.waitForTimeout(250);
}

async function uploadAvatar(page: Page) {
  await page.locator('input[aria-label="上傳頭像"]').setInputFiles({ name: 'quad-avatar.png', mimeType: 'image/png', buffer: avatarPng });
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText('已載入頭像：', { timeout: 15000 });
  await page.waitForTimeout(250);
}

const geo = (page: Page) => page.evaluate(() => {
  const rect = (el: Element | null) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height, bottom: b.bottom, right: b.right };
  };
  const sheet = document.querySelector('.rune-sheet:has(.avatar-frame-studio)');
  const body = document.querySelector('.avatar-frame-body') as HTMLElement | null;
  const footer = document.querySelector('.avatar-frame-footer') as HTMLElement | null;
  const canvas = document.querySelector('[data-avatar-frame-canvas]');
  const sections = body ? [...body.querySelectorAll(':scope > section')] : [];
  return {
    viewport: { w: innerWidth, h: innerHeight },
    sheet: rect(sheet), canvas: rect(canvas), body: rect(body), footer: rect(footer),
    header: rect(sheet?.querySelector('h2') ?? null),
    close: rect(document.querySelector('.avatar-frame-close')),
    lastSection: rect(sections[sections.length - 1] ?? null),
    bodyScroll: body ? { client: body.clientHeight, scroll: body.scrollHeight, top: body.scrollTop } : null,
    footerScroll: footer ? { client: footer.clientHeight, scroll: footer.scrollHeight } : null,
    sheetScroll: sheet ? { client: sheet.clientHeight, scroll: sheet.scrollHeight } : null,
    docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    canvasBuffer: canvas ? { w: (canvas as HTMLCanvasElement).width, h: (canvas as HTMLCanvasElement).height } : null,
    insets: [...document.querySelectorAll('.avatar-frame-insets canvas')].map(c => ({
      buffer: (c as HTMLCanvasElement).width, display: +c.getBoundingClientRect().height.toFixed(1),
    })),
  };
});

const outputOf = (page: Page, label: string) =>
  page.locator(`label.avatar-frame-slider:has-text("${label}") output`).textContent();

test.describe('layout matrix', () => {
  for (const vp of [{ w: 360, h: 640 }, { w: 390, h: 844 }, { w: 430, h: 932 }, { w: 1440, h: 900 }]) {
    for (const theme of ['dark', 'light'] as const) {
      test(`${vp.w}x${vp.h} ${theme}`, async ({ page }) => {
        const { consoleErrors, pageErrors } = collectErrors(page);
        await boot(page);
        await page.setViewportSize({ width: vp.w, height: vp.h });
        await openStudio(page);
        if (theme === 'light') await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
        await page.waitForTimeout(150);
        const g = await geo(page);
        expect(g.docOverflowX).toBe(0);
        expect(g.canvasBuffer).toEqual({ w: 720, h: 720 });
        expect(Math.abs(g.canvas!.w - g.canvas!.h)).toBeLessThan(1);
        if (vp.w < 768) {
          expect(g.sheet!.w).toBe(vp.w);
          expect(g.sheet!.h).toBeCloseTo(vp.h, 0);
          expect(g.canvas!.w).toBeGreaterThanOrEqual(190);
          expect(g.canvas!.w).toBeLessThanOrEqual(260);
        } else {
          expect(g.sheet!.w).toBeGreaterThanOrEqual(440);
          expect(g.sheet!.w).toBeLessThanOrEqual(480);
          expect(g.canvas!.w).toBeLessThanOrEqual(260);
        }
        // single scroll owner: body scrolls, sheet and footer do not
        expect(g.bodyScroll!.scroll).toBeGreaterThan(g.bodyScroll!.client);
        expect(g.sheetScroll!.scroll).toBeLessThanOrEqual(g.sheetScroll!.client + 1);
        expect(g.footerScroll!.scroll).toBeLessThanOrEqual(g.footerScroll!.client + 1);
        // header / footer never overlap the scroll region
        expect(g.header!.bottom).toBeLessThanOrEqual(g.body!.y + 1);
        expect(g.footer!.y).toBeGreaterThanOrEqual(g.body!.bottom - 1);
        expect(g.footer!.h).toBeLessThanOrEqual(96);
        expect(g.close!.w).toBeGreaterThanOrEqual(44);
        expect(g.close!.h).toBeGreaterThanOrEqual(44);
        const footerTargets = await page.evaluate(() =>
          [...document.querySelectorAll('.avatar-frame-footer-actions button')].map(b => {
            const r = b.getBoundingClientRect();
            return { w: r.width, h: r.height };
          }));
        for (const t of footerTargets) { expect(t.w).toBeGreaterThanOrEqual(44); expect(t.h).toBeGreaterThanOrEqual(44); }
        expect(g.insets.map(i => i.buffer)).toEqual([48, 96, 256]);
        for (const i of g.insets) expect(i.display).toBeCloseTo(52, 0);
        if (theme === 'dark' || vp.w === 390) {
          await page.screenshot({ path: `${evidenceDir}after-${vp.w}-${theme}-top.png` });
        }
        expectClean(pageErrors, consoleErrors);
      });
    }
  }
});

test('390 scroll to bottom: last setting fully above footer', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await page.evaluate(() => {
    const body = document.querySelector('.avatar-frame-body') as HTMLElement;
    body.scrollTop = body.scrollHeight;
  });
  await page.waitForTimeout(250);
  const g = await geo(page);
  expect(g.bodyScroll!.top).toBeGreaterThan(0);
  expect(g.lastSection!.bottom).toBeLessThanOrEqual(g.body!.bottom - 8);
  expect(g.lastSection!.bottom).toBeLessThanOrEqual(g.footer!.y);
  // every footer-adjacent control of the last section is hit-testable above the footer
  const lastButtons = page.locator('.avatar-frame-body > section:last-of-type button');
  const count = await lastButtons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i += 1) {
    const box = await lastButtons.nth(i).boundingBox();
    if (!box) continue;
    expect(box.y + box.height).toBeLessThanOrEqual(g.footer!.y);
  }
  await page.screenshot({ path: `${evidenceDir}after-390-bottom.png` });
  expectClean(pageErrors, consoleErrors);
});

test('390 background page does not scroll with editor', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  const before = await page.evaluate(() => ({
    doc: document.scrollingElement?.scrollTop ?? 0,
    main: (document.querySelector('.app-main') as HTMLElement | null)?.scrollTop ?? 0,
    body: (document.querySelector('.avatar-frame-body') as HTMLElement).scrollTop,
  }));
  const box = (await page.locator('.avatar-frame-body').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(250);
  const after = await page.evaluate(() => ({
    doc: document.scrollingElement?.scrollTop ?? 0,
    main: (document.querySelector('.app-main') as HTMLElement | null)?.scrollTop ?? 0,
    body: (document.querySelector('.avatar-frame-body') as HTMLElement).scrollTop,
  }));
  expect(after.body).toBeGreaterThan(before.body);
  expect(after.doc).toBe(before.doc);
  expect(after.main).toBe(before.main);
  // wheel over footer must not scroll anything
  const f = (await page.locator('.avatar-frame-footer').boundingBox())!;
  await page.mouse.move(f.x + f.width / 2, f.y + 10);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(200);
  const afterFooter = await page.evaluate(() => ({
    doc: document.scrollingElement?.scrollTop ?? 0,
    main: (document.querySelector('.app-main') as HTMLElement | null)?.scrollTop ?? 0,
    body: (document.querySelector('.avatar-frame-body') as HTMLElement).scrollTop,
  }));
  expect(afterFooter).toEqual(after);
  expectClean(pageErrors, consoleErrors);
});

test('drag, wheel zoom, reset and insets stay functional', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await uploadAvatar(page);
  const canvas = page.locator('[data-avatar-frame-canvas]');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => parseFloat(await outputOf(page, '水平位置') ?? '')).toBeGreaterThan(5);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -240);
  await expect.poll(async () => parseFloat(await outputOf(page, '縮放') ?? '')).toBeGreaterThan(1.05);
  await page.locator('[data-avatar-frame-reset]').click();
  await expect.poll(async () => outputOf(page, '縮放')).toBe('1.00×');
  await expect.poll(async () => outputOf(page, '水平位置')).toBe('0.0%');
  expect(await canvas.evaluate((c: HTMLCanvasElement) => getComputedStyle(c).touchAction)).toBe('none');
  expectClean(pageErrors, consoleErrors);
});

test('export PNG keeps 512 RGBA composition', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await uploadAvatar(page);
  await page.locator('select[aria-label="輸出尺寸"]').selectOption('512');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-avatar-frame-export-png]').click(),
  ]);
  const path = await download.path();
  const buffer = readFileSync(path);
  writeFileSync(`${evidenceDir}export-after-512.png`, buffer);
  const png = decodePng(buffer);
  expect(png.width).toBe(512);
  expect(png.height).toBe(512);
  expect(png.channels).toBe(4);
  const at = (x: number, y: number) => {
    const o = (y * png.width + x) * 4;
    return [png.data[o], png.data[o + 1], png.data[o + 2], png.data[o + 3]];
  };
  expect(at(2, 2)[3]).toBe(0);
  expect(at(509, 509)[3]).toBe(0);
  expect(at(200, 200).slice(0, 3)).toEqual([200, 40, 40]);
  expect(at(320, 320).slice(0, 3)).toEqual([220, 190, 40]);
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText('已匯出 512×512');
  expectClean(pageErrors, consoleErrors);
});

test('more menu keeps project export/import reachable', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  const more = page.locator('[data-avatar-frame-more]');
  await more.click();
  const menu = page.locator('.avatar-frame-more-menu');
  await expect(menu).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  const items = menu.locator('[role="menuitem"]');
  expect(await items.count()).toBe(2);
  for (let i = 0; i < 2; i += 1) {
    const box = (await items.nth(i).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('.avatar-frame-footer').boundingBox())!.y);
  }
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-avatar-frame-export-json]').click(),
  ]);
  const project = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(project.schema).toBeTruthy();
  expect(project.settings.zoom).toBe(1);
  await expect(menu).toHaveCount(0);
  // change zoom, then restore through project import
  const canvas = page.locator('[data-avatar-frame-canvas]');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -240);
  await expect.poll(async () => parseFloat(await outputOf(page, '縮放') ?? '')).toBeGreaterThan(1.05);
  await more.click();
  await page.locator('[data-avatar-frame-import-json]').setInputFiles({
    name: 'avatar-frame-project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect.poll(async () => outputOf(page, '縮放')).toBe('1.00×');
  await expect(menu).toHaveCount(0);
  // Escape closes the menu but not the workshop
  await more.click();
  await expect(menu).toBeVisible();
  await expect(menu.locator('[role="menuitem"]').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(page.locator('[data-avatar-frame-studio]')).toBeVisible();
  // outside pointerdown closes the menu
  await more.click();
  await page.locator('.avatar-frame-body').click({ position: { x: 10, y: 10 } });
  await expect(menu).toHaveCount(0);
  expectClean(pageErrors, consoleErrors);
});

test('close button exits and cancel writes nothing', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const applyBefore = await page.evaluate(() => localStorage.getItem('rune.avatarFrameApply.v1'));
  await openStudio(page);
  await page.locator('.avatar-frame-close').click();
  await expect(page.locator('[data-avatar-frame-studio]')).toHaveCount(0);
  await expect(page.locator('[data-stash-tool="avatar-frame"]')).toBeFocused();
  const applyAfter = await page.evaluate(() => localStorage.getItem('rune.avatarFrameApply.v1'));
  expect(applyAfter).toBe(applyBefore);
  expectClean(pageErrors, consoleErrors);
});

test('keyboard navigation stays inside the workshop', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await page.locator('[data-avatar-frame-canvas]').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => parseFloat(await outputOf(page, '水平位置') ?? '')).toBeGreaterThan(0);
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('.rune-sheet:has(.avatar-frame-studio)')));
    expect(inside).toBe(true);
  }
  expectClean(pageErrors, consoleErrors);
});

test('reduced motion / transparency / contrast fallbacks', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (test.info().project.name === 'webkit') {
    await page.emulateMedia({ reducedMotion: 'reduce', reducedTransparency: 'reduce' });
    const matched = await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches);
    // same fallback block also triggers on prefers-contrast: more
    if (!matched) await page.emulateMedia({ reducedMotion: 'reduce', contrast: 'more' });
  } else {
    // Playwright emulateMedia does not wire prefers-reduced-transparency on Chromium; CDP does.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-motion', value: 'reduce' },
        { name: 'prefers-reduced-transparency', value: 'reduce' },
      ],
    });
  }
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches
    || matchMedia('(prefers-contrast: more)').matches)).toBe(true);
  const reduced = await page.evaluate(() => {
    const footer = document.querySelector('.avatar-frame-footer') as HTMLElement;
    const sheet = document.querySelector('.rune-sheet:has(.avatar-frame-studio)') as HTMLElement;
    return {
      footerBlur: getComputedStyle(footer).backdropFilter,
      sheetBg: getComputedStyle(sheet).backgroundColor,
      canvasTransition: getComputedStyle(document.querySelector('.avatar-frame-canvas') as HTMLElement).transitionDuration,
    };
  });
  expect(reduced.footerBlur).toBe('none');
  expect(reduced.sheetBg).toBe('rgb(33, 43, 50)');
  expect(reduced.canvasTransition).toBe('0s');
  await page.emulateMedia({ contrast: 'more' });
  await page.waitForTimeout(150);
  const contrast = await page.evaluate(() => {
    const button = document.querySelector('.avatar-frame-footer-actions button') as HTMLElement;
    return { border: getComputedStyle(button).borderTopColor, ink: getComputedStyle(button).color };
  });
  expect(contrast.border).toBe(contrast.ink);
  await page.screenshot({ path: `${evidenceDir}after-390-reduced.png` });
  expectClean(pageErrors, consoleErrors);
});

test('draft survives reload', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  const canvas = page.locator('[data-avatar-frame-canvas]');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -240);
  await expect.poll(async () => parseFloat(await outputOf(page, '縮放') ?? '')).toBeGreaterThan(1.05);
  const zoom = await outputOf(page, '縮放');
  await page.waitForTimeout(900);
  await page.reload();
  await prepareInteractiveApp(page);
  await openStudio(page);
  await expect.poll(async () => outputOf(page, '縮放')).toBe(zoom);
  expectClean(pageErrors, consoleErrors);
});

test('apply panel assigns and clears from the new layout', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await uploadAvatar(page);
  const applyButton = page.locator('[data-avatar-frame-apply="user"]');
  await applyButton.scrollIntoViewIfNeeded();
  const box = (await applyButton.boundingBox())!;
  const footer = (await page.locator('.avatar-frame-footer').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(footer.y);
  await applyButton.click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rune.avatarFrameApply.v1'))).toContain('user');
  await page.goto('/');
  await expect(page.locator('.framed-avatar').first()).toBeVisible();
  await page.goto('/stash');
  await page.locator('[data-stash-tool="avatar-frame"]').click();
  await expect(page.locator('[data-avatar-frame-studio]')).toBeVisible();
  const clearButton = page.locator('[data-avatar-frame-clear="user"]');
  await clearButton.scrollIntoViewIfNeeded();
  await clearButton.click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rune.avatarFrameApply.v1'))).not.toContain('"user"');
  expectClean(pageErrors, consoleErrors);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });
  test('390 touch targets and file chooser', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openStudio(page);
    await page.locator('[data-avatar-frame-more]').tap();
    await expect(page.locator('.avatar-frame-more-menu')).toBeVisible();
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('.avatar-frame-more-menu .avatar-frame-import').tap();
    const chooser = await chooserPromise;
    expect(chooser.isMultiple()).toBe(false);
    await page.locator('.avatar-frame-close').tap();
    await expect(page.locator('[data-avatar-frame-studio]')).toHaveCount(0);
    expectClean(pageErrors, consoleErrors);
  });
});