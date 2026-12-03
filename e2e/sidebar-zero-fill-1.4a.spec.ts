import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, unlockWithDefaults } from './helpers/unlock';
import { decodePng, pixelDiff, pixelBias } from './helpers/png';

/*
 * Sidebar Phase 1.4A — Visual Intent Correction
 *   . Mobile drawer becomes truly zero-fill (no 16% veil, no tint, no blur).
 *   . Scrim uses the canonical drawer width token and never enters the drawer.
 *   . Typography: unified rounded display layer (Huninn) across every sidebar
 *     label; Cherry Bomb One removed; TIDEQUEST back inside the unified system.
 *   . Pixel-level proof: drawer interior changes nothing beyond its own text/icons.
 */

const WALLPAPER_BASE = {
  builtinId: 'quiet-dawn',
  solidColor: '#151a1e',
  gradientFrom: '#17272a',
  gradientTo: '#34283a',
  gradientAngle: 145,
  wallpaperId: null,
  imageOpacity: 1,
  blur: 0,
  brightness: 1,
  saturation: 1,
  scale: 1,
  fit: 'cover',
  positionX: 50,
  positionY: 50,
  tintColor: '#ffffff',
  tintOpacity: 0,
  interfaceClarity: 58,
  readabilityMode: 'standard',
} as const;

const STRIPE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="900"><defs><pattern id="p" width="64" height="32" patternUnits="userSpaceOnUse"><rect width="64" height="32" fill="#20323a"/><rect width="32" height="32" fill="#c96b3f"/><circle cx="16" cy="16" r="4" fill="#7fc9c5"/><circle cx="48" cy="16" r="4" fill="#f0e6d2"/></pattern></defs><rect width="640" height="900" fill="url(#p)"/></svg>`;

async function seedApp(page: Parameters<typeof unlockWithDefaults>[0], options: { theme?: 'light' | 'dark'; wallpaper?: Record<string, unknown> } = {}) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ nextTheme, nextWallpaper }) => {
    const persisted = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    persisted.state.theme = nextTheme;
    localStorage.setItem('lunartide_data', JSON.stringify(persisted));
    localStorage.setItem('lunartide-wallpaper-settings-v1', JSON.stringify({ state: { applied: nextWallpaper }, version: 0 }));
  }, {
    nextTheme: options.theme ?? 'light',
    nextWallpaper: options.wallpaper ?? { ...WALLPAPER_BASE, backgroundKind: 'builtin' },
  });
}

async function bootApp(page: Parameters<typeof unlockWithDefaults>[0], viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.goto('/');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

/** Seed the high-contrast stripe wallpaper into IDB at document start.
 *  WebKit IndexedDB cannot persist Blob (documented limitation) — the seed
 *  fails silently there and the app falls back to its default floor. */
async function seedStripeWallpaper(page: Parameters<typeof unlockWithDefaults>[0]) {
  await page.addInitScript(async (svgSource) => {
    try {
      const blob = new Blob([svgSource], { type: 'image/svg+xml' });
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('lunartide-wallpapers', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('wallpapers', { keyPath: 'id' });
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('wallpapers', 'readwrite');
          tx.objectStore('wallpapers').put({ id: 'sidebar-stripes', original: blob, thumbnail: blob, fileType: blob.type, fileName: 'sidebar-stripes.svg', createdAt: new Date().toISOString(), protectedOriginal: true });
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => { db.close(); reject(tx.error); };
        };
      });
    } catch { /* noop on webkit-like IDB » app falls back to default floor */ }
  }, STRIPE_SVG);
}

test.describe('sidebar zero-fill 1.4A', () => {
  test('mobile drawer is zero-fill and scrim uses canonical width token', async ({ page }) => {
    const bag = collectErrors(page);
    await seedApp(page, { theme: 'light', wallpaper: { ...WALLPAPER_BASE, backgroundKind: 'builtin' } });
    await bootApp(page, { width: 390, height: 844 });
    await page.getByRole('button', { name: '開啟側邊欄' }).click();

    const drawer = page.locator('.desktop-sidebar');
    await expect(drawer).toBeVisible();

    const result = await page.evaluate(() => {
      const overlay = document.querySelector<HTMLElement>('.sidebar-overlay')!;
      const drawerEl = document.querySelector<HTMLElement>('.desktop-sidebar')!;
      const oRect = overlay.getBoundingClientRect();
      const dRect = drawerEl.getBoundingClientRect();
      const ds = getComputedStyle(drawerEl);
      const token = getComputedStyle(document.documentElement).getPropertyValue('--mobile-sidebar-width').trim();
      return {
        token,
        drawerWidth: Math.round(dRect.width),
        overlayLeft: Math.round(oRect.left),
        overlayRight: Math.round(oRect.right),
        overlayBackground: getComputedStyle(overlay).backgroundColor,
        drawerBackground: ds.backgroundColor,
        drawerBackgroundImage: ds.backgroundImage,
        drawerBoxShadow: ds.boxShadow,
        drawerFilter: ds.filter,
        drawerBackdrop: ds.backdropFilter || ds.webkitBackdropFilter,
        drawerOpacity: ds.opacity,
      };
    });

    // Zero fill, guaranteed.
    expect(result.token).toBe('280px');
    expect(result.drawerWidth).toBe(280);
    expect(result.drawerBackground).toBe('rgba(0, 0, 0, 0)');
    expect(result.drawerBackgroundImage).toBe('none');
    expect(result.drawerBoxShadow).toBe('none');
    expect(result.drawerFilter).toBe('none');
    expect(result.drawerBackdrop).toBe('none');
    expect(result.drawerOpacity).toBe('1');

    // Scrim never enters the drawer footprint; starts exactly at the token.
    expect(result.overlayLeft).toBe(result.drawerWidth);
    expect(result.overlayLeft).toBe(280);
    expect(result.overlayRight).toBeLessThanOrEqual(390);

    await page.screenshot({ path: 'e2e/screenshots/sidebar-1.4a-mobile-no-wallpaper.png', fullPage: true });
    await expect(drawer).toBeVisible();
    expectClean(bag.pageErrors, bag.consoleErrors);
  });

  test('desktop and mobile zero-fill across no-wallpaper and custom wallpapers', async ({ page }) => {
    const bag = collectErrors(page);
    const rows: Array<{ label: string; bg: string; image: string; blur: string }> = [];
    for (const [label, viewport, wallpaper] of [
      ['desktop-theme', { width: 1280, height: 800 }, { ...WALLPAPER_BASE, backgroundKind: 'theme' }],
      ['desktop-custom', { width: 1440, height: 900 }, { ...WALLPAPER_BASE, backgroundKind: 'custom', wallpaperId: 'sidebar-stripes' }],
      ['mobile-theme', { width: 390, height: 844 }, { ...WALLPAPER_BASE, backgroundKind: 'theme' }],
      ['mobile-custom', { width: 390, height: 844 }, { ...WALLPAPER_BASE, backgroundKind: 'custom', wallpaperId: 'sidebar-stripes' }],
    ] as const) {
      await seedApp(page, { theme: 'light', wallpaper });
      if (wallpaper.wallpaperId) await seedStripeWallpaper(page);
      await bootApp(page, viewport);
      if (label.startsWith('mobile')) await page.getByRole('button', { name: '開啟側邊欄' }).click();
      const material = await page.locator('.desktop-sidebar').evaluate((el) => {
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, image: s.backgroundImage, blur: s.backdropFilter || s.webkitBackdropFilter };
      });
      rows.push({ label, ...material });
      expect(material.bg, label).toBe('rgba(0, 0, 0, 0)');
      expect(material.image, label).toBe('none');
      expect(material.blur, label).toBe('none');
      if (label === 'mobile-custom') await page.screenshot({ path: 'e2e/screenshots/sidebar-1.4a-mobile-wallpaper.png', fullPage: true });
      if (label === 'desktop-custom') await page.screenshot({ path: 'e2e/screenshots/sidebar-1.4a-desktop-wallpaper.png', fullPage: true });
    }
    console.log('ZEROFILL_MATRIX=' + JSON.stringify(rows));
    expectClean(bag.pageErrors, bag.consoleErrors);
  });

  test('pixel proof: drawer adds nothing beyond its own text/icons (custom wallpaper)', async ({ page }) => {
    test.skip(test.info().project.name === 'webkit', 'PNG decode/filtering varies on webkit; pixel proof on chromium');
    const bag = collectErrors(page);
    await seedApp(page, { theme: 'light', wallpaper: { ...WALLPAPER_BASE, backgroundKind: 'custom', wallpaperId: 'sidebar-stripes' } });
    await seedStripeWallpaper(page);

    await bootApp(page, { width: 390, height: 844 });
    await page.waitForTimeout(800);

    // Closed baseline (no drawer, no scrim).
    const closed = decodePng(await page.screenshot());

    // Open drawer.
    await page.getByRole('button', { name: '開啟側邊欄' }).click();
    await page.waitForTimeout(600);
    const open = decodePng(await page.screenshot());

    const W = Math.min(open.width, closed.width);
    const H = Math.min(open.height, closed.height);
    void W;

    // Compare the drawer footprint strip (x < 280) at a fine grid.
    let samples = 0;
    let textPixels = 0;
    let totalDiff = 0;
    const biases: Array<[number, number, number]> = [];
    for (let y = 8; y < H - 8; y += 6) {
      for (let x = 10; x < 270; x += 6) {
        const a = (y * closed.width + x) * closed.channels;
        const b = (y * open.width + x) * open.channels;
        const diff = pixelDiff(closed.data, a, open.data, b);
        samples++;
        if (diff > 24) textPixels++;
        else {
          totalDiff += diff;
          if (diff <= 12) biases.push(pixelBias(closed.data, a, open.data, b));
        }
      }
    }
    const medianBackgroundDiff = totalDiff / Math.max(1, samples - textPixels);
    const textFraction = textPixels / samples;

    // Zero-fill demands: the ONLY interior differences are the drawer's own
    // text/icons/rail. Any veil/cream/blur would shift background pixels too.
    console.log(`PIXEL_PROOF samples=${samples} textFraction=${textFraction.toFixed(3)} medianBackgroundDiff=${medianBackgroundDiff.toFixed(2)} biasMean=[${(biases.reduce((s, b) => s + b[0], 0) / Math.max(1, biases.length)).toFixed(2)}, ${(biases.reduce((s, b) => s + b[1], 0) / Math.max(1, biases.length)).toFixed(2)}, ${(biases.reduce((s, b) => s + b[2], 0) / Math.max(1, biases.length)).toFixed(2)}]`);
    expect(textFraction).toBeLessThan(0.28);
    expect(medianBackgroundDiff).toBeLessThan(5);
    // No systematic cream/veil cast inside the drawer (mean channel drift ≈ 0).
    const biasMean = biases.length
      ? [biases.reduce((s, b) => s + b[0], 0) / biases.length, biases.reduce((s, b) => s + b[1], 0) / biases.length, biases.reduce((s, b) => s + b[2], 0) / biases.length]
      : [0, 0, 0];
    for (const bias of biasMean) expect(Math.abs(bias)).toBeLessThan(1.5);
    expectClean(bag.pageErrors, bag.consoleErrors);
  });

  test('typography hierarchy: Huninn single-400 contract, no synthetic bold, no DynaPuff wire', async ({ page }) => {
    const bag = collectErrors(page);
    const css2Requests: string[] = [];
    page.on('request', (r) => { if (r.url().includes('fonts.googleapis.com/css2')) css2Requests.push(r.url()); });
    await seedApp(page, { theme: 'light', wallpaper: { ...WALLPAPER_BASE, backgroundKind: 'theme' } });
    await bootApp(page, { width: 1280, height: 800 });

    const info = await page.evaluate(() => {
      const fontOf = (selector: string) => {
        const el = document.querySelector<HTMLElement>(selector);
        if (!el) return null;
        const s = getComputedStyle(el);
        return { family: s.fontFamily, size: parseFloat(s.fontSize), weight: s.fontWeight, color: s.color };
      };
      return {
        nav: fontOf('.desktop-nav-item'),
        tileLabel: fontOf('.desktop-module-tile-label'),
        questLabel: fontOf('.desktop-module-tile[data-module-id="quests"] .desktop-module-tile-label'),
        tool: fontOf('.desktop-tool-btn'),
        gridLabel: fontOf('.desktop-module-grid-label'),
        tokens: {
          rounded: getComputedStyle(document.documentElement).getPropertyValue('--font-display-rounded').trim(),
          latin: getComputedStyle(document.documentElement).getPropertyValue('--font-display-latin').trim(),
        },
      };
    });

    // Hierarchy: primary > workspace > utility by size; weight declared client-side.
    expect(info.nav!.size).toBeGreaterThanOrEqual(17);
    expect(info.nav!.size).toBeLessThanOrEqual(18);
    expect(info.tileLabel!.size).toBeGreaterThanOrEqual(13.5);
    expect(info.tileLabel!.size).toBeLessThanOrEqual(15);
    expect(info.tool!.size).toBeGreaterThanOrEqual(12.5);
    expect(info.tool!.size).toBeLessThanOrEqual(14);
    expect(info.nav!.size).toBeGreaterThan(info.tileLabel!.size);
    expect(info.tileLabel!.size).toBeGreaterThan(info.tool!.size);

    // Unified family: every label uses the rounded display layer; TIDEQUEST is
    // NOT a typography island.
    expect(info.tokens.rounded).toContain('Huninn');
    expect(info.tokens.latin).toContain('DynaPuff');
    expect(info.nav!.family).toContain('Huninn');
    expect(info.tileLabel!.family).toContain('Huninn');
    expect(info.tool!.family).toContain('Huninn');
    expect(info.gridLabel!.family).toContain('Huninn');
    expect(info.questLabel!.family).toBe(info.tileLabel!.family);
    expect(info.questLabel!.family).not.toContain('Cherry Bomb One');

    // TIDEQUEST must not outrank sibling workspace labels.
    expect(info.questLabel!.weight).toBe(info.tileLabel!.weight);

    // ── Final weight contract (Phase 1.4A freeze) ──
    // Huninn ships a single 400 face: every sidebar label declares 400 and
    // hierarchy is carried by size + foreground color + tracking.
    expect(info.nav!.weight).toBe('400');
    expect(info.tileLabel!.weight).toBe('400');
    expect(info.tool!.weight).toBe('400');
    expect(info.gridLabel!.weight).toBe('400');
    const synthesis = await page.evaluate(() => {
      const sidebar = document.querySelector<HTMLElement>('.desktop-sidebar');
      return {
        surface: getComputedStyle(sidebar!).getPropertyValue('font-synthesis-weight').trim(),
        label: getComputedStyle(document.querySelector<HTMLElement>('.desktop-nav-item')!).getPropertyValue('font-synthesis-weight').trim(),
      };
    });
    // No faux-bold on the rounded display surface (WebKit measured +3.9%
    // glyph width with synthesis allowed).
    expect(synthesis.surface).toBe('none');
    expect(synthesis.label).toBe('none');

    // Foreground ladder: primary > workspace > utility contrast against the
    // theme floor (alpha-composited relative-luminance distance).
    const ladder = await page.evaluate(() => {
      const parse = (color: string) => {
        const m = color.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
        if (!m) return null;
        return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
      };
      const lum = (c: { r: number; g: number; b: number }) => {
        const ch = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
      };
      const bgRaw = parse(getComputedStyle(document.body).backgroundColor);
      const bg = bgRaw ?? { r: 255, g: 255, b: 255 };
      const blend = (fg: ReturnType<typeof parse>) => fg
        ? { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }
        : bg;
      const colorOf = (sel: string) => blend(parse(getComputedStyle(document.querySelector<HTMLElement>(sel)!).color));
      const dist = (c: { r: number; g: number; b: number }) => Math.abs(lum(c) - lum(bg));
      return { nav: dist(colorOf('.desktop-nav-item')), tile: dist(colorOf('.desktop-module-tile-label')), tool: dist(colorOf('.desktop-tool-btn')) };
    });
    expect(ladder.nav).toBeGreaterThan(ladder.tile);
    expect(ladder.tile).toBeGreaterThan(ladder.tool);

    // DynaPuff has zero production consumers — the css2 request must not
    // carry it and no DynaPuff face may resolve in-document.
    expect(css2Requests.length).toBeGreaterThan(0);
    expect(css2Requests.every((u) => !u.includes('DynaPuff'))).toBe(true);
    const dynapuffFaces = await page.evaluate(async () => {
      try { return (await document.fonts.load('16px "DynaPuff"', 'TIDEQUEST')).length; } catch { return -1; }
    });
    // NB: fonts.check() is vacuously true for unknown families — count the
    // faces instead. Zero = the family has no @font-face in this document.
    expect(dynapuffFaces).toBe(0);
    const huninnFaces = await page.evaluate(async () => (await document.fonts.load('17px "Huninn"', '月潮空間')).length);
    expect(huninnFaces).toBeGreaterThan(0);

    await page.screenshot({ path: 'e2e/screenshots/sidebar-1.4a-typography-primary.png', clip: { x: 0, y: 40, width: 300, height: 380 } });
    await page.screenshot({ path: 'e2e/screenshots/sidebar-1.4a-typography-workspace.png', clip: { x: 0, y: 400, width: 300, height: 420 } });
    expectClean(bag.pageErrors, bag.consoleErrors);
  });
});
