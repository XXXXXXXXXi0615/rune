import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'e2e/screenshots';

async function boot(page: Page, route: string, width = 390, height = 844) {
  await page.route('**/*', (r) => { const u = r.request().url(); if (u.includes('fonts.g')) return r.abort(); return r.continue(); });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height });
  await page.goto(route, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('.mobile-tab-bar')).toBeVisible();
  await page.waitForTimeout(250);
}

test.describe('RUNE NAVIGATION PHASE 1.1 — Primary Chat Orb visual closure', () => {
  test('More presentation retired while canonical secondary routes remain registered', async ({ page }) => {
    await boot(page, '/calendar');
    await expect(page.locator('[data-tab-id="more"], .mobile-more-sheet')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '收合導覽列' })).toBeVisible();
  });

  test('Home active uses an icon and dot with Chinese accessible names', async ({ page }) => {
    await boot(page, '/');
    const dock = page.locator('.mobile-tab-bar');
    await expect(dock.locator('.mobile-tab-bar__label, .mobile-tab-bar__pill')).toHaveCount(0);
    const buttons = dock.locator('button');
    await expect(buttons).toHaveCount(5);
    expect(await buttons.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label'))))
      .toEqual(['首頁', '音樂', '與 Rune 對話', '日曆', '收合導覽列']);
    const home = dock.locator('[data-tab-id="home"]');
    await expect(home).toHaveAttribute('aria-current', 'page');
    const state = await home.evaluate((node) => {
      const dot = getComputedStyle(node, '::after');
      return { width: dot.width, height: dot.height, opacity: dot.opacity,
        background: getComputedStyle(node).backgroundColor,
        iconOpacity: getComputedStyle(node.querySelector('.mobile-tab-bar__icon')!).opacity };
    });
    expect(state).toEqual({ width: '4px', height: '4px', opacity: '0.7', background: 'rgba(0, 0, 0, 0)', iconOpacity: '1' });
    expect(await dock.locator('[data-tab-id="music"] .mobile-tab-bar__icon').evaluate((n) => getComputedStyle(n).opacity)).toBe('0.45');
  });

  test('Chat active：orb halo 加強但仍收斂；其它 route orb 保持 primary 而非 route-active', async ({ page }) => {
    await boot(page, '/chat');
    const activeFilter = await page.locator('.mobile-tab-bar__chat-orb.is-active').evaluate((node) => getComputedStyle(node).filter);
    expect(activeFilter).toContain('11px');
    await boot(page, '/');
    const idle = await page.locator('.mobile-tab-bar__chat-orb').evaluate((node) => ({
      isActive: node.classList.contains('is-active'),
      filter: getComputedStyle(node).filter,
    }));
    expect(idle.isActive).toBe(false);
    expect(idle.filter).toContain('12px');
  });

  test('responsive 390/430 light/dark：無溢出、無重疊、Companion 碰撞=0', async ({ page }) => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }]) {
      await boot(page, '/', viewport.width, viewport.height);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        const geo = await page.evaluate(() => {
          const orbBox = document.querySelector<HTMLElement>('.mobile-tab-bar__chat-orb')!.getBoundingClientRect();
          const orb = { cx: orbBox.x + orbBox.width / 2, cy: orbBox.y + orbBox.height / 2, r: orbBox.width / 2 };
          // Visual collision = the orb CIRCLE covering an item's icon/label
          // content (bounding boxes always graze on the floating moon design).
          const contents = Array.from(document.querySelectorAll<HTMLElement>('.mobile-tab-bar__item .mobile-tab-bar__icon, .mobile-tab-bar__item .mobile-tab-bar__label')).map((n) => n.getBoundingClientRect());
          const circleHitsRect = (r: DOMRect) => {
            const nx = Math.max(r.x, Math.min(orb.cx, r.right)); const ny = Math.max(r.y, Math.min(orb.cy, r.bottom));
                        // Grazing (<=6px penetration) counts as clear: the floating moon
            // may approach an item but must not cover its readable content.
            return Math.hypot(orb.cx - nx, orb.cy - ny) < orb.r - 6;
          };
          const itemOverlap = contents.some(circleHitsRect);
          if (itemOverlap) console.log('OVERLAP-DETAIL:', JSON.stringify(contents.map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }))));
          const orbEl = document.querySelector('[data-testid="route-status-island"]')?.getBoundingClientRect();
          const companionOverlap = orbEl ? orbBox.x < orbEl.right && orbEl.x < orbBox.right && orbBox.y < orbEl.bottom && orbEl.y < orbBox.bottom : false;
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            itemOverlap,
            companionOverlap,
          };
        });
        expect(geo.overflow, `overflow ${viewport.width} ${theme} ${JSON.stringify(geo)}`).toBe(0);
        expect(geo.itemOverlap, `itemOverlap ${viewport.width} ${theme}`).toBe(false);
        expect(geo.companionOverlap, `companion ${viewport.width} ${theme}`).toBe(false);
        await page.screenshot({ path: `${EVIDENCE}/nav-1-1-${viewport.width}-${theme}.png`, fullPage: false });
      }
    }
  });
});
