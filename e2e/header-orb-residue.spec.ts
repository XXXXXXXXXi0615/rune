import { test, expect } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import fs from 'node:fs';
const routes = ['/', '/chat', '/chat/moments', '/tidewatch', '/calendar', '/settings'];
for (const width of [360, 390, 430, 1024, 1440]) for (const theme of ['light', 'dark']) test(`${width} ${theme}: canonical image excludes legacy layer across standard routes`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 }); await unlockWithDefaults(page);
  // The local Codex relay is optional infrastructure, not part of Header. Keep
  // this visual regression deterministic when the relay is not running.
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: ': test relay\n\n',
  }));
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); if (m.text() === '__orb_rejection__') errors.push('unhandledrejection'); });
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => addEventListener('unhandledrejection', () => console.debug('__orb_rejection__')));
  for (const route of routes) {
    await page.goto(route); await prepareInteractiveApp(page);
    await page.evaluate(theme => (window as any).__store.getState().setTheme(theme), theme);
    const orb = page.getByTestId('route-status-island');
    await expect(orb.locator('img')).toHaveCount(1);
    await expect.poll(() => orb.locator('img').evaluate((n: HTMLImageElement) => n.complete && n.naturalWidth > 0)).toBe(true);
    await expect(orb.locator('.rune-brand-logo__legacy')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    const box = await orb.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(44);
    await orb.click(); await expect(orb).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape'); await expect(orb).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: '開啟每日狀態', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /切換至.*模式/ })).toBeVisible();
    if (route === '/chat/moments' && width === 390) {
      await page.mouse.move(0, 0);
      fs.mkdirSync('docs/reports/header-orb-residue', { recursive: true });
      await orb.screenshot({ path: `docs/reports/header-orb-residue/${info.project.name}-${theme}-1x.png` });
    }
  }
  expect(errors).toEqual([]);
});
test('decode failure preserves existing legacy fallback exclusively', async ({ page }) => {
  await unlockWithDefaults(page);
  const errors: string[] = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
  await page.route('**/branding/rune/rune-logo-neutral.png', route => route.fulfill({ status: 200, contentType: 'image/png', body: 'not an image' }));
  await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  const orb = page.getByTestId('route-status-island');
  await expect(orb.locator('.rune-brand-logo__legacy')).toHaveCount(1);
  await expect(orb.locator('img')).toHaveCount(0); expect(errors).toEqual([]);
});
test('2x header image has one clean content layer and unchanged circular frame', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage(); await unlockWithDefaults(page); await page.goto('http://127.0.0.1:5173/chat/moments'); await prepareInteractiveApp(page);
  const orb = page.getByTestId('route-status-island'); await expect(orb.locator('img')).toHaveCount(1); await expect(orb.locator('.rune-brand-logo__legacy')).toHaveCount(0);
  fs.mkdirSync('docs/reports/header-orb-residue', { recursive: true }); await orb.screenshot({ path: `docs/reports/header-orb-residue/${info.project.name}-2x.png` }); await context.close();
});
