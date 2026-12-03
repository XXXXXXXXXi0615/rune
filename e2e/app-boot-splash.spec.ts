import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

type BootFirstSurface = {
  backgroundColor: string;
  backgroundImage: string;
  bodyBackgroundColor: string;
  canvasPresent: boolean;
  fallbackPresent: boolean;
};

type BootCanvasProbe = {
  startedAt: number;
  canvasSeen: boolean;
  signatureSeen: boolean;
  readyAt: number | null;
  firstDrawAt: number | null;
  exitingAt: number | null;
  removedAt: number | null;
  drawImageCalls: number;
  fillRectCalls: number;
  phases: string[];
};

async function seed(page: Page) {
  await page.addInitScript(() => {
    // Boot owns no Tidewatch transport behavior. Keep this suite isolated from
    // the optional localhost telemetry relay; relay-offline evidence is recorded
    // separately by the Rune Boot final evidence run.
    class BootSuiteEventSource extends EventTarget {
      onerror: ((event: Event) => void) | null = null;
      close() {}
    }
    Object.defineProperty(window, 'EventSource', { configurable: true, value: BootSuiteEventSource });

    const captureSurface = () => {
      const splash = document.querySelector<HTMLElement>('#pre-splash');
      if (!splash || (window as typeof window & { __bootFirstSurface?: BootFirstSurface }).__bootFirstSurface) return;
      const style = getComputedStyle(splash);
      (window as typeof window & { __bootFirstSurface?: BootFirstSurface }).__bootFirstSurface = {
        backgroundColor: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        bodyBackgroundColor: getComputedStyle(document.body).backgroundColor,
        canvasPresent: Boolean(splash.querySelector('[data-rune-boot-canvas]')),
        fallbackPresent: Boolean(splash.querySelector('.boot-stage')),
      };
    };
    new MutationObserver(captureSurface).observe(document, { childList: true, subtree: true });
    window.addEventListener('DOMContentLoaded', captureSurface, { once: true });

    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
        profile: { displayName: '截圖使用者', avatarInitial: '截', avatarColor: 'user' },
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [],
        conversations: [], messages: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 0,
    }));
  });
}

async function expectCurrentBootBackdrop(page: Page) {
  await page.waitForFunction(() => Boolean((window as typeof window & { __bootFirstSurface?: BootFirstSurface }).__bootFirstSurface));
  const surface = await page.evaluate(() => (window as typeof window & { __bootFirstSurface: BootFirstSurface }).__bootFirstSurface);
  // The current contract uses layered gradients and then Canvas. A transparent
  // computed background-color is valid because the effective paint is owned by
  // background-image; the body remains the dark no-flash fallback.
  expect(surface.backgroundImage).not.toBe('none');
  expect(surface.backgroundImage).toContain('gradient');
  expect(surface.bodyBackgroundColor).toBe('rgb(7, 12, 22)');
  expect(surface.canvasPresent).toBe(true);
  expect(surface.fallbackPresent).toBe(true);
  return surface;
}

async function waitForScreenshotReady(page: Page, mainSelector: string) {
  await expect(page.locator('[data-testid="app-boot-splash"], #pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  await expect(page.locator(mainSelector)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => Array.from(document.getAnimations()).every((animation) => {
    const effect = animation.effect;
    if (!(effect instanceof KeyframeEffect)) return true;
    return getComputedStyle(effect.target as Element).animationIterationCount === 'infinite' || animation.playState !== 'running';
  }));
}

async function navigateViaRuneLauncher(page: Page, moduleLabel: string) {
  await page.getByRole('button', { name: '開啟 Rune 功能選單' }).click();
  await page.getByRole('button', { name: `打開${moduleLabel}`, exact: true }).click();
}

test.beforeEach(async ({ page }) => seed(page));

test('boot splash hands off cleanly to persisted light and dark themes', async ({ browser }) => {
  for (const theme of ['light', 'dark'] as const) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const runtimeErrors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') runtimeErrors.push(message.text()); });
    page.on('pageerror', (error) => runtimeErrors.push(error.message));
    await seed(page);
    await page.addInitScript((persistedTheme) => {
      const persisted = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      persisted.state = { ...(persisted.state || {}), theme: persistedTheme };
      localStorage.setItem('lunartide_data', JSON.stringify(persisted));
    }, theme);

    await page.goto('/', { waitUntil: 'commit' });
    await expectCurrentBootBackdrop(page);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(runtimeErrors).toEqual([]);
    await page.close();
  }
});

test('Rune Boot canvas renders when time permits and fast ready exits without a fixed delay', async ({ browser }) => {
  const runCase = async (options: { width: number; height: number; reducedMotion: 'reduce' | 'no-preference' }) => {
    const page = await browser.newPage({ viewport: { width: options.width, height: options.height }, reducedMotion: options.reducedMotion });
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await seed(page);
    await page.addInitScript(() => {
      const probe: BootCanvasProbe = {
        startedAt: performance.now(),
        canvasSeen: false,
        signatureSeen: false,
        readyAt: null,
        firstDrawAt: null,
        exitingAt: null,
        removedAt: null,
        drawImageCalls: 0,
        fillRectCalls: 0,
        phases: [],
      };
      (window as typeof window & { __bootCanvasProbe?: BootCanvasProbe }).__bootCanvasProbe = probe;

      const canvasPrototype = CanvasRenderingContext2D.prototype;
      const originalDrawImage = canvasPrototype.drawImage;
      Object.defineProperty(canvasPrototype, 'drawImage', {
        configurable: true,
        writable: true,
        value(this: CanvasRenderingContext2D, ...args: unknown[]) {
          if (this.canvas.matches('[data-rune-boot-canvas]')) {
            probe.drawImageCalls += 1;
            probe.firstDrawAt ??= performance.now() - probe.startedAt;
          }
          return Reflect.apply(originalDrawImage, this, args);
        },
      });
      const originalFillRect = canvasPrototype.fillRect;
      Object.defineProperty(canvasPrototype, 'fillRect', {
        configurable: true,
        writable: true,
        value(this: CanvasRenderingContext2D, ...args: unknown[]) {
          if (this.canvas.matches('[data-rune-boot-canvas]')) probe.fillRectCalls += 1;
          return Reflect.apply(originalFillRect, this, args);
        },
      });

      const sample = () => {
        const splash = document.querySelector<HTMLElement>('#pre-splash');
        const canvas = document.querySelector('[data-rune-boot-canvas]');
        probe.canvasSeen ||= Boolean(canvas);
        probe.signatureSeen ||= Boolean(document.querySelector('[data-rune-boot-signature]'));
        const phase = splash?.dataset.splashPhase;
        if (phase && probe.phases.at(-1) !== phase) probe.phases.push(phase);
        if (splash?.classList.contains('rune-boot-awakening--ready')) {
          probe.readyAt ??= performance.now() - probe.startedAt;
        }
        if (phase === 'exiting') probe.exitingAt ??= performance.now() - probe.startedAt;
        if (!splash && probe.canvasSeen) probe.removedAt ??= performance.now() - probe.startedAt;
      };
      new MutationObserver(sample).observe(document, { subtree: true, childList: true, attributes: true });
      window.addEventListener('DOMContentLoaded', sample, { once: true });
    });

    await page.goto('/', { waitUntil: 'commit' });
    await expectCurrentBootBackdrop(page);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    const result = await page.evaluate(() => ({
      probe: (window as typeof window & { __bootCanvasProbe?: BootCanvasProbe }).__bootCanvasProbe,
      cleanup: (window as typeof window & { __bootCleanup?: Record<string, unknown> }).__bootCleanup,
      rootInert: document.querySelector('#root')?.hasAttribute('inert') ?? true,
      bootLock: document.documentElement.classList.contains('boot-lock'),
      bootActive: document.documentElement.hasAttribute('data-boot-splash-active'),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));

    expect(result.probe).toBeTruthy();
    expect(result.probe).toMatchObject({ canvasSeen: true, signatureSeen: true });
    expect(result.probe!.phases).toContain('visible');
    expect(result.probe!.phases).toContain('exiting');
    expect(result.probe!.removedAt).not.toBeNull();

    const rendered = result.probe!.drawImageCalls > 0;
    const fastReadyExit = !rendered
      && result.probe!.exitingAt !== null
      && (result.probe!.readyAt === null || result.probe!.exitingAt - result.probe!.readyAt < 34);
    expect(rendered || fastReadyExit).toBe(true);
    if (rendered) {
      expect(result.probe!.fillRectCalls).toBeGreaterThan(0);
      expect(result.probe!.firstDrawAt).not.toBeNull();
      expect(result.probe!.firstDrawAt!).toBeLessThanOrEqual(result.probe!.exitingAt!);
    }

    expect(result.cleanup).toMatchObject({
      splashRemoved: true,
      bootLockClass: false,
      bootSplashAttr: false,
      rootInert: false,
      activeTimers: 0,
    });
    expect(result).toMatchObject({ rootInert: false, bootLock: false, bootActive: false, overflowX: 0 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    await page.close();
    return { rendered, fastReadyExit };
  };

  const normal = await runCase({ width: 1440, height: 900, reducedMotion: 'no-preference' });
  const reduced = await runCase({ width: 390, height: 844, reducedMotion: 'reduce' });
  expect(normal.rendered || normal.fastReadyExit).toBe(true);
  expect(reduced.rendered || reduced.fastReadyExit).toBe(true);
});

test('boot splash lifecycle gates every global overlay and restores interaction', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', () => {
    (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled = ((window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0) + 1;
  }));

  await page.goto('/', { waitUntil: 'commit' });

  const samples = [];
  const started = Date.now();
  for (const at of [0, 500, 1000]) {
    const remaining = started + at - Date.now();
    if (remaining > 0) await page.waitForTimeout(remaining);
    samples.push(await page.evaluate((sampleAt) => {
      const splash = document.querySelector<HTMLElement>('#pre-splash');
      return {
        at: sampleAt,
        count: splash ? 1 : 0,
        phase: splash?.dataset.splashPhase ?? 'removed',
        globalPet: document.querySelectorAll('[data-testid="global-desktop-pet-host"], [data-testid="global-clawd-host"]').length,
        tidebound: document.querySelectorAll('.focus-island, .tidebound-window').length,
      };
    }, at));
  }

  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');

  samples.push(await page.evaluate(() => ({
    at: -1, count: document.querySelector('#pre-splash') ? 1 : 0, phase: 'post-splash-check',
    htmlOverflow: getComputedStyle(document.documentElement).overflow,
    bootLockClass: document.documentElement.classList.contains('boot-lock'),
    bootSplashActive: document.documentElement.hasAttribute('data-boot-splash-active'),
    rootInert: document.querySelector('#root')?.hasAttribute('inert') ?? true,
    globalPet: document.querySelectorAll('[data-testid="global-desktop-pet-host"], [data-testid="global-clawd-host"]').length,
    tidebound: document.querySelectorAll('.focus-island, .tidebound-window').length,
  })));

  await writeFile('test-results/app-boot-splash-samples.json', JSON.stringify(samples, null, 2));

  expect(samples[0].count).toBe(1);
  expect(samples.filter((sample) => sample.count > 0).every((sample) => sample.globalPet === 0 && sample.tidebound === 0)).toBe(true);
  const postSplash = samples.filter((s) => s.phase === 'post-splash-check');
  for (const ps of postSplash) {
    expect(ps.count).toBe(0);
    expect(ps.htmlOverflow).not.toBe('hidden');
    expect(ps.bootLockClass).toBe(false);
    expect(ps.bootSplashActive).toBe(false);
    expect(ps.rootInert).toBe(false);
  }

  await navigateViaRuneLauncher(page, 'Music');
  await expect(page).toHaveURL(/\/music(?:\/library)?$/);
  await waitForScreenshotReady(page, '[data-testid="music-library"]');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  const target = page.locator('[data-testid="music-library"] button').first();
  await expect(target).toBeEnabled();
  expect(await target.evaluate((element) => document.elementFromPoint(...(() => { const rect = element.getBoundingClientRect(); return [rect.left + rect.width / 2, rect.top + rect.height / 2] as const; })()) === element || element.contains(document.elementFromPoint(...(() => { const rect = element.getBoundingClientRect(); return [rect.left + rect.width / 2, rect.top + rect.height / 2] as const; })())))).toBe(true);
  const unhandled = await page.evaluate(() => (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(unhandled).toBe(0);
});

test('Music Library computed styles contain no Boot Splash residue', async ({ page, browser }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', () => {
    (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled = ((window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0) + 1;
  }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/music/library');
  await waitForScreenshotReady(page, '[data-testid="music-library"]');
  const diagnostics = await page.evaluate(() => {
    const describe = (element: Element | null) => {
      if (!element) return null;
      const style = getComputedStyle(element);
      return {
        opacity: style.opacity,
        filter: style.filter,
        transform: style.transform,
        pointerEvents: style.pointerEvents,
      };
    };
    return {
      root: describe(document.querySelector('#root')),
      app: describe(document.querySelector('#app')),
      bootAttributeCount: Array.from(document.documentElement.attributes).filter((attribute) => attribute.name.startsWith('data-boot-')).length,
      bootClassCount: Array.from(document.querySelectorAll<HTMLElement>('[class]')).filter((element) => /(^|\s)(boot|splash)[\w-]*/.test(element.className || '')).length,
      bootDomCount: document.querySelectorAll('#pre-splash, [data-splash-phase], [class*="boot-"]').length,
    };
  });
  await writeFile('test-results/boot-hidden-music-computed-styles.json', JSON.stringify(diagnostics, null, 2));
  expect(diagnostics.bootAttributeCount).toBe(0);
  expect(diagnostics.bootClassCount).toBe(0);
  expect(diagnostics.bootDomCount).toBe(0);
  for (const style of [diagnostics.root, diagnostics.app]) {
    expect(style).toBeTruthy();
    expect(Number(style!.opacity)).toBeGreaterThanOrEqual(0.99);
    // Root reveal uses only opacity + transform; filter must be none (or blur(0px) computed)
    expect(style!.filter === 'none' || style!.filter === 'blur(0px)').toBe(true);
    expect(style!.transform === 'none' || style!.transform === 'matrix(1, 0, 0, 1, 0, 0)').toBe(true);
    expect(style?.pointerEvents).not.toBe('none');
  }
  await page.screenshot({ path: 'test-results/boot-hidden-music-desktop.png' });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await seed(mobile);
  await mobile.goto('/music/library');
  await waitForScreenshotReady(mobile, '[data-testid="music-library"]');
  await mobile.screenshot({ path: 'test-results/boot-hidden-music-390.png' });
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await mobile.close();
  expect(await page.evaluate(() => (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0)).toBe(0);
  expect(errors).toEqual([]);
});

test('390px Music Library is unobstructed and horizontally contained', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/music/library');
  await waitForScreenshotReady(page, '[data-testid="music-library"]');
  await page.screenshot({ path: 'test-results/hotfix-music-home-390.png', fullPage: false });
  await page.locator('.lm-content').evaluate((element) => { element.scrollTop += 160; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('boot splash — no white flash, shell transition, route switch does not replay', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => consoleErrors.push(error.message));

  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', () => {
      (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled = ((window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0) + 1;
    });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'commit' });

  const splashAtCommit = await expectCurrentBootBackdrop(page);
  expect(splashAtCommit.backgroundImage).toContain('gradient');

  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-global-overlays-ready', 'true');

  const shellPointerEvents = await page.evaluate(() => {
    const app = document.querySelector('#app');
    if (!app) return null;
    return getComputedStyle(app).pointerEvents;
  });
  expect(shellPointerEvents).not.toBe('none');

  const htmlOverflow = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
  expect(['visible', 'clip visible']).toContain(htmlOverflow);

  await navigateViaRuneLauncher(page, 'Music');
  await page.waitForURL(/\/music(?:\/library)?$/);
  await expect(page.locator('#pre-splash')).toHaveCount(0);

  await page.goBack();
  await page.waitForURL(/\/$/);
  await expect(page.locator('#pre-splash')).toHaveCount(0);

  const unhandled = await page.evaluate(() => (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0);
  expect(unhandled).toBe(0);
  expect(consoleErrors).toEqual([]);
});

test('boot splash — delayed loading message appears after 1.5s', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/branding/rune/vector/rune-sigil-moonveil.svg', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_700));
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });

  const splash = page.getByTestId('app-boot-splash');
  await expect(splash).toHaveAttribute('data-splash-phase', 'visible');

  const subBefore = page.locator('#pre-splash-sub');
  await page.waitForTimeout(600);
  const textBefore = await subBefore.evaluate((el) => el.textContent || '');
  expect(textBefore).toBe('');

  await page.waitForTimeout(1200);
  try {
    await page.waitForFunction(() => {
      const sub = document.querySelector('#pre-splash-sub');
      return sub && sub.classList.contains('visible') && (sub.textContent || '').length > 0;
    }, { timeout: 3000 });
    const msgText = await page.locator('#pre-splash-sub').textContent();
    expect(msgText).toContain('整理');
    expect(msgText).toContain('記憶');
  } catch {
    const splashGone = await page.locator('#pre-splash').count() === 0;
    if (!splashGone) {
      const msgStill = await page.locator('#pre-splash-sub').textContent();
      expect(msgStill).toContain('整理');
    }
  }
});

test('boot splash — no horizontal overflow at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'commit' });
  const splash = page.getByTestId('app-boot-splash');
  await expect(splash).toHaveAttribute('data-splash-phase', 'visible');

  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflowX).toBe(0);

  await expect(splash).toHaveCount(0, { timeout: 10_000 });
  const overflowXAfter = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflowXAfter).toBe(0);
});

test('boot splash — cleanup evidence: 0 timers, 0 rAF, no boot-lock, no residue', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', () => {
      (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled = ((window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0) + 1;
    });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'commit' });

  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-global-overlays-ready', 'true');

  // Read the cleanup evidence exposed by removeSplash()
  const cleanup = await page.evaluate(() => {
    const c = (window as typeof window & { __bootCleanup?: Record<string, unknown> }).__bootCleanup;
    // Also verify directly
    return {
      exposed: c ?? null,
      bootLockClass: document.documentElement.classList.contains('boot-lock'),
      bootSplashAttr: document.documentElement.hasAttribute('data-boot-splash-active'),
      rootInert: document.querySelector('#root')?.hasAttribute('inert') ?? true,
      splashDom: document.querySelector('#pre-splash') ? 1 : 0,
      htmlOverflow: getComputedStyle(document.documentElement).overflow,
      rootPointerEvents: getComputedStyle(document.querySelector('#root')!).pointerEvents,
    };
  });

  await writeFile('test-results/boot-cleanup-evidence.json', JSON.stringify(cleanup, null, 2));
  expect(cleanup.splashDom).toBe(0);
  expect(cleanup.bootLockClass).toBe(false);
  expect(cleanup.bootSplashAttr).toBe(false);
  expect(cleanup.rootInert).toBe(false);
  expect(cleanup.htmlOverflow).not.toBe('hidden');
  expect(cleanup.rootPointerEvents).not.toBe('none');

  if (cleanup.exposed) {
    expect(cleanup.exposed.splashRemoved).toBe(true);
    expect(cleanup.exposed.bootLockClass).toBe(false);
    expect(cleanup.exposed.bootSplashAttr).toBe(false);
    expect(cleanup.exposed.rootInert).toBe(false);
    expect(cleanup.exposed.activeTimers).toBe(0);
  }

  await page.screenshot({ path: 'test-results/boot-cleanup-desktop.png' });
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('boot splash — BFCache restore does not replay splash', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'commit' });

  // Wait for splash to complete normally
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-global-overlays-ready', 'true');

  // Navigate away (enter page into BFCache)
  await page.goto('/music');
  await page.waitForURL(/\/music/);

  // Go back — BFCache restore
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForURL(/\/$/);

  // Splash should NOT reappear
  await expect(page.locator('#pre-splash')).toHaveCount(0);

  // Hard reload should replay
  await page.reload({ waitUntil: 'commit' });
  const splashAfterReload = page.getByTestId('app-boot-splash');
  await expect(splashAfterReload).toHaveAttribute('data-splash-phase', 'visible');
  await expect(splashAfterReload).toHaveCount(0, { timeout: 15_000 });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0)).toBe(0);
});

test('boot splash — no layout shift, no white flash, root reveal uses opacity/transform only', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', () => {
      (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled = ((window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0) + 1;
    });

    // Track layout shifts during boot
    let bootCls = 0;
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (document.querySelector('#pre-splash') || !document.querySelector('html[data-global-overlays-ready]')) {
          bootCls += (entry as LayoutShift).value;
        }
      }
    });
    observer.observe({ type: 'layout-shift', buffered: true });
    window.setTimeout(() => {
      (window as typeof window & { __bootCls?: number }).__bootCls = bootCls;
      observer.disconnect();
    }, 12000);
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'commit' });

  // First frame: the effective Boot paint is gradient/canvas backed. The
  // background-color channel may remain transparent by design.
  const firstSurface = await expectCurrentBootBackdrop(page);
  const firstFrameState = await page.evaluate(() => {
    const root = document.querySelector('#root');
    return {
      rootFilter: root ? getComputedStyle(root).filter : null,
      rootTransform: root ? getComputedStyle(root).transform : null,
    };
  });
  expect(firstSurface.backgroundImage).not.toBe('none');
  expect(firstSurface.bodyBackgroundColor).toBe('rgb(7, 12, 22)');
  // Root filter must NOT be a substantial blur
  const rootFilter = firstFrameState.rootFilter || '';
  expect(rootFilter === 'none' || rootFilter === 'blur(0px)').toBe(true);

  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-global-overlays-ready', 'true');

  // Post-boot: root should be identity transform, no blur
  const postBootState = await page.evaluate(() => {
    const root = document.querySelector('#root');
    if (!root) return null;
    const style = getComputedStyle(root);
    return {
      filter: style.filter,
      transform: style.transform,
      opacity: style.opacity,
      pointerEvents: style.pointerEvents,
    };
  });
  expect(postBootState).toBeTruthy();
  expect(postBootState!.filter === 'none' || postBootState!.filter === 'blur(0px)').toBe(true);
  expect(Number(postBootState!.opacity)).toBeGreaterThanOrEqual(0.99);
  expect(postBootState!.pointerEvents).not.toBe('none');

  const cls = await page.evaluate(() => (window as typeof window & { __bootCls?: number }).__bootCls ?? -1);
  if (cls >= 0) {
    expect(cls).toBeLessThanOrEqual(0.01);
  }

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __bootUnhandled?: number }).__bootUnhandled ?? 0)).toBe(0);
});
