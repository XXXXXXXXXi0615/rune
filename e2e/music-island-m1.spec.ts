import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

declare global {
  interface Window {
    __e2e_musicAudio: HTMLAudioElement;
    __e2e_musicStore: { getState: () => { currentTrackId: string | null } };
    __m1Audio?: HTMLAudioElement;
    __m1Track?: string | null;
  }
}

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/music-island-m1/', import.meta.url));
const longTrackName = '月光穿過第七觀測站時寫給Rune的極長測試曲名-m1-a';

function wav(frequency = 440) {
  const rate = 22_050;
  const seconds = 8;
  const size = rate * seconds * 2;
  const buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF');
  buffer.writeUInt32LE(36 + size, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(size, 40);
  for (let index = 0; index < size / 2; index += 1) {
    buffer.writeInt16LE(Math.round(Math.sin(index * frequency * Math.PI * 2 / rate) * 2500), 44 + index * 2);
  }
  return buffer;
}

async function isolateTidewatchEventSource(page: Page) {
  await page.addInitScript(() => {
    const NativeEventSource = window.EventSource;
    class IsolatedEventSource extends EventTarget {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSED = 2;
      readonly CONNECTING = 0;
      readonly OPEN = 1;
      readonly CLOSED = 2;
      readonly url: string;
      readonly withCredentials = false;
      readyState = 0;
      onopen: ((event: Event) => unknown) | null = null;
      onmessage: ((event: MessageEvent) => unknown) | null = null;
      onerror: ((event: Event) => unknown) | null = null;
      private readonly native?: EventSource;
      constructor(url: string | URL, options?: EventSourceInit) {
        super();
        this.url = String(url);
        if (!this.url.includes('127.0.0.1:47832')) this.native = new NativeEventSource(url, options);
      }
      close() { this.readyState = 2; this.native?.close(); }
    }
    window.EventSource = IsolatedEventSource as unknown as typeof EventSource;
  });
}

async function bootWithPlayingTrack(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await isolateTidewatchEventSource(page);
  await unlockWithDefaults(page);
  await page.goto('/music/library');
  await prepareInteractiveApp(page);
  await page.locator('input[accept*="audio"]').setInputFiles([
    { name: `${longTrackName}.wav`, mimeType: 'audio/wav', buffer: wav(440) },
    { name: 'm1-top-island-b.wav', mimeType: 'audio/wav', buffer: wav(550) },
  ]);
  await page.locator('.rune-library__track').filter({ hasText: longTrackName }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled();
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.paused)).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.currentTime)).toBeGreaterThan(0.25);
  await page.evaluate(() => {
    window.__m1Audio = window.__e2e_musicAudio;
    window.__m1Track = window.__e2e_musicStore.getState().currentTrackId;
  });
  const returnHome = page.getByRole('link', { name: '返回首頁', exact: true });
  if (await returnHome.count()) await returnHome.click();
  else await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.music-island')).toBeVisible();
}

async function geometry(page: Page) {
  return page.evaluate(() => {
    const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().toJSON();
    const island = rect('.music-island');
    const shell = rect('#app');
    const slot = rect('#rune-top-island-slot');
    const topBar = rect('.system-top-bar');
    const main = rect('.app-main');
    const dock = rect('.mobile-tab-bar');
    return {
      island, shell, slot, topBar, main, dock,
      slotBeforeTopBar: document.querySelector('#rune-top-island-slot')?.nextElementSibling?.classList.contains('system-top-bar'),
      horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sameAudio: window.__m1Audio === window.__e2e_musicAudio,
      sameTrack: window.__m1Track === window.__e2e_musicStore.getState().currentTrackId,
    };
  });
}

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 390, height: 500 },
  { width: 1440, height: 900 },
]) {
  test(`shell-relative compact and expanded ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    mkdirSync(evidenceDir, { recursive: true });
    const { consoleErrors, pageErrors } = collectErrors(page);
    await bootWithPlayingTrack(page, viewport);

    const compact = await geometry(page);
    expect(compact.slotBeforeTopBar).toBe(true);
    expect(compact.horizontalOverflow).toBeLessThanOrEqual(0);
    expect(compact.sameAudio).toBe(true);
    expect(compact.sameTrack).toBe(true);
    expect(compact.island!.x).toBeGreaterThanOrEqual(compact.shell!.x);
    expect(compact.island!.right).toBeLessThanOrEqual(compact.shell!.right);
    expect(compact.island!.top).toBeGreaterThanOrEqual(compact.shell!.top);
    expect(compact.topBar!.top).toBeGreaterThanOrEqual(compact.island!.bottom);
    expect(compact.main!.top).toBeGreaterThanOrEqual(compact.topBar!.bottom - 1);
    for (const control of [
      page.getByRole('button', { name: '開啟 Rune 功能選單' }),
      page.getByRole('button', { name: '開啟每日狀態' }),
      page.getByRole('button', { name: /切換至淺色模式|切換至深色模式/ }).first(),
    ]) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box!.y).toBeGreaterThanOrEqual(compact.island!.bottom);
      expect(await control.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return hit === element || element.contains(hit);
      })).toBe(true);
    }
    const titleOverflow = await page.locator('.music-island__meta strong').evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      textOverflow: getComputedStyle(element).textOverflow,
      whiteSpace: getComputedStyle(element).whiteSpace,
    }));
    expect(titleOverflow.scrollWidth).toBeGreaterThan(titleOverflow.clientWidth);
    expect(titleOverflow.textOverflow).toBe('ellipsis');
    expect(titleOverflow.whiteSpace).toBe('nowrap');

    const capture = [360, 390, 430, 1440].includes(viewport.width);
    if (capture) {
      const themeButton = page.getByRole('button', { name: /切換至淺色模式|切換至深色模式/ }).first();
      if (await themeButton.getAttribute('aria-label') === '切換至深色模式') await themeButton.click();
      await page.mouse.move(viewport.width - 12, Math.round(viewport.height / 2));
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-${viewport.width}x${viewport.height}-dark-compact.png` });
    }

    await page.locator('.music-island__expand').click();
    await expect(page.locator('.music-island__expand')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.music-island__expanded-content')).toHaveAttribute('aria-hidden', 'false');
    await page.waitForTimeout(500);
    const expanded = await geometry(page);
    expect(expanded.island!.height).toBeGreaterThan(compact.island!.height);
    expect(expanded.topBar!.top).toBeGreaterThanOrEqual(expanded.island!.bottom);
    expect(expanded.horizontalOverflow).toBeLessThanOrEqual(0);

    for (const selector of ['.music-island__main', '.music-island__play', '.music-island__expand', '.music-island__controls button']) {
      const targets = page.locator(selector);
      for (let index = 0; index < await targets.count(); index += 1) {
        const box = await targets.nth(index).boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
    }

    if (capture) {
      await page.mouse.move(viewport.width - 12, Math.round(viewport.height / 2));
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-${viewport.width}x${viewport.height}-dark-expanded.png` });
      const themeButton = page.getByRole('button', { name: /切換至淺色模式|切換至深色模式/ }).first();
      await themeButton.click();
      await page.locator('.music-island__expand').click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-${viewport.width}x${viewport.height}-light-compact.png` });
      await page.locator('.music-island__expand').click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-${viewport.width}x${viewport.height}-light-expanded.png` });
    }
    expectClean(pageErrors, consoleErrors);
  });
}

test('playback continuity, controls, focus return, and empty slot', async ({ page }) => {
  test.setTimeout(90_000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await isolateTidewatchEventSource(page);
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.locator('.music-island')).toHaveCount(0);
  expect(await page.locator('#rune-top-island-slot').evaluate((element) => element.getBoundingClientRect().height)).toBe(0);

  await bootWithPlayingTrack(page, { width: 390, height: 844 });
  const expand = page.locator('.music-island__expand');
  await expand.focus();
  await page.keyboard.press('Enter');
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.music-island__controls button').first().focus();
  await page.keyboard.press('Escape');
  await expect(expand).toBeFocused();
  await expect(expand).toHaveAttribute('aria-expanded', 'false');

  await page.locator('.music-island__play').click();
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.paused)).toBe(true);
  await page.locator('.music-island__play').click();
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.paused)).toBe(false);
  const beforeRoute = await page.evaluate(() => window.__e2e_musicAudio.currentTime);
  await page.locator('[data-tab-id="chat"]').click();
  await expect(page).toHaveURL(/\/chat/);
  await expect(page.locator('.music-island')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__m1Audio === window.__e2e_musicAudio)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.currentTime)).toBeGreaterThan(beforeRoute);
  await page.locator('[data-tab-id="home"]').click();
  await expect(page.locator('.music-island')).toBeVisible();
  expect(await page.locator('.rune-top-island-mount').count()).toBe(1);
  expect(await page.locator('.music-island').count()).toBe(1);
  expectClean(pageErrors, consoleErrors);
});

test('repeated compact and expanded transitions retain one stable mount', async ({ page }) => {
  await bootWithPlayingTrack(page, { width: 390, height: 500 });
  const island = page.locator('.music-island');
  const expand = page.locator('.music-island__expand');
  const compactHeight = (await island.boundingBox())!.height;
  for (let index = 0; index < 20; index += 1) {
    await expand.click();
    await expect(expand).toHaveAttribute('aria-expanded', index % 2 === 0 ? 'true' : 'false');
  }
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(500);
  expect((await island.boundingBox())!.height).toBeCloseTo(compactHeight, 1);
  expect(await page.locator('.rune-top-island-mount').count()).toBe(1);
  expect(await island.count()).toBe(1);
});

test('compact to expanded transition moves the top bar continuously', async ({ page }) => {
  await bootWithPlayingTrack(page, { width: 390, height: 844 });
  const samples = await page.evaluate(async () => {
    const expand = document.querySelector<HTMLButtonElement>('.music-island__expand')!;
    const topBar = document.querySelector<HTMLElement>('.system-top-bar')!;
    const values: number[] = [];
    const started = performance.now();
    expand.click();
    await new Promise<void>((resolve) => {
      const sample = (now: number) => {
        values.push(topBar.getBoundingClientRect().top);
        if (now - started >= 450) resolve();
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    return values;
  });
  const deltas = samples.slice(1).map((value, index) => value - samples[index]);
  expect(new Set(samples.map((value) => Math.round(value))).size).toBeGreaterThan(5);
  expect(samples.at(-1)! - samples[0]).toBeGreaterThan(70);
  expect(Math.max(...deltas)).toBeLessThan(30);
  expect(Math.min(...deltas)).toBeGreaterThanOrEqual(-0.5);
});

for (const control of ['上一首', '下一首'] as const) {
  test(`${control} delegates to the canonical player queue`, async ({ page }) => {
    await bootWithPlayingTrack(page, { width: 390, height: 844 });
    await page.locator('.music-island__expand').click();
    const before = await page.evaluate(() => window.__e2e_musicStore.getState().currentTrackId);
    await page.getByRole('button', { name: control, exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__e2e_musicStore.getState().currentTrackId)).not.toBe(before);
  });
}

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('keeps controls functional without transition motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await bootWithPlayingTrack(page, { width: 390, height: 844 });
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    const island = page.locator('.music-island');
    await page.locator('.music-island__expand').click();
    await expect(page.locator('.music-island__expand')).toHaveAttribute('aria-expanded', 'true');
    expect(await island.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s');
  });
});
