/* eslint-disable @typescript-eslint/no-explicit-any -- legacy diagnostic hooks intentionally mirror the runtime store and media element without importing production types */
import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const evidence = fileURLToPath(new URL('../reports/rune-music-phase3b-2026-10-18/', import.meta.url));
// Real 40-second PCM WAV, imported through the existing UI in a disposable context.
function wav() {
  const rate = 44100, size = rate * 40 * 2, b = Buffer.alloc(44 + size);
  b.write('RIFF'); b.writeUInt32LE(36 + size, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++) b.writeInt16LE(Math.round(Math.sin(i * 440 * Math.PI * 2 / rate) * 3000), 44 + i * 2);
  return b;
}
for (const width of [360, 390, 430, 1200]) test(`Island interaction contract ${width}`, async ({ page }, info) => {
  test.setTimeout(90000); mkdirSync(evidence, { recursive: true });
  const externalErrors: unknown[] = [];
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') { if (e.location().url.startsWith('http://127.0.0.1:47832/')) externalErrors.push({ text: e.text(), location: e.location() }); else errors.push(e.text()); } });
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(10000);
    (window as any).__mediaOps = [];
    const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!;
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...descriptor, set(value) { (window as any).__mediaOps.push({ type: 'time', value, stack: new Error().stack }); descriptor.set!.call(this, value); } });
    for (const method of ['load', 'pause'] as const) {
      const original = HTMLMediaElement.prototype[method];
      HTMLMediaElement.prototype[method] = function () { (window as any).__mediaOps.push({ type: method, time: this.currentTime, stack: new Error().stack }); return original.call(this); };
    }
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, language: 'zh-TW', userName: 'QA', profile: { displayName: 'QA', avatarInitial: 'Q', avatarColor: 'user' }, partner: { name: 'Rune', displayName: 'Rune' }, todos: [], conversations: [], messages: [] }, version: 0 }));
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
  await page.goto('/'); await page.locator('#pre-splash').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
  await expect(page.locator('.music-island')).toHaveCount(0);
  await page.locator('[data-tab-id="music"]').click();
  await page.locator('.lm-nav__btn:visible').filter({ hasText: '音樂庫' }).click();
  await page.locator('input[accept*="audio"]').setInputFiles({ name: 'island-contract.wav', mimeType: 'audio/wav', buffer: wav() });
  await page.locator('.rune-library__track').filter({ hasText: 'island-contract' }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled();
  await expect(page.locator('.music-island')).toHaveCount(0);
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(false);
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(2);
  await page.evaluate(() => { (window as any).__islandAudio = (window as any).__e2e_musicAudio; (window as any).__islandTrack = (window as any).__e2e_musicStore.getState().currentTrackId; });
  const records: unknown[] = [];
  async function snapshot(label: string) {
    const r = await page.evaluate(label => {
      const w = window as any, s = w.__e2e_musicStore.getState(), a = w.__e2e_musicAudio;
      const island = document.querySelector('.music-island'), shell = document.querySelector('#app')!;
      return { label, pathname: location.pathname, width: innerWidth, shell: shell.getBoundingClientRect().toJSON(), island: island?.getBoundingClientRect().toJSON(), currentTrackId: s.currentTrackId, sameTrack: s.currentTrackId === w.__islandTrack, sameAudio: a === w.__islandAudio, audioTime: a.currentTime, audioDuration: a.duration, storeDuration: s.duration, ops: w.__mediaOps, storeTime: s.currentTime, isPlaying: s.isPlaying, paused: a.paused, loading: s.isLoading, error: s.error, offset: getComputedStyle(document.documentElement).getPropertyValue('--focus-island-offset'), uiTime: document.querySelector('.music-island__time, .music-island__timeline span')?.textContent };
    }, label); records.push(r); writeFileSync(`${evidence}${info.project.name}-${width}-partial.json`, JSON.stringify(records, null, 2)); expect(r.sameAudio).toBe(true); expect(r.sameTrack).toBe(true); if (!r.loading && !r.error) expect(Math.abs(r.audioTime - r.storeTime)).toBeLessThan(0.6); else expect(r.storeTime).toBe(0); return r;
  }
  // Music routes own their bottom navigation and intentionally hide Global Dock.
  // Return through the canonical Music surface before using Dock-owned routes.
  await page.getByRole('link', { name: '返回首頁', exact: true }).click();
  await expect(page.locator('.music-island')).toBeVisible();
  const home = await snapshot('home-playing'); expect(home.isPlaying).toBe(true); expect(home.paused).toBe(false);
  expect(home.island!.x).toBeGreaterThanOrEqual(home.shell.x); expect(home.island!.right).toBeLessThanOrEqual(home.shell.right);
  await page.locator('.music-island__play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(true);
  await snapshot('after-pause');
  await expect(page.locator('.music-island')).toBeVisible();
  await page.locator('.music-island__expand').click();
  await expect(page.locator('.music-island__expand')).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(350);
  const paused = await snapshot('expanded-paused');
  expect(paused.uiTime).toBe(`${Math.floor(paused.storeTime / 60)}:${String(Math.floor(paused.storeTime % 60)).padStart(2, '0')}`);
  /* Expanded mode intentionally retires the compact playback shortcut. Keep
     hit-testing the canonical lower transport instead of requiring the hidden
     control to remain clickable. */
  await expect(page.locator('.music-island__play')).toBeDisabled();
  await expect(page.locator('.music-island__play')).toHaveAttribute('tabindex', '-1');
  for (const selector of ['.music-island__main', '.music-island__controls .is-primary', '.music-island__expand', '[data-tab-id="chat"]', '[data-tab-id="music"]']) {
    expect(await page.locator(selector).evaluate(e => { const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e === hit || e.contains(hit); }), selector).toBe(true);
  }
  await page.screenshot({ path: `${evidence}${info.project.name}-${width}-expanded.png` });
  await expect(page.locator('.music-island__main')).toHaveAttribute('aria-label', /打開.*音樂播放頁/);
  await page.locator('.music-island__main').click(); await expect(page).toHaveURL(/\/music\/listen\//);
  await expect(page.locator('.music-island')).toHaveCount(0); const bard = await snapshot('return-bard-paused'); expect(bard.audioTime).toBeCloseTo(paused.audioTime, 1); expect(bard.paused).toBe(true);
  await page.locator('.mc-ctrl--play').click();
  await page.getByRole('link', { name: '返回首頁', exact: true }).click();
  await page.locator('[data-tab-id="chat"]').click(); await expect(page).toHaveURL(/\/chat/);
  await expect(page.locator('.music-island')).toBeVisible(); await snapshot('chat-playing');
  await page.locator('.music-island__expand').click(); await expect(page.locator('.music-island__expand')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.music-island__expand').click(); await expect(page.locator('.music-island__expand')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('.music-island__main').click(); await expect(page).toHaveURL(/\/music\/listen\//); await snapshot('main-return-bard');
  await expect(page.locator('.music-island')).toHaveCount(0); await snapshot('music-playing');
  await page.getByRole('link', { name: '返回首頁', exact: true }).click(); await expect(page.locator('.music-island')).toBeVisible();
  // Use the already-loaded module URL so diagnostics share the canonical Focus owners.
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/useFocusSessionStore.ts'))!;
    const islandUrl = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/useFocusIslandStore.ts'))!;
    (window as any).__focusContract = (await import(/* @vite-ignore */ url)).useFocusSessionStore;
    (window as any).__focusIslandContract = (await import(/* @vite-ignore */ islandUrl)).useFocusIslandStore;
    (window as any).__focusContract.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1 });
  });
  await expect(page.locator('.music-island')).toHaveCount(0); await snapshot('focus-running-suppressed');
  await page.evaluate(() => (window as any).__focusContract.getState().pauseSession());
  await expect(page.locator('.music-island')).toHaveCount(0);
  await page.evaluate(() => (window as any).__focusContract.getState().resetSession());
  await expect(page.locator('.music-island')).toBeVisible();
  await page.evaluate(() => (window as any).__focusIslandContract.getState().showWindow());
  await expect(page.locator('.music-island')).toHaveCount(0);
  await page.evaluate(() => (window as any).__focusIslandContract.getState().hide());
  await expect(page.locator('.music-island')).toBeVisible();
  await snapshot('focus-released');
  await page.locator('.music-island__play').click();
  // Hold this isolated asset transaction briefly to observe a genuine pending load.
  await page.evaluate(async () => {
    const w = window as any, s = w.__e2e_musicStore.getState();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('lunartide-assets', 1);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction('assets', 'readwrite'), assets = tx.objectStore('assets');
        assets.delete(s.tracks.find((t: any) => t.id === s.currentTrackId).assetId);
        const until = performance.now() + 1500;
        const hold = () => { if (performance.now() < until) assets.get('__test_lock__').onsuccess = hold; };
        hold(); tx.oncomplete = () => db.close(); resolve();
      };
    });
    void w.__e2e_musicStore.getState().reloadTrack(s.currentTrackId);
  });
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().isLoading)).toBe(true);
  await expect(page.locator('.music-island')).toHaveCount(0); await snapshot('loading-hidden');
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().error?.code)).toBe('ASSET_NOT_FOUND');
  await expect(page.locator('.music-island')).toHaveCount(0); await snapshot('missing-asset-hidden');
  writeFileSync(`${evidence}${info.project.name}-${width}.json`, JSON.stringify({ records, errors, externalErrors }, null, 2));
  expect(errors).toEqual([]);
});
