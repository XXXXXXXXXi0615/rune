import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const evidence = fileURLToPath(new URL('../reports/rune-music-phase3a-2026-10-16/', import.meta.url));
for (const width of [360, 390, 430, 1200]) test(`BARD vinyl presentation ${width}`, async ({ page }, testInfo) => {
  mkdirSync(evidence, { recursive: true });
  await page.setViewportSize({ width, height: 800 });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  await page.addInitScript(() => {
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, isUnlocked: true }, language: 'zh-TW', userName: 'QA',
      profile: { displayName: 'QA', avatarInitial: 'Q', avatarColor: 'user' },
      partner: { name: 'Rune', displayName: 'Rune' }, todos: [], conversations: [], messages: [],
    }, version: 0 }));
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
  await page.goto('/music/library');
  await page.locator('#pre-splash').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
  await page.locator('input[accept*="audio"]').setInputFiles(fileURLToPath(new URL('./fixtures/voice-input.wav', import.meta.url)));
  await page.locator('.rune-library__track').filter({ hasText: 'voice-input' }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled();
  const prefix = `${process.env.VINYL_BASELINE ? 'before' : 'after'}-${testInfo.project.name}-${width}`;
  async function geometry() {
    return page.evaluate(() => ['#app', '.im-page', '.hifi-console', '.player-console-pane', '.console-disc', '.console-disc .music-cover', '.console-disc__hub', '.console-track-meta', '.mc-playback'].map(selector => {
      const e = document.querySelector(selector)!; const c = getComputedStyle(e);
      return { selector, rect: e.getBoundingClientRect().toJSON(), clientWidth: e.clientWidth, scrollWidth: e.scrollWidth, radius: c.borderRadius, animation: c.animationName, playState: c.animationPlayState };
    }));
  }
  const measured = await geometry();
  await page.screenshot({ path: `${evidence}${prefix}-fallback.png` });
  writeFileSync(`${evidence}${prefix}-geometry.json`, JSON.stringify(measured, null, 2));
  expect(await page.locator('.console-disc .music-cover svg').count()).toBe(1);
  if (process.env.VINYL_BASELINE) return;

  const disc = measured.find(e => e.selector === '.console-disc')!;
  expect(disc.rect.width).toBe(96);
  expect(disc.rect.height).toBe(96);
  expect(disc.radius).toBe('50%');
  // A circular outline must exclude its square bounding box's corners.
  expect(await page.locator('.console-disc').evaluate(e => {
    const r = e.getBoundingClientRect();
    const corners = [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]];
    return corners.every(([x, y]) => { const hit = document.elementFromPoint(x, y); return hit !== e && !e.contains(hit); });
  })).toBe(true);
  for (const e of measured) expect(e.scrollWidth, e.selector).toBeLessThanOrEqual(e.clientWidth + 1);
  const meta = measured.find(e => e.selector === '.console-track-meta')!;
  expect(meta.rect.left).toBeGreaterThanOrEqual(disc.rect.right + 11);
  const shell = measured.find(e => e.selector === '#app')!;
  expect(disc.rect.left).toBeGreaterThanOrEqual(shell.rect.left);
  expect(disc.rect.right).toBeLessThanOrEqual(shell.rect.right);

  // Use the existing cover UI in a disposable context; never alter real assets.
  const fixture = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ba7958'; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#62bfae'; ctx.fillRect(0, 0, 32, 64);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const chooserEvent = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '上传封面' }).click();
  await (await chooserEvent).setFiles({ name: 'vinyl-test-label.png', mimeType: 'image/png', buffer: Buffer.from(fixture, 'base64') });
  await expect(page.locator('.console-disc img')).toBeVisible();
  const coverBefore = await page.evaluate(() => JSON.stringify((window as any).__e2e_musicStore.getState().tracks));
  await page.screenshot({ path: `${evidence}${prefix}-artwork.png` });
  async function animationState() {
    return page.locator('.console-disc .music-cover').evaluate(e => {
      const c = getComputedStyle(e); const animation = e.getAnimations()[0];
      return { state: c.animationPlayState, name: c.animationName, transform: c.transform, time: Number(animation?.currentTime || 0), count: e.getAnimations().length };
    });
  }
  await page.locator('.console-disc .music-cover').evaluate(e => { (window as any).__vinylAnimation = e.getAnimations()[0]; });
  expect((await animationState()).state).toBe('paused');
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(false);
  await expect.poll(async () => (await animationState()).time).toBeGreaterThan(150);
  expect((await animationState()).state).toBe('running');
  expect(await page.locator('.console-disc').evaluate(e => getComputedStyle(e, '::before').animationPlayState)).toBe('running');
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(true);
  await expect.poll(async () => (await animationState()).state).toBe('paused');
  // WebKit may publish the paused timeline before its compositor transform.
  await page.locator('.console-disc .music-cover').evaluate(async e => { await e.getAnimations()[0]?.ready; });
  await page.waitForTimeout(50);
  const paused = await animationState();
  await page.waitForTimeout(200);
  const stillPaused = await animationState();
  expect(stillPaused.time).toBe(paused.time);
  expect(stillPaused.transform).toBe(paused.transform);
  expect(paused.time).toBeGreaterThan(0);
  await page.locator('.mc-ctrl--play').click();
  expect(await page.locator('.console-disc .music-cover').evaluate(e => e.getAnimations()[0] === (window as any).__vinylAnimation)).toBe(true);
  expect((await animationState()).time).toBeGreaterThanOrEqual(paused.time);
  await expect.poll(async () => (await animationState()).time).toBeGreaterThan(paused.time + 100);
  await page.locator('.mc-ctrl--play').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await animationState()).name).toBe('none');
  expect((await animationState()).count).toBe(0);
  expect(await page.locator('.console-disc').evaluate(e => getComputedStyle(e, '::before').animationName)).toBe('none');
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.paused)).toBe(false);
  expect((await animationState()).name).toBe('none');
  await page.screenshot({ path: `${evidence}${prefix}-reduced-motion.png` });
  expect(await page.evaluate(() => JSON.stringify((window as any).__e2e_musicStore.getState().tracks))).toBe(coverBefore);
  writeFileSync(`${evidence}${prefix}-animation.json`, JSON.stringify({ paused, stillPaused, reduced: await animationState() }, null, 2));
  expect(errors).toEqual([]);
});
