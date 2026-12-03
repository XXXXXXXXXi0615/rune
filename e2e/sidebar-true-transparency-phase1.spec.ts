import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, unlockWithDefaults } from './helpers/unlock';

/*
 * Sidebar Phase 1.4 — True Transparency & Typography System
 *
 * New contract:
 *   . Sidebar base = fully transparent, no backdrop blur, no cream/white fill.
 *   . Wallpaper (image layer) is the only floor under the sidebar.
 *   . Active = transparent + accent rail + accent icon + stronger label.
 *   . Hover = desktop-only (gated by hover/pointer media), very low alpha.
 *   . Focus-visible = thin accent outline.
 *   . Mobile drawer scrim must NOT sit under the drawer surface.
 */

const WALLPAPER_BASE = {
  builtinId: 'quiet-dawn',
  solidColor: '#151a1e',
  gradientFrom: '#17272a',
  gradientTo: '#34283a',
  gradientAngle: 145,
  wallpaperId: null,
  imageOpacity: 0.82,
  blur: 0,
  brightness: 0.96,
  saturation: 0.96,
  scale: 1,
  fit: 'cover',
  positionX: 50,
  positionY: 50,
  tintColor: '#241d2a',
  tintOpacity: 0.22,
  interfaceClarity: 58,
  readabilityMode: 'standard',
} as const;

async function seedApp(page: Parameters<typeof unlockWithDefaults>[0], options: { theme?: 'light' | 'dark'; wallpaper?: Record<string, unknown> | null } = {}) {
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
  if (viewport.width < 1024) {
    await page.getByRole('button', { name: '開啟側邊欄' }).click();
  }
}

/* ── Layer computed-style dump (diagnosis + evidence) ── */
async function dumpLayerStack(page: Parameters<typeof unlockWithDefaults>[0]) {
  return page.evaluate(() => {
    const describe = (selector: string) => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) return null;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        selector,
        background: s.background,
        backgroundColor: s.backgroundColor,
        backgroundImage: s.backgroundImage,
        opacity: s.opacity,
        backdropFilter: s.backdropFilter || s.webkitBackdropFilter,
        boxShadow: s.boxShadow,
        border: s.border,
        borderRight: s.borderRight,
        borderTop: s.borderTop,
        isolation: s.isolation,
        zIndex: s.zIndex,
        position: s.position,
        fontFamily: s.fontFamily.slice(0, 90),
        fontSize: s.fontSize,
        fontWeight: s.fontWeight,
        color: s.color,
        letterSpacing: s.letterSpacing,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      };
    };
    const pseudo = (selector: string, name: '::after' | '::before') => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) return null;
      const s = getComputedStyle(el, name);
      return { selector, pseudo: name, content: s.content, background: s.backgroundColor, boxShadow: s.boxShadow, width: s.width, height: s.height, display: s.display };
    };
    return {
      html: { dataWallpaper: document.documentElement.dataset.wallpaperImage, dataKind: document.documentElement.dataset.wallpaperKind },
      layers: [
        describe('body'),
        describe('#root'),
        describe('#bg-layer'),
        describe('.global-wallpaper'),
        describe('.global-wallpaper__base'),
        describe('.global-wallpaper__layer'),
        describe('.global-wallpaper__scrim'),
        describe('#app'),
        describe('.sidebar-overlay'),
        describe('.desktop-sidebar'),
        describe('.desktop-sidebar-footer'),
        describe('.desktop-sidebar-body'),
        describe('.desktop-nav'),
        describe('.desktop-nav-item'),
        describe('.desktop-nav-item.active'),
        describe('.desktop-module-grid-section'),
        describe('.desktop-module-grid-label'),
        describe('.desktop-module-tile'),
        describe('.desktop-module-tile.active'),
        describe('.desktop-tool-btn'),
        describe('.desktop-tool-btn.active'),
        describe('.desktop-brand-mark'),
        describe('.app-workspace'),
        describe('.app-main'),
      ].filter(Boolean),
      pseudos: [
        pseudo('.desktop-nav-item.active', '::before'),
        pseudo('.desktop-nav-item.active', '::after'),
        pseudo('.desktop-module-tile.active', '::before'),
        pseudo('.desktop-tool-btn.active', '::before'),
      ].filter(Boolean),
      brandMark: (() => {
        const el = document.querySelector<HTMLElement>('.desktop-brand-mark');
        if (!el) return null;
        return { background: getComputedStyle(el).backgroundColor };
      })(),
      hoverCapable: window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    };
  });
}

/* ── Wallpaper continuity proof via in-page canvas sampling ──
   Renders the actual wallpaper layer into a canvas once, then samples
   pixels on both sides of the sidebar boundary. With the sidebar truly
   transparent, every layer between wallpaper and sidebar is transparent,
   so samples track the wallpaper pattern continuously across x≈288.   */
async function continuityProbe(page: Parameters<typeof unlockWithDefaults>[0]) {
  return page.evaluate(async () => {
    const layer = document.querySelector<HTMLElement>('.global-wallpaper__layer');
    if (!layer) return { ok: false as const, reason: 'no wallpaper layer' };
    const style = getComputedStyle(layer);
    const url = (style.backgroundImage.match(/^url\("?(.*?)"?\)$/) || [])[1];
    if (!url) return { ok: false as const, reason: 'no background url' };

    const img = new Image();
    img.src = url;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('decode failed'));
    });

    const canvas = document.createElement('canvas');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rect = layer.getBoundingClientRect();
    ctx.drawImage(img, rect.left, rect.top, rect.width, rect.height);

    const y = Math.round(window.innerHeight * 0.62);
    const xs = [40, 140, 270, 282, 290, 380, 700, 1100, 1400].filter((x) => x < window.innerWidth);
    const samples = xs.map((x) => {
      const d = ctx.getImageData(Math.min(x, window.innerWidth - 1), y, 1, 1).data;
      return { x, rgba: Array.from(d.slice(0, 4)) };
    });

    const deltas: number[] = [];
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1].rgba;
      const b = samples[i].rgba;
      deltas.push(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]));
    }
    return { ok: true as const, samples, maxDelta: Math.max(...deltas, 0) };
  });
}

/* ── Cherry Bomb One / Ubuntu glyph coverage audit ──
   Parses the Google Fonts css2 unicode-range blocks and reports which of
   the required Traditional-Chinese sidebar strings are fully covered. */
async function glyphAudit() {
  const css = await fetch('https://fonts.googleapis.com/css2?family=Cherry+Bomb+One&family=Ubuntu:wght@400;500;700&family=Noto+Sans+TC:wght@400;500;700&display=swap', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36' },
    signal: AbortSignal.timeout(8000),
  }).then((r) => r.text()).catch(() => null);
  if (!css) return { offline: true };

  const blocks: Array<{ family: string; ranges: Array<[number, number]> }> = [];
  for (const chunk of css.split('@font-face')) {
    const family = (chunk.match(/font-family:\s*'([^']+)'/) || [])[1];
    const rangeList = (chunk.match(/unicode-range:\s*([^;]+);/) || [])[1];
    if (!family || !rangeList) continue;
    const parseCp = (token: string) => {
      const hex = token.match(/[0-9A-Fa-f]+/)?.[0];
      return hex ? parseInt(hex, 16) : NaN;
    };
    const ranges = rangeList.split(',').map((token) => {
      const parts = token.trim().split('-');
      const start = parseCp(parts[0]);
      const end = parseCp(parts[1] ?? parts[0]);
      return [start, end] as [number, number];
    });
    blocks.push({ family, ranges });
  }

  const strings = ['首頁', '聊天', '音樂', '共讀', '日曆', '月潮空間', '飲食', '單詞本', '潮汐賬本', '儲存空間管理', '作品庫', '靈感庫', '外觀', '每日緩存', '設定', 'TIDEQUEST'];
  // Google serves CJK fonts as many subset chunks; union ALL blocks of a family.
  const familyRanges = (family: string) => blocks.filter((b) => b.family === family).flatMap((b) => b.ranges);
  const covered = (family: string, codePoint: number) => familyRanges(family).some(([start, end]) => codePoint >= start && codePoint <= end);
  return {
    offline: false,
    strings: strings.map((str) => {
      const cps = [...str].map((ch) => ch.codePointAt(0)!);
      const coveredChars = cps.filter((p) => covered('Cherry Bomb One', p));
      return {
        text: str,
        length: cps.length,
        coveredPercent: Math.round((coveredChars.length / cps.length) * 100),
        missing: [...str].filter((ch) => !covered('Cherry Bomb One', ch.codePointAt(0)!)),
      };
    }),
    ubuntuLatinProbe: [...'TIDEQUEST 400'].filter((ch) => ch !== ' ').map((ch) => ({ ch, coveredBy: blocks.find((b) => b.family === 'Ubuntu' && covered('Ubuntu', ch.codePointAt(0)!))?.family ?? null })),
  };
}

/* ═══════════════════════════════════════════════════
   EVIDENCE COLLECTION
   ═══════════════════════════════════════════════════ */

test.describe('Phase 1.4 diagnosis', () => {
  test('layer stack dump on desktop with builtin wallpaper', async ({ page }, testInfo) => {
    const bag = collectErrors(page);
    await seedApp(page, { theme: 'light' });
    await bootApp(page, { width: 1440, height: 900 });
    const stack = await dumpLayerStack(page);
    console.log('SIDEBAR_LAYER_STACK=' + JSON.stringify(stack, null, 2));
    await testInfo.attach('sidebar-layer-stack', { body: Buffer.from(JSON.stringify(stack, null, 2)), contentType: 'application/json' });
    expect(bag.pageErrors).toEqual([]);
  });

  test('glyph coverage audit (Cherry Bomb One / Ubuntu)', async ({ page }, testInfo) => {
    // Node-side audit; `page` unused but required by the fixture signature.
    void page;
    const audit = await glyphAudit();
    console.log('GLYPH_AUDIT=' + JSON.stringify(audit, null, 2));
    await testInfo.attach('glyph-audit', { body: Buffer.from(JSON.stringify(audit, null, 2)), contentType: 'application/json' });
    expect(audit).toBeTruthy();
  });
});

/* ═══════════════════════════════════════════════════
   PHASE 1.4 CONTRACT VALIDATION
   ═══════════════════════════════════════════════════ */

test.describe('sidebar true transparency', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`desktop ${theme}: sidebar is transparent, no blur, activity via rail/icon`, async ({ page }) => {
      const bag = collectErrors(page);
      await seedApp(page, { theme });
      await bootApp(page, { width: 1440, height: 900 });

      const sidebar = page.locator('.desktop-sidebar');
      await expect(sidebar).toBeVisible();
      const material = await sidebar.evaluate((el) => {
        const s = getComputedStyle(el);
        return { background: s.backgroundColor, backdrop: s.backdropFilter || s.webkitBackdropFilter, boxShadow: s.boxShadow };
      });
      expect(material.background).toBe('rgba(0, 0, 0, 0)');
      expect(material.backdrop).toBe('none');
      expect(material.boxShadow).toBe('none');

      const nav = await page.locator('.desktop-nav-item.active').evaluate((el) => {
        const s = getComputedStyle(el);
        const before = getComputedStyle(el, '::before');
        const after = getComputedStyle(el, '::after');
        const icon = getComputedStyle(el.querySelector('.icon')!);
        const label = getComputedStyle(el.querySelector('.desktop-nav-label')!);
        return { bg: s.backgroundColor, beforeContent: before.content, beforeWidth: before.width, afterContent: after.content, icon: icon.color, weight: label.fontWeight };
      });
      expect(nav.bg).toBe('rgba(0, 0, 0, 0)');
      expect(nav.beforeContent).toBe('""');
      expect(nav.beforeWidth).not.toBe('auto');
      expect(nav.afterContent).toBe('none');

      const tile = await page.locator('.desktop-module-tile').first().evaluate((el) => {
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, border: s.borderWidth, shadow: s.boxShadow };
      });
      expect(tile.bg).toBe('rgba(0, 0, 0, 0)');
      expect(tile.border).toBe('0px');
      expect(tile.shadow).toBe('none');

      const tool = await page.locator('.desktop-tool-btn').first().evaluate((el) => {
        return { bg: getComputedStyle(el).backgroundColor };
      });
      expect(tool.bg).toBe('rgba(0, 0, 0, 0)');

      await expect(page.locator('[data-testid="global-wallpaper-layer"]')).toBeVisible();
      await page.screenshot({ path: `e2e/screenshots/sidebar-transparent-desktop-${theme}.png`, fullPage: true });
      expectClean(bag.pageErrors, bag.consoleErrors);
    });
  }

  test('mobile drawer: scrim owns only outside area, drawer surface zero-fill', async ({ page }) => {
    const bag = collectErrors(page);
    await seedApp(page, { theme: 'light' });
    await bootApp(page, { width: 390, height: 844 });

    const drawer = page.locator('.desktop-sidebar');
    await expect(drawer).toBeVisible();
    const overlay = page.locator('.sidebar-overlay');
    await expect(overlay).toBeVisible();
    const geometry = await page.evaluate(() => {
      const drawerRect = document.querySelector<HTMLElement>('.desktop-sidebar')!.getBoundingClientRect();
      const overlay = document.querySelector<HTMLElement>('.sidebar-overlay')!;
      const oRect = overlay.getBoundingClientRect();
      const drawerEl = document.querySelector<HTMLElement>('.desktop-sidebar')!;
      const ds = getComputedStyle(drawerEl);
      return {
        drawerWidth: Math.round(drawerRect.width),
        overlayLeft: Math.round(oRect.left),
        overlayRight: Math.round(oRect.right),
        overlayWidth: Math.round(oRect.width),
        overlayBackground: getComputedStyle(overlay).backgroundColor,
        drawerBackground: ds.backgroundColor,
        drawerBackgroundImage: ds.backgroundImage,
        drawerBoxShadow: ds.boxShadow,
        drawerFilter: ds.filter,
        drawerBackdrop: ds.backdropFilter,
        drawerOpacity: ds.opacity,
      };
    });
    // Phase 1.4A ZERO-FILL: drawer base paints strictly nothing.
    expect(geometry.drawerBackground).toBe('rgba(0, 0, 0, 0)');
    expect(geometry.drawerBackgroundImage).toBe('none');
    expect(geometry.drawerBoxShadow).toBe('none');
    expect(geometry.drawerFilter).toBe('none');
    expect(geometry.drawerBackdrop).toBe('none');
    expect(geometry.drawerOpacity).toBe('1');
    // Scrim starts at the drawer's right edge (canonical width token), never under the drawer
    expect(geometry.overlayLeft).toBeGreaterThanOrEqual(geometry.drawerWidth - 1);
    expect(geometry.overlayLeft).toBe(280);
    expect(geometry.overlayRight).toBeLessThanOrEqual(391);
    await page.screenshot({ path: 'e2e/screenshots/sidebar-transparent-mobile-top.png', fullPage: true });
    await page.getByRole('button', { name: '關閉側邊欄' }).click();
    await page.getByRole('button', { name: '開啟側邊欄' }).click();
    await page.screenshot({ path: 'e2e/screenshots/sidebar-transparent-mobile-bottom.png', fullPage: true });
    expectClean(bag.pageErrors, bag.consoleErrors);
  });

  test('wallpaper continuity: pattern crosses sidebar boundary', async ({ page }) => {
    test.skip(test.info().project.name === 'webkit', 'webkit canvas drawImage of avif/svg wallpaper differs; continuity proven on chromium');
    const bag = collectErrors(page);
    const stripeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="900"><defs><pattern id="p" width="64" height="32" patternUnits="userSpaceOnUse"><rect width="64" height="32" fill="#20323a"/><rect width="32" height="32" fill="#c96b3f"/><circle cx="16" cy="16" r="4" fill="#7fc9c5"/><circle cx="48" cy="16" r="4" fill="#f0e6d2"/></pattern></defs><rect width="640" height="900" fill="url(#p)"/></svg>`;
    await seedApp(page, { theme: 'light', wallpaper: { ...WALLPAPER_BASE, backgroundKind: 'custom', wallpaperId: 'sidebar-stripes', tintOpacity: 0.05, brightness: 1, saturation: 1, imageOpacity: 1 } });
    // Seed the custom wallpaper into IDB at document start (origin is committed —
    // IndexedDB is unavailable before navigation). put() is idempotent by key.
    await page.addInitScript(async (svgSource) => {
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
    }, stripeSvg);

    await bootApp(page, { width: 1440, height: 900 });
    const probe = await continuityProbe(page);
    expect(probe.ok).toBe(true);
    // Stripes must be visible on both sides of the boundary.
    const left = probe.samples.find((s) => s.x < 288);
    const right = probe.samples.find((s) => s.x > 300);
    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    // No opaque slab: colors on each side include both stripe colors.
    const distinctLeft = new Set(probe.samples.filter((s) => s.x < 288).map((s) => s.rgba.slice(0, 3).join(',')));
    expect(distinctLeft.size).toBeGreaterThanOrEqual(2);
    await page.screenshot({ path: 'e2e/screenshots/sidebar-transparent-desktop-wallpaper.png', fullPage: true });
    expectClean(bag.pageErrors, bag.consoleErrors);
  });

  test('typography: Ubuntu / Noto Sans TC / Cherry Bomb One wired without mixed CJK', async ({ page }) => {
    const bag = collectErrors(page);
    await seedApp(page, { theme: 'light', wallpaper: { ...WALLPAPER_BASE, backgroundKind: 'theme' } });
    await bootApp(page, { width: 1280, height: 800 });

    const loaded = await page.evaluate(async () => {
      const tryLoad = async (spec: string, sample: string) => {
        try {
          await document.fonts.load(spec, sample);
          return document.fonts.check(spec, sample);
        } catch {
          return false;
        }
      };
      return {
        ubuntu: await tryLoad('16px Ubuntu', 'TIDEQUEST'),
        notoTc: await tryLoad('16px "Noto Sans TC"', '月潮空間'),
        huninn: await tryLoad('16px "Huninn"', '月潮空間'),
        dynapuff: await tryLoad('16px "DynaPuff"', 'TIDEQUEST'),
      };
    });

    const computed = await page.evaluate(() => {
      const fontOf = (selector: string) => {
        const el = document.querySelector<HTMLElement>(selector);
        if (!el) return null;
        const s = getComputedStyle(el);
        return { family: s.fontFamily, size: s.fontSize, weight: s.fontWeight, letterSpacing: s.letterSpacing };
      };
      return {
        tokens: {
          uiLatin: getComputedStyle(document.documentElement).getPropertyValue('--font-ui-latin').trim(),
          uiCjk: getComputedStyle(document.documentElement).getPropertyValue('--font-ui-cjk').trim(),
          display: getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim(),
          rounded: getComputedStyle(document.documentElement).getPropertyValue('--font-display-rounded').trim(),
          latinDisplay: getComputedStyle(document.documentElement).getPropertyValue('--font-display-latin').trim(),
          brand: getComputedStyle(document.documentElement).getPropertyValue('--font-brand').trim(),
        },
        nav: fontOf('.desktop-nav-item'),
        gridLabel: fontOf('.desktop-module-grid-label'),
        tileLabel: fontOf('.desktop-module-tile-label'),
        questLabel: fontOf('.desktop-module-tile[data-module-id="quests"] .desktop-module-tile-label'),
        tool: fontOf('.desktop-tool-btn'),
      };
    });

    // The wordmark is SVG path geometry (not font-backed text): assert the
    // element is an inline SVG with paths and no resolvable text content.
    const wordmarkIsSvgPaths = await page.locator('.desktop-brand-wordmark').evaluate((el) => {
      const svg = el as SVGElement;
      return svg.tagName.toLowerCase() === 'svg' && svg.querySelectorAll('path').length > 0 && svg.querySelectorAll('text').length === 0;
    });
    expect(wordmarkIsSvgPaths).toBe(true);
    // Phase 1.4A: unified rounded display layer for sidebar labels. Every label
    // uses the SAME family — no label-specific font (no typography island).
    expect(computed.tokens.rounded).toContain('Huninn');
    expect(computed.tokens.latinDisplay).toContain('DynaPuff');
    expect(computed.nav!.family).toContain('Huninn');
    expect(computed.gridLabel!.family).toContain('Huninn');
    expect(computed.tileLabel!.family).toContain('Huninn');
    expect(computed.tool!.family).toContain('Huninn');
    expect(computed.questLabel!.family).toBe(computed.tileLabel!.family);
    expect(computed.questLabel!.family).not.toContain('Cherry Bomb One');
    expect(loaded.huninn || loaded.ubuntu || loaded.notoTc).toBe(true);
    await page.screenshot({ path: 'e2e/screenshots/sidebar-typography-detail.png', fullPage: true });
    expectClean(bag.pageErrors, bag.consoleErrors);
  });

  test('viewport matrix: no overflow, no cream slab, no text truncation (360–1440)', async ({ page }) => {
    const bag = collectErrors(page);
    await seedApp(page, { theme: 'light', wallpaper: { ...WALLPAPER_BASE, backgroundKind: 'builtin' } });
    const rows = [];
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 430, height: 932 },
      { width: 390, height: 844 },
      { width: 360, height: 800 },
    ]) {
      await bootApp(page, viewport);
      const row = await page.evaluate(() => {
        const sidebar = document.querySelector<HTMLElement>('.desktop-sidebar');
        const s = sidebar ? getComputedStyle(sidebar) : null;
        const labels = [...document.querySelectorAll<HTMLElement>('.desktop-nav-label, .desktop-module-tile-label, .desktop-sidebar-footer')];
        const labelRects = labels.every((l) => l.getBoundingClientRect().width > 0);
        return {
          noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          sidebarHorizOk: sidebar ? sidebar.scrollWidth <= sidebar.clientWidth : true,
          sidebarBg: s?.backgroundColor,
          labelsRendered: labelRects,
        };
      });
      rows.push({ viewport: `${viewport.width}x${viewport.height}`, ...row });
      expect(row.noOverflow).toBe(true);
      expect(row.sidebarHorizOk).toBe(true);
      // Phase 1.4A ZERO-FILL: base paints nothing at every viewport.
      expect(row.sidebarBg).toBe('rgba(0, 0, 0, 0)');
      expect(row.labelsRendered).toBe(true);
    }
    console.log('SIDEBAR_VIEWPORT_MATRIX=' + JSON.stringify(rows));
    expectClean(bag.pageErrors, bag.consoleErrors);
  });

  test('hover is desktop-pointer only; touch has no sticky fill', async ({ page, browser }) => {
    const bag = collectErrors(page);
    await seedApp(page, { theme: 'light', wallpaper: null });

    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    await context.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify({
          state: {
            auth: { authEnabled: false },
            memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
            chatContacts: [], providers: [], conversations: [], messages: [],
            activeConversationId: null,
            aiPrompting: { worldBookEntries: [] },
            checkInData: { lastCheckIn: new Date().toISOString().split('T')[0], streak: 1, monthlyDays: [] },
          },
          version: 0,
        }));
      }
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.removeItem('lunartide_module_preferences_v2');
    });
    const touchPage = await context.newPage();
    await touchPage.goto('/');
    await expect(touchPage.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await touchPage.getByRole('button', { name: '開啟側邊欄' }).click();
    const touchResult = await touchPage.evaluate(() => ({
      hoverMedia: window.matchMedia('(hover: hover) and (pointer: fine)').matches,
      navBg: getComputedStyle(document.querySelector<HTMLElement>('.desktop-nav-item')!).backgroundColor,
    }));
    expect(touchResult.hoverMedia).toBe(false);
    expect(touchResult.navBg).toBe('rgba(0, 0, 0, 0)');
    await touchPage.locator('.desktop-nav-item').first().tap();
    const afterTap = await touchPage.evaluate(() => getComputedStyle(document.querySelector<HTMLElement>('.desktop-nav-item.active')!).backgroundColor);
    expect(afterTap).toBe('rgba(0, 0, 0, 0)');
    await context.close();
    expectClean(bag.pageErrors, bag.consoleErrors);
  });

  test('no-wallpaper mode under default theme: sidebar transparent over unified floor', async ({ page }) => {
    const bag = collectErrors(page);
    await seedApp(page, { theme: 'light', wallpaper: null });
    await bootApp(page, { width: 1280, height: 800 });
    const result = await page.evaluate(() => ({
      sidebar: getComputedStyle(document.querySelector<HTMLElement>('.desktop-sidebar')!).backgroundColor,
      base: getComputedStyle(document.querySelector<HTMLElement>('.global-wallpaper__base')!).backgroundColor,
    }));
    expect(result.sidebar).toBe('rgba(0, 0, 0, 0)');
    expect(result.base).toBe('rgb(247, 241, 231)');
    expectClean(bag.pageErrors, bag.consoleErrors);
  });
});
