import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const evidence = fileURLToPath(new URL('../reports/rune-shell-phase5-1-2026-10-18/', import.meta.url));
test.use({ video: { mode: 'on', size: { width: 430, height: 800 } } });
function wav() {
  const rate = 44100, size = rate * 40 * 2, b = Buffer.alloc(44 + size);
  b.write('RIFF'); b.writeUInt32LE(36 + size, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++) b.writeInt16LE(Math.round(Math.sin(i * 440 * Math.PI * 2 / rate) * 3000), 44 + i * 2);
  return b;
}
for (const width of [360, 390, 430, 1200]) test(`Dismissible session ${width}`, async ({ page }, info) => {
  test.setTimeout(90000); mkdirSync(evidence, { recursive: true });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error' && !e.location().url.startsWith('http://127.0.0.1:47832/')) errors.push(e.text()); });
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(10000);
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, language: 'zh-TW', userName: 'QA', profile: { displayName: 'QA' }, partner: { displayName: 'Rune' }, todos: [], conversations: [], messages: [] }, version: 0 }));
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
  await page.goto('/music/library'); await page.locator('#pre-splash').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
  await page.locator('input[accept*="audio"]').setInputFiles([{ name: 'dismiss-a.wav', mimeType: 'audio/wav', buffer: wav() }, { name: 'dismiss-b.wav', mimeType: 'audio/wav', buffer: wav() }]);
  await page.locator('.rune-library__track').filter({ hasText: 'dismiss-a' }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled(); await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(1);
  await page.evaluate(() => { (window as any).__dismissAudio = (window as any).__e2e_musicAudio; });
  const dock = async (id: string) => { await page.locator(`[data-tab-id="${id}"]`).click(); };
  const island = page.locator('.music-island'); const expand = page.locator('.music-island__expand');
  const records: any[] = [];
  async function snap(label: string) {
    const r = await page.evaluate(label => {
      const w = window as any, a = w.__e2e_musicAudio, s = w.__e2e_musicStore.getState();
      const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().toJSON();
      return { label, sameAudio: a === w.__dismissAudio, paused: a.paused, time: a.currentTime, storeTime: s.currentTime, id: s.currentTrackId, queue: s.queueTrackIds, isPlaying: s.isPlaying, header: rect('.system-top-bar'), main: rect('.app-main'), shell: rect('#app'), island: rect('.music-island'), slotHeight: document.querySelector('#home-music-island-slot')?.getBoundingClientRect().height, overflow: document.documentElement.scrollWidth > innerWidth };
    }, label); records.push(r); expect(r.sameAudio).toBe(true); expect(r.overflow).toBe(false); return r;
  }
  await dock('home'); await expect(island).toBeVisible();
  const before = await snap('before'); await page.screenshot({ path: `${evidence}${info.project.name}-${width}-before.png` });
  // Below threshold and horizontal drags must not dismiss; cancel clears pending gesture.
  const main = page.locator('.music-island__main');
  const safe = (await main.boundingBox())!;
  await page.mouse.move(safe.x + 50, safe.y + 20); await page.mouse.down();
  await main.dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.move(safe.x + 50, safe.y - 50); await page.mouse.up(); await expect(island).toBeVisible();
  await page.mouse.move(safe.x + 50, safe.y + 20); await page.mouse.down();
  await page.mouse.move(safe.x + 130, safe.y - 40); await page.mouse.up(); await expect(island).toBeVisible();
  const box = (await main.boundingBox())!;
  if (info.project.name === 'chromium') {
    await page.evaluate(() => {
      (window as any).__touchLog = [];
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, (e: any) => (window as any).__touchLog.push({ type, t: e.timeStamp, x: e.clientX, y: e.clientY, id: e.pointerId, primary: e.isPrimary, button: e.button, target: e.target.className }), true);
    });
    const touch = await page.context().newCDPSession(page);
    const x = box.x + 50, y = box.y + box.height / 2;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 6; i++) { await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 2, y: y - i * 10 }] }); await page.waitForTimeout(20); }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await touch.detach();
    writeFileSync(`${evidence}${info.project.name}-${width}-touch.json`, JSON.stringify(await page.evaluate(() => (window as any).__touchLog), null, 2));
  } else {
    await page.mouse.move(box.x + 50, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + 52, box.y + box.height / 2 - 60, { steps: 6 }); await page.mouse.up();
  }
  await expect(island).toHaveCount(0);
  const hidden = await snap('swipe-hidden'); expect(hidden.paused).toBe(false); expect(hidden.id).toBe(before.id); expect(hidden.queue).toEqual(before.queue); expect(hidden.time).toBeGreaterThanOrEqual(before.time);
  expect(hidden.header.height).toBeLessThan(before.header.height - 40); expect(hidden.main.top).toBeLessThan(before.main.top - 40); expect(hidden.slotHeight).toBe(0);
  await page.screenshot({ path: `${evidence}${info.project.name}-${width}-after.png` });
  await dock('chat'); await expect(island).toHaveCount(0); await dock('music');
  await expect(page.getByRole('button', { name: '顯示播放膠囊' })).toBeVisible();
  // Advance the real Audio close to its end, then let native ended continue the queue.
  await page.evaluate(() => { const a = (window as any).__e2e_musicAudio; a.currentTime = a.duration - 0.4; });
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().currentTrackId)).not.toBe(before.id);
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(false);
  await dock('home'); await expect(island).toHaveCount(0); await snap('natural-next-still-hidden');
  await dock('music');
  await page.getByRole('button', { name: '顯示播放膠囊' }).click(); await dock('home'); await expect(island).toBeVisible();
  await expand.click(); await expect(expand).toHaveAttribute('aria-expanded', 'true'); await page.waitForTimeout(450);
  await page.screenshot({ path: `${evidence}${info.project.name}-${width}-expanded.png` });
  await expand.click(); await expect(expand).toHaveAttribute('aria-expanded', 'false'); await expand.click();
  const hide = page.getByRole('button', { name: '暫時隱藏音樂播放膠囊' }); await hide.focus(); await page.keyboard.press('Enter');
  await expect(island).toHaveCount(0); await expect(page.locator('.home-rune-launcher')).toBeFocused(); await snap('keyboard-hidden');
  await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/useFocusSessionStore.ts'))!; (window as any).__dismissFocus = (await import(/* @vite-ignore */ u)).useFocusSessionStore; (window as any).__dismissFocus.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1 }); });
  await expect(island).toHaveCount(0); await page.evaluate(() => (window as any).__dismissFocus.getState().resetSession()); await expect(island).toHaveCount(0);
  await dock('music'); await page.getByRole('button', { name: '顯示播放膠囊' }).click();
  // Restoration must not override Focus suppression.
  await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/useFocusSessionStore.ts'))!; (window as any).__dismissFocus = (await import(/* @vite-ignore */ u)).useFocusSessionStore; (window as any).__dismissFocus.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1 }); });
  await dock('home'); await expect(island).toHaveCount(0); await page.evaluate(() => (window as any).__dismissFocus.getState().resetSession()); await expect(island).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expand.focus(); await page.keyboard.press('Enter');
  await hide.click(); await expect(island).toHaveCount(0); await snap('reduced-hidden');
  // Playback changes do not release dismissal.
  await dock('music'); await page.locator('.lm-nav__btn:visible').filter({ hasText: '音樂庫' }).click();
  await page.locator('.rune-library__track').filter({ hasText: 'dismiss-b' }).last().click(); await expect(page.locator('.mc-seek')).toBeEnabled();
  await page.locator('.mc-ctrl--play').click(); await page.locator('.mc-ctrl--play').click(); await dock('home'); await expect(island).toHaveCount(0);
  await snap('pause-resume-hidden');
  await page.reload(); await page.locator('#pre-splash').waitFor({ state: 'hidden' });
  await dock('music'); await page.locator('.lm-nav__btn:visible').filter({ hasText: '音樂庫' }).click();
  await page.locator('.rune-library__track').filter({ hasText: 'dismiss-a' }).last().click(); await expect(page.locator('.mc-seek')).toBeEnabled(); await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(0.5);
  await dock('home'); await expect(island).toBeVisible();
  writeFileSync(`${evidence}${info.project.name}-${width}.json`, JSON.stringify({ records, errors }, null, 2)); expect(errors).toEqual([]);
});
