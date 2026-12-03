import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

declare global {
  interface Window {
    __e2e_musicAudio: HTMLAudioElement;
    __e2e_musicStore: { getState: () => { currentTrackId: string | null; isPlaying: boolean; currentTime: number } };
    __crossRouteAudio?: HTMLAudioElement;
    __crossRouteTrack?: string | null;
  }
}

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/music-island-cross-route-regression/', import.meta.url));

function syntheticWav() {
  const rate = 22_050;
  const seconds = 12;
  const size = rate * seconds * 2;
  const buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF'); buffer.writeUInt32LE(36 + size, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(size, 40);
  for (let index = 0; index < size / 2; index += 1) {
    buffer.writeInt16LE(Math.round(Math.sin(index * 523.25 * Math.PI * 2 / rate) * 2200), 44 + index * 2);
  }
  return buffer;
}

async function isolateExternalRuntime(page: Page) {
  await page.route('**://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(10_000);
    const NativeEventSource = window.EventSource;
    class LocalEventSource extends EventTarget {
      static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSED = 2;
      readonly CONNECTING = 0; readonly OPEN = 1; readonly CLOSED = 2;
      readonly url: string; readonly withCredentials = false; readyState = 0;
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
    window.EventSource = LocalEventSource as unknown as typeof EventSource;
    localStorage.setItem('rune.tabSlots.v1', JSON.stringify({
      version: 1,
      slots: {
        0: { icon: 'home', target: { type: 'route', moduleId: 'home', path: '/' } },
        1: { icon: 'music', target: { type: 'route', moduleId: 'music', path: '/music' } },
        2: { icon: 'calendar', target: { type: 'route', moduleId: 'calendar', path: '/calendar' } },
      },
    }));
  });
}

function splitExternalPreconnectErrors(errors: string[]) {
  const external: string[] = [];
  const application: string[] = [];
  for (const error of errors) {
    if (/^Failed to preconnect to https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)\//.test(error)) {
      external.push(error);
    } else {
      application.push(error);
    }
  }
  return { external, application };
}

async function startSyntheticPlayback(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await isolateExternalRuntime(page);
  await unlockWithDefaults(page);
  await page.goto('/music/library');
  await prepareInteractiveApp(page);
  await page.locator('input[accept*="audio"]').setInputFiles({
    name: 'cross-route-regression.wav', mimeType: 'audio/wav', buffer: syntheticWav(),
  });
  await page.locator('.rune-library__track').filter({ hasText: 'cross-route-regression' }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled();
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.paused)).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.currentTime)).toBeGreaterThan(0.25);
  await page.evaluate(() => {
    window.__crossRouteAudio = window.__e2e_musicAudio;
    window.__crossRouteTrack = window.__e2e_musicStore.getState().currentTrackId;
  });
  await page.getByRole('link', { name: '返回首頁', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.music-island')).toBeVisible();
}

async function snapshot(page: Page, label: string) {
  return page.evaluate(label => {
    const island = document.querySelector<HTMLElement>('.music-island');
    const slot = document.querySelector<HTMLElement>('#rune-top-island-slot');
    const shell = document.querySelector<HTMLElement>('#app');
    const audio = window.__e2e_musicAudio;
    const state = window.__e2e_musicStore.getState();
    const rect = (element: HTMLElement | null) => element?.getBoundingClientRect().toJSON() ?? null;
    return {
      label,
      pathname: location.pathname,
      islandCount: document.querySelectorAll('.music-island').length,
      island: rect(island), slot: rect(slot), shell: rect(shell),
      sameAudio: audio === window.__crossRouteAudio,
      sameTrack: state.currentTrackId === window.__crossRouteTrack,
      paused: audio.paused,
      audioTime: audio.currentTime,
      storeTime: state.currentTime,
      isPlaying: state.isPlaying,
      horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  }, label);
}

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
]) {
  test(`playback island survives Today, Chat and Calendar at ${viewport.width}px`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    mkdirSync(evidenceDir, { recursive: true });
    const { consoleErrors, pageErrors } = collectErrors(page);
    await startSyntheticPlayback(page, viewport);

    const records: Awaited<ReturnType<typeof snapshot>>[] = [];
    const record = async (label: string) => {
      await expect(page.locator('.music-island')).toBeVisible();
      const current = await snapshot(page, label);
      records.push(current);
      expect(current.islandCount).toBe(1);
      expect(current.sameAudio).toBe(true);
      expect(current.sameTrack).toBe(true);
      expect(current.paused).toBe(false);
      expect(current.isPlaying).toBe(true);
      expect(Math.abs(current.audioTime - current.storeTime)).toBeLessThan(0.7);
      expect(current.horizontalOverflow).toBeLessThanOrEqual(0);
      expect(current.island!.x).toBeGreaterThanOrEqual(current.shell!.x - 1);
      expect(current.island!.right).toBeLessThanOrEqual(current.shell!.right + 1);
    };

    await record('today');
    await page.locator('[data-tab-id="chat"]').click();
    await expect(page).toHaveURL(/\/chat/);
    await record('chat');
    await page.locator('[data-tab-id="slot-2"]').click();
    await expect(page).toHaveURL(/\/calendar/);
    await record('calendar');

    const beforePause = records.at(-1)!.audioTime;
    await page.locator('.music-island__play').click();
    await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.paused)).toBe(true);
    await expect(page.locator('.music-island')).toBeVisible();
    await page.locator('.music-island__play').click();
    await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.paused)).toBe(false);
    await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.currentTime)).toBeGreaterThan(beforePause);

    await page.locator('[data-tab-id="slot-0"]').click();
    await expect(page).toHaveURL(/\/$/);
    await record('today-resumed');
    await page.locator('.music-island__main').click();
    await expect(page).toHaveURL(/\/music\/listen\//);
    await expect(page.locator('.music-island')).toHaveCount(0);
    const musicRoute = await snapshot(page, 'music-route');
    expect(musicRoute.sameAudio).toBe(true);
    expect(musicRoute.sameTrack).toBe(true);
    expect(musicRoute.paused).toBe(false);

    await page.getByRole('link', { name: '返回首頁', exact: true }).click();
    await record('today-returned');

    if (viewport.width === 390) {
      await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-390-today.png`, fullPage: false });
      await page.locator('[data-tab-id="chat"]').click();
      await expect(page.locator('.music-island')).toBeVisible();
      await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-390-chat.png`, fullPage: false });
      await page.locator('[data-tab-id="slot-2"]').click();
      await expect(page.locator('.music-island')).toBeVisible();
      await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-390-calendar.png`, fullPage: false });
    }

    const splitPageErrors = splitExternalPreconnectErrors(pageErrors);
    const splitConsoleErrors = splitExternalPreconnectErrors(consoleErrors);
    writeFileSync(`${evidenceDir}${testInfo.project.name}-${viewport.width}.json`, JSON.stringify({
      records,
      musicRoute,
      externalPreconnectErrors: [...splitPageErrors.external, ...splitConsoleErrors.external],
    }, null, 2));
    expectClean(splitPageErrors.application, splitConsoleErrors.application);
  });
}

test('Focus Island keeps its existing priority and releases Music Island', async ({ page }) => {
  await startSyntheticPlayback(page, { width: 390, height: 844 });
  await page.evaluate(async () => {
    const resources = performance.getEntriesByType('resource').map((entry) => entry.name);
    const sessionUrl = resources.find((name) => name.includes('/src/store/useFocusSessionStore.ts'));
    const islandUrl = resources.find((name) => name.includes('/src/store/useFocusIslandStore.ts'));
    if (!sessionUrl || !islandUrl) throw new Error('Canonical Focus owner modules were not observed during app boot');
    const session = (await import(/* @vite-ignore */ sessionUrl)).useFocusSessionStore;
    const island = (await import(/* @vite-ignore */ islandUrl)).useFocusIslandStore;
    (window as unknown as { __crossRouteFocus: typeof session; __crossRouteFocusIsland: typeof island }).__crossRouteFocus = session;
    (window as unknown as { __crossRouteFocus: typeof session; __crossRouteFocusIsland: typeof island }).__crossRouteFocusIsland = island;
    session.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1 });
  });
  await expect(page.locator('.music-island')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __crossRouteFocus: { getState: () => { resetSession: () => void } } }).__crossRouteFocus.getState().resetSession());
  await expect(page.locator('.music-island')).toBeVisible();
});
