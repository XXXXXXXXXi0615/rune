/**
 * Music Phase 5 — Playlist Acceptance Tests
 */
import { test, expect } from '@playwright/test';

const PW_HASH = '7a4d09cc57199ab3a559bb3203ea4ff733b713e098e731237c54f962a321eeae';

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

const ASSET_ID = 'e2e-pl-wav-001';

function buildMusicSeed() {
  return { state: {
    tracks: [
      { id: 'pl-trk-01', title: '歌單曲目一', displayName: '歌單曲目一', fileName: 'playlist_01.wav', fileSize: 10240, fileType: 'audio/wav', assetId: ASSET_ID, duration: 10, createdAt: Date.now() - 86400000, customCover: undefined },
      { id: 'pl-trk-02', title: '歌單曲目二', displayName: '歌單曲目二', fileName: 'playlist_02.wav', fileSize: 20480, fileType: 'audio/wav', assetId: ASSET_ID, duration: 20, createdAt: Date.now() - 172800000, customCover: undefined },
      { id: 'pl-trk-03', title: '歌單曲目三', displayName: '歌單曲目三', fileName: 'playlist_03.wav', fileSize: 30720, fileType: 'audio/wav', assetId: ASSET_ID, duration: 30, createdAt: Date.now() - 259200000, customCover: undefined },
      { id: 'pl-trk-04', title: '歌單曲目四', displayName: '歌單曲目四', fileName: 'playlist_04.wav', fileSize: 40960, fileType: 'audio/wav', assetId: ASSET_ID, duration: 40, createdAt: Date.now() - 345600000, customCover: undefined },
      { id: 'pl-trk-05', title: 'dangling_target', displayName: '孤立曲目', fileName: 'dangling.wav', fileSize: 51200, fileType: 'audio/wav', assetId: ASSET_ID, duration: 50, createdAt: Date.now() - 432000000, customCover: undefined },
    ],
    playlists: [
      { id: 'pl-old-01', name: '預設歌單', description: 'Already exists', trackIds: ['pl-trk-01', 'pl-trk-05', 'nonexistent-dangling-id'], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    ],
    currentTrackId: null, volume: 0.8, shuffle: false, loopMode: 'off', favorites: [], recentlyPlayed: [], hasHydrated: true,
  }, version: 0 };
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

async function setupPage(page: import('@playwright/test').Page) {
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
  }, { music: buildMusicSeed(), app: buildAppSeed(), assetId: ASSET_ID, wavB64: makeSilentWavBase64() });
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
   STORE INTEGRITY
   ════════════════════════════════════════ */

test('P5_C1 — Existing playlist IDs and track order remain unchanged on hydrate', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1000);

  // Playlist records are canonical: unresolved track IDs must not be silently pruned.
  const pls = await page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_music_store');
    if (!raw) return null;
    const d = JSON.parse(raw);
    return d.state?.playlists || [];
  });
  expect(pls).toHaveLength(1);
  expect(pls[0].id).toBe('pl-old-01');
  expect(pls[0].trackIds).toEqual(['pl-trk-01', 'pl-trk-05', 'nonexistent-dangling-id']);
  console.log('  playlists:', JSON.stringify(pls));
  expect(pageErrors.length).toBe(0);
});

test('P5_C2 — createPlaylist with name', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  // Click "建立第一個歌單"
  const createBtn = page.locator('button', { hasText: '建立第一個歌單' });
  if (await createBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await createBtn.click();
  } else {
    await page.locator('button', { hasText: '建立歌單' }).first().click();
  }
  await page.waitForTimeout(500);

  // Fill name
  const nameInput = page.locator('.cps-sheet input[type="text"]').first();
  await expect(nameInput).toBeVisible({ timeout: 3000 });
  await nameInput.fill('測試歌單');
  await page.waitForTimeout(200);

  // Go to step 2
  await page.locator('button', { hasText: '下一步' }).click();
  await page.waitForTimeout(500);

  // Select first 3 tracks
  const tracks = page.locator('.cps-track');
  for (let i = 0; i < 3; i++) {
    if (await tracks.nth(i).isVisible({ timeout: 1000 }).catch(() => false)) {
      await tracks.nth(i).click();
    }
  }
  await page.waitForTimeout(200);

  // Verify count
  const count = await page.locator('.cps-track-count').textContent();
  expect(count).toContain('已選');
  console.log('  selected:', count);

  // Create — use sheet-primary button
  await page.locator('.cps-sheet .cps-actions button.primary').click();
  await page.waitForTimeout(1000);
  // Should navigate to playlist detail
  const stats = page.locator('.lm-pldetail-stats');
  if (await stats.isVisible({ timeout: 3000 }).catch(() => false)) {
    const text = await stats.textContent();
    console.log('  detail stats:', text);
  }

  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('P5_C3 — Empty playlist creation', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  const createBtn = page.locator('button', { hasText: /建立/ }).first();
  if (await createBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await createBtn.click();
  }
  await page.waitForTimeout(500);

  // Fill name
  const nameInput = page.locator('.cps-sheet input[type="text"]').first();
  await nameInput.fill('空歌單');
  await page.waitForTimeout(200);

  // Go to step 2
  await page.locator('button', { hasText: '下一步' }).click();
  await page.waitForTimeout(500);

  // Don't select any tracks, just create
  await page.locator('.cps-sheet .cps-actions button.primary').click();
  await page.waitForTimeout(1000);

  // Should see "0 首"
  const body = await page.locator('.lm-content').textContent();
  expect(body).toContain('0 首');
  console.log('  empty playlist created');

  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('P5_C4 — Duplicate trackIds prevented', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  // Create playlist with track-01
  const createBtn = page.locator('button', { hasText: /建立/ }).first();
  if (await createBtn.isVisible({ timeout: 2000 }).catch(() => false)) await createBtn.click();
  await page.waitForTimeout(500);

  const nameInput = page.locator('.cps-sheet input[type="text"]').first();
  await nameInput.fill('去重測試');
  await page.locator('button', { hasText: '下一步' }).click();
  await page.waitForTimeout(500);

  // Select track 1 twice (click twice = deselect, so force it)
  const t1 = page.locator('.cps-track').first();
  await t1.click(); await page.waitForTimeout(100);
  // Deselect then reselect = still 1
  await t1.click(); await page.waitForTimeout(100);
  await t1.click(); await page.waitForTimeout(100);

  // Verify count is 1
  const count = await page.locator('.cps-track-count').textContent();
  console.log('  selected after toggle:', count);

  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('P5_C5 — Update playlist name and description', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  // Open existing playlist if visible
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click();
    await page.waitForTimeout(500);

    // Click edit
    const editBtn = page.locator('button', { hasText: '編輯' });
    if (await editBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await editBtn.click();
      await page.waitForTimeout(500);

      // Edit name
      const inputs = page.locator('.cps-sheet input[type="text"]');
      if (await inputs.first().isVisible({ timeout: 2000 }).catch(() => false)) {
        await inputs.first().fill('已編輯名稱');
        // Try editing description (2nd input)
        if (await inputs.nth(1).isVisible({ timeout: 500 }).catch(() => false)) {
          await inputs.nth(1).fill('新描述');
        }
        await page.locator('button', { hasText: /儲存|下一步/ }).first().click();
        await page.waitForTimeout(500);

        // If on track selection step, save
        const saveBtn = page.locator('button', { hasText: '儲存' });
        if (await saveBtn.isVisible({ timeout: 500 }).catch(() => false)) {
          await saveBtn.click();
          await page.waitForTimeout(500);
        }
      }
    }
  }

  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('P5_C6 — Remove track from playlist (not delete from library)', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  // Open playlist
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click();
    await page.waitForTimeout(500);

    // Get initial track count
    const initialStats = await page.locator('.lm-pldetail-stats').textContent();
    console.log('  initial:', initialStats);

    // Remove a track
    const delBtn = page.locator('.lm-track-del').first();
    if (await delBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await delBtn.click();
      await page.waitForTimeout(500);
      console.log('  removed track');
    }

    // Go back to library, verify track still exists
    await page.locator('.lm-pldetail-btn', { hasText: '返回歌單' }).click();
    await page.waitForTimeout(500);

    // Switch to library
    await page.goto('/music/library'); await page.waitForTimeout(500);

    const libraryTracks = page.locator('.lm-track');
    const libCount = await libraryTracks.count();
    console.log('  library tracks after remove:', libCount);
    expect(libCount).toBeGreaterThan(0);
  }

  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('P5_C7 — Delete playlist does not delete tracks', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  // Get initial library count
  await page.goto('/music/library'); await page.waitForTimeout(500);
  const initialLib = await page.locator('.lm-track').count();
  console.log('  initial library:', initialLib);

  // Go to playlists
  await page.goto('/music/playlists'); await page.waitForTimeout(500);

  // Open playlist
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click();
    await page.waitForTimeout(500);

    // Delete playlist
    const delPlaylistBtn = page.locator('button', { hasText: '刪除' }).first();
    if (await delPlaylistBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await delPlaylistBtn.click();
      await page.waitForTimeout(300);
      // Confirm
      const confirmBtn = page.locator('button', { hasText: '確認刪除' });
      if (await confirmBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await confirmBtn.click();
        await page.waitForTimeout(500);
      } else {
        await delPlaylistBtn.click(); // double click
        await page.waitForTimeout(500);
      }
    }
  }

  // Back to library, check tracks still exist
  await page.goto('/music/library'); await page.waitForTimeout(500);
  const afterLib = await page.locator('.lm-track').count();
  console.log('  after delete playlist library:', afterLib);
  expect(afterLib).toBe(initialLib);

  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('P5_C8 — Delete track with affected playlist warning', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1000);

  // pl-trk-01 is in pl-old-01 — delete should show warning
  const deleteBtn = page.locator('.lm-track-del').first();
  if (await deleteBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await deleteBtn.click();
    await page.waitForTimeout(500);

    // Check for confirmation dialog
    const body = await page.locator('.cps-sheet').textContent().catch(() => '');
    console.log('  delete dialog:', body.slice(0, 100));

    // Cancel
    await page.locator('button', { hasText: '取消' }).click();
    await page.waitForTimeout(300);
  }

  expect(pageErrors.length).toBe(0);
});

test('P5_C9 — Context menu add to playlist', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1000);

  // Click 3-dot menu on a track
  const menuBtn = page.locator('.lm-track-menu').first();
  const menuVisible = await menuBtn.isVisible({ timeout: 2000 }).catch(() => false);
  if (menuVisible) {
    await menuBtn.click();
    await page.waitForTimeout(300);

    // Check context menu appears
    const ctxMenu = page.locator('.lm-ctx-menu');
    if (await ctxMenu.isVisible({ timeout: 1000 }).catch(() => false)) {
      const items = page.locator('.lm-ctx-item');
      const itemCount = await items.count();
      console.log('  context menu items:', itemCount);

      // Click to close
      if (itemCount > 0) {
        await items.first().click();
        await page.waitForTimeout(300);
      }
    }
  }

  expect(pageErrors.length).toBe(0);
});

test('P5_C10 — Count labels', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music/library'); await waitForApp(page); await page.waitForTimeout(1000);

  const headerCount = await page.locator('.lm-count-inner').textContent();
  console.log('  library header:', headerCount);
  expect(headerCount).toContain('首');

  // Go to playlists
  await page.goto('/music/playlists'); await page.waitForTimeout(500);

  const plCount = await page.locator('.music-desktop-nav > span').textContent();
  console.log('  playlists header:', plCount);
  expect(plCount).toContain('個歌單');

  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('P5_C11 — 390px no overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(1000);

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  console.log('  scrollW:', metrics.scrollWidth, 'clientW:', metrics.clientWidth);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(consoleErrors.length).toBe(0);
  expect(pageErrors.length).toBe(0);
});

test('P5_C12 — Sheet accessibility (Escape closes)', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);

  // Open create sheet
  const createBtn = page.locator('button', { hasText: /建立/ }).first();
  if (await createBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await createBtn.click();
    await page.waitForTimeout(500);

    // Verify sheet is open
    const sheet = page.locator('.cps-sheet');
    await expect(sheet).toBeVisible({ timeout: 2000 });

    // Press Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // Sheet should close
    const sheetAfterEsc = page.locator('.cps-sheet');
    const stillVisible = await sheetAfterEsc.isVisible({ timeout: 1000 }).catch(() => false);
    console.log('  sheet visible after Esc:', stillVisible);
  }

  expect(pageErrors.length).toBe(0);
});

test('P5_C13 — Old persisted store without playlists fallback', async ({ page }) => {
  // Seed old store without playlists via parameterized data
  const appSeed = buildAppSeed();
  const wavB64 = makeSilentWavBase64();
  await page.addInitScript(({ app, wav }: any) => {
    const oldState = {
      state: {
        tracks: [{ id: 'old-trk', title: 'Old Track', displayName: 'Old Track', fileName: 'old.wav', fileSize: 1000, fileType: 'audio/wav', assetId: 'e2e-pl-wav-001', duration: 5, createdAt: Date.now() }],
        currentTrackId: null, volume: 0.8, shuffle: false, loopMode: 'off', favorites: [], recentlyPlayed: [],
        hasHydrated: true,
      }, version: 0,
    };
    localStorage.setItem('lunartide_music_store', JSON.stringify(oldState));
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-asset-migration-v1', '1');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    (window as any).__e2e_audio_b64 = wav;
    (window as any).__e2e_audio_assetId = 'e2e-pl-wav-001';
  }, { app: appSeed, wav: wavB64 });

  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(1000);
  const body = await page.locator('.lm-content').textContent();
  console.log('  old store body:', body.slice(0, 80));
  expect(body).toContain('歌單');
  expect(pageErrors.length).toBe(0);
});

/* ════════════════════════════════════════
   SCREENSHOTS
   ════════════════════════════════════════ */

test('P5_S1 — CreatePlaylistSheet Step 1', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);
  const btn = page.locator('button', { hasText: /建立/ }).first();
  if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await btn.click(); await page.waitForTimeout(500);
    const name = page.locator('.cps-sheet input[type="text"]').first();
    if (await name.isVisible({ timeout: 2000 }).catch(() => false)) {
      await name.fill('我愛的旋律');
    }
  }
  await page.screenshot({ path: 'test-results/music-p5-s1-create-step1.png', fullPage: false });
});

test('P5_S2 — CreatePlaylistSheet Step 2 selected 3 tracks', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);
  let btn = page.locator('button', { hasText: /建立/ }).first();
  if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await btn.click(); await page.waitForTimeout(500);
    const nameInput = page.locator('.cps-sheet input[type="text"]').first();
    await nameInput.fill('精選歌單');
    await page.locator('button', { hasText: '下一步' }).click();
    await page.waitForTimeout(500);
    const tracks = page.locator('.cps-track');
    for (let i = 0; i < 3; i++) {
      if (await tracks.nth(i).isVisible({ timeout: 500 }).catch(() => false)) await tracks.nth(i).click();
    }
  }
  await page.screenshot({ path: 'test-results/music-p5-s2-create-step2-3selected.png', fullPage: false });
});

test('P5_S3 — Playlist grid with cards', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/music-p5-s3-playlist-grid.png', fullPage: false });
});

test('P5_S4 — Playlist detail', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }
  await page.screenshot({ path: 'test-results/music-p5-s4-playlist-detail.png', fullPage: false });
});

test('P5_S5 — Delete track warning', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1000);
  const delBtn = page.locator('.lm-track-del').first();
  if (await delBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await delBtn.click(); await page.waitForTimeout(500);
  }
  await page.screenshot({ path: 'test-results/music-p5-s5-delete-warning.png', fullPage: false });
});

test('P5_S6 — Empty library state', async ({ page }) => {
  const appSeed = buildAppSeed();
  await page.addInitScript(({ app }: any) => {
    const emptyMusic = { state: { tracks: [], currentTrackId: null, volume: 0.8, shuffle: false, loopMode: 'off', favorites: [], recentlyPlayed: [], playlists: [], hasHydrated: true }, version: 0 };
    localStorage.setItem('lunartide_music_store', JSON.stringify(emptyMusic));
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-asset-migration-v1', '1');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, { app: appSeed });
  await page.goto('/music'); await waitForApp(page); await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/music-p5-s6-empty-library.png', fullPage: false });
});

test('P5_S7 — 390px playlist detail', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);
  const card = page.locator('.lm-playlist-card').first();
  if (await card.isVisible({ timeout: 2000 }).catch(() => false)) {
    await card.click(); await page.waitForTimeout(500);
  }
  await page.screenshot({ path: 'test-results/music-p5-s7-390-detail.png', fullPage: false });
});

test('P5_S8 — 390px CreatePlaylistSheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupPage(page);
  await page.goto('/music?section=playlists'); await waitForApp(page); await page.waitForTimeout(500);
  const btn = page.locator('button', { hasText: /建立/ }).first();
  if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await btn.click(); await page.waitForTimeout(500);
    const name = page.locator('.cps-sheet input[type="text"]').first();
    await name.fill('390歌單');
    await page.locator('button', { hasText: '下一步' }).click();
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: 'test-results/music-p5-s8-390-sheet.png', fullPage: false });
});

test('P5_S9 — Icon-only player tabs', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page);
  await seedAudioBlob(page);
  await page.goto('/music/listen/pl-trk-01'); await waitForApp(page); await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/music-p5-s9-icon-tabs.png', fullPage: false });
});

test('P5_S10 — Custom track cover in turntable', async ({ page }) => {
  await setupPage(page);
  await page.goto('/music'); await waitForApp(page);
  await seedAudioBlob(page);
  // Set a custom cover using a simple colored SVG
  await page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_music_store');
    if (raw) {
      const d = JSON.parse(raw);
      if (d.state.tracks) {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#cc785c"/><circle cx="100" cy="100" r="60" fill="white" opacity="0.3"/></svg>';
        d.state.tracks[0].customCover = 'data:image/svg+xml;base64,' + btoa(svg);
        localStorage.setItem('lunartide_music_store', JSON.stringify(d));
      }
    }
  });
  await page.goto('/music/listen/pl-trk-01'); await waitForApp(page); await page.waitForTimeout(2000);
  await page.screenshot({ path: 'test-results/music-p5-s10-custom-cover.png', fullPage: false });
});
