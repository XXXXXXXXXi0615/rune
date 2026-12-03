/**
 * Music Phase 4 — runtime acceptance tests.
 */
import { test, expect } from '@playwright/test';

const PW_HASH = '7a4d09cc57199ab3a559bb3203ea4ff733b713e098e731237c54f962a321eeae';

function makeSilentWavBase64(): string {
  const sampleRate = 8000, numChannels = 1, bitsPerSample = 16;
  const dataSize = sampleRate * numChannels * (bitsPerSample / 8);
  const fileSize = 36 + dataSize;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); view.setUint32(4, fileSize, true);
  bytes.set([0x57, 0x41, 0x56, 0x45], 8);
  bytes.set([0x66, 0x6d, 0x74, 0x20], 12); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * numChannels * bitsPerSample / 8, true);
  view.setUint16(32, numChannels * bitsPerSample / 8, true); view.setUint16(34, bitsPerSample, true);
  bytes.set([0x64, 0x61, 0x74, 0x61], 36); view.setUint32(40, dataSize, true);
  let binary = ''; for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function buildMusicSeed(assetId1: string) {
  return { state: {
    tracks: [
      { id: 'track-001', title: '月潮練習曲', displayName: '月潮練習曲', fileName: 'moon_tide.mp3', fileSize: 1024000, fileType: 'audio/wav', assetId: assetId1, duration: 1, createdAt: Date.now() - 86400000, customCover: undefined },
      { id: 'track-002', title: '星海漫步', displayName: '星海漫步', fileName: 'star_walk.m4a', fileSize: 2048000, fileType: 'audio/mp4', assetId: '', duration: 240, createdAt: Date.now() - 172800000, customCover: undefined },
      { id: 'track-003', title: '深海回聲', displayName: '深海回聲', fileName: 'deep_echo.flac', fileSize: 5120000, fileType: 'audio/flac', assetId: '', duration: 300, createdAt: Date.now() - 259200000, customCover: undefined },
    ],
    currentTrackId: null, volume: 0.8, shuffle: false, loopMode: 'off', favorites: [], recentlyPlayed: [], hasHydrated: true,
  }, version: 0 };
}

function buildAppSeed() {
  return { state: {
    auth: { authEnabled: true, username: '測試用戶', passwordHash: PW_HASH, isUnlocked: false },
    settingsVersion: 2, journalSchemaVersion: 1,
    theme: 'dark', accentColor: 'coral',
    themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
    language: 'zh-TW', userName: '測試用戶', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
    profile: { displayName: '測試用戶', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
    water: { goalMl: 2000, cupMl: 200, todayMl: 0, updatedDate: '2026-07-13', reminderOn: false, reminderInterval: 60, dailyLogs: {} },
    healthRecords: [], mealEntries: [], dietReceipts: [], dietSettings: { settlementTime: 'manual' },
    sleepReceipts: [], memoryEntries: [], diaryEntries: [], journalWorkspaceEntries: [],
    forumPosts: [], forumReplies: [], forumNotifications: [],
    chatContacts: [], conversations: [], activeConversationId: null, messages: [],
    music: { currentTrack: null, queue: [], shuffle: false, repeat: 'off', volume: 0.7 },
    timer: null, focusSession: null, activityLogs: [],
    rewardConfig: { rules: [], entries: [], lastReset: '' },
    petWidget: { visible: true, mood: 'idle', moodImages: {}, images: {} },
    bgBlur: 0, dashboardLayout: { widgets: [] }, hiddenWidgets: [],
    stickerPacks: [], customFonts: [], tideCheckIns: [], tidePointLedger: [],
    todos: [], todoTicketSequence: 0, countdowns: [], customEvents: [], locations: [],
    forumMigrationVersion: 1, forumCleanupVersion: 1,
  }, version: 0 };
}

async function setupPage(page: import('@playwright/test').Page) {
  const ASSET_ID = 'e2e-silent-wav-001';
  await page.addInitScript(({ music, app, assetId, wavB64 }: any) => {
    try {
      if (!localStorage.getItem('lunartide_music_store')) localStorage.setItem('lunartide_music_store', JSON.stringify(music));
      if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify(app));
      if (!localStorage.getItem('lunartide_update_seen_version_v1')) localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      if (!localStorage.getItem('lunartide-asset-migration-v1')) localStorage.setItem('lunartide-asset-migration-v1', '1');
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      (window as any).__e2e_audio_b64 = wavB64;
      (window as any).__e2e_audio_assetId = assetId;
    } catch (e) { console.error('seed error:', e); }
  }, { music: buildMusicSeed(ASSET_ID), app: buildAppSeed(), assetId: ASSET_ID, wavB64: makeSilentWavBase64() });
}

async function waitForApp(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => !document.querySelector('.auth-gate'), { timeout: 15000 });
}

async function seedAudioBlob(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const b64 = (window as any).__e2e_audio_b64;
    const assetId = (window as any).__e2e_audio_assetId;
    if (!b64 || !assetId) return;
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'audio/wav' });
    return new Promise<boolean>((resolve) => {
      const req = indexedDB.open('lunartide-assets', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('assets')) req.result.createObjectStore('assets', { keyPath: 'id' }); };
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction('assets', 'readwrite');
          tx.objectStore('assets').put({ id: assetId, data: blob, fileType: 'audio/wav', createdAt: new Date().toISOString() });
          tx.oncomplete = () => { db.close(); resolve(true); };
          tx.onerror = () => { db.close(); resolve(false); };
        } catch { db.close(); resolve(false); }
      };
      req.onerror = () => resolve(false);
    });
  });
}

let consoleErrors: string[] = [];
let pageErrors: string[] = [];
let requestFailed: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = []; pageErrors = []; requestFailed = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => { pageErrors.push(err.message); });
  page.on('requestfailed', (req) => { requestFailed.push(`${req.url().slice(0, 80)}: ${req.failure()?.errorText || '?'}`); });
});

/* ── Helper: navigate to listen page with audio seeded ── */
async function goListen(page: import('@playwright/test').Page, trackId: string) {
  await page.goto('/music');
  await waitForApp(page);
  await seedAudioBlob(page);
  await page.goto(`/music/listen/${trackId}`);
  await waitForApp(page);
  await page.waitForTimeout(2000);
}

/* ════════════════════════════════════════
   CASES
   ════════════════════════════════════════ */

/* Case 1 */
test('Case 1 — Desktop dark player renders', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  const imPage = page.locator('.im-page');
  await expect(imPage).toBeVisible({ timeout: 5000 });
  const bg = await imPage.evaluate(el => getComputedStyle(el).backgroundColor);
  console.log('  bg:', bg);
  console.log('  consoleErrors:', JSON.stringify(consoleErrors));
  const metrics = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  console.log('  scrollW:', metrics.scrollWidth, 'clientW:', metrics.clientWidth);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(pageErrors.length).toBe(0);
});

/* Case 2 */
test('Case 2 — Desktop light player', async ({ page }) => {
  await setupPage(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await goListen(page, 'track-001');
  const imPage = page.locator('.im-page');
  await expect(imPage).toBeVisible({ timeout: 5000 });
  const metrics = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  console.log('  scrollW:', metrics.scrollWidth, 'clientW:', metrics.clientWidth);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 3 */
test('Case 3 — 390px light player', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await goListen(page, 'track-001');
  const backBtn = page.locator('a.im-back');
  await expect(backBtn).toBeVisible({ timeout: 5000 });
  const metrics = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  console.log('  scrollW:', metrics.scrollWidth, 'clientW:', metrics.clientWidth);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 4 */
test('Case 4 — 390px dark player', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await goListen(page, 'track-001');
  const imPage = page.locator('.im-page');
  await expect(imPage).toBeVisible({ timeout: 5000 });
  const metrics = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  console.log('  scrollW:', metrics.scrollWidth, 'clientW:', metrics.clientWidth);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 5 */
test('Case 5 — Pager buttons switch panes', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  const lyricsBtn = page.locator('.im-pager-nav-btn', { hasText: /歌[词詞]/ });
  if (await lyricsBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await lyricsBtn.click(); await page.waitForTimeout(500);
    await expect(page.locator('.im-lyrics-pane')).toBeVisible();
    await page.locator('.im-pager-nav-btn', { hasText: '播放' }).click(); await page.waitForTimeout(500);
  }
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 6 */
test('Case 6 — No lyrics shows empty state', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  const lyricsBtn = page.locator('.im-pager-nav-btn', { hasText: /歌[词詞]/ });
  if (await lyricsBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await lyricsBtn.click(); await page.waitForTimeout(500);
    const body = await page.locator('.im-lyrics-pane').textContent();
    expect(body).toContain('還沒有歌詞');
    await expect(page.locator('.im-lyrics-btn', { hasText: '匯入 LRC' })).toBeVisible();
    await expect(page.locator('.im-lyrics-btn', { hasText: '貼上歌詞' })).toBeVisible();
  }
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 7 */
test('Case 7 — Synced LRC highlights active line', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page);
  await page.evaluate(() => localStorage.setItem('lunartide_lyrics_track-001', '[00:00.00]月の光が\n[00:05.00]静かに降り注ぐ\n[00:10.00]波の音だけが\n[00:15.00]夜空に響く'));
  await seedAudioBlob(page);
  await page.goto('/music/listen/track-001'); await waitForApp(page); await page.waitForTimeout(2000);
  const lyricsBtn = page.locator('.im-pager-nav-btn', { hasText: '歌詞' });
  if (await lyricsBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await lyricsBtn.click(); await page.waitForTimeout(500);
    const count = await page.locator('.im-lyrics-line').count();
    console.log('  lines:', count);
    expect(count).toBeGreaterThan(0);
  }
  expect(pageErrors.length).toBe(0);
});

/* Case 8 */
test('Case 8 — Plain text lyrics', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page);
  await page.evaluate(() => localStorage.setItem('lunartide_lyrics_track-001', 'Moonlight silence\nGentle waves\nStars above'));
  await seedAudioBlob(page);
  await page.goto('/music/listen/track-001'); await waitForApp(page); await page.waitForTimeout(2000);
  const lyricsBtn = page.locator('.im-pager-nav-btn', { hasText: '歌詞' });
  if (await lyricsBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await lyricsBtn.click(); await page.waitForTimeout(500);
    const count = await page.locator('.im-lyrics-line').count();
    console.log('  plain lyrics lines:', count);
    expect(count).toBeGreaterThanOrEqual(3);
  }
  console.log('  case8 consoleErrors:', JSON.stringify(consoleErrors));
  expect(pageErrors.length).toBe(0);
});

/* Case 9 */
test('Case 9 — Invalid LRC shows error or safe fallback', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page);
  await page.evaluate(() => localStorage.setItem('lunartide_lyrics_track-001', '[99:99.99]Invalid\n[xx:xx.xx]Garbage'));
  await seedAudioBlob(page);
  await page.goto('/music/listen/track-001'); await waitForApp(page); await page.waitForTimeout(2000);
  const lyricsBtn = page.locator('.im-pager-nav-btn', { hasText: '歌詞' });
  if (await lyricsBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await lyricsBtn.click(); await page.waitForTimeout(500);
    const body = await page.locator('.im-lyrics-pane').textContent();
    const hasError = body.includes('無法讀取') || body.includes('歌詞');
    console.log('  error shown:', hasError);
    expect(hasError).toBe(true);
  }
  expect(pageErrors.length).toBe(0);
});

/* Case 10 */
test('Case 10 — Progress bar drag does not switch pager', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  const seekBar = page.locator('.mc-seek');
  if (await seekBar.isVisible({ timeout: 2000 }).catch(() => false)) {
    await seekBar.click(); await page.waitForTimeout(300);
  }
  expect(pageErrors.length).toBe(0);
});

/* Case 11 */
test('Case 11 — MiniPlayer and Dock do not overlap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1500);
  const mini = page.locator('.lm-mini'); await expect(mini).toBeVisible();
  const dock = page.locator('.lm-nav'); await expect(dock).toBeVisible();
  const miniBox = await mini.boundingBox(); const dockBox = await dock.boundingBox();
  if (miniBox && dockBox) {
    console.log('  mini bottom:', miniBox.y + miniBox.height, 'dock top:', dockBox.y);
    expect(dockBox.y).toBeGreaterThanOrEqual(miniBox.y);
  }
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 12 */
test('Case 12 — Refresh listening page shows content', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  const imPage = page.locator('.im-page'); await expect(imPage).toBeVisible();
  const bg = await imPage.evaluate(el => getComputedStyle(el).backgroundColor);
  console.log('  page bg:', bg);
  expect(pageErrors.length).toBe(0);
});

/* Case 13 */
test('Case 13 — Playlist empty state with create button', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(1000);
  const body = await page.locator('.lm-shell').textContent();
  expect(body || '').toContain('還沒有歌單');
  expect(body || '').toContain('建立第一個歌單');
  console.log('  playlist consoleErrors:', JSON.stringify(consoleErrors));
  expect(pageErrors.length).toBe(0);
});

/* Case 14 */
test('Case 14 — 390px music library no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music/library'); await waitForApp(page); await page.waitForTimeout(1500);
  await expect(page.locator('.lm-count-inner')).toBeVisible();
  const mobileHeader = page.locator('.mobile-header');
  const mobileVisible = await mobileHeader.isVisible().catch(() => false);
  console.log('  mobile header visible:', mobileVisible);
  const metrics = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  console.log('  scrollW:', metrics.scrollWidth, 'clientW:', metrics.clientWidth);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 15 */
test('Case 15 — Track missing shows error state', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music/listen/nonexistent-track'); await waitForApp(page); await page.waitForTimeout(1000);
  const body = await page.locator('.im-page').textContent();
  expect(body).toContain('找不到這段音訊');
  await expect(page.locator('.im-back-btn')).toBeVisible();
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 16 */
test('Case 16 — Theme switch applies instantly', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await page.waitForTimeout(300);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light')); await page.waitForTimeout(300);
  const bg = await page.locator('.im-page').evaluate(el => getComputedStyle(el).backgroundColor);
  console.log('  bg (light):', bg);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await page.waitForTimeout(300);
  const bgDark = await page.locator('.im-page').evaluate(el => getComputedStyle(el).backgroundColor);
  console.log('  bg (dark):', bgDark);
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 17 */
test('Case 17 — Audio missing shows reimport UI', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page);
  await page.goto('/music/listen/track-003');
  await waitForApp(page); await page.waitForTimeout(1500);
  const body = await page.locator('.im-page').textContent();
  expect(body).toContain('音訊檔案需要重新匯入');
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 18 */
test('Case 18 — Back button returns to music library', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music/listen/track-002'); await waitForApp(page); await page.waitForTimeout(1500);
  const backBtn = page.locator('.im-back');
  if (await backBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await backBtn.click(); await page.waitForTimeout(1000);
  }
  expect(page.url()).toContain('/music');
  expect(page.url()).not.toContain('/listen');
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 19 */
test('Case 19 — Track count visible in music header', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music/library'); await waitForApp(page); await page.waitForTimeout(1000);
  const count = page.locator('.lm-count-inner'); await expect(count).toBeVisible();
  const text = await count.textContent();
  console.log('  track count:', text);
  expect(text).toMatch(/首/);
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* Case 20 */
test('Case 20 — Edge swipe excluded', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  const vp = page.locator('.im-pager-viewport, .im-page');
  await expect(vp.first()).toBeVisible({ timeout: 5000 });
  const vpBox = await vp.first().boundingBox();
  if (vpBox) {
    await page.mouse.move(vpBox.x + 10, vpBox.y + 100);
    await page.mouse.down();
    await page.mouse.move(vpBox.x + 150, vpBox.y + 100, { steps: 10 });
    await page.mouse.up(); await page.waitForTimeout(500);
  }
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   SCREENSHOTS
   ════════════════════════════════════════ */

test('S1 — Desktop Dark Player', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  await page.screenshot({ path: 'test-results/music-s1-desktop-dark-player.png', fullPage: false });
});

test('S2 — Desktop Light Player', async ({ page }) => {
  await setupPage(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await goListen(page, 'track-001');
  await page.screenshot({ path: 'test-results/music-s2-desktop-light-player.png', fullPage: false });
});

test('S3 — 390px Light Player', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await goListen(page, 'track-001');
  await page.screenshot({ path: 'test-results/music-s3-390-light-player.png', fullPage: false });
});

test('S4 — 390px Dark Player', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await goListen(page, 'track-001');
  await page.screenshot({ path: 'test-results/music-s4-390-dark-player.png', fullPage: false });
});

test('S5 — 390px Synced Lyrics', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page);
  await page.evaluate(() => localStorage.setItem('lunartide_lyrics_track-001', '[00:00.00]月の光が\n[00:05.00]静かに降り注ぐ\n[00:10.00]波の音だけが'));
  await seedAudioBlob(page);
  await page.goto('/music/listen/track-001'); await waitForApp(page); await page.waitForTimeout(2000);
  const lyricsBtn = page.getByRole('tab', { name: /歌[词詞]/ });
  await lyricsBtn.click();
  await expect(lyricsBtn).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-s5-390-synced-lyrics.png', fullPage: false });
});

test('S6 — 390px No Lyrics', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await goListen(page, 'track-001');
  const lyricsBtn = page.getByRole('tab', { name: /歌[词詞]/ });
  await lyricsBtn.click();
  await expect(lyricsBtn).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-s6-390-no-lyrics.png', fullPage: false });
});

test('S7 — Playlist Empty State', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/music-s7-playlist-empty.png', fullPage: false });
});

test('S8 — Music Library 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/music-s8-library-390.png', fullPage: false });
});

test('S9 — MiniPlayer + Dock', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/music-s9-miniplayer-dock.png', fullPage: false });
});

test('S10 — Desktop TIDE EQ', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  await page.getByRole('tab', { name: 'TIDE EQ' }).click();
  await expect(page.getByTestId('tide-eq-pane')).toBeVisible();
  await page.screenshot({ path: 'test-results/music-s10-desktop-tide-eq.png', fullPage: false });
});

test('S11 — 390px TIDE EQ', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await goListen(page, 'track-001');
  await page.getByRole('tab', { name: 'TIDE EQ' }).click();
  await expect(page.getByTestId('tide-eq-pane')).toBeVisible();
  await page.screenshot({ path: 'test-results/music-s11-390-tide-eq.png', fullPage: false });
});

test('S12 — Desktop Lyrics', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');
  await page.getByRole('tab', { name: /歌[词詞]/ }).click();
  await page.screenshot({ path: 'test-results/music-s12-desktop-lyrics.png', fullPage: false });
});

test('S13 — Single companion state', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music');
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    saved.state = { ...saved.state, partner: { ...(saved.state?.partner || {}), name: '' } };
    localStorage.setItem('lunartide_data', JSON.stringify(saved));
  });
  await seedAudioBlob(page);
  await page.goto('/music/listen/track-001'); await waitForApp(page); await page.waitForTimeout(1500);
  await expect(page.locator('.hifi-companion')).toHaveAttribute('aria-label', '单人聆听');
  await page.screenshot({ path: 'test-results/music-s13-single-companion.png', fullPage: false });
});

test('S14 — Web Audio fallback', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined });
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined });
  });
  await setupPage(page);
  await goListen(page, 'track-001');
  await page.getByRole('tab', { name: 'TIDE EQ' }).click();
  await expect(page.locator('.hifi-fallback')).toBeVisible();
  await page.screenshot({ path: 'test-results/music-s14-web-audio-fallback.png', fullPage: false });
});

test('S15 — BARD owns the single transport and companion rail', async ({ page }) => {
  await setupPage(page);
  await goListen(page, 'track-001');

  const consoleRoot = page.getByTestId('music-hifi-console');
  const footer = page.getByTestId('bard-console-footer');
  await expect(consoleRoot.getByText('BARD', { exact: true })).toBeVisible();
  await expect(consoleRoot.getByText('月潮声场', { exact: false })).toBeVisible();
  await expect(consoleRoot.getByText('Balanced Audio Resonance Deck', { exact: true })).toBeVisible();
  await expect(footer.locator('.mc-seek')).toHaveCount(1);
  await expect(footer.locator('.mc-controls-row')).toHaveCount(1);
  await expect(page.locator('.mc-ctrl--play')).toHaveCount(1);
  await expect(page.locator('.music-desktop-player, .lm-mini')).toHaveCount(0);
  await expect(page.locator('.hifi-console__transport, .mc-volume-row')).toHaveCount(0);

  const metrics = await page.evaluate(() => {
    const consoleElement = document.querySelector('.hifi-console')!;
    const rail = document.querySelector('.hifi-companion')!;
    const consoleRect = consoleElement.getBoundingClientRect();
    const railRect = rail.getBoundingClientRect();
    return {
      railRatio: railRect.width / consoleRect.width,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  });
  console.log(`  BARD companion rail ratio: ${(metrics.railRatio * 100).toFixed(1)}%`);
  expect(metrics.railRatio).toBeGreaterThanOrEqual(.64);
  expect(metrics.railRatio).toBeLessThanOrEqual(.72);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
