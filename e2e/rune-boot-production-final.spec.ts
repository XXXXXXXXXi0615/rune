import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { width: 320, height: 720 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

const THEMES = ['light', 'dark'] as const;
const MOTION = ['no-preference', 'reduce'] as const;

type BootProbe = {
  startedAt: number;
  splashSeen: boolean;
  canvasSeen: boolean;
  signatureSeen: boolean;
  readyAt: number | null;
  firstDrawAt: number | null;
  exitingAt: number | null;
  removedAt: number | null;
  drawImageCalls: number;
  fillRectCalls: number;
  maxCanvasWidth: number;
  maxCanvasHeight: number;
  phases: string[];
  bootRafScheduled: number;
  bootRafCompleted: number;
  bootRafCancelled: number;
  bootRafPending: number;
};

type BootResult = {
  probe: BootProbe;
  classification: 'rendered' | 'fast-ready-early-exit' | 'render-defect';
  cleanup: Record<string, unknown> | null;
  rootInert: boolean;
  bootLock: boolean;
  bootActive: boolean;
  overflowX: number;
  theme: string | null;
  backgroundImage: string;
  bodyBackgroundColor: string;
};

async function installBootFixture(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((persistedTheme) => {
    class BootSuiteEventSource extends EventTarget {
      onerror: ((event: Event) => void) | null = null;
      close() {}
    }
    Object.defineProperty(window, 'EventSource', { configurable: true, value: BootSuiteEventSource });

    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-asset-migration-v1', '1');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false },
        theme: persistedTheme,
        profile: { displayName: 'Boot Fixture', avatarInitial: 'B', avatarColor: 'user' },
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [],
        conversations: [], messages: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 0,
    }));
  }, theme);

  await page.addInitScript(() => {
    const probe: BootProbe = {
      startedAt: performance.now(),
      splashSeen: false,
      canvasSeen: false,
      signatureSeen: false,
      readyAt: null,
      firstDrawAt: null,
      exitingAt: null,
      removedAt: null,
      drawImageCalls: 0,
      fillRectCalls: 0,
      maxCanvasWidth: 0,
      maxCanvasHeight: 0,
      phases: [],
      bootRafScheduled: 0,
      bootRafCompleted: 0,
      bootRafCancelled: 0,
      bootRafPending: 0,
    };
    (window as typeof window & { __runeBootFinalProbe?: BootProbe }).__runeBootFinalProbe = probe;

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

    const nativeRequestAnimationFrame = window.requestAnimationFrame.bind(window);
    const nativeCancelAnimationFrame = window.cancelAnimationFrame.bind(window);
    const bootRafs = new Set<number>();
    window.requestAnimationFrame = (callback: FrameRequestCallback) => {
      const owned = /RuneBootAwakening/.test(new Error().stack ?? '');
      let id = 0;
      id = nativeRequestAnimationFrame((time) => {
        if (owned && bootRafs.delete(id)) {
          probe.bootRafCompleted += 1;
          probe.bootRafPending = bootRafs.size;
        }
        callback(time);
      });
      if (owned) {
        bootRafs.add(id);
        probe.bootRafScheduled += 1;
        probe.bootRafPending = bootRafs.size;
      }
      return id;
    };
    window.cancelAnimationFrame = (id: number) => {
      if (bootRafs.delete(id)) {
        probe.bootRafCancelled += 1;
        probe.bootRafPending = bootRafs.size;
      }
      nativeCancelAnimationFrame(id);
    };

    const sample = () => {
      const splash = document.querySelector<HTMLElement>('#pre-splash');
      const canvas = document.querySelector<HTMLCanvasElement>('[data-rune-boot-canvas]');
      probe.splashSeen ||= Boolean(splash);
      probe.canvasSeen ||= Boolean(canvas);
      probe.signatureSeen ||= Boolean(document.querySelector('[data-rune-boot-signature]'));
      if (canvas) {
        probe.maxCanvasWidth = Math.max(probe.maxCanvasWidth, canvas.width);
        probe.maxCanvasHeight = Math.max(probe.maxCanvasHeight, canvas.height);
      }
      const phase = splash?.dataset.splashPhase;
      if (phase && probe.phases.at(-1) !== phase) probe.phases.push(phase);
      if (splash?.classList.contains('rune-boot-awakening--ready')) probe.readyAt ??= performance.now() - probe.startedAt;
      if (phase === 'exiting') probe.exitingAt ??= performance.now() - probe.startedAt;
      if (!splash && probe.splashSeen) probe.removedAt ??= performance.now() - probe.startedAt;
    };
    new MutationObserver(sample).observe(document, { subtree: true, childList: true, attributes: true });
    window.addEventListener('DOMContentLoaded', sample, { once: true });
  });
}

async function runBoot(page: Page, theme: 'light' | 'dark') {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const assetResponses = new Map<string, number>();
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('response', (response) => {
    const match = response.url().match(/\/branding\/rune\/boot\/(rune-boot-(?:moonfall-background\.webp|falling-character\.webp))$/);
    if (match) assetResponses.set(match[1], response.status());
  });
  await installBootFixture(page, theme);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForFunction(() => Boolean((window as typeof window & { __runeBootFinalProbe?: BootProbe }).__runeBootFinalProbe?.splashSeen));
  const firstPaint = await page.evaluate(() => {
    const splash = document.querySelector<HTMLElement>('#pre-splash');
    return {
      backgroundImage: splash ? getComputedStyle(splash).backgroundImage : '',
      bodyBackgroundColor: getComputedStyle(document.body).backgroundColor,
    };
  });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-global-overlays-ready', 'true');
  await expect.poll(() => assetResponses.size, { timeout: 10_000 }).toBe(2);
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

  const measured = await page.evaluate(() => {
    const probe = (window as typeof window & { __runeBootFinalProbe: BootProbe }).__runeBootFinalProbe;
    const rendered = probe.drawImageCalls > 0;
    const fastReadyExit = !rendered
      && probe.exitingAt !== null
      && (probe.readyAt === null || probe.exitingAt - probe.readyAt < 34);
    const classification: BootResult['classification'] = rendered
      ? 'rendered'
      : fastReadyExit ? 'fast-ready-early-exit' : 'render-defect';
    return {
      probe,
      classification,
      cleanup: (window as typeof window & { __bootCleanup?: Record<string, unknown> }).__bootCleanup ?? null,
      rootInert: document.querySelector('#root')?.hasAttribute('inert') ?? true,
      bootLock: document.documentElement.classList.contains('boot-lock'),
      bootActive: document.documentElement.hasAttribute('data-boot-splash-active'),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      theme: document.documentElement.getAttribute('data-theme'),
    };
  });
  const result: BootResult = { ...measured, ...firstPaint };
  return { result, assetResponses, consoleErrors, pageErrors };
}

for (const viewport of VIEWPORTS) {
  for (const theme of THEMES) {
    for (const reducedMotion of MOTION) {
      test(`Boot ${viewport.width} ${theme} ${reducedMotion}`, async ({ browser }) => {
        const context = await browser.newContext({ viewport, reducedMotion });
        const page = await context.newPage();
        const runtime = await runBoot(page, theme);

        expect(runtime.assetResponses).toEqual(new Map([
          ['rune-boot-moonfall-background.webp', 200],
          ['rune-boot-falling-character.webp', 200],
        ]));
        expect(runtime.result.backgroundImage).toContain('gradient');
        expect(runtime.result.bodyBackgroundColor).toBe('rgb(7, 12, 22)');
        expect(runtime.result.probe).toMatchObject({ splashSeen: true, canvasSeen: true, signatureSeen: true });
        expect(runtime.result.probe.phases).toContain('visible');
        expect(runtime.result.probe.phases).toContain('exiting');
        expect(runtime.result.probe.removedAt).not.toBeNull();
        expect(runtime.result.classification).not.toBe('render-defect');
        if (runtime.result.classification === 'rendered') {
          expect(runtime.result.probe.fillRectCalls).toBeGreaterThan(0);
          expect(runtime.result.probe.maxCanvasWidth).toBeGreaterThan(0);
          expect(runtime.result.probe.maxCanvasHeight).toBeGreaterThan(0);
          expect(runtime.result.probe.firstDrawAt!).toBeLessThanOrEqual(runtime.result.probe.exitingAt!);
        }
        expect(runtime.result.probe.bootRafPending).toBe(0);
        expect(runtime.result.cleanup).toMatchObject({
          splashRemoved: true,
          bootLockClass: false,
          bootSplashAttr: false,
          rootInert: false,
          activeTimers: 0,
        });
        expect(runtime.result).toMatchObject({
          rootInert: false,
          bootLock: false,
          bootActive: false,
          overflowX: 0,
          theme,
        });
        expect(runtime.consoleErrors).toEqual([]);
        expect(runtime.pageErrors).toEqual([]);
        await context.close();
      });
    }
  }
}

test('slow Boot assets may exit through the existing fallback without becoming a render defect', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.route('**/branding/rune/boot/*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 350));
    await route.continue();
  });
  const runtime = await runBoot(page, 'dark');
  expect(runtime.result.classification).toBe('fast-ready-early-exit');
  expect(runtime.result.probe.drawImageCalls).toBe(0);
  expect(runtime.result.probe.bootRafPending).toBe(0);
  expect(runtime.result.cleanup).toMatchObject({ activeTimers: 0, rootInert: false, bootLockClass: false });
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
  await context.close();
});
