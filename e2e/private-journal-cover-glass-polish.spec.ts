import { expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test, seedHeader, openHeader } from './helpers/headerClosure';

const credential = 'header-regression-fixture';
const before = process.env.COVER_GLASS_BEFORE === '1';
const evidence = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/journal-cover-glass-polish-evidence';
const cover = (page: Page) => page.getByTestId('daily-log-entry');
const gate = (page: Page) => page.getByRole('dialog', { name: '私人札記', exact: true });

async function boot(page: Page, width: number, height: number, theme: 'light' | 'dark') {
  await page.setViewportSize({ width, height });
  await seedHeader(page);
  await openHeader(page);
  await page.evaluate(next => (window as typeof window & { __store: { getState: () => { setTheme: (theme: string) => void } } }).__store.getState().setTheme(next), theme);
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
  await expect(cover(page)).toBeVisible();
}

for (const config of [
  { name: '360-light', width: 360, height: 800, theme: 'light' as const },
  { name: '390-light', width: 390, height: 844, theme: 'light' as const },
  { name: '390-dark', width: 390, height: 844, theme: 'dark' as const },
  { name: '430-light', width: 430, height: 932, theme: 'light' as const },
  { name: '430-dark', width: 430, height: 932, theme: 'dark' as const },
  { name: '390x500-light', width: 390, height: 500, theme: 'light' as const },
  { name: '1440-narrow-shell', width: 1440, height: 900, theme: 'light' as const },
]) {
  test(`${config.name}: expanded Access Key stays a readable single-cover glass surface`, async ({ page }, info) => {
    await boot(page, config.width, config.height, config.theme);
    await mkdir(evidence, { recursive: true });
    if (before) await page.screenshot({ path: `${evidence}/before-${info.project.name}-${config.name}-collapsed.png` });
    await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
    await expect(gate(page)).toBeVisible();
    await page.screenshot({ path: `${evidence}/${before ? 'before' : 'after'}-${info.project.name}-${config.name}-expanded.png` });
    if (before) return;

    await expect(page.locator('.daily-log-gate-overlay')).toHaveCount(0);
    const headingBox = await cover(page).getByRole('heading', { name: '私人札記', exact: true }).boundingBox();
    expect(headingBox).not.toBeNull();
    expect(headingBox!.width).toBeLessThanOrEqual(1);
    expect(headingBox!.height).toBeLessThanOrEqual(1);
    await expect(gate(page)).toContainText('入口驗證不等於資料加密。');
    await expect(gate(page)).not.toContainText('請驗證身分以開啟日記');
    const geometry = await cover(page).evaluate(node => {
      const app = document.getElementById('app')!;
      const bounds = node.getBoundingClientRect();
      const appBounds = app.getBoundingClientRect();
      const panel = node.querySelector<HTMLElement>('.daily-log-cover-gate')!;
      const input = panel.querySelector<HTMLInputElement>('input')!;
      return {
        viewport: innerWidth,
        app: { width: appBounds.width, left: appBounds.left, right: appBounds.right, scrollWidth: app.scrollWidth, clientWidth: app.clientWidth },
        cover: { left: bounds.left, right: bounds.right, scrollWidth: (node as HTMLElement).scrollWidth, clientWidth: (node as HTMLElement).clientWidth },
        panel: { background: getComputedStyle(panel).backgroundColor, backdrop: getComputedStyle(panel).backdropFilter || getComputedStyle(panel).webkitBackdropFilter },
        input: { background: getComputedStyle(input).backgroundColor },
      };
    });
    expect(geometry.cover.left).toBeGreaterThanOrEqual(geometry.app.left - 1);
    expect(geometry.cover.right).toBeLessThanOrEqual(geometry.app.right + 1);
    expect(geometry.cover.scrollWidth).toBeLessThanOrEqual(geometry.cover.clientWidth + 1);
    expect(geometry.app.scrollWidth).toBeLessThanOrEqual(geometry.app.clientWidth + 1);
    if (config.width === 1440) expect(geometry.app.width).toBeLessThanOrEqual(431);
    expect(geometry.panel.background).not.toBe('rgba(0, 0, 0, 0)');
    expect(geometry.input.background).not.toBe('rgba(0, 0, 0, 0)');
    expect(geometry.panel.backdrop).toContain('blur');
    for (const control of await gate(page).locator('button,input').all()) {
      const bounds = await control.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.width).toBeGreaterThanOrEqual(44);
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
    }
  });
}

test('password visibility, wrong credential, Enter, Escape, focus and grant revocation remain canonical', async ({ page }) => {
  await boot(page, 390, 844, 'light');
  const snapshot = await page.evaluate(() => ({
    auth: JSON.stringify((window as typeof window & { __store: { getState: () => { auth: unknown } } }).__store.getState().auth),
    storage: localStorage.getItem('lunartide_data'),
  }));
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  const field = page.getByLabel('Access Key', { exact: true });
  await expect(field).toBeFocused();
  await page.getByRole('button', { name: '顯示憑證', exact: true }).click();
  await expect(field).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: '隱藏憑證', exact: true }).click();
  await expect(field).toHaveAttribute('type', 'password');
  const submit = gate(page).getByRole('button', { name: '解鎖', exact: true });
  await field.fill('');
  await expect(submit).toBeDisabled();
  await field.fill('wrong');
  const sawBusy = await page.evaluate(() => new Promise<boolean>(resolve => {
    const button = document.querySelector<HTMLButtonElement>('.daily-log-cover-gate button[type="submit"]')!;
    const observer = new MutationObserver(() => {
      if (button.getAttribute('aria-busy') === 'true') { observer.disconnect(); resolve(true); }
    });
    observer.observe(button, { attributes: true, attributeFilter: ['aria-busy'] });
    button.click();
    window.setTimeout(() => { observer.disconnect(); resolve(false); }, 1000);
  }));
  expect(sawBusy).toBe(true);
  await expect(gate(page).getByRole('alert')).toContainText('憑證不正確');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.daily-log-library')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(snapshot.storage);
  await field.fill(credential);
  await field.press('Enter');
  await expect(page.locator('.daily-log-library')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify((window as typeof window & { __store: { getState: () => { auth: unknown } } }).__store.getState().auth))).toBe(snapshot.auth);
  await page.getByRole('button', { name: '鎖定私人札記', exact: true }).click();
  await expect(page.getByRole('button', { name: '解鎖札記', exact: true })).toBeVisible();
  await expect(page.locator('.daily-log-library')).toHaveCount(0);
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(gate(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '解鎖札記', exact: true })).toBeFocused();
});

test('virtual-keyboard height, press feedback, focus and Reduced Motion stay usable', async ({ page, browserName }) => {
  await boot(page, 390, 844, 'dark');
  const trigger = page.getByRole('button', { name: '解鎖札記', exact: true });
  const box = await trigger.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(120);
  expect(await trigger.evaluate(node => getComputedStyle(node).transform)).not.toBe('none');
  await page.mouse.up();
  await expect(gate(page)).toBeVisible();
  const field = page.getByLabel('Access Key', { exact: true });
  expect(await field.evaluate(node => getComputedStyle(node).outlineStyle)).not.toBe('none');
  await page.setViewportSize({ width: 390, height: 320 });
  const submit = gate(page).getByRole('button', { name: '解鎖', exact: true });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Escape');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await trigger.click();
  expect(await gate(page).evaluate(node => getComputedStyle(node).transitionDuration)).toBe('0s');
  const unlock = gate(page).getByRole('button', { name: '解鎖', exact: true });
  expect(await unlock.evaluate(node => getComputedStyle(node).transitionDuration)).toBe('0s');
  for (let index = 0; index < 5; index += 1) await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  expect(await gate(page).evaluate(node => node.contains(document.activeElement))).toBe(true);
});

test('stylesheet includes an opaque fallback before the enhanced backdrop-filter layer', async ({ page }) => {
  await boot(page, 390, 844, 'light');
  const source = await page.evaluate(async () => fetch('/src/components/journal/DailyLog.css').then(response => response.text()));
  expect(source).toContain('/* Cover glass fallback: readable without backdrop-filter. */');
  expect(source).toMatch(/@supports\s*\(\(backdrop-filter:blur\(1px\)\)/);
});
