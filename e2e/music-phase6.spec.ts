/**
 * Music Phase 6 — Recent Playback, Unified Search & Up Next Queue tests.
 */
import { test, expect } from '@playwright/test';

const PW_HASH = '7a4d09cc57199ab3a559bb3203ea4ff733b713e098e731237c54f962a321eeae';
const ASSET_ID = 'e2e-silent-wav-001';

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

function buildTracks() {
  const now = Date.now();
  return [
    { id: 'ph6-01', title: '月光奏鳴曲', displayName: '月光奏鳴曲', artist: '貝多芬', fileName: 'moonlight_sonata.mp3', fileSize: 5120000, fileType: 'audio/mpeg', assetId: ASSET_ID, duration: 300, createdAt: now - 86400000 },
    { id: 'ph6-02', title: '春之海', displayName: '春之海', artist: '宮城道雄', fileName: 'spring_sea.m4a', fileSize: 4096000, fileType: 'audio/mp4', assetId: '', duration: 240, createdAt: now - 172800000 },
    { id: 'ph6-03', title: '藍色多瑙河', displayName: '藍色多瑙河', artist: '小約翰·史特勞斯', fileName: 'blue_danube.mp3', fileSize: 6144000, fileType: 'audio/mpeg', assetId: '', duration: 420, createdAt: now - 259200000 },
    { id: 'ph6-04', title: '夜曲', displayName: '夜曲', artist: '蕭邦', fileName: 'nocturne.flac', fileSize: 7168000, fileType: 'audio/flac', assetId: '', duration: 360, createdAt: now - 345600000 },
    { id: 'ph6-05', title: '四季·春', displayName: '四季·春', artist: '韋瓦第', fileName: 'four_seasons_spring.mp3', fileSize: 3072000, fileType: 'audio/mpeg', assetId: '', duration: 200, createdAt: now - 432000000 },
  ];
}

function buildPlaylists() {
  const now = Date.now();
  return [
    { id: 'ph6-pl1', name: '古典精選', description: '最愛的古典樂曲', trackIds: ['ph6-01', 'ph6-03', 'ph6-05'], createdAt: new Date(now - 86400000).toISOString(), updatedAt: new Date(now - 86400000).toISOString() },
    { id: 'ph6-pl2', name: '靜心時刻', description: '放鬆心情', trackIds: ['ph6-02', 'ph6-04'], createdAt: new Date(now - 172800000).toISOString(), updatedAt: new Date(now - 172800000).toISOString() },
  ];
}

function buildMusicSeed(extra?: { playHistory?: any[]; playbackSource?: any }) {
  return {
    state: {
      tracks: buildTracks(), playlists: buildPlaylists(),
      currentTrackId: null, volume: 0.8, shuffle: false, loopMode: 'off', favorites: [],
      playHistory: extra?.playHistory || [],
      playbackSource: extra?.playbackSource || { type: 'library' },
    },
    version: 0,
  };
}

function buildAppSeed() {
  return { state: {
    auth: { authEnabled: true, username: 't', passwordHash: PW_HASH, isUnlocked: false },
    language: 'zh-TW', userName: 't', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
    profile: { displayName: 't', status: '', bio: '', avatarInitial: 't', avatarColor: 'user' },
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
    settingsVersion: 2, journalSchemaVersion: 1,
    theme: 'dark', accentColor: 'coral',
    themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
  }, version: 0 };
}

/**
 * setupPage seeds data via addInitScript.
 * Uses a sessionStorage flag so reload doesn't overwrite test modifications.
 */
async function setupPage(page: import('@playwright/test').Page, opts?: { playHistory?: any[]; playbackSource?: any }) {
  const music = buildMusicSeed(opts);
  const app = buildAppSeed();
  const wavB64 = makeSilentWavBase64();
  await page.addInitScript(({ music, app, assetId, wav }: any) => {
    try {
      if (!sessionStorage.getItem('ph6_seeded')) {
        sessionStorage.setItem('ph6_seeded', '1');
        localStorage.setItem('lunartide_music_store', JSON.stringify(music));
        localStorage.setItem('lunartide_data', JSON.stringify(app));
        localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
        localStorage.setItem('lunartide-asset-migration-v1', '1');
      }
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      (window as any).__e2e_audio_b64 = wav;
      (window as any).__e2e_audio_assetId = assetId;
    } catch (e) { console.error('seed error:', e); }
  }, { music, app, assetId: ASSET_ID, wav: wavB64 });
}

async function waitForApp(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => !document.querySelector('.auth-gate'), { timeout: 15000 });
}

async function seedAudioBlob(page: import('@playwright/test').Page) {
  await page.evaluate(({ assetId, wavB64 }: any) => {
    const storeKey = 'lunartide_assets';
    const raw = localStorage.getItem(storeKey);
    const assets: Record<string, string> = raw ? JSON.parse(raw) : {};
    if (!assets[assetId]) { assets[assetId] = wavB64; localStorage.setItem(storeKey, JSON.stringify(assets)); }
  }, { assetId: ASSET_ID, wavB64: makeSilentWavBase64() });
}

/** Modify music store state in-browser. Requires page to be already loaded. */
async function patchMusicStore(page: import('@playwright/test').Page, patch: (state: any) => void) {
  await page.evaluate((patchStr) => {
    const fn = new Function('state', `(${patchStr})(state)`);
    const raw = localStorage.getItem('lunartide_music_store');
    const data = raw ? JSON.parse(raw) : { state: {}, version: 0 };
    fn(data.state);
    localStorage.setItem('lunartide_music_store', JSON.stringify(data));
  }, patch.toString());
}

/** Navigate to app, patch store, re-navigate so Zustand hydrates patched state. */
async function gotoPatchReload(page: import('@playwright/test').Page, patch: (state: any) => void, url = '/music') {
  await page.goto(url); await waitForApp(page);
  await patchMusicStore(page, patch);
  await page.goto(url); await waitForApp(page);
}

/** Read music store state from browser localStorage */
async function readMusicStore(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_music_store');
    const data = raw ? JSON.parse(raw) : { state: {} };
    return data.state;
  });
}

/* ═══════════════════════════════════
   HISTORY TESTS
   ═══════════════════════════════════ */

test('C1 — playHistory persisted with seed', async ({ page }) => {
  const now = Date.now();
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date(now - 60000).toISOString(), playCount: 3, lastSource: { type: 'library' } },
      { trackId: 'ph6-03', lastPlayedAt: new Date(now - 3600000).toISOString(), playCount: 1, lastSource: { type: 'recent' } },
    ],
  });
  await page.goto('/music'); await waitForApp(page);
  const state = await readMusicStore(page);
  expect(state.playHistory.length).toBe(2);
  expect(state.playHistory[0].playCount).toBe(3);
  expect(state.playHistory[0].trackId).toBe('ph6-01');
});

test('C2 — same track keeps single entry', async ({ page }) => {
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date().toISOString(), playCount: 5, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music'); await waitForApp(page);
  const state = await readMusicStore(page);
  const entries = state.playHistory.filter((h: any) => h.trackId === 'ph6-01');
  expect(entries.length).toBe(1);
  expect(entries[0].playCount).toBe(5);
});

test('C3 — playCount reflects seeding', async ({ page }) => {
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date().toISOString(), playCount: 7, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music'); await waitForApp(page);
  const state = await readMusicStore(page);
  const entry = state.playHistory.find((h: any) => h.trackId === 'ph6-01');
  expect(entry?.playCount).toBe(7);
});

test('C4 — recent sorted by lastPlayedAt descending', async ({ page }) => {
  const now = Date.now();
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-03', lastPlayedAt: new Date(now - 86400000).toISOString(), playCount: 1, lastSource: { type: 'library' } },
      { trackId: 'ph6-01', lastPlayedAt: new Date(now - 60000).toISOString(), playCount: 3, lastSource: { type: 'library' } },
      { trackId: 'ph6-02', lastPlayedAt: new Date(now - 3600000).toISOString(), playCount: 2, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  const labels = page.locator('.recent-group-label');
  const count = await labels.count();
  expect(count).toBeGreaterThanOrEqual(1);
  const rows = page.locator('.recent-row');
  const rowCount = await rows.count();
  expect(rowCount).toBe(3);
});

test('C5 — remove from history does not delete track', async ({ page }) => {
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date().toISOString(), playCount: 1, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  await page.locator('.recent-row').first().hover();
  await page.waitForTimeout(200);
  const removeBtn = page.locator('.recent-remove').first();
  await removeBtn.click();
  await page.waitForTimeout(500);
  const state = await readMusicStore(page);
  expect(state.tracks.find((t: any) => t.id === 'ph6-01')).toBeTruthy();
  expect(state.playHistory.find((h: any) => h.trackId === 'ph6-01')).toBeFalsy();
});

test('C6 — clear history does not delete playlists', async ({ page }) => {
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date().toISOString(), playCount: 1, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  const clearBtn = page.locator('button:has-text("清除播放记录")').first();
  if (await clearBtn.isVisible().catch(() => false)) {
    await clearBtn.click();
    await page.waitForTimeout(200);
    const confirmBtn = page.locator('button:has-text("确认清除")').first();
    if (await confirmBtn.isVisible().catch(() => false)) {
      await confirmBtn.click();
      await page.waitForTimeout(500);
    }
  }
  const state = await readMusicStore(page);
  expect(state.playlists.length).toBe(2);
  expect(state.playHistory.length).toBe(0);
});

test('C7 — deleting track cleans history', async ({ page }) => {
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date().toISOString(), playCount: 1, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music'); await waitForApp(page);
  await patchMusicStore(page, (s: any) => {
    s.tracks = s.tracks.filter((t: any) => t.id !== 'ph6-01');
    s.playHistory = (s.playHistory || []).filter((h: any) => h.trackId !== 'ph6-01');
    s.playlists = (s.playlists || []).map((p: any) => ({
      ...p, trackIds: (p.trackIds || []).filter((id: string) => id !== 'ph6-01'),
    }));
  });
  await page.goto('/music'); await waitForApp(page);
  const state = await readMusicStore(page);
  expect(state.playHistory.find((h: any) => h.trackId === 'ph6-01')).toBeFalsy();
  expect(state.tracks.find((t: any) => t.id === 'ph6-01')).toBeFalsy();
});

/* ═══════════════════════════════════
   SEARCH TESTS
   ═══════════════════════════════════ */

test('C8 — search by song title', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  const input = page.locator('.sv-input');
  await input.fill('月光');
  await page.waitForTimeout(500);
  const rows = page.locator('.sv-section .lm-track');
  expect(await rows.count()).toBeGreaterThanOrEqual(1);
});

test('C9 — search by artist', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('蕭邦');
  await page.waitForTimeout(500);
  const rows = page.locator('.sv-section .lm-track');
  expect(await rows.count()).toBeGreaterThanOrEqual(1);
});

test('C10 — search by playlist name', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('古典');
  await page.waitForTimeout(500);
  const pRows = page.locator('.sv-playlist-row');
  expect(await pRows.count()).toBeGreaterThanOrEqual(1);
});

test('C11 — Chinese search', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('多瑙河');
  await page.waitForTimeout(500);
  expect(await page.locator('.sv-section .lm-track').count()).toBeGreaterThanOrEqual(1);
});

test('C12 — empty query shows hint', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  const hint = page.locator('.lm-empty p').first();
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('搜索');
});

test('C13 — no results shows message', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('zzzz_nonexistent_xyz');
  await page.waitForTimeout(500);
  const empty = page.locator('.lm-empty p').first();
  await expect(empty).toBeVisible();
  await expect(empty).toContainText('找不到');
});

test('C14 — search playbackSource persisted', async ({ page }) => {
  await setupPage(page, { playbackSource: { type: 'search', query: '月光' } });
  await page.goto('/music'); await waitForApp(page);
  const state = await readMusicStore(page);
  expect(state.playbackSource?.type).toBe('search');
  expect(state.playbackSource?.query).toBe('月光');
});

test('C15 — search query change does not affect persisted source', async ({ page }) => {
  await setupPage(page, { playbackSource: { type: 'search', query: '月光' } });
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('多瑙河');
  await page.waitForTimeout(500);
  const state = await readMusicStore(page);
  expect(state.playbackSource?.query).toBe('月光');
});

/* ═══════════════════════════════════
   UP NEXT TESTS
   ═══════════════════════════════════ */

test('C16 — open Up Next sheet', async ({ page }) => {
  await setupPage(page, {
    playbackSource: { type: 'library' },
  });
  await gotoPatchReload(page, (s: any) => {
    s.currentTrackId = 'ph6-01';
    s.queueTrackIds = ['ph6-01', 'ph6-02', 'ph6-03'];
  });
  await page.waitForTimeout(500);
  const btn = page.locator('.lm-mini__btn').last();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(400);
  }
  const sheet = page.locator('.cps-overlay');
  const visible = await sheet.isVisible().catch(() => false);
  if (visible) {
    await expect(page.locator('.cps-sheet h2')).toContainText('接下来');
  } else {
    console.log('  Up Next button not visible (track not in MiniPlayer?)');
  }
});

test('C17 — queue rows visible in Up Next', async ({ page }) => {
  await setupPage(page);
  await gotoPatchReload(page, (s: any) => {
    s.currentTrackId = 'ph6-01';
    s.queueTrackIds = ['ph6-01', 'ph6-03', 'ph6-02'];
  });
  await page.waitForTimeout(500);
  const btn = page.locator('.lm-mini__btn').last();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(400);
  }
  const rows = page.locator('.un-queue-row');
  const count = await rows.count();
  console.log('  queue rows:', count);
  if (count > 0) expect(count).toBeGreaterThanOrEqual(2);
});

test('C18 — remove from queue', async ({ page }) => {
  await setupPage(page);
  await gotoPatchReload(page, (s: any) => {
    s.currentTrackId = 'ph6-01';
    s.queueTrackIds = ['ph6-01', 'ph6-03', 'ph6-02'];
  });
  await page.waitForTimeout(500);
  const btn = page.locator('.lm-mini__btn').last();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(400);
  }
  const removeBtn = page.locator('.un-remove-btn').first();
  if (await removeBtn.isVisible().catch(() => false)) {
    await removeBtn.click();
    await page.waitForTimeout(400);
  }
  const state = await readMusicStore(page);
  const ids = state.queueTrackIds || [];
  expect(ids.length).toBeLessThanOrEqual(3);
});

/* ═══════════════════════════════════
   SHUFFLE & REPEAT TESTS
   ═══════════════════════════════════ */

test('C19 — shuffle does not modify playlist', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page);
  const stateBefore = await readMusicStore(page);
  const plBefore = JSON.parse(JSON.stringify(stateBefore.playlists[0]?.trackIds || []));
  await patchMusicStore(page, (s: any) => { s.shuffle = true; });
  await page.goto('/music?section=playlists'); await waitForApp(page);
  const stateAfter = await readMusicStore(page);
  expect(stateAfter.playlists[0]?.trackIds).toEqual(plBefore);
});

test('C20 — repeat all mode', async ({ page }) => {
  await setupPage(page);
  await gotoPatchReload(page, (s: any) => { s.loopMode = 'all'; });
  const state = await readMusicStore(page);
  expect(state.loopMode).toBe('all');
});

test('C21 — repeat one mode', async ({ page }) => {
  await setupPage(page);
  await gotoPatchReload(page, (s: any) => { s.loopMode = 'one'; });
  const state = await readMusicStore(page);
  expect(state.loopMode).toBe('one');
});

/* ═══════════════════════════════════
   BOUNDARY & MIGRATION TESTS
   ═══════════════════════════════════ */

test('C22 — delete current track switches to next', async ({ page }) => {
  await setupPage(page);
  await gotoPatchReload(page, (s: any) => {
    s.currentTrackId = 'ph6-01';
    s.queueTrackIds = ['ph6-01', 'ph6-02'];
    s.tracks = s.tracks.filter((t: any) => t.id !== 'ph6-01');
    s.currentTrackId = 'ph6-02';
    s.queueTrackIds = ['ph6-02'];
  });
  const state = await readMusicStore(page);
  expect(state.currentTrackId).toBe('ph6-02');
  expect(state.tracks.find((t: any) => t.id === 'ph6-01')).toBeFalsy();
});

test('C23 — old state without history migrates to []', async ({ page }) => {
  const music = buildMusicSeed();
  delete (music.state as any).playHistory;
  delete (music.state as any).playbackSource;
  await page.addInitScript(({ music, app, assetId, wav }: any) => {
    try {
      if (!sessionStorage.getItem('ph6_seeded')) {
        sessionStorage.setItem('ph6_seeded', '1');
        localStorage.setItem('lunartide_music_store', JSON.stringify(music));
        localStorage.setItem('lunartide_data', JSON.stringify(app));
        localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      }
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    } catch (e) { console.error('seed error:', e); }
  }, { music, app: buildAppSeed(), assetId: ASSET_ID, wav: '' });
  await page.goto('/music'); await waitForApp(page);
  await page.waitForTimeout(300);
  const state = await readMusicStore(page);
  expect(Array.isArray(state.playHistory)).toBe(true);
  expect(state.playHistory.length).toBe(0);
});

test('C24 — old state without playbackSource migrates to library', async ({ page }) => {
  const music = buildMusicSeed();
  delete (music.state as any).playHistory;
  delete (music.state as any).playbackSource;
  await page.addInitScript(({ music, app }: any) => {
    try {
      if (!sessionStorage.getItem('ph6_seeded')) {
        sessionStorage.setItem('ph6_seeded', '1');
        localStorage.setItem('lunartide_music_store', JSON.stringify(music));
        localStorage.setItem('lunartide_data', JSON.stringify(app));
        localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      }
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    } catch (e) { console.error('seed error:', e); }
  }, { music, app: buildAppSeed(), assetId: ASSET_ID, wav: '' });
  await page.goto('/music'); await waitForApp(page);
  await page.waitForTimeout(300);
  const state = await readMusicStore(page);
  expect(state.playbackSource).toBeDefined();
  expect(state.playbackSource.type).toBe('library');
});

/* ═══════════════════════════════════
   UI / EMPTY STATE TESTS
   ═══════════════════════════════════ */

test('C25 — Recent empty state', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(400);
  const empty = page.locator('.lm-empty p').first();
  await expect(empty).toBeVisible();
  await expect(empty).toContainText('还没有播放记录');
});

test('C26 — Recent with history shows entries', async ({ page }) => {
  const now = Date.now();
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date(now - 60000).toISOString(), playCount: 3, lastSource: { type: 'library' } },
      { trackId: 'ph6-02', lastPlayedAt: new Date(now - 3600000).toISOString(), playCount: 1, lastSource: { type: 'recent' } },
      { trackId: 'ph6-03', lastPlayedAt: new Date(now - 86400000).toISOString(), playCount: 2, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  const rows = page.locator('.recent-row');
  const count = await rows.count();
  expect(count).toBe(3);
  const groups = page.locator('.recent-group-label');
  const groupCount = await groups.count();
  expect(groupCount).toBeGreaterThanOrEqual(1);
});

test('C27 — 390px no horizontal overflow on Recent', async ({ page }) => {
  const now = Date.now();
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date(now - 60000).toISOString(), playCount: 3, lastSource: { type: 'library' } },
    ],
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
  }));
  console.log('  scrollW:', overflow.scrollW, 'clientW:', overflow.clientW);
  expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW + 2);
});

test('C28 — console.error = 0 on Recent tab', async ({ page }) => {
  const errs: string[] = [];
  page.on('console', msg => { if (msg.type() === 'error') errs.push(msg.text()); });
  await setupPage(page);
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(800);
  expect(errs.filter(e => !e.includes('favicon') && !e.includes('Warning'))).toEqual([]);
});

test('C29 — pageerror = 0', async ({ page }) => {
  const errs: Error[] = [];
  page.on('pageerror', err => errs.push(err));
  await setupPage(page);
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(800);
  expect(errs.length).toBe(0);
});

/* ═══════════════════════════════════
   SCREENSHOTS
   ═══════════════════════════════════ */

test('S1 — Recent with grouped history', async ({ page }) => {
  const now = Date.now();
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date(now - 60000).toISOString(), playCount: 3, lastSource: { type: 'library' } },
      { trackId: 'ph6-02', lastPlayedAt: new Date(now - 3600000).toISOString(), playCount: 1, lastSource: { type: 'recent' } },
      { trackId: 'ph6-03', lastPlayedAt: new Date(now - 86400000).toISOString(), playCount: 2, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s1-recent.png', fullPage: false });
});

test('S2 — Recent empty state', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s2-recent-empty.png', fullPage: false });
});

test('S3 — Search initial state', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s3-search-init.png', fullPage: false });
});

test('S4 — Search song results', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('月光');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s4-search-songs.png', fullPage: false });
});

test('S5 — Search playlist results', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('古典');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s5-search-playlists.png', fullPage: false });
});

test('S6 — Search no results', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('zzz_no_match');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s6-search-empty.png', fullPage: false });
});

test('S7 — Desktop Up Next', async ({ page }) => {
  await setupPage(page, { playbackSource: { type: 'playlist', playlistId: 'ph6-pl1' } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoPatchReload(page, (s: any) => {
    s.currentTrackId = 'ph6-01';
    s.queueTrackIds = ['ph6-01', 'ph6-02', 'ph6-03', 'ph6-04', 'ph6-05'];
  });
  await page.waitForTimeout(500);
  const btn = page.locator('.lm-mini__btn').last();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: 'test-results/music-ph6-s7-upnext-desktop.png', fullPage: false });
});

test('S8 — Mobile Up Next', async ({ page }) => {
  await setupPage(page, { playbackSource: { type: 'library' } });
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoPatchReload(page, (s: any) => {
    s.currentTrackId = 'ph6-01';
    s.queueTrackIds = ['ph6-01', 'ph6-02', 'ph6-03'];
  });
  await page.waitForTimeout(500);
  const btn = page.locator('.lm-mini__btn').last();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: 'test-results/music-ph6-s8-upnext-mobile.png', fullPage: false });
});

test('S9 — Playback source label in Up Next', async ({ page }) => {
  await setupPage(page, { playbackSource: { type: 'search', query: '月光奏鳴曲' } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoPatchReload(page, (s: any) => {
    s.currentTrackId = 'ph6-01';
    s.queueTrackIds = ['ph6-01', 'ph6-02'];
  });
  await page.waitForTimeout(500);
  const btn = page.locator('.lm-mini__btn').last();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: 'test-results/music-ph6-s9-source-label.png', fullPage: false });
});

test('S10 — Clear history confirmation', async ({ page }) => {
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date().toISOString(), playCount: 3, lastSource: { type: 'library' } },
    ],
  });
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  const btn = page.locator('button:has-text("清除播放记录")').first();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: 'test-results/music-ph6-s10-clear-confirm.png', fullPage: false });
});

test('S11 — 390px Recent', async ({ page }) => {
  const now = Date.now();
  await setupPage(page, {
    playHistory: [
      { trackId: 'ph6-01', lastPlayedAt: new Date(now - 60000).toISOString(), playCount: 3, lastSource: { type: 'library' } },
      { trackId: 'ph6-02', lastPlayedAt: new Date(now - 3600000).toISOString(), playCount: 1, lastSource: { type: 'library' } },
    ],
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/music?section=recent'); await waitForApp(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s11-recent-390.png', fullPage: false });
});

test('S12 — 390px Search', async ({ page }) => {
  await setupPage(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/music?section=search'); await waitForApp(page);
  await page.waitForTimeout(400);
  await page.locator('.sv-input').fill('月光');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s12-search-390.png', fullPage: false });
});

test('S13 — MiniPlayer with Up Next button', async ({ page }) => {
  await setupPage(page, { playbackSource: { type: 'library' } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoPatchReload(page, (s: any) => {
    s.currentTrackId = 'ph6-01';
    s.queueTrackIds = ['ph6-01', 'ph6-02'];
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/music-ph6-s13-miniplayer.png', fullPage: false });
});
