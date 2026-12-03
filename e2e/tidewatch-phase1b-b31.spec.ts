import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];

async function openTidewatch(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as Window & { __twUnhandled?: string[] }).__twUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __twUnhandled?: string[] }).__twUnhandled!.push(String(event.reason)));
  });
  await page.goto('/tidewatch', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

async function seedOldCheckIn(page: Page) {
  await page.evaluate(async () => {
    const request = indexedDB.open('lunartide-tidewatch-v1', 1);
    await new Promise<void>((resolve, reject) => { request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
    const db = request.result; const transaction = db.transaction('checkins', 'readwrite');
    transaction.objectStore('checkins').put({ id: 'b31-old', createdAt: Date.now() - 3 * 60 * 60_000, activity: 'working', mood: 3, energy: 3, focus: 3 });
    await new Promise<void>((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); }); db.close();
  });
}

async function dragBy(page: Page, target: ReturnType<Page['getByRole']>, dx: number, dy: number) {
  const box = await target.boundingBox();
  if (!box) throw new Error('drag target has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
}

test.describe('TIDEWATCH Phase 1B-B.3.1 unified utility host', () => {
  for (const viewport of VIEWPORTS) test(`${viewport.width}×${viewport.height}: idle is exclusive and shell-anchored above Dock`, async ({ page }) => {
    const runtime = collectErrors(page);
    await page.setViewportSize(viewport);
    await openTidewatch(page);
    const host = page.getByTestId('checkin-utility-host');
    await expect(host).toHaveAttribute('data-mode', 'idle');
    await expect(page.getByTestId('tidewatch-checkin-float')).toHaveCount(1);
    await expect(page.getByTestId('checkin-nudge')).toHaveCount(0);
    const geometry = await page.evaluate(() => {
      const host = document.querySelector('[data-testid="checkin-utility-host"]')!.getBoundingClientRect();
      const shell = document.querySelector('.tidewatch-shell')!.getBoundingClientRect();
      const dockRects = [...document.querySelectorAll<HTMLElement>('.mobile-tab-bar, .mobile-dock-hide, .mobile-dock-reveal')].map((node) => { const rect = node.getBoundingClientRect(); return { top: rect.top, bottom: rect.bottom }; }).filter((rect) => rect.top < innerHeight && rect.bottom > 0);
      const rootStyle = getComputedStyle(document.documentElement); const dockHeight = Number.parseFloat(rootStyle.getPropertyValue('--mtb-height')) || 66; const dockOffset = Number.parseFloat(rootStyle.getPropertyValue('--mtb-bottom-offset')) || 6;
      dockRects.push({ top: innerHeight - dockHeight - dockOffset - 48, bottom: innerHeight });
      return { host: { left: host.left, right: host.right, bottom: host.bottom }, shell: { left: shell.left, right: shell.right }, dockTop: dockRects.length ? Math.min(...dockRects.map((rect) => rect.top)) : innerHeight, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(geometry.host.left).toBeGreaterThanOrEqual(geometry.shell.left + 13);
    expect(geometry.host.right).toBeLessThanOrEqual(geometry.shell.right - 13);
    expect(geometry.dockTop - geometry.host.bottom).toBeGreaterThanOrEqual(13);
    expect(geometry.dockTop - geometry.host.bottom).toBeLessThanOrEqual(15);
    expect(geometry.overflow).toBe(0);
    expect(runtime.consoleErrors).toEqual([]); expect(runtime.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled)).toEqual([]);
  });

  test('nudge replaces the pill, reuses Rune, and editing grows from the same anchor', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    const idleRuneSrc = await page.getByTestId('tidewatch-checkin-rune').locator('img').getAttribute('src');
    await seedOldCheckIn(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const host = page.getByTestId('checkin-utility-host');
    await expect(host).toHaveAttribute('data-mode', 'nudge');
    await expect(page.getByTestId('tidewatch-checkin-float')).toHaveCount(0);
    const nudge = page.getByTestId('checkin-nudge');
    await expect(nudge).toBeVisible();
    await expect.poll(() => host.evaluate((node) => Math.abs(node.getBoundingClientRect().bottom - Number(node.getAttribute('data-anchor-y'))))).toBeLessThanOrEqual(1);
    await expect.poll(() => page.evaluate(() => document.querySelector('.tidewatch-shell')!.getBoundingClientRect().right - document.querySelector('[data-testid="checkin-utility-host"]')!.getBoundingClientRect().right)).toBeGreaterThanOrEqual(13);
    await expect.poll(() => page.evaluate(() => document.querySelector('.tidewatch-shell')!.getBoundingClientRect().right - document.querySelector('[data-testid="checkin-utility-host"]')!.getBoundingClientRect().right)).toBeLessThanOrEqual(15);
    const nudgeRune = page.getByTestId('checkin-nudge-rune');
    expect(await nudgeRune.locator('img').getAttribute('src')).toBe(idleRuneSrc);
    const before = await host.evaluate((node) => { const rect = node.getBoundingClientRect(); return { right: rect.right, bottom: rect.bottom, anchor: node.getAttribute('data-anchor-y') }; });
    const art = await page.evaluate(() => { const rune = document.querySelector('[data-testid="checkin-nudge-rune"]')!.getBoundingClientRect(); const titleNode = document.querySelector('.checkin-nudge>strong')!; const range = document.createRange(); range.selectNodeContents(titleNode); const title = range.getBoundingClientRect(); const close = document.querySelector('.checkin-nudge__close')!.getBoundingClientRect(); return { height: rune.height, overlapTitle: rune.left < title.right && rune.right > title.left && rune.top < title.bottom && rune.bottom > title.top, overlapClose: rune.left < close.right && rune.right > close.left && rune.top < close.bottom && rune.bottom > close.top }; });
    expect(art.height).toBeGreaterThanOrEqual(56); expect(art.height).toBeLessThanOrEqual(70); expect(art.overlapTitle).toBe(false); expect(art.overlapClose).toBe(false);
    await nudge.getByRole('button', { name: '去打卡' }).click();
    await expect(host).toHaveAttribute('data-mode', 'editing');
    await expect(page.getByTestId('checkin-nudge')).toHaveCount(0);
    await expect(page.getByTestId('tidewatch-checkin-float')).toHaveAttribute('data-collapsed', 'false');
    await expect(host).toHaveAttribute('data-anchor-y', before.anchor ?? '');
    await expect.poll(() => host.evaluate((node, anchorBottom) => Math.abs(node.getBoundingClientRect().bottom - anchorBottom), before.bottom)).toBeLessThanOrEqual(1);
    await expect.poll(() => page.evaluate(() => document.querySelector('.tidewatch-shell')!.getBoundingClientRect().right - document.querySelector('[data-testid="checkin-utility-host"]')!.firstElementChild!.getBoundingClientRect().right)).toBeLessThanOrEqual(15);
    await expect.poll(() => page.evaluate(() => document.querySelector('.tidewatch-shell')!.getBoundingClientRect().right - document.querySelector('[data-testid="checkin-utility-host"]')!.firstElementChild!.getBoundingClientRect().right)).toBeGreaterThanOrEqual(13);
    expect(Math.abs((await host.evaluate((node) => node.getBoundingClientRect().right)) - before.right)).toBeLessThanOrEqual(4);
    await page.getByRole('button', { name: '收起 Check-in' }).click();
    await expect(host).toHaveAttribute('data-mode', 'idle');
    await expect.poll(() => host.evaluate((node, anchorBottom) => Math.abs(node.getBoundingClientRect().bottom - anchorBottom), before.bottom)).toBeLessThanOrEqual(1);
    await expect.poll(() => page.evaluate(() => document.querySelector('.tidewatch-shell')!.getBoundingClientRect().right - document.querySelector('[data-testid="checkin-utility-host"]')!.getBoundingClientRect().right)).toBeLessThanOrEqual(15);
    expect(Math.abs((await host.evaluate((node) => node.getBoundingClientRect().right)) - before.right)).toBeLessThanOrEqual(4);
  });

  test('dragged editing placement is shared with the collapsed pill', async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await openTidewatch(page);
    await page.getByRole('button', { name: /展開 Check-in/ }).click();
    const host = page.getByTestId('checkin-utility-host');
    await dragBy(page, page.getByRole('button', { name: '拖動 Check-in 浮窗' }), -220, -90);
    const editing = await host.evaluate((node) => { const rect = node.getBoundingClientRect(); return { edge: node.getAttribute('data-edge'), left: rect.left, bottom: rect.bottom }; });
    expect(editing.edge).toBe('left');
    await page.getByRole('button', { name: '收起 Check-in' }).click();
    const idle = await host.evaluate((node) => { const rect = node.getBoundingClientRect(); return { edge: node.getAttribute('data-edge'), left: rect.left, bottom: rect.bottom }; });
    expect(idle.edge).toBe('left');
    expect(Math.abs(idle.left - editing.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(idle.bottom - editing.bottom)).toBeLessThanOrEqual(1);
  });
});
