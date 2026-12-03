import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const evidence = 'docs/reports/evidence/rune-navigation-n1';
const ACTIONS = [
  ['Chat', '/chat'], ['Music', '/music'], ['素材庫', '/stash'], ['Calendar', '/calendar'],
  ['設定', '/settings'], ['Lexicon', '/moonlex'], ['觀測站', '/tidewatch'],
] as const;

async function boot(page: Page, width: number, height: number, route = '/') {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    const NativeEventSource = window.EventSource;
    class TestEventSource extends EventTarget {
      static CONNECTING = 0; static OPEN = 1; static CLOSED = 2;
      CONNECTING = 0; OPEN = 1; CLOSED = 2; readyState = 1; withCredentials = false;
      onerror: ((this: EventSource, ev: Event) => unknown) | null = null;
      onmessage: ((this: EventSource, ev: MessageEvent) => unknown) | null = null;
      onopen: ((this: EventSource, ev: Event) => unknown) | null = null;
      url: string;
      constructor(url: string | URL, options?: EventSourceInit) {
        super(); this.url = String(url);
        if (!this.url.startsWith('http://127.0.0.1:47832/')) return new NativeEventSource(url, options) as unknown as TestEventSource;
      }
      close() { this.readyState = this.CLOSED; }
    }
    Object.defineProperty(window, 'EventSource', { value: TestEventSource, configurable: true });
  });
  await unlockWithDefaults(page);
  await page.goto(route);
  await prepareInteractiveApp(page);
  mkdirSync(evidence, { recursive: true });
}

const trigger = (page: Page) => page.getByTestId('route-status-island');
const panel = (page: Page) => page.getByRole('dialog', { name: 'Rune 快捷工具' });
const recentToggle = (page: Page) => page.getByRole('button', { name: '最近頁面', exact: true });

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [390, 500], [1440, 900]] as const) {
  test(`vertical panel geometry and interaction ${width}x${height}`, async ({ page }, info) => {
    const errors = collectErrors(page);
    await boot(page, width, height);
    await expect(trigger(page)).toHaveAttribute('aria-haspopup', 'dialog');
    if (width === 390 && height === 844) {
      await trigger(page).click();
      await expect(panel(page)).toBeVisible();
      await page.screenshot({ path: `${evidence}/${info.project.name}-${width}x${height}-dark-collapsed.png` });
      await recentToggle(page).click();
      await page.screenshot({ path: `${evidence}/${info.project.name}-${width}x${height}-dark-recent.png` });
      await page.keyboard.press('Escape');
    }
    const lightToggle = page.getByRole('button', { name: '切換至淺色模式' });
    if (await lightToggle.isVisible().catch(() => false)) await lightToggle.click();
    await trigger(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).toHaveAttribute('aria-modal', 'false');
    await expect(panel(page).locator('.rune-launcher-action')).toHaveCount(7);
    await expect(panel(page).locator('.rune-launcher-action').first()).toBeFocused();
    expect(await panel(page).locator('.rune-launcher-action').evaluateAll(nodes => nodes.map(node => node.textContent?.trim()))).toEqual(ACTIONS.map(([label]) => label));
    const geometry = await page.evaluate(() => {
      const shell = document.querySelector('#app')!.getBoundingClientRect();
      const nav = document.querySelector('.rune-navigation-panel')!.getBoundingClientRect();
      const dock = document.querySelector('.mobile-tab-bar, .mobile-dock-reveal')?.getBoundingClientRect();
      const blurs = [...document.querySelectorAll('.rune-navigation-panel *')].filter(node => {
        const style = getComputedStyle(node); return (style.backdropFilter && style.backdropFilter !== 'none') || (style.webkitBackdropFilter && style.webkitBackdropFilter !== 'none');
      }).length;
      return { shell: shell.toJSON(), nav: nav.toJSON(), dock: dock?.toJSON(), doc: document.documentElement.scrollWidth, blurs };
    });
    expect(geometry.nav.left).toBeGreaterThanOrEqual(geometry.shell.left);
    expect(geometry.nav.right).toBeLessThanOrEqual(geometry.shell.right);
    if (geometry.dock?.height) expect(geometry.nav.bottom).toBeLessThanOrEqual(geometry.dock.top);
    expect(geometry.doc).toBeLessThanOrEqual(width);
    expect(geometry.blurs).toBe(0);
    await page.screenshot({ path: `${evidence}/${info.project.name}-${width}x${height}-light-collapsed.png` });
    await recentToggle(page).click();
    await expect(recentToggle(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('recent-pages-inline')).toBeVisible();
    await page.screenshot({ path: `${evidence}/${info.project.name}-${width}x${height}-light-recent.png` });
    await recentToggle(page).click();
    await expect(page.getByTestId('recent-pages-inline')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    await trigger(page).click();
    await page.mouse.click(Math.max(1, geometry.shell.left + 2), Math.min(height - 2, geometry.nav.bottom + 4));
    await expect(panel(page)).toHaveCount(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('canonical routes and recent MRU stay in one panel', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, 390, 844);
  for (const [label, route] of ACTIONS) {
    await trigger(page).click();
    await panel(page).getByRole('button', { name: `打開${label}` }).click();
    await expect(page).toHaveURL(new RegExp(`${route.replace('/', '\\/')}$`));
    await prepareInteractiveApp(page);
  }
  for (const label of ['Chat', 'Music'] as const) {
    await trigger(page).click();
    await panel(page).getByRole('button', { name: `打開${label}` }).click();
    await prepareInteractiveApp(page);
  }
  // Music routes own their own bottom navigation and hide the canonical dock
  // (resolveDockVisibility excludes /music). Return to a dock-bearing route
  // before using the dock to go home, otherwise the dock lookup has no target.
  await trigger(page).click();
  await panel(page).getByRole('button', { name: '打開Calendar' }).click();
  await prepareInteractiveApp(page);
  await page.locator('[data-tab-id="home"]').click();
  await prepareInteractiveApp(page);
  await trigger(page).click();
  await recentToggle(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const ids = await page.locator('[data-page-id]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-page-id')));
  expect(ids.length).toBeLessThanOrEqual(6);
  expect(new Set(ids).size).toBe(ids.length);
  const first = page.locator('[data-page-id]').first();
  const firstId = await first.getAttribute('data-page-id');
  await first.getByRole('button', { name: /^從最近頁面移除/ }).click();
  await expect(page.locator(`[data-page-id="${firstId}"]`)).toHaveCount(0);
  await expect(page.locator('.recent-pages-switcher__announcement')).toContainText('頁面資料未刪除');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('dark, reduced motion, focus order and narrow shell projection', async ({ page }, info) => {
  const errors = collectErrors(page);
  await boot(page, 1440, 900);
  await page.evaluate(() => { const app = document.querySelector<HTMLElement>('#app')!; app.style.width = '430px'; app.style.marginInline = 'auto'; });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await trigger(page).focus();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
  const box = await panel(page).boundingBox();
  const shell = await page.locator('#app').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(shell!.x);
  expect(box!.x + box!.width).toBeLessThanOrEqual(shell!.x + shell!.width);
  expect(await panel(page).locator('button').evaluateAll(nodes => nodes.every(node => node.tabIndex === 0))).toBe(true);
  if (info.project.name === 'chromium') await page.keyboard.press('Tab');
  else await page.keyboard.press('ArrowDown');
  await expect(panel(page).locator('.rune-launcher-action').nth(1)).toBeFocused();
  await page.screenshot({ path: `${evidence}/${info.project.name}-1440-narrow-shell-dark.png` });
  expect(await panel(page).locator('.rune-launcher-action').first().evaluate(node => getComputedStyle(node).transitionDuration)).toMatch(/0\.01ms|0s/);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('safety blocker closes the panel without mutating owners', async ({ page }) => {
  await boot(page, 390, 844, '/calendar');
  await page.getByRole('gridcell').nth(10).click();
  await expect(page.locator('#calendar-utility-panel')).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await page.getByRole('button', { name: '關閉日程面板' }).click();
  await trigger(page).click();
  await expect(panel(page)).toBeVisible();
});
