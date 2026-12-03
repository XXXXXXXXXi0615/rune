import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function openHome(page: Page, width: number) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as Window & { __navUnhandled?: string[] }).__navUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __navUnhandled?: string[] }).__navUnhandled!.push(String(event.reason)));
  });
  await page.goto('/'); await prepareInteractiveApp(page);
  await expect(page.locator('.mobile-tab-bar')).toBeVisible();
}

test.describe('Rune Navigation Phase 1 — Primary Chat Moon Orb', () => {
  test('canonical IA、routes、More retirement and collapse control', async ({ page }) => {
    await openHome(page, 390);
    const dock = page.locator('.mobile-tab-bar');
    await expect(dock.locator('.mobile-tab-bar__item[data-tab-id="chat"]')).toHaveCount(0);
    await expect(dock.locator('[data-primary-navigation="true"]')).toHaveCount(1);
    expect(await dock.getByRole('button', { name: '聊天' }).getAttribute('aria-current')).toBeNull();
    await expect(page.getByRole('button', { name: '收合導覽列' })).toBeVisible();
    await dock.getByRole('button', { name: '聊天' }).click(); await expect(page).toHaveURL(/\/chat$/);
    await expect(page.locator('.mobile-tab-bar__chat-orb')).toHaveAttribute('aria-current', 'page');
    await dock.getByRole('button', { name: 'Home' }).click(); await expect(page).toHaveURL(/\/$/);
    await dock.getByRole('button', { name: 'Music' }).click(); await expect(page).toHaveURL(/\/music$/);
    await dock.getByRole('button', { name: 'Calendar' }).click(); await expect(page).toHaveURL(/\/calendar$/);
    await expect(dock.locator('[data-tab-id="more"]')).toHaveCount(0);
  });

  test('Chat Orb keyboard、focus 與 pressed geometry', async ({ page }) => {
    await openHome(page, 390);
    const orb = page.getByRole('button', { name: '聊天' });
    await orb.focus();
    expect(await orb.evaluate((node) => getComputedStyle(node).outlineStyle)).not.toBe('none');
    const before = await orb.boundingBox();
    await page.keyboard.press('Enter'); await expect(page).toHaveURL(/\/chat$/);
    await page.getByRole('button', { name: 'Home' }).click();
    await orb.focus(); await page.keyboard.down('Space');
    const pressed = await orb.evaluate((node) => getComputedStyle(node).transform);
    expect(pressed).not.toBe('none');
    await expect(orb).toBeFocused();
    await expect.poll(async () => (await orb.boundingBox())!.width).toBeLessThan(before!.width - 0.5);
    await page.keyboard.up('Space'); await expect(page).toHaveURL(/\/chat$/);
    await expect(orb).toBeFocused();
    await expect.poll(() => orb.evaluate((node) => ({
      transform: getComputedStyle(node).transform,
      activeAnimations: node.getAnimations().filter((animation) => animation.playState === 'running' || animation.playState === 'pending').length,
    }))).toEqual({ transform: 'none', activeAnimations: 0 });
    const after = await orb.boundingBox();
    expect(Math.abs(after!.width - before!.width)).toBeLessThan(0.5);
    expect(Math.abs(after!.height - before!.height)).toBeLessThan(0.5);
  });

  for (const width of [390, 430]) test(`${width}px Light/Dark Home、Chat、collapse visual closure`, async ({ page }, testInfo) => {
    await openHome(page, width); const errors = collectErrors(page);
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      const app = page.locator('#app'); const orb = page.locator('.mobile-tab-bar__chat-orb'); const dock = page.locator('.mobile-tab-bar');
      const geometry = await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
        const appRect = rect('#app'); const orbRect = rect('.mobile-tab-bar__chat-orb'); const dockRect = rect('.mobile-tab-bar');
        const tabs = Array.from(document.querySelectorAll<HTMLElement>('.mobile-tab-bar__item')).map((node) => node.getBoundingClientRect());
        return { appRect, orbRect, dockRect, tabs, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      expect(Math.abs((geometry.orbRect.left + geometry.orbRect.width / 2) - (geometry.appRect.left + geometry.appRect.width / 2))).toBeLessThan(1);
      const centerSlot = geometry.tabs[1].right;
      const nextSlot = geometry.tabs[2].left;
      expect(geometry.orbRect.top).toBeLessThan(geometry.dockRect.top);
      expect(geometry.orbRect.width).toBeGreaterThanOrEqual(44);
      expect(geometry.orbRect.left).toBeGreaterThanOrEqual(centerSlot + 3);
      expect(geometry.orbRect.right).toBeLessThanOrEqual(nextSlot - 3);
      expect(geometry.overflow).toBe(0); expect(geometry.tabs.every((tab) => tab.width >= 44 && tab.height >= 44)).toBe(true);
      await expect(page.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
      await expect(orb).not.toHaveAttribute('aria-current');
      const petOverlap = await page.evaluate(() => {
        const pet = document.querySelector<HTMLElement>('.companion-pet')?.getBoundingClientRect();
        const safe = document.querySelector<HTMLElement>('.mobile-tab-bar')!.getBoundingClientRect();
        const orb = document.querySelector<HTMLElement>('.mobile-tab-bar__chat-orb')!.getBoundingClientRect();
        if (!pet || !pet.width) return false;
        const hits = (target: DOMRect) => pet.left < target.right && pet.right > target.left && pet.top < target.bottom && pet.bottom > target.top;
        return hits(safe) || hits(orb);
      });
      expect(petOverlap).toBe(false);
      await page.screenshot({ path: `e2e/screenshots/rune-nav-chat-orb-${width}-${theme}-home-${testInfo.project.name}.png`, fullPage: true });
      await orb.click(); await expect(page).toHaveURL(/\/chat$/); await expect(orb).toHaveAttribute('aria-current', 'page');
      await page.screenshot({ path: `e2e/screenshots/rune-nav-chat-orb-${width}-${theme}-chat-${testInfo.project.name}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Home' }).click();
      await page.getByRole('button', { name: '收合導覽列' }).click(); await expect(page.getByRole('button', { name: '展開導覽列' })).toBeVisible();
      await page.screenshot({ path: `e2e/screenshots/rune-nav-chat-orb-${width}-${theme}-collapsed-${testInfo.project.name}.png`, fullPage: true });
      await page.getByRole('button', { name: '展開導覽列' }).click();
    }
    expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __navUnhandled?: string[] }).__navUnhandled ?? [])).toEqual([]);
  });
});
