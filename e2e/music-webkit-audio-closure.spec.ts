import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('./fixtures/voice-input.wav', import.meta.url));

const appSeed = { state: {
  auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: true },
  language: 'zh-TW', userName: 'WebKit QA',
  profile: { displayName: 'WebKit QA', status: '', bio: '', avatarInitial: 'W', avatarColor: 'user' },
  todos: [], conversations: [], messages: [], memoryEntries: [], partner: { name: 'agent', displayName: 'Rune', avatarInitial: 'R', avatarColor: 'char' },
}, version: 0 };

async function waitForReady(page: import('@playwright/test').Page) {
  await page.locator('#pre-splash').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {});
  await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ appSeed }) => {
    (window as any).__e2eUnhandledRejections = [];
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;
      (window as any).__e2eUnhandledRejections.push(reason instanceof Error ? reason.message : String(reason));
    });
    localStorage.setItem('lunartide_data', JSON.stringify(appSeed));
    if (!sessionStorage.getItem('music-webkit-closure-seeded')) {
      localStorage.removeItem('lunartide_music_store');
      sessionStorage.setItem('music-webkit-closure-seeded', 'true');
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.08.28');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
  }, { appSeed });
});

test('real import flow persists and plays a WAV asset', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/music/library', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  await page.locator('input[type="file"][accept*="audio"]').setInputFiles(fixture);
  const row = page.locator('.rune-library__row').filter({ hasText: 'voice-input' }).first();
  await expect(row).toBeVisible({ timeout: 15000 });

  const imported = await page.evaluate(async () => {
    const state = JSON.parse(localStorage.getItem('lunartide_music_store') || '{}').state || {};
    const track = (state.tracks || []).find((item: any) => item.fileName === 'voice-input.wav');
    if (!track?.assetId) return { track, asset: null };
    const asset = await new Promise<any>((resolve, reject) => {
      const request = indexedDB.open('lunartide-assets', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('assets', 'readonly');
        const getRequest = transaction.objectStore('assets').get(track.assetId);
        getRequest.onsuccess = () => { db.close(); resolve(getRequest.result); };
        getRequest.onerror = () => { db.close(); reject(getRequest.error); };
      };
    });
    const data = asset?.data;
    return { track, asset: asset ? { fileType: asset.fileType, size: data instanceof Blob ? data.size : data?.byteLength, carrier: data instanceof Blob ? 'Blob' : data instanceof ArrayBuffer ? 'ArrayBuffer' : typeof data } : null };
  });

  expect(imported.track.assetId).toBeTruthy();
  expect(imported.asset?.size).toBeGreaterThan(0);
  expect(imported.asset?.fileType).toMatch(/^audio\//);
  expect(imported.asset?.carrier).toBe('ArrayBuffer');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  await expect(page.locator('.rune-library__row').filter({ hasText: 'voice-input' }).first()).toBeVisible();
  const trackId = imported.track.id as string;
  await page.goto(`/music/listen/${encodeURIComponent(trackId)}`, { waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  await expect(page.locator('.mc-ctrl--play')).toBeVisible({ timeout: 15000 });
  await expect.poll(() => page.evaluate(() => {
    const audio = (window as any).__e2e_musicAudio as HTMLAudioElement | undefined;
    return Boolean(audio?.src.startsWith('blob:') && audio.readyState >= 1 && Number.isFinite(audio.duration));
  }), { timeout: 15000 }).toBe(true);
  const ownership = await page.evaluate(() => ({ jsxAudioCount: document.querySelectorAll('audio').length, singletonExists: Boolean((window as any).__e2e_musicAudio) }));
  expect(ownership).toEqual({ jsxAudioCount: 0, singletonExists: true });
  await page.locator('.mc-ctrl--play').click();
  await expect(page.locator('.mc-ctrl--play')).toHaveAttribute('aria-label', '暫停');
  await expect.poll(() => page.evaluate(() => ({ paused: (window as any).__e2e_musicAudio?.paused, currentTime: (window as any).__e2e_musicAudio?.currentTime || 0 }))).toMatchObject({ paused: false });
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio?.currentTime || 0)).toBeGreaterThan(0);
  const resolvedDuration = await page.evaluate(() => (window as any).__e2e_musicAudio?.duration || 0);
  expect(resolvedDuration).toBeGreaterThan(0);
  const seekTarget = Math.min(1, Math.floor(resolvedDuration / 2));
  await page.locator('.mc-seek').evaluate((element, value) => {
    const input = element as HTMLInputElement;
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, seekTarget);
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio?.currentTime || 0)).toBeGreaterThanOrEqual(seekTarget - 0.08);
  await page.getByRole('button', { name: '隨機播放' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_music_store') || '{}').state?.shuffle)).toBe(true);
  await page.getByRole('button', { name: '不循環' }).click();
  await expect(page.getByRole('button', { name: '全部循環' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_music_store') || '{}').state?.loopMode)).toBe('all');
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio?.paused)).toBe(true);
  await expect(page.locator('.mc-ctrl--play')).toHaveAttribute('aria-label', '播放');
  const unhandledRejections = await page.evaluate(() => (window as any).__e2eUnhandledRejections || []);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(unhandledRejections).toEqual([]);
});
