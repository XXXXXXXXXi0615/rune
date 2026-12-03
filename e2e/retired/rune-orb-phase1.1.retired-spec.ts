import { expect, test, type Page } from '@playwright/test';

const EVIDENCE = 'docs/reports/evidence/rune-orb-phase1.1';

async function unlock(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', event => console.error('unhandledrejection', String(event.reason)));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    if (!sessionStorage.getItem('rune-orb-phase1-1-seeded')) {
      localStorage.removeItem('lunartide-rune-orb-position-v1');
      sessionStorage.setItem('rune-orb-phase1-1-seeded', 'true');
    }
  });
}

async function ready(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await unlock(page);
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

test('Home uses App Frame rails, compact cluster, clamp, persistence and resize restore', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  const geometry = await page.evaluate(() => {
    const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().toJSON();
    return {
      viewport: { width: innerWidth, height: innerHeight },
      app: rect('#app'),
      topBar: rect('.system-top-bar'),
      dock: rect('.mobile-tab-bar'),
      orbHost: rect('.rune-orb-host'),
      orbVisual: rect('.rune-orb__bead'),
    };
  });
  expect(geometry.app).toMatchObject({ left: 505, right: 935, width: 430 });
  expect(geometry.orbVisual!.left - geometry.app!.left).toBeGreaterThan(0);
  expect(geometry.app!.right - geometry.orbVisual!.right).toBe(16);
  expect(geometry.orbVisual!.right).toBeLessThan(geometry.app!.right);
  await page.screenshot({ path: `${EVIDENCE}/after-home-right-inner-rail.png`, fullPage: true });

  const orb = page.locator('.rune-orb');
  const host = page.getByTestId('rune-orb-host');
  await orb.click();
  await page.mouse.move(720, 100);
  await page.waitForTimeout(260);
  const compact = await page.evaluate(() => {
    const main = document.querySelector('.rune-orb__bead')!.getBoundingClientRect();
    const actions = Array.from(document.querySelectorAll<HTMLElement>('.rune-utility-action')).map(node => node.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    const beads = Array.from(document.querySelectorAll<HTMLElement>('.rune-utility-action__hit')).map(node => node.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return {
      main: main.width,
      child: beads[0].width,
      childHit: actions[0].width,
      gap: beads[1].top - beads[0].bottom,
      mainGap: main.top - beads.at(-1)!.bottom,
      span: main.bottom - beads[0].top,
    };
  });
  expect({ ...compact, span: undefined }).toEqual({ main: 40, child: 32, childHit: 44, gap: 8, mainGap: 8, span: undefined });
  expect(compact.span).toBeGreaterThanOrEqual(238);
  expect(compact.span).toBeLessThanOrEqual(245);
  await page.screenshot({ path: `${EVIDENCE}/after-home-expanded-inside-frame.png`, fullPage: true });
  await page.keyboard.press('Escape');

  const app = page.locator('#app');
  const appBox = await app.boundingBox();
  const orbBox = await orb.boundingBox();
  await orb.hover();
  await page.mouse.down();
  await page.mouse.move(appBox!.x - 120, orbBox!.y + 40, { steps: 12 });
  await page.mouse.up();
  await expect(host).toHaveAttribute('data-edge', 'left');
  await page.mouse.move(720, 100);
  await page.waitForTimeout(200);
  const leftGeometry = await page.evaluate(() => ({ app: document.querySelector('#app')!.getBoundingClientRect().toJSON(), orb: document.querySelector('.rune-orb__bead')!.getBoundingClientRect().toJSON() }));
  expect(leftGeometry.orb.left - leftGeometry.app.left).toBe(16);
  await page.screenshot({ path: `${EVIDENCE}/after-home-left-inner-rail.png`, fullPage: true });

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-orb-position-v1') || 'null'));
  expect(stored.edge).toBe('left');
  expect(stored.normalizedY).toBeGreaterThanOrEqual(0);
  expect(stored.normalizedY).toBeLessThanOrEqual(1);
  await page.reload();
  await expect(host).toHaveAttribute('data-edge', 'left');
  const normalizedBeforeResize = await host.getAttribute('data-normalized-y');
  await page.setViewportSize({ width: 1280, height: 700 });
  await expect(host).toHaveAttribute('data-normalized-y', normalizedBeforeResize!);
  await expect.poll(() => page.evaluate(() => {
    const app = document.querySelector('#app')!.getBoundingClientRect();
    const orb = document.querySelector('.rune-orb__bead')!.getBoundingClientRect();
    return Math.round(orb.left - app.left);
  })).toBe(16);
  const resized = await page.evaluate(() => ({ app: document.querySelector('#app')!.getBoundingClientRect().toJSON(), orb: document.querySelector('.rune-orb__bead')!.getBoundingClientRect().toJSON() }));
  expect(resized.orb.left - resized.app.left, JSON.stringify(resized)).toBe(16);
  expect(resized.orb.right).toBeLessThanOrEqual(resized.app.right);
  await page.screenshot({ path: `${EVIDENCE}/after-resize-restore.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('Home, Chat, Calendar and Music stay inside App Frame without protected-region overlap', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  for (const route of ['/', '/chat', '/calendar', '/music']) {
    await page.goto(route);
    await page.waitForSelector('#pre-splash', { state: 'detached' });
    const result = await page.evaluate(() => {
      const app = document.querySelector('#app')!.getBoundingClientRect();
      const orb = document.querySelector('.rune-orb__bead')!.getBoundingClientRect();
      const intersects = (selector: string) => {
        const node = document.querySelector<HTMLElement>(selector);
        if (!node || getComputedStyle(node).display === 'none' || getComputedStyle(node).visibility === 'hidden') return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && orb.right > rect.left && orb.left < rect.right && orb.bottom > rect.top && orb.top < rect.bottom;
      };
      return {
        inside: orb.left >= app.left && orb.right <= app.right && orb.top >= app.top && orb.bottom <= app.bottom,
        pet: intersects('.companion-pet'),
        dock: intersects('.mobile-tab-bar'),
        brand: intersects('[data-testid="route-status-island"]'),
        interactive: Array.from(document.querySelectorAll<HTMLElement>('#app main :is(button, a[href], [role="button"])')).some(node => {
          const rect = node.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && orb.right > rect.left && orb.left < rect.right && orb.bottom > rect.top && orb.top < rect.bottom;
        }),
        geometry: { app: app.toJSON(), orb: orb.toJSON(), pet: document.querySelector('.companion-pet')?.getBoundingClientRect().toJSON() },
      };
    });
    expect({ inside: result.inside, pet: result.pet, dock: result.dock, brand: result.brand, interactive: result.interactive }, `${route} ${JSON.stringify(result.geometry)}`).toEqual({ inside: true, pet: false, dock: false, brand: false, interactive: false });
    if (route === '/chat') await page.screenshot({ path: `${EVIDENCE}/after-chat.png`, fullPage: true });
    if (route === '/calendar') await page.screenshot({ path: `${EVIDENCE}/after-calendar.png`, fullPage: true });
  }
  expect(errors).toEqual([]);
});

test('Dark remains frame-bound and 390px keeps the mobile-only presentation', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.locator('.rune-orb').click();
  await page.screenshot({ path: `${EVIDENCE}/after-dark-expanded.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await page.getByRole('button', { name: '開啟 Rune 快捷工具' }).click();
  await expect(page.getByRole('dialog', { name: 'Rune 快捷工具' })).toBeVisible();
  await expect(page.getByRole('menuitem')).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${EVIDENCE}/after-mobile-390.png`, fullPage: true });
  expect(errors).toEqual([]);
});
