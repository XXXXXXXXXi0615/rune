import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 430, height: 932 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
] as const;

type FallbackSnapshot = {
  splash: { left: number; right: number; top: number; bottom: number };
  sigil: { width: number; height: number; top: number; bottom: number };
  wordmark: { width: number; left: number; right: number; naturalWidth: number };
  natural: Array<[number, number]>;
  centerDelta: number;
  overflow: number;
  splashBackgroundImage: string;
  bodyBackground: string;
  oldRaster: number;
  canvasPresent: boolean;
  signaturePresent: boolean;
  reduced: {
    outlineAnimation: string;
    orbitAnimation: string;
    canvasTransitionDuration: string;
  };
};

async function installFallbackCapture(page: Page) {
  await page.addInitScript(() => {
    class SplashSuiteEventSource extends EventTarget {
      onerror: ((event: Event) => void) | null = null;
      close() {}
    }
    Object.defineProperty(window, 'EventSource', { configurable: true, value: SplashSuiteEventSource });

    const capture = () => {
      if ((window as typeof window & { __moonveilFallback?: FallbackSnapshot }).__moonveilFallback) return;
      const splashElement = document.querySelector<HTMLElement>('#pre-splash');
      const sigilElement = document.querySelector<HTMLElement>('.boot-sigil');
      const wordmarkElement = document.querySelector<HTMLImageElement>('.boot-wordmark');
      if (!splashElement || !sigilElement || !wordmarkElement) return;
      const splash = splashElement.getBoundingClientRect();
      const sigil = sigilElement.getBoundingClientRect();
      const wordmark = wordmarkElement.getBoundingClientRect();
      const images = [...splashElement.querySelectorAll<HTMLImageElement>('img')];
      // Capture the fallback only after its canonical vector assets have
      // decoded. The current Boot can become ready in the same frame, so an
      // earlier MutationObserver sample would only prove parser timing.
      if (images.some((image) => !image.complete || image.naturalWidth === 0 || image.naturalHeight === 0)) return;
      const snapshot: FallbackSnapshot = {
        splash: { left: splash.left, right: splash.right, top: splash.top, bottom: splash.bottom },
        sigil: { width: sigil.width, height: sigil.height, top: sigil.top, bottom: sigil.bottom },
        wordmark: { width: wordmark.width, left: wordmark.left, right: wordmark.right, naturalWidth: wordmarkElement.naturalWidth },
        natural: images.map((image) => [image.naturalWidth, image.naturalHeight]),
        centerDelta: Math.abs((sigil.left + sigil.width / 2) - innerWidth / 2),
        overflow: document.documentElement.scrollWidth - innerWidth,
        splashBackgroundImage: getComputedStyle(splashElement).backgroundImage,
        bodyBackground: getComputedStyle(document.body).backgroundColor,
        oldRaster: splashElement.querySelectorAll('[src*="lunartide-splash-ring"], [src*="rune-logo-neutral"]').length,
        canvasPresent: Boolean(splashElement.querySelector('[data-rune-boot-canvas]')),
        signaturePresent: Boolean(splashElement.querySelector('[data-rune-boot-signature]')),
        reduced: {
          outlineAnimation: getComputedStyle(splashElement.querySelector<HTMLElement>('.boot-sigil__outline')!).animationName,
          orbitAnimation: getComputedStyle(splashElement.querySelector<HTMLElement>('.boot-orbit')!).animationName,
          canvasTransitionDuration: getComputedStyle(splashElement.querySelector<HTMLElement>('.rune-boot-awakening')!).transitionDuration,
        },
      };
      (window as typeof window & { __moonveilFallback?: FallbackSnapshot }).__moonveilFallback = snapshot;
    };
    window.addEventListener('DOMContentLoaded', () => requestAnimationFrame(capture), { once: true });
    new MutationObserver(capture).observe(document, { subtree: true, childList: true });
  });
}

async function openSplash(page: Page, viewport = VIEWPORTS[0], reducedMotion: 'reduce' | 'no-preference' = 'no-preference') {
  const errors = collectErrors(page);
  const unhandled: string[] = [];
  page.on('unhandledrejection', (error) => unhandled.push(String(error)));
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion });
  await unlockWithDefaults(page);
  await installFallbackCapture(page);
  const startedAt = Date.now();
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForFunction(() => Boolean((window as typeof window & { __moonveilFallback?: FallbackSnapshot }).__moonveilFallback));
  const snapshot = await page.evaluate(() => (window as typeof window & { __moonveilFallback: FallbackSnapshot }).__moonveilFallback);
  return { errors, unhandled, startedAt, snapshot };
}

for (const viewport of VIEWPORTS) {
  test(`Moonveil remains a valid pre-canvas fallback ${viewport.width}x${viewport.height}`, async ({ page }) => {
    const runtime = await openSplash(page, viewport);
    const geometry = runtime.snapshot;
    expect(geometry.oldRaster).toBe(0);
    expect(geometry.canvasPresent).toBe(true);
    expect(geometry.signaturePresent).toBe(true);
    expect(geometry.natural.every(([width, height]) => width > 0 && height > 0)).toBe(true);
    expect(geometry.centerDelta).toBeLessThanOrEqual(1);
    expect(geometry.sigil.width).toBeCloseTo(geometry.sigil.height, 1);
    expect(geometry.sigil.top).toBeGreaterThanOrEqual(0);
    expect(geometry.sigil.bottom).toBeLessThanOrEqual(viewport.height);
    expect(geometry.wordmark.left).toBeGreaterThanOrEqual(0);
    expect(geometry.wordmark.right).toBeLessThanOrEqual(viewport.width);
    expect(geometry.wordmark.width).toBeGreaterThanOrEqual(168);
    expect(geometry.overflow).toBeLessThanOrEqual(0);
    expect(geometry.splashBackgroundImage).toContain('gradient');
    expect(geometry.bodyBackground).toBe('rgb(7, 12, 22)');

    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 3_000 });
    expect(Date.now() - runtime.startedAt).toBeLessThan(3_000);
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    expect(runtime.unhandled).toEqual([]);
    expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
  });
}

test('reduced motion keeps a static fallback and a zero-duration canvas handoff', async ({ page }) => {
  const runtime = await openSplash(page, { width: 390, height: 844 }, 'reduce');
  expect(runtime.snapshot.reduced.outlineAnimation).toBe('none');
  expect(runtime.snapshot.reduced.orbitAnimation).toBe('none');
  expect(runtime.snapshot.reduced.canvasTransitionDuration).toBe('0s');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 3_000 });
  expect(runtime.unhandled).toEqual([]);
  expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
});

test('Boot hands off to the frozen Login Gate without a light flash', async ({ page }) => {
  const errors = collectErrors(page);
  const unhandled: string[] = [];
  page.on('unhandledrejection', (error) => unhandled.push(String(error)));
  await page.setViewportSize({ width: 430, height: 932 });
  await installFallbackCapture(page);
  await page.addInitScript(() => {
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    localStorage.removeItem('lunartide_data');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/login', { waitUntil: 'commit' });
  await page.waitForFunction(() => Boolean((window as typeof window & { __moonveilFallback?: FallbackSnapshot }).__moonveilFallback));
  const snapshot = await page.evaluate(() => (window as typeof window & { __moonveilFallback: FallbackSnapshot }).__moonveilFallback);
  expect(snapshot.splashBackgroundImage).toContain('gradient');
  expect(snapshot.bodyBackground).toBe('rgb(7, 12, 22)');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 3_000 });
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  expect(unhandled).toEqual([]);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

