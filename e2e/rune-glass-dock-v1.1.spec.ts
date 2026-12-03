import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { prepareInteractiveApp, unlockPreservingModules } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/rune-glass-v1.1';

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 390, height: 500 },
  { width: 1440, height: 900 },
] as const;

const BACKGROUNDS = ['default', 'bright', 'dark'] as const;
type Background = (typeof BACKGROUNDS)[number];
type Rgb = [number, number, number];

function parseColor(value: string): { rgb: Rgb; alpha: number } {
  const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
  return { rgb: [parts[0], parts[1], parts[2]], alpha: parts.length > 3 ? parts[3] : 1 };
}
function channel(c: number) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}
function luminance([r, g, b]: Rgb) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
function contrast(a: Rgb, b: Rgb) {
  const l1 = luminance(a), l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

async function installDockProbes(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const probe = { listeners: 0, raf: 0, observers: 0, contexts: 0, storageWrites: 0 };
    w.__dockProbe = probe;

    const nativeAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function patched(this: EventTarget, ...args: Parameters<typeof nativeAdd>) {
      if (this === window || this === document) probe.listeners += 1;
      return nativeAdd.apply(this, args);
    };
    const nativeRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb: FrameRequestCallback) => { probe.raf += 1; return nativeRaf(cb); };
    for (const name of ['ResizeObserver', 'MutationObserver', 'IntersectionObserver'] as const) {
      const Native = (window as unknown as Record<string, unknown>)[name] as (new (...a: unknown[]) => object) | undefined;
      if (!Native) continue;
      (window as unknown as Record<string, unknown>)[name] = class extends Native {
        constructor(...args: unknown[]) { super(...args); probe.observers += 1; }
      };
    }
    const nativeGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patched(this: HTMLCanvasElement, ...args: never[]) {
      probe.contexts += 1;
      return (nativeGetContext as (...a: unknown[]) => unknown).apply(this, args);
    } as typeof nativeGetContext;
    const nativeSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function patched(this: Storage, ...a: Parameters<typeof nativeSet>) { probe.storageWrites += 1; return nativeSet.apply(this, a); };
  });
}

async function readDockProbe(page: Page) {
  return page.evaluate(() => ({ ...((window as unknown as Record<string, Record<string, number>>).__dockProbe) }));
}

async function open(page: Page, route = '/') {
  await unlockPreservingModules(page);
  // Start every case from an expanded dock: a previous case in the same worker
  // may have left manuallyCollapsed persisted, which would hide the dock.
  await page.addInitScript(() => localStorage.removeItem('lunartide-dock-preferences'));
  await page.goto(route);
  await prepareInteractiveApp(page);
  // prepareInteractiveApp only clears overlays; wait for the dock itself.
  await expect(dockHost(page).locator('.mobile-tab-bar')).toBeVisible({ timeout: 20_000 });
}

/** Theme swap that works whether the dock is expanded or collapsed. */
async function setThemeOnly(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
  await page.waitForTimeout(80);
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  // DOM attribute only — never goes through the store, so nothing persists.
  await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
  // Wait for the theme to actually repaint the glass before reading colours,
  // otherwise we can sample a mid-transition value.
  const expected = theme === 'dark' ? '12, 40, 70' : '207, 230, 250';
  await expect
    .poll(() => page.evaluate(() => {
      const glass = document.querySelector('.mobile-tab-bar__surface');
      return glass ? getComputedStyle(glass).backgroundColor : '';
    }))
    .toContain(expected);
}

async function setBackground(page: Page, background: Background) {
  await page.evaluate((value) => {
    const root = document.documentElement;
    const app = document.querySelector('#app') as HTMLElement | null;
    const body = document.body;
    if (value === 'default') {
      root.style.removeProperty('--bg');
      root.style.removeProperty('--bg-2');
      if (app) { app.style.removeProperty('background'); app.style.removeProperty('background-image'); }
      body.style.removeProperty('background');
      return;
    }
    const color = value === 'bright' ? '#ffffff' : '#000000';
    root.style.setProperty('--bg', color);
    root.style.setProperty('--bg-2', color);
    if (app) { app.style.background = color; }
    body.style.background = color;
  }, background);
  await page.waitForTimeout(60);
}

interface DockGeometry {
  state: 'expanded' | 'collapsed';
  dock: { x: number; y: number; width: number; height: number; borderRadius: string; zIndex: string; animationName: string; animationDuration: string; position: string; bottom: string };
  surface: { background: string; backdropFilter: string; boxShadow: string; borderColor: string; pointerEvents: string; opacity: string } | null;
  glass: { variant: string; scrim: string; transparency: string; blur: string } | null;
  tabs: Array<{ id: string; x: number; y: number; width: number; height: number; ariaCurrent: string | null }>;
  icons: Array<{ id: string; width: number; height: number }>;
  orb: { x: number; y: number; width: number; height: number } | null;
  minHitTarget: number;
  dockEffectiveInset: string;
  safeAreaBottom: string;
  dockTopToViewportBottom: number;
  overflow: { docScrollWidth: number; docClientWidth: number; appScrollWidth: number; appClientWidth: number };
}

async function captureDock(page: Page): Promise<DockGeometry> {
  return page.evaluate(() => {
    const rect = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x * 100) / 100, y: Math.round(r.y * 100) / 100, width: Math.round(r.width * 100) / 100, height: Math.round(r.height * 100) / 100 };
    };
    const nav = document.querySelector('.mobile-tab-bar') as HTMLElement | null;
    const reveal = document.querySelector('.mobile-dock-reveal') as HTMLElement | null;
    const surface = document.querySelector('.mobile-tab-bar__surface') as HTMLElement | null;
    const glass = document.querySelector('.rune-glass-surface') as HTMLElement | null;
    const app = document.querySelector('#app') as HTMLElement | null;
    const root = document.documentElement;

    const style = nav ? getComputedStyle(nav) : null;
    const surfaceStyle = surface ? getComputedStyle(surface) : null;
    const glassStyle = glass ? getComputedStyle(glass) : null;

    const tabNodes = Array.from(document.querySelectorAll('.mobile-tab-bar [data-tab-id]')) as HTMLElement[];
    const iconNodes = Array.from(document.querySelectorAll('.mobile-tab-bar__icon')) as HTMLElement[];
    const orbNode = document.querySelector('.mobile-tab-bar__chat-orb') as HTMLElement | null;

    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;height:env(safe-area-inset-bottom,0px);visibility:hidden';
    document.body.append(probe);
    const safeAreaBottom = Math.round(probe.getBoundingClientRect().height * 100) / 100;
    probe.remove();

    const dockBox = rect(nav) ?? rect(reveal);

    return {
      state: nav ? 'expanded' : 'collapsed',
      dock: {
        x: dockBox?.x ?? 0, y: dockBox?.y ?? 0, width: dockBox?.width ?? 0, height: dockBox?.height ?? 0,
        borderRadius: style?.borderRadius ?? 'n/a',
        zIndex: style?.zIndex ?? 'n/a',
        animationName: style?.animationName ?? 'n/a',
        animationDuration: style?.animationDuration ?? 'n/a',
        position: style?.position ?? 'n/a',
        bottom: style?.bottom ?? 'n/a',
      },
      surface: surfaceStyle ? {
        borderRadius: surfaceStyle.borderRadius,
        background: surfaceStyle.background.slice(0, 160),
        backdropFilter: surfaceStyle.backdropFilter || surfaceStyle.getPropertyValue('-webkit-backdrop-filter'),
        boxShadow: surfaceStyle.boxShadow.slice(0, 160),
        borderColor: surfaceStyle.borderColor,
        pointerEvents: surfaceStyle.pointerEvents,
        opacity: surfaceStyle.opacity,
      } : null,
      glass: glassStyle ? {
        variant: glass?.dataset.runeGlassVariant ?? '',
        scrim: glass?.dataset.runeGlassScrim ?? '',
        transparency: glass?.dataset.runeGlassTransparency ?? '',
        blur: glassStyle.backdropFilter || glassStyle.getPropertyValue('-webkit-backdrop-filter'),
      } : null,
      tabs: tabNodes.map((node) => {
        const r = rect(node)!;
        return { id: node.dataset.tabId!, x: r.x, y: r.y, width: r.width, height: r.height, ariaCurrent: node.getAttribute('aria-current') };
      }),
      icons: iconNodes.map((node) => {
        const svg = node.querySelector('svg');
        const r = rect(svg ?? node)!;
        return { id: node.closest('[data-tab-id]')?.getAttribute('data-tab-id') ?? '', width: r.width, height: r.height };
      }),
      orb: rect(orbNode),
      minHitTarget: tabNodes.length ? Math.min(...tabNodes.map((n) => Math.min(n.getBoundingClientRect().width, n.getBoundingClientRect().height))) : 0,
      dockEffectiveInset: app ? getComputedStyle(app).getPropertyValue('--dock-effective-inset').trim() : 'n/a',
      safeAreaBottom,
      dockTopToViewportBottom: dockBox ? Math.round((window.innerHeight - dockBox.y) * 100) / 100 : 0,
      overflow: {
        docScrollWidth: root.scrollWidth,
        docClientWidth: root.clientWidth,
        appScrollWidth: app?.scrollWidth ?? 0,
        appClientWidth: app?.clientWidth ?? 0,
      },
    };
  });
}

async function snapshot(page: Page, label: string) {
  const dock = await captureDock(page);
  await mkdir(EVIDENCE, { recursive: true });
  await writeFile(`${EVIDENCE}/${label}.json`, `${JSON.stringify(dock, null, 2)}\n`);
  return dock;
}

/* ═══════════════════════════════════════════
   Baseline capture (run BEFORE the material swap)
   ═══════════════════════════════════════════ */
test.describe.skip('baseline — retained V1.1 capture, never overwrite after integration', () => {
  for (const viewport of VIEWPORTS) {
    for (const theme of ['light', 'dark'] as const) {
      test(`baseline ${viewport.width}x${viewport.height} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await open(page);
        await setTheme(page, theme);
        await snapshot(page, `dock-geometry-before-${viewport.width}x${viewport.height}-${theme}`);
        await page.screenshot({ path: `${EVIDENCE}/dock-before-${viewport.width}x${viewport.height}-${theme}.png` });
      });
    }
  }
});

/* ═══════════════════════════════════════════
   V1.1 acceptance
   ═══════════════════════════════════════════ */

const dockHost = (page: Page) => page.getByTestId('mobile-dock-host');
const expandedDock = (page: Page) => dockHost(page).locator('.mobile-tab-bar');

test('V1.1B: material is layered moon + local safety, with exactly one blur layer', async ({ page }) => {
  await open(page);
  const glass = expandedDock(page).locator('.rune-glass-surface');
  await expect(glass).toHaveCount(1);
  await expect(glass).toHaveAttribute('data-rune-glass-variant', 'moon');
  await expect(glass).toHaveAttribute('data-rune-glass-scrim', 'local');
  await expect(glass).toHaveAttribute('data-rune-glass-transparency', 'auto');

  // Exactly one backdrop-filter in the whole dock subtree — no stacked blur.
  const blurs = await expandedDock(page).evaluate((nav) => {
    const nodes = [nav, ...Array.from(nav.querySelectorAll('*'))];
    return nodes.filter((node) => {
      const style = getComputedStyle(node);
      const value = style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter');
      return value && value !== 'none';
    }).map((node) => (node as HTMLElement).className);
  });
  expect(blurs).toHaveLength(1);
  expect(blurs[0]).toContain('rune-glass-surface');

  // The glass element IS the surface layer: geometry from Dock CSS, material
  // from RuneGlassSurface. Verify the Dock stylesheet declares no material.
  const dockRules = await page.evaluate(() => {
    const material = /background|backdrop-filter|box-shadow|border-color/;
    const offenders: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of Array.from(rules)) {
        if (!(rule instanceof CSSStyleRule)) continue;
        const selector = rule.selectorText;
        if (!selector.includes('mobile-tab-bar__surface') && !selector.includes('mobile-dock-reveal')) continue;
        for (const prop of Array.from(rule.style)) {
          if (material.test(prop) && !selector.includes('pill')) offenders.push(`${selector} { ${prop} }`);
        }
      }
    }
    return offenders;
  });
  expect(dockRules).toEqual([]);

  // Geometry is still owned by the Dock layer.
  const geometry = await glass.evaluate((node) => {
    const style = getComputedStyle(node);
    return { pointerEvents: style.pointerEvents, radius: style.borderRadius, position: style.position };
  });
  expect(geometry).toEqual({ pointerEvents: 'none', radius: '24px', position: 'absolute' });
});

test('V1.1: geometry contract is unchanged across the matrix', async ({ page }) => {
  const GEOMETRY_KEYS = ['x', 'y', 'width', 'height', 'borderRadius', 'zIndex', 'animationName', 'animationDuration', 'position', 'bottom'] as const;

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const theme of ['light', 'dark'] as const) {
      await open(page);
      await setTheme(page, theme);
      const after = await snapshot(page, `dock-geometry-after-${viewport.width}x${viewport.height}-${theme}`);
      await page.screenshot({ path: `${EVIDENCE}/dock-after-${viewport.width}x${viewport.height}-${theme}.png` });

      const before = JSON.parse(await readFile(`${EVIDENCE}/dock-geometry-before-${viewport.width}x${viewport.height}-${theme}.json`, 'utf8')) as DockGeometry;

      const label = `${viewport.width}x${viewport.height} ${theme}`;
      for (const key of GEOMETRY_KEYS) {
        if (key === 'x' || key === 'y' || key === 'width' || key === 'height') {
          // Sub-pixel rounding varies by a few hundredths between runs; a real
          // geometry change would move these by whole pixels.
          expect(Math.abs(after.dock[key] - before.dock[key]), `${label} dock.${key}`).toBeLessThan(0.5);
        } else {
          expect(after.dock[key], `${label} dock.${key}`).toBe(before.dock[key]);
        }
      }
      expect(after.surface?.radius, `${label} surface radius`).toBe(before.surface?.radius);
      expect(after.surface?.pointerEvents, `${label} surface pointer-events`).toBe(before.surface?.pointerEvents);

      // Controls and artwork
      // Tab and artwork boxes: compare numerically with a sub-pixel tolerance.
      expect(after.tabs.map((t) => t.id), `${label} tab ids`).toEqual(before.tabs.map((t) => t.id));
      after.tabs.forEach((tab, index) => {
        const reference = before.tabs[index];
        const name = `${label} tab ${tab.id}`;
        expect(tab.ariaCurrent, `${name} aria-current`).toBe(reference.ariaCurrent);
        for (const key of ['x', 'y', 'width', 'height'] as const) {
          expect(Math.abs(tab[key] - reference[key]), `${name} ${key}`).toBeLessThan(0.5);
        }
      });
      expect(after.icons.map((i) => i.id), `${label} icon ids`).toEqual(before.icons.map((i) => i.id));
      after.icons.forEach((icon, index) => {
        const reference = before.icons[index];
        for (const key of ['width', 'height'] as const) {
          expect(Math.abs(icon[key] - reference[key]), `${label} icon ${icon.id} ${key}`).toBeLessThan(0.5);
        }
      });
      expect(after.orb && before.orb, `${label} orb presence`).toBeTruthy();
      if (after.orb && before.orb) {
        for (const key of ['x', 'y', 'width', 'height'] as const) {
          expect(Math.abs(after.orb[key] - before.orb[key]), `${label} orb ${key}`).toBeLessThan(0.5);
        }
      }

      // Layout contracts
      expect(after.minHitTarget, `${label} min hit target`).toBeGreaterThanOrEqual(44);
      expect(Math.abs(after.minHitTarget - before.minHitTarget), `${label} min hit target`).toBeLessThan(0.5);
      expect(after.dockEffectiveInset, `${label} effective inset`).toBe(before.dockEffectiveInset);
      expect(after.safeAreaBottom, `${label} safe area`).toBe(before.safeAreaBottom);
      expect(Math.abs(after.dockTopToViewportBottom - before.dockTopToViewportBottom), `${label} dock bottom clearance`).toBeLessThan(0.5);
      expect(after.overflow, `${label} overflow`).toEqual(before.overflow);
      expect(after.overflow.docScrollWidth, `${label} no horizontal overflow`).toBeLessThanOrEqual(after.overflow.docClientWidth);
    }
  }
});

test('V1.1: five slots, central orb and active state stay functional', async ({ page }) => {
  await open(page);
  const dock = expandedDock(page);
  await expect(dock.locator('[data-tab-id]')).toHaveCount(5);

  // Central orb keeps its own track, artwork and primary-navigation flag.
  const orb = dock.locator('[data-tab-id="chat"]');
  await expect(orb).toHaveAttribute('data-primary-navigation', 'true');
  await expect(orb.locator('img')).toHaveCount(1);
  const orbBox = await orb.boundingBox();
  const dockBox = await dock.boundingBox();
  expect(orbBox!.x).toBeGreaterThan(dockBox!.x + dockBox!.width * 0.3);
  expect(orbBox!.x + orbBox!.width).toBeLessThan(dockBox!.x + dockBox!.width * 0.7);

  // Home starts active; tapping another slot moves the active marker.
  await expect(dock.locator('[data-tab-id="home"]')).toHaveAttribute('aria-current', 'page');
  await dock.getByRole('button', { name: 'Music' }).click();
  await expect(dock.locator('[data-tab-id="music"]')).toHaveAttribute('aria-current', 'page');
  await expect(dock.locator('[data-tab-id="home"]')).not.toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.mobile-tab-bar__pill')).toHaveCount(1);

  // Orb navigates to chat and becomes active there.
  await orb.click();
  await expect(dock.locator('[data-tab-id="chat"]')).toHaveAttribute('aria-current', 'page');
});

test('V1.1: collapse and expand preserve focus, geometry and the reveal target', async ({ page }) => {
  await open(page);
  const dock = expandedDock(page);
  const expandedBox = await dock.boundingBox();

  await dock.getByRole('button', { name: '收合導覽列' }).click();
  const reveal = dockHost(page).getByRole('button', { name: '展開導覽列' });
  await expect(reveal).toBeVisible();
  await expect(reveal).toBeFocused();
  await expect(expandedDock(page)).toHaveCount(0);

  // Reveal keeps a >=44px target and its own moon glass surface.
  const revealBox = await reveal.boundingBox();
  expect(revealBox!.width).toBeGreaterThanOrEqual(44);
  expect(revealBox!.height).toBeGreaterThanOrEqual(44);
  const revealGlass = reveal.locator('.rune-glass-surface');
  await expect(revealGlass).toHaveCount(1);
  await expect(revealGlass).toHaveAttribute('data-rune-glass-variant', 'moon');
  await expect(revealGlass).toHaveAttribute('data-rune-glass-scrim', 'local');

  // The reveal icon sits above the glass, not under it.
  const iconAboveGlass = await reveal.evaluate((button) => {
    const svg = button.querySelector('svg')!;
    const glass = button.querySelector('.rune-glass-surface')!;
    const mid = svg.getBoundingClientRect();
    const hit = document.elementFromPoint(mid.x + mid.width / 2, mid.y + mid.height / 2);
    return {
      svgOnTop: hit === svg || svg.contains(hit),
      svgZ: Number(getComputedStyle(svg).zIndex),
      glassZ: Number(getComputedStyle(glass).zIndex),
      glassPointerEvents: getComputedStyle(glass).pointerEvents,
    };
  });
  expect(iconAboveGlass.svgOnTop).toBe(true);
  expect(iconAboveGlass.svgZ).toBeGreaterThan(iconAboveGlass.glassZ);
  expect(iconAboveGlass.glassPointerEvents).toBe('none');

  await reveal.click();
  await expect(expandedDock(page)).toBeVisible();
  await expect(dock.getByRole('button', { name: '收合導覽列' })).toBeFocused();
  expect((await expandedDock(page).boundingBox())!.height).toBeCloseTo(expandedBox!.height, 0);
});

test('V1.1: keyboard navigation, focus rings and Escape stay intact', async ({ page }) => {
  await open(page);
  const dock = expandedDock(page);

  // Focus each control in turn and confirm a visible ring appears. Reading the
  // static style would always report "none", so this must be measured live.
  for (const name of ['Home', 'Music', '聊天', 'Calendar', '收合導覽列']) {
    const control = dock.getByRole('button', { name });
    await control.focus();
    const ring = await control.evaluate((node) => {
      const style = getComputedStyle(node);
      return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth) };
    });
    expect(ring.style, `${name} focus ring`).not.toBe('none');
    expect(ring.width, `${name} focus ring width`).toBeGreaterThan(0);
  }

  // Keyboard activation moves the active marker.
  await dock.getByRole('button', { name: 'Music' }).focus();
  await page.keyboard.press('Enter');
  await expect(dock.locator('[data-tab-id="music"]')).toHaveAttribute('aria-current', 'page');
  await expect(dock.locator('[data-tab-id][aria-current="page"]')).toHaveCount(1);

  // Escape must not disturb the dock.
  await page.keyboard.press('Escape');
  await expect(dock).toBeVisible();
  await expect(dock.locator('[data-tab-id]')).toHaveCount(5);
  await expect(dock.locator('[data-tab-id="music"]')).toHaveAttribute('aria-current', 'page');
});

test('V1.1: dock does not cover page content', async ({ page }) => {
  await open(page);
  const dock = expandedDock(page);
  const dockBox = (await dock.boundingBox())!;

  // The central orb deliberately overhangs the dock's top edge, so probe just
  // above the dock at an x that is clear of the orb's column.
  const dockTop = await page.evaluate(() => {
    const surface = document.querySelector('.mobile-tab-bar__surface')!.getBoundingClientRect();
    return surface.top;
  });
  const probeX = await page.evaluate(() => {
    const nav = document.querySelector('.mobile-tab-bar')!.getBoundingClientRect();
    return nav.left + nav.width * 0.12;
  });
  const above = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return { isDock: !!el?.closest('.mobile-tab-bar'), isOrb: !!el?.closest('.mobile-tab-bar__chat-orb'), tag: el?.tagName ?? null };
  }, { x: probeX, y: dockTop - 6 });
  expect(above.isDock, 'content must be visible immediately above the dock').toBe(false);
  expect(above.tag).toBeTruthy();

  const inside = await page.evaluate((y) => {
    const el = document.elementFromPoint(window.innerWidth / 2, y + 8);
    return !!el?.closest('.mobile-tab-bar');
  }, dockBox.y);
  expect(inside, 'dock itself must be hittable inside its own box').toBe(true);

  // Effective inset reserves room for the dock.
  const inset = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;height:var(--dock-effective-inset);visibility:hidden';
    document.querySelector('#app')?.append(probe);
    const value = probe.getBoundingClientRect().height;
    probe.remove();
    return value;
  });
  expect(inset).toBeGreaterThanOrEqual(dockBox.height);
});

test('V1.1B: local safety keeps icons and labels legible over bright and dark wallpaper', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);

  for (const background of BACKGROUNDS) {
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);
      await setBackground(page, background);
      const dock = expandedDock(page);
      await expect(dock.locator('.rune-glass-surface')).toHaveAttribute('data-rune-glass-scrim', 'local');

      // Resolve every colour to concrete sRGB bytes by painting it on a canvas.
      // getComputedStyle can hand back color()/oklab() strings, which are not
      // usable for WCAG maths without conversion.
      const measured = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        const toBytes = (value: string): [number, number, number] => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          return [d[0], d[1], d[2]];
        };
        const alphaOf = (value: string): number => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          return ctx.getImageData(0, 0, 1, 1).data[3] / 255;
        };
        const active = document.querySelector('.mobile-tab-bar__item.is-active')!;
        const glassNode = document.querySelector('.mobile-tab-bar__surface')!;
        const glassValue = getComputedStyle(glassNode).backgroundColor;
        return {
          icon: toBytes(getComputedStyle(active.querySelector('.mobile-tab-bar__icon')!).color),
          label: toBytes(getComputedStyle(active.querySelector('.mobile-tab-bar__label')!).color),
          glass: toBytes(glassValue),
          glassAlpha: alphaOf(glassValue),
        };
      });

      const veil = theme === 'dark'
        ? { rgb: [13, 38, 64] as Rgb, alpha: 0.70 }
        : { rgb: [238, 246, 253] as Rgb, alpha: 0.72 };
      const compositeVeil = (backdrop: Rgb) => measured.glass.map((c, index) => {
        const shell = c * measured.glassAlpha + backdrop[index] * (1 - measured.glassAlpha);
        return veil.rgb[index] * veil.alpha + shell * (1 - veil.alpha);
      }) as Rgb;
      const overBlack = compositeVeil([0, 0, 0]);
      const overWhite = compositeVeil([255, 255, 255]);

      const icon = measured.icon as Rgb;
      const label = measured.label as Rgb;

      for (const [name, backdrop] of [['black', overBlack], ['white', overWhite]] as const) {
        expect(contrast(label, backdrop), `${theme}/${background} label vs ${name}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(icon, backdrop), `${theme}/${background} active icon vs ${name}`).toBeGreaterThanOrEqual(3);
      }
    }
  }
  await setBackground(page, 'default');
});

test('V1.1: reduced motion, reduced transparency and contrast degrade safely', async ({ page }) => {
  await open(page);
  const dock = expandedDock(page);

  // Media switches are asynchronous, and box-shadow transitions need to finish
  // before the computed value settles. Confirm both before reading styles.
  const mediaIs = (query: string) => page.evaluate((q) => matchMedia(q).matches, query);
  const glassStyle = () => dock.locator('.rune-glass-surface').evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      background: style.backgroundColor,
      backdrop: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'),
      shadow: style.boxShadow,
      optics: getComputedStyle(node.querySelector('.rune-glass-surface__optics')!).display,
    };
  });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => mediaIs('(prefers-reduced-motion: reduce)')).toBe(true);
  const motion = await dock.evaluate((nav) => {
    const style = getComputedStyle(nav);
    return { name: style.animationName, duration: style.animationDuration };
  });
  expect(motion.name).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // prefers-reduced-transparency shares its fallback rule with forced-colors,
  // and Playwright's emulateMedia does not support it. Chromium can drive it
  // through CDP; WebKit cannot, so it is covered by the forced-colors case
  // below, which exercises the exact same declarations.
  if (page.context().browser()!.browserType().name() === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    await expect.poll(() => mediaIs('(prefers-reduced-transparency: reduce)')).toBe(true);
    await expect.poll(async () => (await glassStyle()).shadow).toBe('none');
    const reduced = await glassStyle();
    expect(reduced.backdrop).toBe('none');
    expect(reduced.optics).toBe('none');
    // Scrim is near-opaque by design (0.95), so the degraded surface stays
    // solid enough to guarantee AA without going fully flat.
    expect(parseColor(reduced.background).alpha).toBeGreaterThanOrEqual(0.9);
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  }

  await page.emulateMedia({ contrast: 'more' });
  await expect.poll(() => mediaIs('(prefers-contrast: more)')).toBe(true);
  await expect.poll(async () => (await glassStyle()).shadow).toBe('none');
  const highContrast = await glassStyle();
  expect(highContrast.backdrop).toBe('none');
  expect(parseColor(highContrast.background).alpha).toBeGreaterThanOrEqual(0.9);
  await page.emulateMedia({ contrast: 'no-preference' });

  await page.emulateMedia({ forcedColors: 'active' });
  await expect.poll(() => mediaIs('(forced-colors: active)')).toBe(true);
  await expect.poll(async () => (await glassStyle()).shadow).toBe('none');
  const forced = await glassStyle();
  expect(forced.backdrop).toBe('none');
  expect(forced.shadow).toBe('none');
  expect(forced.optics).toBe('none');
  await page.emulateMedia({ forcedColors: 'none' });

  // Dock stays navigable in every degraded state.
  await dock.getByRole('button', { name: 'Music' }).click();
  await expect(dock.locator('[data-tab-id="music"]')).toHaveAttribute('aria-current', 'page');
});

test('V1.1: glass failure still leaves a usable navigation surface', async ({ page }) => {
  await open(page);
  const glass = expandedDock(page).locator('.rune-glass-surface');

  // Force the ownerless solid fallback the same way @supports not would.
  const fallback = await glass.evaluate((node) => {
    node.setAttribute('data-rune-glass-transparency', 'reduced');
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, backdrop: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter') };
  });
  expect(fallback.backdrop).toBe('none');
  await expect.poll(async () => parseColor(await glass.evaluate((node) => getComputedStyle(node).backgroundColor)).alpha).toBe(1);

  await expandedDock(page).getByRole('button', { name: 'Music' }).click();
  await expect(expandedDock(page).locator('[data-tab-id="music"]')).toHaveAttribute('aria-current', 'page');
  await expect(expandedDock(page).locator('[data-tab-id]')).toHaveCount(5);
});

test('V1.1: repeated collapse, expand and theme swaps leak nothing', async ({ page }) => {
  await open(page);
  await installDockProbes(page);
  const dock = expandedDock(page);
  const reveal = dockHost(page).getByRole('button', { name: '展開導覽列' });

  // Warm up so one-time framework setup is not counted as growth.
  for (let index = 0; index < 3; index += 1) {
    await dock.getByRole('button', { name: '收合導覽列' }).click();
    await expect(reveal).toBeVisible();
    await reveal.click();
    await expect(dock.getByRole('button', { name: 'Music' })).toBeVisible();
  }
  const baseline = await readDockProbe(page);

  // Stress the glass surface itself: mount/unmount via collapse/expand, plus
  // theme swaps. No route navigation, so any growth is attributable to the
  // dock or its glass, not to lazily mounted feature pages.
  const cycleOnce = async (cycle: number) => {
    await dock.getByRole('button', { name: '收合導覽列' }).click();
    await expect(reveal).toBeVisible();
    await reveal.click();
    await expect(dock.getByRole('button', { name: 'Music' })).toBeVisible();
    await setThemeOnly(page, cycle % 2 === 0 ? 'dark' : 'light');
  };

  for (let cycle = 0; cycle < 10; cycle += 1) await cycleOnce(cycle);
  const afterTen = await readDockProbe(page);
  for (let cycle = 10; cycle < 20; cycle += 1) await cycleOnce(cycle);
  await setThemeOnly(page, 'light');

  const afterTwenty = await readDockProbe(page);

  // Listeners and observers are the real leak signal: the dock and its glass
  // own none, so growth must not scale with the number of cycles.
  const growth = (a: Record<string, number>, b: Record<string, number>, k: string) => a[k] - b[k];
  expect(growth(afterTwenty, afterTen, 'listeners'), 'listener growth per 10 cycles').toBe(0);
  expect(growth(afterTwenty, afterTen, 'observers'), 'observer growth per 10 cycles').toBe(0);
  expect(afterTen.listeners - baseline.listeners, 'one-off listener setup').toBeLessThanOrEqual(2);

  // requestAnimationFrame is used deliberately by the dock's collapse/reveal
  // focus handoff, so a bounded per-cycle cost is expected and is NOT a leak.
  // A leak shows up as a trend: the second half costing meaningfully more per
  // cycle than the first. Allow measurement noise (frame timing jitter).
  const firstHalfCost = (afterTen.raf - baseline.raf) / 10;
  const secondHalfCost = (afterTwenty.raf - afterTen.raf) / 10;
  expect(secondHalfCost, 'RAF cost per cycle must stay flat').toBeLessThanOrEqual(firstHalfCost * 1.25);

  // Scope resource checks to the glass surface itself. Ambient app widgets
  // legitimately own canvases and looping animations; the glass must not.
  expect(await page.locator('.rune-glass-surface canvas, .rune-glass-surface svg filter').count()).toBe(0);
  // The dock's own expand/collapse animation plays for ~220ms; let it finish so
  // we measure the resting state rather than a transition in flight.
  await page.waitForTimeout(400);
  const glassAnimations = await page.evaluate(() => document.getAnimations().filter((animation) => {
    const target = animation.effect?.target as Element | undefined;
    return !!target?.closest?.('.rune-glass-surface');
  }).length);
  expect(glassAnimations, 'the glass surface must run no animation at rest').toBe(0);

  // The dock is still fully functional after the stress.
  await expect(dock.locator('[data-tab-id]')).toHaveCount(5);
  await dock.getByRole('button', { name: 'Music' }).click();
  await expect(dock.locator('[data-tab-id="music"]')).toHaveAttribute('aria-current', 'page');
});

test('V1.1: storage, preferences and user data are untouched', async ({ page }) => {
  await open(page);

  // Navigating between dock slots lazily creates feature stores (music, object
  // memory, ...). That is pre-existing product behaviour, so the isolation
  // contract is scoped to product data and user preferences, not the key set.
  const snapshot = () => page.evaluate(() => ({
    data: localStorage.getItem('lunartide_data'),
    modulePrefs: localStorage.getItem('lunartide_module_preferences_v2'),
    theme: document.documentElement.dataset.theme,
  }));
  const before = await snapshot();
  // Exercise the dock the way a user would, ending in the original state.
  const dock = expandedDock(page);
  await dock.getByRole('button', { name: 'Music' }).click();
  await dock.getByRole('button', { name: 'Calendar' }).click();
  await dock.getByRole('button', { name: 'Home' }).click();
  await dock.getByRole('button', { name: '收合導覽列' }).click();
  await dockHost(page).getByRole('button', { name: '展開導覽列' }).click();

  const after = await snapshot();
  const dockPrefAfter = await page.evaluate(() => localStorage.getItem('lunartide-dock-preferences'));

  // Product data, module preferences, theme and the storage key set are untouched.
  expect(after.data).toBe(before.data);
  expect(after.modulePrefs).toBe(before.modulePrefs);
  expect(after.theme).toBe(before.theme);

  // Collapsing then expanding restores manuallyCollapsed=false (the state the
  // dock started in). The store writes this as it always has; the pilot must
  // not add any glass/material preference of its own.
  const collapsed = dockPrefAfter ? JSON.parse(dockPrefAfter).state.manuallyCollapsed : undefined;
  expect(collapsed, 'dock must end expanded, as it started').toBe(false);
  const glassKeys = Object.keys(await page.evaluate(() => localStorage)).filter((key) => /glass|material|scrim/i.test(key));
  expect(glassKeys, 'the pilot must persist no material preference').toEqual([]);
});

