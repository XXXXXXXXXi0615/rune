import { expect, test, type Page } from '@playwright/test';

const EVIDENCE = 'docs/reports/evidence/rune-orb-phase2a-orbit';

async function unlock(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem(
        'lunartide_data',
        JSON.stringify({
          state: { auth: { authEnabled: false, isUnlocked: true }, conversations: [], providers: [], aiRoles: {} },
          version: 2,
        }),
      );
    }
  });
}

async function ready(page: Page, width: number, height: number) {
  // Block Google Fonts so the dev HMR fontsheet doesn't stall `page.goto`'s
  // load event. The app's local font stack (Inter, system) still renders.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
      return route.abort();
    }
    return route.continue();
  });
  await page.setViewportSize({ width, height });
  await unlock(page);
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
}

function collectErrors(page: Page) {
  // Vite's HMR websocket occasionally surfaces `net::ERR_CONNECTION_CLOSED`
  // as a console error during navigation; it is environmental, not a real
  // app failure, so we drop it. We also drop `ERR_FAILED` (route abort for
  // external font requests in tests) and any console errors that come from
  // chrome-extension bookkeeping under `chrome-extension://`.
  const ENV_NOISE = /ERR_(CONNECTION_(CLOSED|RESET|REFUSED)|FAILED)|chrome-extension:\/\//;
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    if (ENV_NOISE.test(text)) return;
    errors.push(`console:${text}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror:${err.message}`));
  return errors;
}

interface OrbGeometry {
  orbRect: { x: number; y: number; width: number; height: number };
  slotRects: Array<{ slot: number; ring: string; angle: number; cx: number; cy: number; width: number; height: number }>;
  dockRect: { x: number; y: number; width: number; height: number } | null;
  frameSize: { width: number; height: number };
}

async function snap(page: Page, path: string) {
  // Vite's HMR keeps the font loading hook open, which makes
  // `page.screenshot()` block on `document.fonts.ready`. Bypass the wait
  // by issuing the screenshot through CDP directly.
  try {
    const cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const fs = await import('node:fs/promises');
    await fs.writeFile(path, Buffer.from(data, 'base64'));
    await cdp.detach();
  } catch {
    // Fallback for environments where the CDP path is unavailable.
    await page.screenshot({ path, fullPage: false, animations: 'disabled', timeout: 4000 }).catch(() => undefined);
  }
}

async function geometry(page: Page): Promise<OrbGeometry> {
  return page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('[data-testid="rune-orb-host"]');
    const orbRect = host?.querySelector<HTMLElement>('.rune-orb')?.getBoundingClientRect() ?? null;
    const slots = Array.from(document.querySelectorAll<HTMLElement>('.rune-orb-slot')).map((node) => {
      const rect = node.getBoundingClientRect();
      const slot = Number(node.getAttribute('data-orbit-slot') ?? -1);
      const ring = node.getAttribute('data-orbit-ring') ?? '?';
      const angle = Number(node.getAttribute('data-orbit-angle') ?? 0);
      return {
        slot,
        ring,
        angle,
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
        width: rect.width,
        height: rect.height,
      };
    });
    const dock = document.querySelector<HTMLElement>('.mobile-tab-bar');
    const dockRect = dock?.getBoundingClientRect() ?? null;
    const app = document.querySelector<HTMLElement>('#app');
    const frameRect = app?.getBoundingClientRect() ?? null;
    return {
      orbRect: orbRect
        ? { x: orbRect.left, y: orbRect.top, width: orbRect.width, height: orbRect.height }
        : { x: 0, y: 0, width: 0, height: 0 },
      slotRects: slots,
      dockRect: dockRect
        ? { x: dockRect.left, y: dockRect.top, width: dockRect.width, height: dockRect.height }
        : null,
      frameSize: { width: frameRect?.width ?? 0, height: frameRect?.height ?? 0 },
    };
  });
}

test('desktop collapsed state shows only the main orb', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 1440, 900);
  const menu = page.getByRole('menu', { name: 'Rune 快捷工具' });
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.rune-orb-slot')).toHaveCount(0);
  await snap(page, `${EVIDENCE}/collapsed-desktop.png`);
  expect(errors).toEqual([]);
});

test('desktop expanded state reveals 7 fixed orbital slots', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 1440, 900);
  const orb = page.locator('.rune-orb');
  await orb.click();
  await page.waitForTimeout(360);

  // 5 inner + 2 outer = 7 slots (Phase 1.2.1 re-pack), all anchored around
  // the main orb.
  const slots = page.locator('.rune-orb-slot');
  await expect(slots).toHaveCount(7);

  const innerCount = await page.locator('.rune-orb-slot--inner').count();
  const outerCount = await page.locator('.rune-orb-slot--outer').count();
  expect(innerCount).toBe(5);
  expect(outerCount).toBe(2);

  await snap(page, `${EVIDENCE}/expanded-desktop.png`);
  expect(errors).toEqual([]);
});

test('orbit slot positions stay stable across re-renders', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 1440, 900);
  await page.locator('.rune-orb').click();
  await page.waitForTimeout(360);

  const first = await geometry(page);
  await page.waitForTimeout(180);
  const second = await geometry(page);

  // Same slot indices, same ring, same angular position.
  for (let i = 0; i < first.slotRects.length; i++) {
    expect(second.slotRects[i].slot).toBe(first.slotRects[i].slot);
    expect(second.slotRects[i].ring).toBe(first.slotRects[i].ring);
    expect(second.slotRects[i].angle).toBe(first.slotRects[i].angle);
  }

  // Slot centers within 2px tolerance (no perceptible drift).
  for (let i = 0; i < first.slotRects.length; i++) {
    const a = first.slotRects[i];
    const b = second.slotRects[i];
    expect(Math.abs(a.cx - b.cx)).toBeLessThan(2);
    expect(Math.abs(a.cy - b.cy)).toBeLessThan(2);
  }

  await snap(page, `${EVIDENCE}/orbit-stable.png`);
  expect(errors).toEqual([]);
});

test('slot arc respects 210°→90° fan and does not collide with dock', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 1440, 900);
  await page.locator('.rune-orb').click();
  await page.waitForTimeout(360);
  const geo = await geometry(page);

  expect(geo.frameSize.width).toBeGreaterThan(0);
  const orbCx = geo.orbRect.x + geo.orbRect.width / 2;
  const orbCy = geo.orbRect.y + geo.orbRect.height / 2;

  // Every slot must lie on the LEFT half of the orb (210°→90° means
  // angle range 90°..210°; only x ≤ orbCx).
  for (const slot of geo.slotRects) {
    expect(slot.cx).toBeLessThanOrEqual(orbCx + 2);
  }

  // Slot bottoms must not cross the bottom dock.
  if (geo.dockRect) {
    for (const slot of geo.slotRects) {
      const slotBottom = slot.cy + slot.height / 2;
      expect(slotBottom).toBeLessThan(geo.dockRect.y);
    }
  }

  // Slot tops must not exceed the App Frame top.
  for (const slot of geo.slotRects) {
    expect(slot.cy - slot.height / 2).toBeGreaterThanOrEqual(0);
  }

  await snap(page, `${EVIDENCE}/orbit-no-collision.png`);
  expect(errors).toEqual([]);
});

test('clicking a slot navigates and closes the orbit', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 1440, 900);
  await page.locator('.rune-orb').click();
  await page.waitForTimeout(360);
  // Phase 1.2: slot 2 now owns Stash (registry-derived); MoonRead lives in
  // the More sheet, and slot 4 carries Settings.
  const stashSlot = page.locator('.rune-orb-slot[data-orbit-slot="2"]');
  await stashSlot.click();
  await expect(page).toHaveURL(/\/stash(?:$|[?#/])/);
  // orbit collapses
  await expect(page.locator('.rune-orb-slot')).toHaveCount(0);
  await snap(page, `${EVIDENCE}/orbit-navigated.png`);
  expect(errors).toEqual([]);
});

test('App Frame keeps the orbit inside its column at desktop widths', async ({ page }) => {
  const errors = collectErrors(page);
  // Block Google Fonts so the dev HMR fontsheet doesn't stall `page.goto`'s
  // load event. The app's local font stack (Inter, system) still renders.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
      return route.abort();
    }
    return route.continue();
  });
  await ready(page, 1280, 800);
  await page.locator('.rune-orb').click();
  await page.waitForTimeout(360);
  const geo = await geometry(page);

  // The App Frame hosts the orb. Every slot's bounding box (including its
  // hit area) must stay within the App Frame's left/right edges.
  expect(geo.frameSize.width).toBeGreaterThan(0);
  const appRect = await page.evaluate(() => {
    const r = document.querySelector<HTMLElement>('#app')?.getBoundingClientRect();
    return r ? { left: r.left, right: r.right } : null;
  });
  expect(appRect).not.toBeNull();
  for (const slot of geo.slotRects) {
    expect(slot.cx - slot.width / 2).toBeGreaterThanOrEqual(appRect!.left);
    expect(slot.cx + slot.width / 2).toBeLessThanOrEqual(appRect!.right);
  }

  // The orb host is anchored to the right rail of the App Frame.
  const orbCx = geo.orbRect.x + geo.orbRect.width / 2;
  expect(orbCx).toBeGreaterThan(appRect!.right - 100);

  await snap(page, `${EVIDENCE}/orbit-app-frame-rail.png`);
  expect(errors).toEqual([]);
});

test('390px viewport opens utility bottom sheet without overflow', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 390, 844);
  await page.getByRole('button', { name: '開啟 Rune 快捷工具' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rune 快捷工具' });
  await expect(sheet).toBeVisible();
  // Sheet collapses the 8 slots into a 4-col grid.
  await expect(sheet.locator('.rune-orb-slot')).toHaveCount(7);
  const overflows = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflows).toBe(false);
  await snap(page, `${EVIDENCE}/orbit-mobile-390.png`);
  expect(errors).toEqual([]);
});
