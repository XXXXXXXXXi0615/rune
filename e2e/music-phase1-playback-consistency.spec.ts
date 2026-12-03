import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const trackAFile = fileURLToPath(new URL('./fixtures/test-track-a.wav', import.meta.url));
const trackBFile = fileURLToPath(new URL('./fixtures/test-track-b.wav', import.meta.url));

const appSeed = { state: {
  auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: true },
  language: 'zh-TW', userName: 'Music QA',
  profile: { displayName: 'Music QA', status: '', bio: '', avatarInitial: 'M', avatarColor: 'user' },
  todos: [], conversations: [], messages: [], memoryEntries: [],
  partner: { name: 'agent', displayName: 'Rune', avatarInitial: 'R', avatarColor: 'char' },
}, version: 0 };

async function waitForReady(page: Page) {
  await page.locator('#pre-splash').waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {});
  await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2_000 }).catch(() => {});
}

async function bindCanonicalStore(page: Page) {
  await page.waitForFunction(() => Boolean((window as any).__e2e_musicStore), undefined, { timeout: 15_000 });
  await page.evaluate(() => { (window as any).__phase1MusicStore = (window as any).__e2e_musicStore; });
}

async function importFixtures(page: Page) {
  await page.goto('/music/library', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  await bindCanonicalStore(page);
  await page.locator('input[type="file"][accept*="audio"]').setInputFiles([trackAFile, trackBFile]);
  await expect(page.locator('.rune-library__row').filter({ hasText: 'test-track-a' }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.rune-library__row').filter({ hasText: 'test-track-b' }).first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_music_store') || '{}').state?.tracks?.length || 0)).toBe(2);
  return page.evaluate(async () => {
    const store = (window as any).__phase1MusicStore.getState();
    return {
      a: store.tracks.find((track) => track.fileName === 'test-track-a.wav')!,
      b: store.tracks.find((track) => track.fileName === 'test-track-b.wav')!,
    };
  });
}

async function runtime(page: Page) {
  return page.evaluate(async () => {
    const store = (window as any).__phase1MusicStore.getState();
    const audio = (window as any).__e2e_musicAudio as HTMLAudioElement | undefined;
    return {
      currentTrackId: store.currentTrackId,
      storeTime: store.currentTime,
      storeDuration: store.duration,
      isPlaying: store.isPlaying,
      isLoading: store.isLoading,
      error: store.error,
      audioTime: audio?.currentTime ?? -1,
      audioDuration: audio?.duration ?? -1,
      paused: audio?.paused ?? true,
      audioIdentity: (window as any).__musicPhase1Identity?.(audio) ?? -1,
      listenerCounts: (window as any).__musicPhase1Listeners?.(audio) ?? {},
      constructionCount: (window as any).__musicPhase1AudioCount ?? 0,
    };
  });
}

async function openTrack(page: Page, id: string) {
  const fileName = await page.evaluate((trackId) => (window as any).__phase1MusicStore.getState().tracks.find((track: any) => track.id === trackId)?.fileName, id);
  if (fileName && new URL(page.url()).pathname === '/music/library') {
    await page.locator('.rune-library__row').filter({ hasText: fileName.replace(/\.wav$/i, '') }).last().click();
  } else {
    await page.goto(`/music/listen/${encodeURIComponent(id)}`, { waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    await bindCanonicalStore(page);
  }
  await expect(page.locator('.mc-ctrl--play')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await runtime(page)).currentTrackId, { timeout: 15_000 }).toBe(id);
  await page.evaluate(async (trackId) => (window as any).__phase1MusicStore.getState().reloadTrack(trackId), id);
  await expect.poll(async () => (await runtime(page)).audioDuration, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(150);
}

async function playCanonical(page: Page) {
  await page.evaluate(async () => (window as any).__phase1MusicStore.getState().play());
  await expect.poll(async () => (await runtime(page)).paused).toBe(false);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ appSeed }) => {
    localStorage.setItem('lunartide_data', JSON.stringify(appSeed));
    if (!sessionStorage.getItem('music-phase1-seeded')) {
      localStorage.removeItem('lunartide_music_store');
      sessionStorage.setItem('music-phase1-seeded', 'true');
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.10.16');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');

    const identities = new WeakMap<object, number>();
    const listenerCounts = new WeakMap<object, Map<string, number>>();
    let nextIdentity = 1;

    const nativeAdd = EventTarget.prototype.addEventListener;
    const nativeRemove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function(type: string, listener: any, options?: any) {
      if (this instanceof HTMLMediaElement) {
        const counts = listenerCounts.get(this) || new Map<string, number>();
        counts.set(type, (counts.get(type) || 0) + 1);
        listenerCounts.set(this, counts);
      }
      return nativeAdd.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function(type: string, listener: any, options?: any) {
      if (this instanceof HTMLMediaElement) {
        const counts = listenerCounts.get(this);
        if (counts) counts.set(type, Math.max(0, (counts.get(type) || 0) - 1));
      }
      return nativeRemove.call(this, type, listener, options);
    };
    (window as any).__musicPhase1Identity = (target: object) => {
      if (!target) return 0;
      if (!identities.has(target)) identities.set(target, nextIdentity++);
      return identities.get(target) || 0;
    };
    (window as any).__musicPhase1Listeners = (target: object) => Object.fromEntries(listenerCounts.get(target) || []);
  }, { appSeed });
});

test('track switching resets time, resolves the new duration, and keeps one canonical Audio', async ({ page }) => {
  const tracks = await importFixtures(page);
  await openTrack(page, tracks.a.id);
  const baseline = await runtime(page);
  expect(baseline.audioDuration).toBeGreaterThan(1);

  await playCanonical(page);
  await expect.poll(async () => (await runtime(page)).audioTime).toBeGreaterThan(0.25);
  await page.evaluate(() => (window as any).__phase1MusicStore.getState().next());
  await expect.poll(async () => (await runtime(page)).currentTrackId).toBe(tracks.b.id);
  const switching = await runtime(page);
  expect(switching.storeTime).toBeLessThan(0.15);
  expect(switching.audioTime).toBeLessThan(0.3);
  await expect.poll(async () => (await runtime(page)).storeDuration, { timeout: 15_000 }).toBeGreaterThan(1.5);
  const loadedB = await runtime(page);
  expect(Math.abs(loadedB.storeDuration - loadedB.audioDuration)).toBeLessThan(0.05);

  await page.evaluate(async () => {
    const store = (window as any).__phase1MusicStore.getState();
    store.previous();
    (window as any).__phase1MusicStore.getState().next();
    (window as any).__phase1MusicStore.getState().previous();
  });
  await expect.poll(async () => (await runtime(page)).currentTrackId).toBe(tracks.a.id);
  await expect.poll(async () => (await runtime(page)).isLoading).toBe(false);
  const afterRapidSwitch = await runtime(page);
  expect(afterRapidSwitch.audioIdentity).toBe(baseline.audioIdentity);
  expect(afterRapidSwitch.listenerCounts).toEqual(baseline.listenerCounts);

  await page.locator('.im-back').first().click();
  await page.getByRole('button', { name: '音樂庫' }).click();
  await page.locator('.rune-library__row').filter({ hasText: 'test-track-a' }).last().click();
  await expect(page.locator('.mc-ctrl--play')).toBeVisible();
  const afterRouteEntry = await runtime(page);
  expect(afterRouteEntry.audioIdentity).toBe(baseline.audioIdentity);
  for (const type of ['timeupdate', 'loadedmetadata', 'play', 'pause', 'ended']) {
    expect(afterRouteEntry.listenerCounts[type]).toBe(baseline.listenerCounts[type]);
  }
});

test('natural ended obeys off, all, and one continuation contracts', async ({ page }) => {
  const tracks = await importFixtures(page);
  await openTrack(page, tracks.a.id);
  await playCanonical(page);
  await page.evaluate(() => { ((window as any).__e2e_musicAudio as HTMLAudioElement).playbackRate = 4; });
  await expect.poll(async () => (await runtime(page)).currentTrackId, { timeout: 10_000 }).toBe(tracks.b.id);
  await expect.poll(async () => (await runtime(page)).paused, { timeout: 10_000 }).toBe(false);

  await page.getByRole('button', { name: '不循環' }).click();
  await expect(page.getByRole('button', { name: '全部循環' })).toBeVisible();
  await page.evaluate(() => {
    const audio = (window as any).__e2e_musicAudio as HTMLAudioElement;
    audio.playbackRate = 1;
    audio.currentTime = Math.max(0, audio.duration - 0.15);
  });
  await expect.poll(async () => (await runtime(page)).currentTrackId, { timeout: 10_000 }).toBe(tracks.a.id);
  await expect.poll(async () => (await runtime(page)).paused, { timeout: 10_000 }).toBe(false);

  await page.getByRole('button', { name: '全部循環' }).click();
  await expect(page.getByRole('button', { name: '單曲循環' })).toBeVisible();
  await page.evaluate(() => {
    const audio = (window as any).__e2e_musicAudio as HTMLAudioElement;
    audio.playbackRate = 1;
    audio.currentTime = Math.max(0, audio.duration - 0.15);
  });
  await expect.poll(async () => (await runtime(page)).currentTrackId, { timeout: 10_000 }).toBe(tracks.a.id);
  await expect.poll(async () => (await runtime(page)).audioTime, { timeout: 10_000 }).toBeGreaterThan(0.05);
  await expect.poll(async () => (await runtime(page)).isPlaying).toBe(true);
  const loopOne = await runtime(page);
  expect(loopOne.paused).toBe(false);
  expect(loopOne.isPlaying).toBe(true);
  expect(loopOne.error).toBeNull();
});

test('BARD edits and missing-asset recovery stay bound to the displayed track', async ({ page }) => {
  const tracks = await importFixtures(page);
  await openTrack(page, tracks.a.id);
  await page.locator('.mc-ctrl[aria-label="下一首"]').click();
  await page.waitForTimeout(500);
  await expect(page.getByTestId('music-hifi-console')).toContainText('test-track-b');
  await expect.poll(async () => (await runtime(page)).currentTrackId).toBe(tracks.b.id);

  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '上传封面' }).click();
  const chooser = await chooserPromise;
  await page.evaluate(() => (window as any).__phase1MusicStore.getState().previous());
  await chooser.setFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'),
  });
  await expect.poll(async () => page.evaluate((id) => Boolean((window as any).__phase1MusicStore.getState().tracks.find((track: any) => track.id === id)?.customCover), tracks.b.id)).toBe(true);
  expect(await page.evaluate((id) => Boolean((window as any).__phase1MusicStore.getState().tracks.find((track: any) => track.id === id)?.customCover), tracks.a.id)).toBe(false);
  await page.evaluate(() => (window as any).__phase1MusicStore.getState().next());
  await expect.poll(async () => (await runtime(page)).currentTrackId).toBe(tracks.b.id);

  await page.getByRole('button', { name: '編輯歌曲資訊' }).click();
  await page.getByLabel('曲名').fill('B edited safely');
  await page.evaluate(() => (window as any).__phase1MusicStore.getState().previous());
  await page.getByRole('button', { name: '儲存' }).click();
  const edited = await page.evaluate(() => (window as any).__phase1MusicStore.getState().tracks.map((track: any) => ({ id: track.id, name: track.displayName })));
  expect(edited.find((track) => track.id === tracks.b.id)?.name).toBe('B edited safely');
  expect(edited.find((track) => track.id === tracks.a.id)?.name).toBe('test-track-a');

  await page.evaluate(async (assetId) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('lunartide-assets', 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('assets', 'readwrite');
        tx.objectStore('assets').delete(assetId);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
      request.onerror = () => reject(request.error);
    });
    const store = (window as any).__phase1MusicStore.getState();
    await store.reloadTrack(store.currentTrackId!);
  }, tracks.a.assetId);
  await expect(page.locator('.im-page--error')).toBeVisible({ timeout: 15_000 });
  const missing = await runtime(page);
  expect(missing.storeTime).toBe(0);
  expect(missing.storeDuration).toBe(0);
  expect(missing.isPlaying).toBe(false);
  expect(missing.error?.code).toBe('ASSET_NOT_FOUND');
  await page.locator('input[type="file"][accept*="audio"]').setInputFiles(trackAFile);
  await expect(page.locator('.mc-ctrl--play')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await runtime(page)).storeDuration, { timeout: 15_000 }).toBeGreaterThan(1);
  expect((await runtime(page)).error).toBeNull();
});
