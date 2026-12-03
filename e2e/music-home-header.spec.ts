import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const evidence = fileURLToPath(new URL('../reports/rune-music-phase4-1-2026-10-18/', import.meta.url));
test.use({ video: { mode: 'on', size: { width: 430, height: 800 } } });
function wav() {
  const rate = 44100, size = rate * 40 * 2, b = Buffer.alloc(44 + size);
  b.write('RIFF'); b.writeUInt32LE(36 + size, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++) b.writeInt16LE(Math.round(Math.sin(i * 440 * Math.PI * 2 / rate) * 3000), 44 + i * 2);
  return b;
}
for (const width of [360, 390, 430, 1200]) test(`Home integrated header ${width}`, async ({ page }, info) => {
  test.setTimeout(90000); mkdirSync(evidence, { recursive: true }); const errors: string[] = [], external: string[] = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') { if (e.location().url.startsWith('http://127.0.0.1:47832/')) external.push(e.text()); else errors.push(e.text()); } });
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(() => { performance.setResourceTimingBufferSize(10000); localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, language: 'zh-TW', userName: 'QA', profile: { displayName: 'QA', avatarInitial: 'Q', avatarColor: 'user' }, partner: { name: 'Rune', displayName: 'Rune' }, todos: [], conversations: [], messages: [] }, version: 0 })); sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true'); });
  await page.goto('/music/library'); await page.locator('#pre-splash').waitFor({ state: 'hidden' }); await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
  await page.locator('input[accept*="audio"]').setInputFiles({ name: 'header-fixture.wav', mimeType: 'audio/wav', buffer: wav() });
  await page.locator('.rune-library__track').filter({ hasText: 'header-fixture' }).last().click(); await expect(page.locator('.mc-seek')).toBeEnabled(); await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(2);
  await page.evaluate(() => { (window as any).__headerAudio = (window as any).__e2e_musicAudio; (window as any).__headerId = (window as any).__e2e_musicStore.getState().currentTrackId; });
  await page.getByRole('link', { name: '返回音樂庫' }).click();
  await page.locator('.lm-back').click();
  await expect(page.locator('.music-island')).toBeVisible();
  const prefix = `${process.env.HEADER_BASELINE ? 'before' : 'after'}-${info.project.name}-${width}`, records: any[] = [];
  async function measure(label: string) {
    const d = await page.evaluate(label => {
      const selectors = ['#app', '.system-top-bar', '.stb-utility', '.music-island', '.app-main', '.mobile-dock-host'];
      const w = window as any, a = w.__e2e_musicAudio, s = w.__e2e_musicStore.getState(), island = document.querySelector('.music-island')!;
      return { label, viewport: [innerWidth, innerHeight], integrated: document.querySelector('.system-top-bar')!.contains(island), sameAudio: a === w.__headerAudio, sameTrack: s.currentTrackId === w.__headerId, audioTime: a.currentTime, storeTime: s.currentTime, paused: a.paused, offset: getComputedStyle(document.documentElement).getPropertyValue('--focus-island-offset'), nodes: selectors.map(selector => { const e = document.querySelector(selector)! as HTMLElement, c = getComputedStyle(e); return { selector, rect: e.getBoundingClientRect().toJSON(), clientWidth: e.clientWidth, scrollWidth: e.scrollWidth, position: c.position, z: c.zIndex, transform: c.transform, shadow: c.boxShadow, background: c.backgroundColor, display: c.display }; }), buttons: Array.from(document.querySelectorAll('.system-top-bar button')).filter(e => !e.closest('.music-island') && e.getBoundingClientRect().width > 0).map(e => { const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { name: e.getAttribute('aria-label'), rect: r.toJSON(), hit: e === hit || e.contains(hit) }; }) };
    }, label); records.push(d); expect(d.sameAudio).toBe(true); expect(d.sameTrack).toBe(true); expect(d.paused).toBe(false);
    if (!process.env.HEADER_BASELINE) {
      expect(d.integrated).toBe(true); expect(await page.locator('.music-island').count()).toBe(1); expect(d.offset).toBe('0px');
      const root = d.nodes.find(n => n.selector === '.music-island')!, header = d.nodes.find(n => n.selector === '.system-top-bar')!, main = d.nodes.find(n => n.selector === '.app-main')!, shell = d.nodes[0];
      expect(root.position).toBe('relative'); expect(['rgba(18, 16, 14, 0.93)', 'rgba(18, 16, 14, 0.97)']).toContain(root.background); expect(root.rect.top).toBeGreaterThanOrEqual(header.rect.top); expect(root.rect.bottom).toBeLessThanOrEqual(header.rect.bottom);
      expect(main.rect.top).toBeGreaterThanOrEqual(header.rect.bottom - 1);
      const utility = d.nodes.find(n => n.selector === '.stb-utility')!; expect(utility.display).toBe('none');
      for (const n of d.nodes) expect(n.scrollWidth, n.selector).toBeLessThanOrEqual(n.clientWidth + 1);
      expect(root.rect.left).toBeGreaterThanOrEqual(shell.rect.left); expect(root.rect.right).toBeLessThanOrEqual(shell.rect.right);
      for (const b of d.buttons) { expect(b.hit, b.name || '').toBe(true); expect(root.rect.top).toBeGreaterThanOrEqual(b.rect.bottom - 1); }
    } return d;
  }
  const collapsed = await measure('collapsed'); await page.screenshot({ path: `${evidence}${prefix}-collapsed.png` });
  await page.locator('.music-island__expand').click();
  const frames = await page.evaluate(async () => {
    const result: any[] = [], start = performance.now();
    await new Promise<void>(resolve => { const sample = () => { const header = document.querySelector('.system-top-bar')!.getBoundingClientRect(), main = document.querySelector('.app-main')!.getBoundingClientRect(), island = document.querySelector('.music-island')!.getBoundingClientRect(); result.push({ t: performance.now() - start, headerBottom: header.bottom, mainTop: main.top, islandHeight: island.height }); if (performance.now() - start < 500) requestAnimationFrame(sample); else resolve(); }; requestAnimationFrame(sample); }); return result;
  });
  const expanded = await measure('expanded'); await page.screenshot({ path: `${evidence}${prefix}-expanded.png` });
  if (process.env.HEADER_BASELINE) { writeFileSync(`${evidence}${prefix}.json`, JSON.stringify({ records, errors, external }, null, 2)); return; }
  for (const f of frames) expect(f.mainTop).toBeGreaterThanOrEqual(f.headerBottom - 1);
  expect(frames.some(f => f.islandHeight > 51 && f.islandHeight < 130)).toBe(true);
  await page.evaluate(() => { (window as any).__headerIslandNode = document.querySelector('.music-island'); });
  await page.locator('[data-tab-id="chat"]').click(); await expect(page.locator('.music-island')).toBeVisible();
  await expect(page.locator('.music-island__return, .music-island__dismiss')).toHaveCount(0);
  expect(await page.locator('.music-island').evaluate(e => e === (window as any).__headerIslandNode)).toBe(true);
  await page.locator('[data-tab-id="home"]').click(); await page.waitForTimeout(500); await measure('home-reentry');
  expect(await page.locator('.music-island').evaluate(e => e === (window as any).__headerIslandNode)).toBe(true);
  await expect(page.locator('.home-theme-toggle')).toBeHidden();
  await expect(page.locator('.home-rune-launcher')).toBeHidden();
  expect(expanded.nodes.find(n => n.selector === '.app-main')!.rect.top - collapsed.nodes.find(n => n.selector === '.app-main')!.rect.top).toBeGreaterThan(60);
  await expect(page.locator('.music-island__return, .music-island__dismiss')).toHaveCount(0);
  await expect(page.locator('.music-island__main')).toHaveAttribute('aria-label', /打開.*音樂播放頁/);
  const reversals: boolean[] = [];
  for (let i = 0; i < 6; i++) { const b = page.locator('.music-island__expand'); const p = await b.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, hit: e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }; }); expect(p.hit).toBe(true); await page.mouse.click(p.x, p.y); await page.waitForTimeout(25); reversals.push(await b.getAttribute('aria-expanded') === 'true'); }
  await page.waitForTimeout(500); await expect(page.locator('.music-island__expand')).toHaveAttribute('aria-expanded', 'true'); await measure('reversed');
  await page.locator('.music-island__play').click(); await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(true); await page.locator('.music-island__play').click(); await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(false);
  await page.locator('.music-island__main').focus(); await page.keyboard.press('Escape'); await expect(page.locator('.music-island__expand')).toBeFocused(); await expect(page.locator('.music-island__expand')).toHaveAttribute('aria-expanded', 'false');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.keyboard.press('Space'); expect(await page.locator('.music-island').evaluate(e => e.getAnimations().length)).toBe(0); await measure('reduced');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(async () => { const url = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/useFocusSessionStore.ts'))!; (window as any).__headerFocus = (await import(/* @vite-ignore */ url)).useFocusSessionStore; (window as any).__headerFocus.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1 }); });
  await expect(page.locator('.music-island')).toHaveCount(0); await expect(page.locator('.system-top-bar')).toBeVisible();
  await page.evaluate(() => (window as any).__headerFocus.getState().pauseSession()); await expect(page.locator('.music-island')).toHaveCount(0);
  await page.evaluate(() => (window as any).__headerFocus.getState().resetSession()); await expect(page.locator('.music-island')).toBeVisible();
  const before = await measure('focus-released');
  await page.locator('.music-island__main').click(); await expect(page).toHaveURL(/\/music\/listen\//); await expect(page.locator('.music-island')).toHaveCount(0);
  const returned = await page.evaluate(() => ({ same: (window as any).__e2e_musicAudio === (window as any).__headerAudio, time: (window as any).__e2e_musicAudio.currentTime, paused: (window as any).__e2e_musicAudio.paused, id: (window as any).__e2e_musicStore.getState().currentTrackId === (window as any).__headerId })); expect(returned.same).toBe(true); expect(returned.id).toBe(true); expect(returned.time).toBeGreaterThanOrEqual(before.audioTime); expect(returned.paused).toBe(false);
  writeFileSync(`${evidence}${prefix}.json`, JSON.stringify({ records, frames, reversals, returned, errors, external }, null, 2)); expect(errors).toEqual([]);
});
