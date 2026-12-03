import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
test.use({ video: { mode: 'on', size: { width: 430, height: 800 } } });
const evidence = fileURLToPath(new URL('../reports/rune-music-phase4-2026-10-18/', import.meta.url));
function wav(seconds: number, hz: number) {
  const rate = 44100, size = rate * seconds * 2, b = Buffer.alloc(44 + size);
  b.write('RIFF'); b.writeUInt32LE(36 + size, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++) b.writeInt16LE(Math.round(Math.sin(i * hz * Math.PI * 2 / rate) * 3000), 44 + i * 2);
  return b;
}
for (const width of [360, 390, 430, 1200]) test(`Island reversible motion ${width}`, async ({ page }, info) => {
  test.setTimeout(90000); mkdirSync(evidence, { recursive: true });
  const errors: string[] = [], external: unknown[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') { if (e.location().url.startsWith('http://127.0.0.1:47832/')) external.push(e.text()); else errors.push(e.text()); } });
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(10000);
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, language: 'zh-TW', userName: 'QA', profile: { displayName: 'QA', avatarInitial: 'Q', avatarColor: 'user' }, partner: { name: 'Rune', displayName: 'Rune' }, todos: [], conversations: [], messages: [] }, version: 0 }));
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
  await page.goto('/music/library'); await page.locator('#pre-splash').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
  await page.locator('input[accept*="audio"]').setInputFiles([{ name: 'motion-a.wav', mimeType: 'audio/wav', buffer: wav(40, 440) }, { name: 'motion-b.wav', mimeType: 'audio/wav', buffer: wav(45, 660) }]);
  await page.locator('.rune-library__track').filter({ hasText: 'motion-a' }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled(); await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(2);
  await page.evaluate(() => { (window as any).__motionAudio = (window as any).__e2e_musicAudio; });
  await page.locator('[data-tab-id="home"]').click();
  const island = page.locator('.music-island'), expand = page.locator('.music-island__expand');
  await expect(island).toBeVisible();
  const prefix = `${info.project.name}-${width}`;
  const records: unknown[] = [];
  async function snap(label: string) {
    const r = await page.evaluate(label => {
      const w = window as any, s = w.__e2e_musicStore.getState(), a = w.__e2e_musicAudio;
      const el = document.querySelector('.music-island') as HTMLElement | null, shell = document.querySelector('#app')!;
      return { label, pathname: location.pathname, shell: shell.getBoundingClientRect().toJSON(), rect: el?.getBoundingClientRect().toJSON(), clientWidth: el?.clientWidth, scrollWidth: el?.scrollWidth, sameAudio: a === w.__motionAudio, id: s.currentTrackId, title: s.tracks.find((t: any) => t.id === s.currentTrackId)?.fileName, audioTime: a.currentTime, storeTime: s.currentTime, paused: a.paused, isPlaying: s.isPlaying, src: a.src, offset: getComputedStyle(document.documentElement).getPropertyValue('--focus-island-offset'), rootAnimations: el?.getAnimations().length, expanded: el?.querySelector('.music-island__expand')?.getAttribute('aria-expanded') };
    }, label);
    records.push(r); expect(r.sameAudio).toBe(true);
    if (r.rect) { expect(r.rect.left).toBeGreaterThanOrEqual(r.shell.left); expect(r.rect.right).toBeLessThanOrEqual(r.shell.right); expect(r.scrollWidth!).toBeLessThanOrEqual(r.clientWidth!); }
    return r;
  }
  const initial = await snap('collapsed'); await page.screenshot({ path: `${evidence}${prefix}-collapsed.png` });
  // Sample actual DOM geometry on compositor frames; no production animation observer is installed.
  async function sampleToggle() {
    return page.evaluate(async () => {
      const el = document.querySelector('.music-island')!; (window as any).__lastMotionIsland = el;
      (el.querySelector('.music-island__expand') as HTMLButtonElement).click();
      const start = performance.now(), frames: any[] = [];
      await new Promise<void>(resolve => {
        const sample = () => { const r = el.getBoundingClientRect(); frames.push({ t: performance.now() - start, width: r.width, height: r.height, radius: getComputedStyle(el).borderRadius, opacity: getComputedStyle(el.querySelector('.music-island__expanded-content')!).opacity }); if (performance.now() - start < 500) requestAnimationFrame(sample); else resolve(); }; requestAnimationFrame(sample);
      }); return frames;
    });
  }
  const opening = await sampleToggle();
  expect(opening.some(f => f.height > 51 && f.height < 130)).toBe(true);
  const opened = await snap('expanded'); expect(opened.rect!.height).toBe(131); expect(parseFloat(opened.offset)).toBe(0); expect(opened.id).toBe(initial.id); expect(opened.src).toBe(initial.src); expect(opened.rootAnimations).toBe(0); expect(opened.audioTime).toBeGreaterThan(initial.audioTime);
  await expect(page.locator('.music-island__timeline')).toBeVisible();
  const timeline = await page.locator('.music-island__timeline').evaluate(e => ({ rect: e.getBoundingClientRect().toJSON(), opacity: getComputedStyle(e).opacity }));
  expect(timeline.rect.height).toBeGreaterThan(0); expect(timeline.opacity).toBe('1');
  await page.screenshot({ path: `${evidence}${prefix}-expanded.png` });
  for (const selector of ['.music-island__play', '.music-island__expand', '.music-island__controls button[aria-label="下一首"]', '.music-island__main', '[data-tab-id="chat"]', '[data-tab-id="music"]']) expect(await page.locator(selector).evaluate(e => { const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e === hit || e.contains(hit); }), selector).toBe(true);
  await page.locator('.music-island__controls button[aria-label="下一首"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().tracks.find((t: any) => t.id === (window as any).__e2e_musicStore.getState().currentTrackId)?.fileName)).toBe('motion-b.wav');
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().isLoading)).toBe(false);
  expect((await snap('next-b-loaded-paused')).paused).toBe(true);
  await expect(island).toHaveCount(0);
  async function resumeFromLibrary(name: string) {
    await page.locator('[data-tab-id="music"]').click();
    await page.locator('.lm-nav__btn:visible').filter({ hasText: '音樂庫' }).click();
    await page.locator('.rune-library__track').filter({ hasText: name }).last().click();
    await expect(page.locator('.mc-seek')).toBeEnabled(); await page.locator('.mc-ctrl--play').click();
    await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(1);
    await page.locator('[data-tab-id="home"]').click(); await expand.click(); await page.waitForTimeout(450);
  }
  await resumeFromLibrary('motion-b');
  await page.locator('.music-island__controls button[aria-label="上一首"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().currentTrackId)).toBe(initial.id);
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicStore.getState().isLoading)).toBe(false);
  await snap('previous-a-loaded-paused');
  await resumeFromLibrary('motion-a');
  await page.locator('.music-island__play').click(); await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(true);
  await page.locator('.music-island__play').click(); await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(false);
  const closing = await sampleToggle(); expect(closing.some(f => f.height > 51 && f.height < 130)).toBe(true);
  await expect(expand).toHaveAttribute('aria-expanded', 'false'); expect((await snap('closed')).rect!.height).toBe(50);
  expect(await page.locator('.music-island__expanded-content').evaluate(e => (e as HTMLElement).inert)).toBe(true);
  const rapid: unknown[] = [];
  for (let i = 0; i < 6; i++) {
    const hit = await expand.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, targetIsExpand: e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)), hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.outerHTML.slice(0, 180), state: e.getAttribute('aria-expanded') }; });
    expect(hit.targetIsExpand).toBe(true);
    await page.mouse.click(hit.x, hit.y); await page.waitForTimeout(25); rapid.push({ ...hit, after: await expand.getAttribute('aria-expanded') });
  }
  writeFileSync(`${evidence}${prefix}-rapid.json`, JSON.stringify(rapid, null, 2));
  await page.waitForTimeout(500); await expect(expand).toHaveAttribute('aria-expanded', 'false'); expect((await snap('rapid-reversed')).rootAnimations).toBe(0);
  await expand.focus(); await page.keyboard.press('Enter'); await expect(expand).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(450); await page.locator('.music-island__main').focus(); await page.keyboard.press('Escape');
  await expect(expand).toBeFocused(); await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.keyboard.press('Space');
  await expect(expand).toHaveAttribute('aria-expanded', 'true'); expect((await snap('reduced-expanded')).rootAnimations).toBe(0);
  await page.keyboard.press('Space'); expect((await snap('reduced-collapsed')).rect!.height).toBe(50);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Start opening, then unmount through the actual Dock navigation before it settles.
  await expand.click(); await page.locator('[data-tab-id="music"]').click(); await expect(island).toHaveCount(0); await snap('route-cancels'); expect(await page.evaluate(() => !(window as any).__lastMotionIsland.isConnected && (window as any).__lastMotionIsland.getAnimations().length === 0)).toBe(true);
  await page.locator('[data-tab-id="home"]').click(); await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expand.click();
  await page.evaluate(async () => { (window as any).__focusMotionNode = document.querySelector('.music-island'); const url = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/store/useFocusSessionStore.ts'))!; (window as any).__motionFocus = (await import(/* @vite-ignore */ url)).useFocusSessionStore; (window as any).__motionFocus.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1 }); });
  await expect(island).toHaveCount(0); await snap('focus-cancels'); expect(await page.evaluate(() => !(window as any).__focusMotionNode.isConnected && (window as any).__focusMotionNode.getAnimations().length === 0)).toBe(true);
  await page.evaluate(() => (window as any).__motionFocus.getState().resetSession()); await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expand.click(); await page.waitForTimeout(450); const beforeReturn = await snap('before-return');
  await page.locator('.music-island__main').click(); await expect(page).toHaveURL(new RegExp(`/music/listen/${initial.id}$`));
  await expect(island).toHaveCount(0); const afterReturn = await snap('returned-bard'); expect(afterReturn.id).toBe(beforeReturn.id); expect(afterReturn.audioTime).toBeGreaterThanOrEqual(beforeReturn.audioTime); expect(afterReturn.paused).toBe(false);
  await page.waitForTimeout(450); expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--focus-island-offset'))).toBe('0px');
  writeFileSync(`${evidence}${prefix}.json`, JSON.stringify({ opening, closing, timeline, records, errors, external }, null, 2)); expect(errors).toEqual([]);
});
