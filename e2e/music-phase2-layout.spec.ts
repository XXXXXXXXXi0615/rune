import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const evidence = fileURLToPath(new URL('../reports/rune-music-phase2-2026-10-16/', import.meta.url));
for (const width of [360, 390, 430, 1200]) test(`Music mobile layout ${width}`, async ({ page }, testInfo) => {
  mkdirSync(evidence, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, isUnlocked: true }, language: 'zh-TW', userName: 'QA',
      profile: { displayName: 'QA', avatarInitial: 'Q', avatarColor: 'user' },
      partner: { name: 'Rune', displayName: 'Rune' }, todos: [], conversations: [], messages: [],
    }, version: 0 }));
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
  await page.goto('/music/library');
  await page.locator('#pre-splash').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
  await page.locator('input[accept*="audio"]').setInputFiles(['voice-input.wav', 'test-track-b.wav'].map(n => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url))));
  await expect(page.locator('.rune-library__track').last()).toBeVisible();
  const prefix = `${process.env.MUSIC_LAYOUT_BASELINE ? 'before' : 'after'}-${testInfo.project.name}-${width}`;
  const records: unknown[] = [];
  async function measure(label: string, selectors: string[]) {
    const data = await page.evaluate(({ label, selectors }) => ({ label, viewport: [innerWidth, innerHeight], elements: selectors.map(selector => {
      const e = document.querySelector(selector) as HTMLElement | null; if (!e) return { selector, missing: true };
      const c = getComputedStyle(e);
      return { selector, rect: e.getBoundingClientRect().toJSON(), clientWidth: e.clientWidth, scrollWidth: e.scrollWidth, clientHeight: e.clientHeight, scrollHeight: e.scrollHeight, padding: c.padding, overflow: c.overflow, position: c.position, grid: c.gridTemplateColumns, container: c.containerName, fontSize: c.fontSize };
    }) }), { label, selectors });
    records.push(data);
    if (!process.env.MUSIC_LAYOUT_BASELINE) for (const e of data.elements) if (!e.missing) expect(e.scrollWidth!, `${label} ${e.selector} overflow`).toBeLessThanOrEqual(e.clientWidth! + 1);
  }
  await measure('library', ['#app', '.app-main', '.lm-shell', '.lm-content', '.rune-library', '.rune-library__row', '.lm-nav']);
  if (!process.env.MUSIC_LAYOUT_BASELINE) expect(await page.locator('.app-main').evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${evidence}${prefix}-library.png` });
  if (!process.env.MUSIC_LAYOUT_BASELINE) {
    await page.locator('.lm-content').evaluate(e => { e.scrollTop = e.scrollHeight; });
    expect(await page.locator('.rune-library__track').last().evaluate(e => { const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h === e || e.contains(h); })).toBe(true);
  }
  await page.locator('.lm-nav__btn:visible, .music-desktop-nav button:visible').filter({ hasText: '共聽' }).click();
  await page.locator('.lm-content').evaluate(e => { e.scrollTop = 0; });
  await measure('listening-room', ['#app', '.lm-shell', '.lm-content', '.rune-room', '.rune-room__player', '.rune-room__controls']);
  await page.screenshot({ path: `${evidence}${prefix}-room.png` });
  await page.locator('.lm-nav__btn:visible, .music-desktop-nav button:visible').filter({ hasText: '音樂庫' }).click();
  await page.locator('.rune-library__track').filter({ hasText: 'voice-input' }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled();
  await measure('bard-player', ['#app', '.im-page', '.im-content', '.hifi-console', '.hifi-console__display', '.player-console-pane', '.console-parameters', '.mc-playback']);
  await page.screenshot({ path: `${evidence}${prefix}-bard-top.png` });
  if (!process.env.MUSIC_LAYOUT_BASELINE) {
    const play = await page.locator('.mc-ctrl--play').boundingBox();
    const surface = await page.locator('.im-page').boundingBox();
    expect(play!.y).toBeGreaterThanOrEqual(surface!.y);
    expect(play!.y + play!.height).toBeLessThanOrEqual(surface!.y + surface!.height);
  }
  await page.locator('.im-content').evaluate(e => { e.scrollTop = e.scrollHeight; });
  await page.screenshot({ path: `${evidence}${prefix}-bard.png` });
  if (!process.env.MUSIC_LAYOUT_BASELINE) {
    const inside = await page.evaluate(() => { const s = document.querySelector('#app')!.getBoundingClientRect(); const b = document.querySelector('.im-page')!.getBoundingClientRect(); return b.left >= s.left && b.right <= s.right; });
    expect(inside).toBe(true);
    for (const selector of ['.mc-ctrl--play', '.mc-ctrl[aria-label="上一首"]', '.mc-ctrl[aria-label="下一首"]', '.mc-seek']) {
      expect(await page.locator(selector).evaluate(e => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e === hit || e.contains(hit); })).toBe(true);
    }
    await page.getByRole('button', { name: /播放队列/ }).click();
    await expect(page.locator('.console-queue')).toBeVisible();
    await measure('queue', ['.console-queue', '.console-parameters']);
  }
  await page.getByRole('tab', { name: 'TIDE EQ' }).click();
  await measure('eq', ['.hifi-console__display', '.eq-faders', '.eq-secondary']);
  await page.screenshot({ path: `${evidence}${prefix}-eq.png` });
  if (!process.env.MUSIC_LAYOUT_BASELINE) {
    for (const fader of await page.locator('.eq-fader input').all()) {
      await fader.scrollIntoViewIfNeeded();
      expect(await fader.evaluate(e => { const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h === e; })).toBe(true);
    }
  }
  await page.getByRole('tab', { name: '歌词', exact: true }).click();
  await measure('lyrics', ['.hifi-console__display', '.im-lyrics-pane', '.im-lyrics-inner']);
  await page.screenshot({ path: `${evidence}${prefix}-lyrics.png` });
  writeFileSync(`${evidence}${prefix}-geometry.json`, JSON.stringify(records, null, 2));
  expect(errors).toEqual([]);
});
