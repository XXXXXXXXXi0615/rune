import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'e2e/screenshots';

async function boot(page: Page, width: number, height: number, view: 'user' | 'agent' = 'user') {
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height });
  await page.goto(`/tidewatch${view === 'agent' ? '?stub' : ''}`, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId('tidewatch-page-root')).toBeVisible();
  if (view === 'agent') await page.getByRole('tab', { name: 'AGENT' }).click();
  await page.waitForTimeout(300);
}

test.describe('TIDEWATCH — Rune Hero restore', () => {
  test('USER 頁頂部恢復 canonical Rune artwork，資產來源正確', async ({ page }) => {
    await boot(page, 1440, 900);
    const hero = page.getByTestId('tidewatch-rune-hero');
    await expect(hero).toBeVisible();
    const src = await hero.locator('img').getAttribute('src');
    expect(src).toContain('tidewatch-hero-neutral.png');
    // presentation-only
    const style = await hero.evaluate((node) => {
      const s = getComputedStyle(node);
      const img = getComputedStyle(node.querySelector('img')!);
      return { pe: s.pointerEvents, us: s.userSelect || s.getPropertyValue('-webkit-user-select'), fit: img.objectFit };
    });
    expect(style.pe).toBe('none');
    expect(style.us).toBe('none');
    expect(style.fit).toBe('cover');
  });

  test('AGENT 共用 hero；切回 USER 可達', async ({ page }) => {
    await boot(page, 1440, 900, 'agent');
    await expect(page.getByTestId('tidewatch-rune-hero')).toBeVisible();
    await page.getByRole('tab', { name: 'USER' }).click();
    await expect(page.getByTestId('tidewatch-rune-hero')).toBeVisible();
  });

  test('390 / 430 / 1440：hero 幾何、臉部可見、無重疊、無溢出（light+dark）', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await page.addInitScript(() => { (window as any).__heroRejections = []; window.addEventListener('unhandledrejection', e => (window as any).__heroRejections.push(String(e.reason))); });
    for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }, { width: 1440, height: 900 }]) {
      await boot(page, viewport.width, viewport.height);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        const geo = await page.evaluate(() => {
          const hero = document.querySelector<HTMLElement>('[data-testid="tidewatch-rune-hero"]')!;
          const hr = hero.getBoundingClientRect();
          const overlaps = (selector: string) => {
            const el = document.querySelector<HTMLElement>(selector);
            if (!el) return false;
            const r = el.getBoundingClientRect();
            return hr.x < r.right && r.x < hr.right && hr.y < r.bottom && r.y < hr.bottom;
          };
          const orb = document.querySelector('[data-testid="route-status-island"]')?.getBoundingClientRect();
          const avatarOverlap = orb ? hr.x < orb.right && orb.x < hr.right && hr.y < orb.bottom && orb.y < hr.bottom : false;
          return {
            height: Math.round(hr.height),
            hitsTitle: overlaps('.tidewatch-title-block'),
            switchHeight: document.querySelector('.tw-view-switch')!.getBoundingClientRect().height,
            unified: !!document.querySelector('.tidewatch-hero-content .tw-view-switch'),
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            hitsSwitch: overlaps('.tw-view-switch'),
            hitsStatus: overlaps('[data-testid="tidewatch-today-quest"]'),
            hitsReportCta: overlaps('[data-testid="tidewatch-rulebook-summary"]'),
            avatarOverlap,
          };
        });
        const mobile = viewport.width <= 430;
        expect(geo.height, `${viewport.width} ${theme}`).toBeGreaterThanOrEqual(mobile ? 220 : 280);
        expect(geo.height, `${viewport.width} ${theme}`).toBeLessThanOrEqual(mobile ? 260 : 320);
        expect(geo.unified).toBe(true);
        expect(geo.hitsTitle).toBe(false);
        expect(geo.switchHeight).toBeGreaterThanOrEqual(48);
        expect(geo.switchHeight).toBeLessThanOrEqual(56);
        expect(geo.overflow, `${viewport.width} ${theme}`).toBe(0);
        expect(geo.hitsSwitch, `${viewport.width} ${theme} hero covers USER/AGENT`).toBe(false);
        expect(geo.hitsStatus, `${viewport.width} ${theme} hero covers 今日任務`).toBe(false);
        expect(geo.hitsReportCta, `${viewport.width} ${theme} hero covers 規則簿 entry`).toBe(false);
        expect(geo.avatarOverlap, `${viewport.width} ${theme} hero collides Companion`).toBe(false);
        await page.screenshot({ path: `${EVIDENCE}/tidewatch-rune-hero-${viewport.width}-${theme}-${testInfo.project.name}.png`, fullPage: false });
      }
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as any).__heroRejections)).toEqual([]);
  });
});
