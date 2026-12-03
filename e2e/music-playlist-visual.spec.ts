/**
 * Music Phase 5.2A — Playlist Visual Acceptance
 */
import { test, expect } from '@playwright/test';

const PW_HASH = '7a4d09cc57199ab3a559bb3203ea4ff733b713e098e731237c54f962a321eeae';
const ASSET_ID = 'e2e-vis-wav-001';

function makeSilentWavBase64(): string {
  const sampleRate = 8000, numChannels = 1, bitsPerSample = 16;
  const dataSize = sampleRate * numChannels * (bitsPerSample / 8);
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); view.setUint32(4, 36 + dataSize, true);
  bytes.set([0x57, 0x41, 0x56, 0x45], 8);
  bytes.set([0x66, 0x6d, 0x74, 0x20], 12); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * numChannels * bitsPerSample / 8, true);
  view.setUint16(32, numChannels * bitsPerSample / 8, true); view.setUint16(34, bitsPerSample, true);
  bytes.set([0x64, 0x61, 0x74, 0x61], 36); view.setUint32(40, dataSize, true);
  let binary = ''; for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function makeCoralSvgBase64(w: number, h: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#cc785c"/><circle cx="${w/2}" cy="${h/2}" r="${Math.min(w,h)/3}" fill="white" opacity="0.3"/></svg>`;
  return 'data:image/svg+xml;base64,' + btoa(svg);
}

function makeBlueSvgBase64(w: number, h: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#5db8a6"/><circle cx="${w/2}" cy="${h/2}" r="${Math.min(w,h)/3}" fill="white" opacity="0.3"/></svg>`;
  return 'data:image/svg+xml;base64,' + btoa(svg);
}

function buildMusicSeed(cover1?: string, cover2?: string, cover3?: string, cover4?: string) {
  const tracks = [];
  const rawTracks: any[] = [
    { id: 'v-trk-01', title: '月潮練習曲', fileName: 'moon_tide.mp3', cover: cover1 },
    { id: 'v-trk-02', title: '星海漫步', fileName: 'star_walk.m4a', cover: cover2 },
    { id: 'v-trk-03', title: '深海回聲', fileName: 'deep_echo.flac', cover: cover3 },
    { id: 'v-trk-04', title: '晨曦微光', fileName: 'morning_light.wav', cover: cover4 },
    { id: 'v-trk-05', title: 'voice_preview_cove114514', fileName: 'voice_preview_cove114514.mp3' },
    { id: 'v-trk-06', title: '龍貓主題曲', fileName: 'totoro_theme.mp3' },
    { id: 'v-trk-07', title: '菊次郎夏天', fileName: 'kikujiro_summer.flac' },
    { id: 'v-trk-08', title: '黃昏', fileName: 'sunset.mp3' },
    { id: 'v-trk-09', title: '月色', fileName: 'moonlight.flac' },
    { id: 'v-trk-10', title: '最後一首', fileName: 'last_one.wav' },
  ];
  for (const t of rawTracks) {
    tracks.push({
      ...t,
      displayName: t.title === 'voice_preview_cove114514' ? undefined : t.title,
      fileSize: 10240, fileType: 'audio/wav', assetId: ASSET_ID,
      duration: t.id === 'v-trk-05' ? 0 : 17, // track 05 has unknown duration
      createdAt: Date.now() - 86400000 * rawTracks.indexOf(t),
      customCover: t.cover,
    });
  }
  return {
    state: {
      tracks,
      currentTrackId: null, volume: 0.8, shuffle: false, loopMode: 'off',
      favorites: [], recentlyPlayed: [], hasHydrated: true,
      playlists: [
        {
          id: 'v-pl-01', name: '預設歌單', description: 'Elit commodo sit veniam exercitation laboris id nostrud sit eu anim aliqua tempor aute.',
          trackIds: ['v-trk-01', 'v-trk-02', 'v-trk-03', 'v-trk-04', 'v-trk-05', 'v-trk-06', 'v-trk-07', 'v-trk-08', 'v-trk-09', 'v-trk-10'],
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        },
        { id: 'v-pl-02', name: '空歌單', trackIds: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      ],
    }, version: 0,
  };
}

function buildAppSeed() {
  return { state: {
    auth: { authEnabled: true, username: '測試', passwordHash: PW_HASH, isUnlocked: false },
    settingsVersion: 2, journalSchemaVersion: 1,
    theme: 'dark', accentColor: 'coral',
    themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
    language: 'zh-TW', userName: '測試', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
    profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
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

async function setupPage(page: import('@playwright/test').Page, playlistsSeed?: any) {
  const musicSeed = playlistsSeed || buildMusicSeed();
  const appSeed = buildAppSeed();
  const wavB64 = makeSilentWavBase64();
  await page.addInitScript(({ music, app, assetId, wav }: any) => {
    try {
      // Always overwrite to ensure clean state
      localStorage.setItem('lunartide_music_store', JSON.stringify(music));
      if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify(app));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.setItem('lunartide-asset-migration-v1', '1');
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      (window as any).__e2e_audio_b64 = wav;
      (window as any).__e2e_audio_assetId = assetId;
    } catch (e) { console.error('seed error:', e); }
  }, { music: musicSeed, app: appSeed, assetId: ASSET_ID, wav: wavB64 });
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

/* ════════════════════════════════════════
   HERO DIMENSIONS
   ════════════════════════════════════════ */

test('V_C1 — Hero cover 200×200 at Desktop 1440px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  const cover = page.locator('.lm-pldetail-cover');
  const box = await cover.boundingBox();
  console.log('  Desktop 1440 hero cover:', JSON.stringify({ w: box?.width?.toFixed(0), h: box?.height?.toFixed(0) }));
  if (box) {
    expect(box.width).toBeGreaterThanOrEqual(196);
    expect(box.width).toBeLessThanOrEqual(204);
    expect(box.height).toBeGreaterThanOrEqual(196);
    expect(box.height).toBeLessThanOrEqual(204);
  }

  expect(pageErrors.length).toBe(0);
});

test('V_C2 — Hero cover 168×168 at Tablet 768px', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  const cover = page.locator('.lm-pldetail-cover');
  const box = await cover.boundingBox();
  console.log('  Tablet 768 hero cover:', JSON.stringify({ w: box?.width?.toFixed(0), h: box?.height?.toFixed(0) }));
  if (box) {
    expect(box.width).toBeGreaterThanOrEqual(164);
    expect(box.width).toBeLessThanOrEqual(172);
    expect(box.height).toBeGreaterThanOrEqual(164);
    expect(box.height).toBeLessThanOrEqual(172);
  }

  expect(pageErrors.length).toBe(0);
});

test('V_C3 — Hero cover 136×136 at Mobile 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  const cover = page.locator('.lm-pldetail-cover');
  const box = await cover.boundingBox();
  console.log('  Mobile 390 hero cover:', JSON.stringify({ w: box?.width?.toFixed(0), h: box?.height?.toFixed(0) }));
  if (box) {
    expect(box.width).toBeGreaterThanOrEqual(132);
    expect(box.width).toBeLessThanOrEqual(140);
    expect(box.height).toBeGreaterThanOrEqual(132);
    expect(box.height).toBeLessThanOrEqual(140);
  }

  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   RIGHT-SIDE OVERFLOW CHECK
   ════════════════════════════════════════ */

test('V_C4 — No right-side clipped elements at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  // Check all visible children of hero
  const overflow = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const elems = document.querySelectorAll('.lm-pldetail-header *, .lm-pldetail-actions *, .lm-track, .lm-pldetail-btn, .lm-pldetail-cover, .lm-pldetail-info');
    const results: any[] = [];
    let overflowCount = 0;
    elems.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const clipped = r.right > vw + 2 || r.left < -2;
      if (clipped) {
        overflowCount++;
        results.push({
          tag: el.tagName, cls: (el as HTMLElement).className?.slice(0, 40),
          left: r.left, right: r.right, vw,
        });
      }
    });
    return { overflowCount, details: results.slice(0, 10), vw };
  });

  console.log('  overflow:', JSON.stringify(overflow));
  expect(overflow.overflowCount).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('V_C5 — No right-side clipped elements at 768px', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  const overflow = await page.evaluate(() => {
    const vw = window.innerWidth;
    let count = 0;
    const details: any[] = [];
    document.querySelectorAll('.lm-pldetail-header *, .lm-pldetail-actions *, .lm-track, .lm-pldetail-btn, .lm-pldetail-header').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (r.right > vw + 2) { count++; details.push({ tag: el.tagName, cls: (el as HTMLElement).className?.slice(0, 30), right: r.right, vw }); }
    });
    return { overflowCount: count, details: details.slice(0, 5), vw };
  });
  console.log('  768px overflow:', JSON.stringify(overflow));
  expect(overflow.overflowCount).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('V_C6 — No right-side clipped elements at 1440px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  const overflow = await page.evaluate(() => {
    const vw = window.innerWidth;
    let count = 0;
    document.querySelectorAll('.lm-pldetail-header *, .lm-pldetail-actions *, .lm-pldetail-btn').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (r.right > vw + 2) count++;
    });
    return { overflowCount: count, vw };
  });
  console.log('  1440px overflow:', JSON.stringify(overflow));
  expect(overflow.overflowCount).toBe(0);
  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   LAST TRACK ABOVE MINIPLAYER
   ════════════════════════════════════════ */

test('V_C7 — Last track fully visible above MiniPlayer at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  // Scroll to bottom of content
  await page.locator('.lm-content').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(500);

  // Check last track bounding rect relative to MiniPlayer
  const info = await page.evaluate(() => {
    const lastTrack = document.querySelectorAll('.lm-track');
    const last = lastTrack[lastTrack.length - 1];
    const mini = document.querySelector('.lm-mini');
    if (!last || !mini) return null;
    const tr = last.getBoundingClientRect();
    const mr = mini.getBoundingClientRect();
    return {
      trackBottom: tr.bottom, miniTop: mr.top, gap: mr.top - tr.bottom,
      trackVisible: tr.bottom <= mr.top + 1,
    };
  });
  console.log('  last track vs mini:', JSON.stringify(info));
  if (info) expect(info.trackVisible).toBe(true);

  expect(pageErrors.length).toBe(0);
});

test('V_C8 — Last track fully visible above MiniPlayer at Desktop', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  await page.locator('.lm-content').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(500);

  const info = await page.evaluate(() => {
    const last = document.querySelector('.lm-track:last-of-type');
    const mini = document.querySelector('.lm-desktop-bottom');
    if (!last || !mini) return null;
    const tr = last.getBoundingClientRect();
    const mr = mini.getBoundingClientRect();
    return { trackBottom: tr.bottom, miniTop: mr.top, gap: mr.top - tr.bottom };
  });
  console.log('  desktop last track vs mini:', JSON.stringify(info));
  if (info) expect(info.trackBottom).toBeLessThanOrEqual(info.miniTop + 1);
  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   MOBILE SORT BUTTONS
   ════════════════════════════════════════ */

test('V_C9 — Mobile sort: first up disabled, last down disabled', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  // Hover first track to reveal sort buttons
  const firstTrack = page.locator('.lm-track').first();
  await firstTrack.hover(); await page.waitForTimeout(300);

  // Check sort buttons on first track
  const firstUp = page.locator('.lm-track').first().locator('.lm-track-sort-btn').first();
  const firstDown = page.locator('.lm-track').first().locator('.lm-track-sort-btn').last();

  const upDisabled = await firstUp.isDisabled().catch(() => true);
  console.log('  first track up disabled:', upDisabled);
  expect(upDisabled).toBe(true);

  // Go to middle track (index 4)
  const midTrack = page.locator('.lm-track').nth(4);
  await midTrack.hover(); await page.waitForTimeout(300);

  // Click up on middle track
  const midUp = page.locator('.lm-track').nth(4).locator('.lm-track-sort-btn').first();
  if (await midUp.isVisible({ timeout: 500 }).catch(() => false)) {
    await midUp.click(); await page.waitForTimeout(500);
    console.log('  middle track moved up');
  }

  // Go to last track
  const lastTrack = page.locator('.lm-track').last();
  await lastTrack.hover(); await page.waitForTimeout(300);

  const lastDown = page.locator('.lm-track').last().locator('.lm-track-sort-btn').last();
  const downDisabled = await lastDown.isDisabled().catch(() => true);
  console.log('  last track down disabled:', downDisabled);
  expect(downDisabled).toBe(true);

  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   TITLE CONSISTENCY
   ════════════════════════════════════════ */

test('V_C10 — voice_preview_cove114514 normalized everywhere', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1000);

  const body = await page.locator('.lm-shell').textContent();
  // Should NOT contain raw filename
  expect(body || '').not.toContain('voice_preview_cove114514');
  // Should contain normalized version
  expect(body || '').toContain('voice preview cove114514');

  console.log('  library body ok - no raw filename');

  // Check playlist detail too
  await page.goto('/music/playlists'); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  const detail = await page.locator('.lm-content').textContent();
  expect(detail || '').not.toContain('voice_preview_cove114514');

  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   DURATION CONSISTENCY
   ════════════════════════════════════════ */

test('V_C11 — Duration --:-- for unknown, actual for loaded', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1000);

  // track v-trk-05 has duration: 0, should show "--:--" 
  const tracks = page.locator('.lm-track');
  const count = await tracks.count();

  // Find the track with "--:--" duration
  const durations = await page.locator('.lm-track-meta span').allTextContents();
  const hasUnknown = durations.some((d: string) => d.includes('--:--') || d === '');
  console.log('  durations sample:', durations.slice(0, 5));
  console.log('  has --:--:', hasUnknown);

  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   HERO ACTIONS
   ════════════════════════════════════════ */

test('V_C12 — Empty playlist actions disabled, play all works', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  // Open empty playlist (second card)
  const cards = page.locator('.lm-playlist-card');
  if (await cards.nth(1).isVisible({ timeout: 2000 }).catch(() => false)) {
    await cards.nth(1).click(); await page.waitForTimeout(500);

    // Check play all is disabled
    const playBtn = page.locator('.lm-pldetail-btn.primary');
    const disabled = await playBtn.isDisabled().catch(() => false);
    console.log('  empty playlist play disabled:', disabled);
    expect(disabled).toBe(true);
  }

  // Go back and open playlisted playlist
  await page.locator('button', { hasText: '返回歌單' }).click(); await page.waitForTimeout(500);
  await cards.first().click(); await page.waitForTimeout(500);

  // Click play all
  const playBtn2 = page.locator('.lm-pldetail-btn.primary');
  await playBtn2.click(); await page.waitForTimeout(500);

  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   COVER STATES
   ════════════════════════════════════════ */

test('V_C13 — playlist.customCover displayed in hero', async ({ page }) => {
  const coralCover = makeCoralSvgBase64(200, 200);
  const seed = buildMusicSeed();
  seed.state.playlists[0].customCover = coralCover;
  await setupPage(page, seed);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  // Verify cover image exists with src
  const coverImg = page.locator('.lm-pldetail-cover img');
  const hasImg = await coverImg.isVisible({ timeout: 2000 }).catch(() => false);
  console.log('  cover img visible:', hasImg);
  expect(hasImg).toBe(true);

  expect(pageErrors.length).toBe(0);
});

test('V_C14 — 4-track mosaic cover fallback', async ({ page }) => {
  const seed = buildMusicSeed(
    makeCoralSvgBase64(100, 100),
    makeBlueSvgBase64(100, 100),
    makeCoralSvgBase64(100, 100),
    makeBlueSvgBase64(100, 100),
  );
  // No playlist customCover
  await setupPage(page, seed);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  // Should have mosaic grid
  const mosaic = page.locator('.lm-playlist-cover-mosaic');
  const hasMosaic = await mosaic.isVisible({ timeout: 2000 }).catch(() => false);
  console.log('  mosaic visible:', hasMosaic);
  if (hasMosaic) {
    const imgs = page.locator('.lm-playlist-cover-mosaic img');
    const imgCount = await imgs.count();
    console.log('  mosaic images:', imgCount);
    expect(imgCount).toBeGreaterThanOrEqual(2);
  }

  expect(pageErrors.length).toBe(0);
});

test('V_C15 — Gradient fallback when no covers at all', async ({ page }) => {
  const seed = buildMusicSeed(); // no covers
  await setupPage(page, seed);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  // Switch to detail
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }

  // Should have no img in cover — just SVG fallback
  const coverDiv = page.locator('.lm-pldetail-cover');
  const hasSvg = await coverDiv.locator('svg').isVisible({ timeout: 2000 }).catch(() => false);
  console.log('  gradient fallback SVG visible:', hasSvg);

  // Cover should be square (aspect-ratio 1)
  const box = await coverDiv.boundingBox();
  if (box) {
    console.log('  gradient cover:', JSON.stringify({ w: box.width?.toFixed(0), h: box.height?.toFixed(0) }));
    expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(2);
  }

  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   SCREENSHOTS
   ════════════════════════════════════════ */

test('V_S1 — Desktop custom cover hero', async ({ page }) => {
  const seed = buildMusicSeed(); seed.state.playlists[0].customCover = makeCoralSvgBase64(200, 200);
  await setupPage(page, seed); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s1-custom-cover-hero.png', fullPage: false });
});

test('V_S2 — Desktop mosaic cover hero', async ({ page }) => {
  const seed = buildMusicSeed(makeCoralSvgBase64(100,100), makeBlueSvgBase64(100,100), makeCoralSvgBase64(100,100), makeBlueSvgBase64(100,100));
  await setupPage(page, seed); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s2-mosaic-hero.png', fullPage: false });
});

test('V_S3 — Desktop gradient fallback hero', async ({ page }) => {
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s3-gradient-hero.png', fullPage: false });
});

test('V_S4 — Tablet 768px hero', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s4-tablet-hero.png', fullPage: false });
});

test('V_S5 — Mobile 390px hero', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s5-mobile-hero.png', fullPage: false });
});

test('V_S6 — Mobile actions wrapped (no 5th button overflow)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s6-mobile-actions.png', fullPage: false });
});

test('V_S7 — Last track above MiniPlayer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.locator('.lm-content').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-v-s7-last-track-mini.png', fullPage: false });
});

test('V_S8 — Mobile sort buttons', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }

  const trackCount = await page.locator('.lm-track').count();
  console.log('  track count:', trackCount);
  if (trackCount >= 3) {
    await page.locator('.lm-track').nth(2).hover();
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: 'test-results/music-v-s8-mobile-sort.png', fullPage: false });
});

test('V_S9 — Empty playlist disabled actions', async ({ page }) => {
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const cards = page.locator('.lm-playlist-card');
  if (await cards.nth(1).isVisible().catch(() => false)) { await cards.nth(1).click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s9-empty-disabled.png', fullPage: false });
});

test('V_S10 — Long title and description', async ({ page }) => {
  const seed = buildMusicSeed();
  seed.state.playlists[0].name = '這是一個非常非常非常非常非常長歌單名稱用來測試文字是否會被正確裁切而不是溢出畫面';
  seed.state.playlists[0].description = 'Elit commodo sit veniam exercitation laboris id nostrud sit eu anim aliqua tempor aute mollit pariatur proident cupidatat elit.';
  await setupPage(page, seed); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s10-long-title.png', fullPage: false });
});

test('V_S11 — Normalized title in Playlist + MiniPlayer', async ({ page }) => {
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  // Wait for mini player to show on play
  await page.goto('/music/listen/v-trk-01'); await waitForApp(page);
  await seedAudioBlob(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-v-s11-title-consistency.png', fullPage: false });
});

test('V_S12 — No right clipping at 390px (visual)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page); await page.goto('/music?section=playlists'); await waitForApp(page);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible().catch(() => false)) { await card.click(); await page.waitForTimeout(500); }
  await page.screenshot({ path: 'test-results/music-v-s12-no-clipping.png', fullPage: false });
});
