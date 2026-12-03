import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const storyUrl = '/e2e/fixtures/rune-glass-surface-v1.html';

type Rgb = [number, number, number];

const APP_CANVAS: Record<'light' | 'dark', Rgb> = { light: [242, 242, 247], dark: [0, 0, 0] };
const TEXT: Record<'light' | 'dark', Rgb> = { light: [37, 50, 71], dark: [245, 248, 251] };

function parseColor(value: string): { rgb: Rgb; alpha: number } {
  const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
  return { rgb: [parts[0], parts[1], parts[2]], alpha: parts.length > 3 ? parts[3] : 1 };
}
function composite({ rgb, alpha }: { rgb: Rgb; alpha: number }, behind: Rgb): Rgb {
  return rgb.map((c, i) => c * alpha + behind[i] * (1 - alpha)) as Rgb;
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
function toLab([r, g, b]: Rgb): Rgb {
  const [R, G, B] = [channel(r), channel(g), channel(b)];
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
function deltaE(a: Rgb, b: Rgb) {
  const p = toLab(a), q = toLab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

async function materials(page: import('@playwright/test').Page) {
  return page.locator('.rune-glass-surface').evaluateAll((nodes) => nodes.map((node) => {
    const style = getComputedStyle(node);
    const paragraph = node.querySelector('p');
    return {
      variant: (node as HTMLElement).dataset.runeGlassVariant as string,
      background: style.backgroundColor,
      backdrop: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'),
      text: paragraph ? getComputedStyle(paragraph).color : '',
    };
  }));
}

test.beforeEach(async ({ page }) => {
  await page.goto(storyUrl);
  await expect(page.getByTestId('glass-story')).toBeVisible();
});

test('shared variants preserve content interaction and distinct optics', async ({ page }) => {
  const styles = await page.locator('.rune-glass-surface').evaluateAll((surfaces) => surfaces.map((surface) => {
    const style = getComputedStyle(surface);
    return {
      variant: (surface as HTMLElement).dataset.runeGlassVariant,
      background: style.backgroundColor,
      backdrop: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'),
    };
  }));
  expect(styles.map((style) => style.variant)).toEqual(['frost', 'moon', 'crystal']);
  expect(new Set(styles.map((style) => style.background)).size).toBe(3);
  expect(new Set(styles.map((style) => style.backdrop)).size).toBe(3);
  await page.getByRole('button', { name: 'Activate' }).first().click();
  await expect(page.getByTestId('count')).toHaveText('1');
  const input = page.getByLabel('moon input');
  await input.fill('可選取與輸入');
  await expect(input).toHaveValue('可選取與輸入');
  await input.focus();
  await expect(input).toBeFocused();
  expect(await page.locator('.rune-glass-surface__optics').first().evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
});

test('light and dark remain distinct without changing geometry', async ({ page }) => {
  const before = await page.getByTestId('surface-moon').boundingBox();
  const lightTint = await page.getByTestId('surface-moon').evaluate((node) => getComputedStyle(node).backgroundColor);
  await page.getByRole('button', { name: 'Theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const after = await page.getByTestId('surface-moon').boundingBox();
  expect(after).toEqual(before);

  // Theme swap changes the tint polarity while staying a translucent material.
  const darkTint = await page.getByTestId('surface-moon').evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(darkTint).not.toBe(lightTint);
  const darkAlpha = parseColor(darkTint).alpha;
  expect(darkAlpha).toBeGreaterThan(0.4);
  expect(darkAlpha).toBeLessThan(1);
  expect(luminance(composite(parseColor(darkTint), APP_CANVAS.dark))).toBeLessThan(0.1);
  expect(luminance(composite(parseColor(lightTint), APP_CANVAS.light))).toBeGreaterThan(0.6);
});

test('responsive story has no horizontal overflow', async ({ page }) => {
  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});

test('wide viewport with a 430px shell remains contained', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.story').evaluate((node) => {
    const element = node as HTMLElement;
    element.style.width = '430px';
    element.style.margin = '0 auto';
  });
  const story = page.getByTestId('glass-story');
  expect(await story.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});

test('reduced motion and reduced-transparency fallback preserve controls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reducedDurationSeconds = await page.getByTestId('surface-moon').evaluate((node) => {
    const value = getComputedStyle(node).transitionDuration;
    return value.endsWith('ms') ? Number.parseFloat(value) / 1000 : Number.parseFloat(value);
  });
  expect(reducedDurationSeconds).toBe(0);
  await page.getByRole('button', { name: 'Transparency' }).click();
  await expect(page.getByTestId('surface-moon')).toHaveAttribute('data-rune-glass-transparency', 'reduced');
  const fallback = await page.getByTestId('surface-moon').evaluate((node) => {
    const style = getComputedStyle(node);
    return { backdrop: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'), shadow: style.boxShadow };
  });
  expect(fallback.backdrop).toBe('none');
  expect(fallback.shadow).toBe('none');
  await page.getByRole('button', { name: 'Activate' }).first().click();
  await expect(page.getByTestId('count')).toHaveText('1');
});

test('captures isolated light and dark comparison evidence', async ({ page }, testInfo) => {
  const evidenceDirectory = 'docs/reports/evidence/rune-glass-v1';
  await mkdir(evidenceDirectory, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${evidenceDirectory}/${testInfo.project.name}-light.png`, fullPage: true });
  await page.getByRole('button', { name: 'Theme' }).click();
  await page.screenshot({ path: `${evidenceDirectory}/${testInfo.project.name}-dark.png`, fullPage: true });
});

test('repeated remount-equivalent reloads do not create canvas, filters or errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (let index = 0; index < 5; index += 1) {
    await page.reload();
    await expect(page.getByTestId('glass-story')).toBeVisible();
  }
  expect(await page.locator('canvas, svg filter').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('calibrated materials stay perceptually distinct in both themes', async ({ page }) => {
  for (const theme of ['light', 'dark'] as const) {
    if (theme === 'dark') {
      await page.getByRole('button', { name: 'Theme' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    }
    const list = await materials(page);
    const byVariant = Object.fromEntries(list.map((m) => [m.variant, m]));

    const composites = list.map((m) => ({ variant: m.variant, rgb: composite(parseColor(m.background), APP_CANVAS[theme]) }));
    const pairs: [string, string][] = [['frost', 'moon'], ['frost', 'crystal'], ['moon', 'crystal']];
    for (const [a, b] of pairs) {
      const ca = composites.find((c) => c.variant === a)!.rgb;
      const cb = composites.find((c) => c.variant === b)!.rgb;
      expect(deltaE(ca, cb), `${theme}: ΔE(${a}, ${b})`).toBeGreaterThanOrEqual(3);
    }

    // transmission order: frost most opaque, crystal clearest
    expect(parseColor(byVariant.frost.background).alpha).toBeGreaterThan(parseColor(byVariant.moon.background).alpha);
    expect(parseColor(byVariant.moon.background).alpha).toBeGreaterThan(parseColor(byVariant.crystal.background).alpha);

    // diffusion order backs up the fill difference
    const blur = (value: string) => Number.parseFloat(value.match(/blur\(([\d.]+)px\)/)?.[1] ?? '0');
    expect(blur(byVariant.frost.backdrop)).toBeGreaterThan(blur(byVariant.moon.backdrop));
    expect(blur(byVariant.moon.backdrop)).toBeGreaterThan(blur(byVariant.crystal.backdrop));
  }
});

test('body text clears AA over the Rune app canvas in both themes', async ({ page }) => {
  for (const theme of ['light', 'dark'] as const) {
    if (theme === 'dark') {
      await page.getByRole('button', { name: 'Theme' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    }
    for (const m of await materials(page)) {
      const glass = composite(parseColor(m.background), APP_CANVAS[theme]);
      const ratio = contrast(glass, parseColor(m.text).rgb);
      expect(ratio, `${theme}/${m.variant} contrast`).toBeGreaterThanOrEqual(7);
    }
  }
});

test('scrim mode guarantees AA over contrary-luminance media', async ({ page }) => {
  // light theme over dark media, then dark theme over light media
  const scenarios = [
    { theme: 'light' as const, behind: [0, 0, 0] as Rgb },
    { theme: 'dark' as const, behind: [255, 255, 255] as Rgb },
  ];

  for (const scenario of scenarios) {
    if (scenario.theme === 'dark') {
      await page.getByRole('button', { name: 'Theme' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    }

    const before = await materials(page);
    const worst = Math.min(...before.map((m) => contrast(composite(parseColor(m.background), scenario.behind), parseColor(m.text).rgb)));
    // Envelope boundary: translucent glass alone cannot clear AA here, which is
    // exactly why scrim mode is mandatory over contrary-luminance media.
    expect(worst, `${scenario.theme} unscrimmed boundary`).toBeLessThan(4.5);

    await page.getByRole('button', { name: 'Scrim' }).click();
    for (const m of await materials(page)) {
      expect(await page.getByTestId(`surface-${m.variant}`).getAttribute('data-rune-glass-scrim')).toBe('on');
      const ratio = contrast(composite(parseColor(m.background), scenario.behind), parseColor(m.text).rgb);
      expect(ratio, `${scenario.theme}/${m.variant} scrimmed`).toBeGreaterThanOrEqual(4.5);
    }
    await page.getByRole('button', { name: 'Scrim' }).click();
  }
});

test('increased contrast preference falls back to a solid safe material', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' });
  for (const m of await materials(page)) {
    const { rgb, alpha } = parseColor(m.background);
    expect(alpha, `${m.variant} must be opaque under prefers-contrast: more`).toBe(1);
    expect(m.backdrop).toBe('none');
    expect(contrast(rgb, parseColor(m.text).rgb), `${m.variant} contrast`).toBeGreaterThanOrEqual(7);
  }
  await page.getByRole('button', { name: 'Activate' }).first().click();
  await expect(page.getByTestId('count')).toHaveText('1');
});

/* ============================================================
   V1 acceptance — canonical shared surface
   ============================================================ */

async function installProbes(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const probe = {
      listeners: 0, raf: 0, intervals: 0, observers: 0,
      contexts: 0, storageReads: 0, storageWrites: 0, idbOpens: 0,
    };
    w.__glassProbe = probe;

    const nativeAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function patched(this: EventTarget, ...args: Parameters<typeof nativeAdd>) {
      if (this === window || this === document) probe.listeners += 1;
      return nativeAdd.apply(this, args);
    };

    const nativeRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb: FrameRequestCallback) => { probe.raf += 1; return nativeRaf(cb); };

    const nativeInterval = window.setInterval.bind(window);
    window.setInterval = ((...args: Parameters<typeof nativeInterval>) => { probe.intervals += 1; return nativeInterval(...args); }) as typeof window.setInterval;

    for (const name of ['ResizeObserver', 'MutationObserver', 'IntersectionObserver'] as const) {
      const Native = (window as unknown as Record<string, unknown>)[name] as (new (...a: unknown[]) => unknown) | undefined;
      if (!Native) continue;
      (window as unknown as Record<string, unknown>)[name] = class extends (Native as new (...a: unknown[]) => object) {
        constructor(...args: unknown[]) {
          super(...args);
          probe.observers += 1;
        }
      };
    }

    const nativeGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patched(this: HTMLCanvasElement, ...args: never[]) {
      probe.contexts += 1;
      return (nativeGetContext as (...a: unknown[]) => unknown).apply(this, args);
    } as typeof nativeGetContext;

    const nativeGet = Storage.prototype.getItem;
    const nativeSet = Storage.prototype.setItem;
    const nativeRemove = Storage.prototype.removeItem;
    Storage.prototype.getItem = function patched(this: Storage, ...a: Parameters<typeof nativeGet>) { probe.storageReads += 1; return nativeGet.apply(this, a); };
    Storage.prototype.setItem = function patched(this: Storage, ...a: Parameters<typeof nativeSet>) { probe.storageWrites += 1; return nativeSet.apply(this, a); };
    Storage.prototype.removeItem = function patched(this: Storage, ...a: Parameters<typeof nativeRemove>) { probe.storageWrites += 1; return nativeRemove.apply(this, a); };

    try {
      const nativeOpen = indexedDB.open.bind(indexedDB);
      (indexedDB as unknown as Record<string, unknown>).open = (...a: unknown[]) => { probe.idbOpens += 1; return (nativeOpen as (...x: unknown[]) => unknown)(...a); };
    } catch { /* not available */ }
  });
}

async function readProbe(page: import('@playwright/test').Page) {
  return page.evaluate(() => ({ ...((window as unknown as Record<string, Record<string, number>>).__glassProbe) }));
}

test('V1: native text, form, focus, selection and IME stay unaffected', async ({ page }) => {
  const input = page.getByLabel('moon input');

  // IME composition path
  await input.click();
  await input.fill('');
  await input.evaluate((el) => {
    const node = el as HTMLInputElement;
    const log: string[] = [];
    node.addEventListener('compositionstart', () => log.push('start'));
    node.addEventListener('compositionend', () => log.push('end'));
    node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    node.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: 'に' }));
    node.value = 'に';
    node.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, data: 'に' }));
    node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'に' }));
    (window as unknown as Record<string, unknown>).__imeLog = log;
  });
  await expect(input).toHaveValue('に');
  expect(await page.evaluate(() => (window as unknown as Record<string, string[]>).__imeLog)).toEqual(['start', 'end']);

  // CJK typing through the native input path
  await input.fill('');
  await page.keyboard.type('月光玻璃');
  await expect(input).toHaveValue('月光玻璃');

  // Focus ring is keyboard-visible and belongs to the native control
  await page.getByRole('button', { name: 'Activate' }).first().focus();
  await page.keyboard.press('Tab');
  const focusState = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    const style = el ? getComputedStyle(el) : null;
    return {
      label: el?.getAttribute('aria-label') ?? el?.tagName ?? null,
      outlineStyle: style?.outlineStyle ?? 'none',
      outlineWidth: style?.outlineWidth ?? '0px',
    };
  });
  expect(focusState.label).toBe('frost input');
  expect(focusState.outlineStyle).not.toBe('none');
  expect(Number.parseFloat(focusState.outlineWidth)).toBeGreaterThan(0);

  // Pointer drag selects native text instead of hitting the optics layer
  const paragraph = page.locator('[data-testid="surface-moon"] p');
  const box = await paragraph.boundingBox();
  expect(box).not.toBeNull();
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return el?.closest('.rune-glass-surface__optics') ? 'optics' : el?.tagName ?? 'none';
  }, { x: box!.x + 20, y: box!.y + 6 });
  expect(hit).not.toBe('optics');

  await page.mouse.move(box!.x + 4, box!.y + 8);
  await page.mouse.down();
  await page.mouse.move(box!.x + Math.min(box!.width - 8, 260), box!.y + 10, { steps: 12 });
  await page.mouse.up();
  const selected = await page.evaluate(() => window.getSelection()?.toString() ?? '');
  expect(selected.trim().length).toBeGreaterThan(0);
});

test('V1: 50 mount and unmount cycles leave no listeners, RAF, observers, contexts or storage residue', async ({ page }) => {
  await installProbes(page);
  const mount = page.getByRole('button', { name: 'Mount' });

  for (let index = 0; index < 5; index += 1) {
    await mount.click();
    await mount.click();
  }
  const baseline = await readProbe(page);
  const storageBefore = await page.evaluate(() => ({
    local: Object.keys(localStorage).sort(),
    session: Object.keys(sessionStorage).sort(),
  }));

  for (let index = 0; index < 50; index += 1) {
    await mount.click();
    await mount.click();
  }

  const after = await readProbe(page);
  expect(after.listeners - baseline.listeners).toBe(0);
  expect(after.raf - baseline.raf).toBe(0);
  expect(after.intervals - baseline.intervals).toBe(0);
  expect(after.observers - baseline.observers).toBe(0);
  expect(after.contexts - baseline.contexts).toBe(0);
  expect(after.idbOpens - baseline.idbOpens).toBe(0);
  expect(after.storageWrites - baseline.storageWrites).toBe(0);
  expect(after.storageReads - baseline.storageReads).toBe(0);

  const storageAfter = await page.evaluate(() => ({
    local: Object.keys(localStorage).sort(),
    session: Object.keys(sessionStorage).sort(),
  }));
  expect(storageAfter).toEqual(storageBefore);

  await expect(page.locator('.rune-glass-surface')).toHaveCount(3);
  expect(await page.locator('canvas, svg filter').count()).toBe(0);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('V1: scrim is opt-in, per-surface overridable and geometry-stable', async ({ page }) => {
  const before = await page.getByTestId('surface-moon').boundingBox();
  expect(await page.locator('[data-rune-glass-scrim]').count()).toBe(0);

  await page.getByRole('button', { name: 'Scrim' }).click();
  expect(await page.locator('[data-rune-glass-scrim="on"]').count()).toBe(3);
  const after = await page.getByTestId('surface-moon').boundingBox();
  expect(after).toEqual(before);

  // Local variant overrides stay independent while scrim is applied globally
  const variants = await page.locator('.rune-glass-surface').evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).dataset.runeGlassVariant));
  expect(variants).toEqual(['frost', 'moon', 'crystal']);

  // Clearing scrim restores full transparency
  await page.getByRole('button', { name: 'Scrim' }).click();
  expect(await page.locator('[data-rune-glass-scrim]').count()).toBe(0);
  const alphas = await page.locator('.rune-glass-surface').evaluateAll((nodes) => nodes.map((n) => {
    const value = getComputedStyle(n).backgroundColor;
    const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
    return parts.length > 3 ? parts[3] : 1;
  }));
  expect(Math.max(...alphas)).toBeLessThan(1);
});

test.describe('V1 touch', () => {
  test.use({ hasTouch: true });

  test('V1: tap activation is not intercepted by the optics layer', async ({ page }) => {
    await page.getByRole('button', { name: 'Activate' }).first().tap();
    await expect(page.getByTestId('count')).toHaveText('1');
    await page.getByLabel('moon input').tap();
    await expect(page.getByLabel('moon input')).toBeFocused();
  });
});
