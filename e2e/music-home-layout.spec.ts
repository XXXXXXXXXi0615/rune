import { test, expect } from '@playwright/test';

const now = Date.now();
const fixtureCover = (color: string, label: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" rx="14" fill="${color}"/><text x="40" y="47" text-anchor="middle" fill="white" font-size="22">${label}</text></svg>`)}`;
const tracks = Array.from({ length: 6 }, (_, index) => ({
  id: `home-track-${index + 1}`,
  title: ['月光緩流', '潮聲散步', '午後留白', '琥珀雨', '夜航', '薄荷風'][index],
  displayName: ['月光緩流', '潮聲散步', '午後留白', '琥珀雨', '夜航', '薄荷風'][index],
  artist: ['LUNARIS', '理', 'Moon Archive', 'LUNARIS', 'Local Session', '理'][index],
  fileName: `track-${index + 1}.mp3`, fileSize: 1024, fileType: 'audio/mpeg', assetId: '',
  duration: 180 + index * 17, createdAt: now - index * 86400000,
  ...(index === 0 ? { embeddedCover: fixtureCover('#5b9f93', 'E') } : {}),
  ...(index > 0 && index < 5 ? { customCover: fixtureCover(['', '#c88764', '#7d83b4', '#c6a05f', '#688d7b'][index], String(index)) } : {}),
}));

const musicSeed = { state: {
  tracks, currentTrackId: tracks[0].id, volume: .72, shuffle: false, loopMode: 'off', favorites: [tracks[0].id, tracks[2].id],
  playHistory: [
    { trackId: tracks[0].id, lastPlayedAt: new Date(now).toISOString(), playCount: 8 },
    { trackId: tracks[1].id, lastPlayedAt: new Date(now - 3600000).toISOString(), playCount: 4 },
  ], playbackSource: { type: 'library' }, recentlyPlayed: [],
  playlists: [
    { id: 'playlist-a', name: '慢潮收藏', description: '適合留白的聲音', customCover: fixtureCover('#856c9f', 'P'), trackIds: tracks.slice(0, 4).map(track => track.id), createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() },
    { id: 'playlist-b', name: '夜間航線', description: '夜裡的本地播放清單', trackIds: tracks.slice(3).map(track => track.id), createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() },
  ],
}, version: 0 };

const appSeed = { state: {
  auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: true },
  language: 'zh-TW', userName: '理', profile: { displayName: '理', status: '', bio: '', avatarInitial: '理', avatarColor: 'user' },
  todos: [], conversations: [], messages: [], memoryEntries: [], partner: { name: 'LUNARIS' },
}, version: 0 };

let consoleErrors: string[] = [];
let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  pageErrors = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(({ musicSeed, appSeed }) => {
    (window as any).__musicPhase2aUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as any).__musicPhase2aUnhandled.push(event.reason instanceof Error ? event.reason.message : String(event.reason));
    });
    localStorage.setItem('lunartide_music_store', JSON.stringify(musicSeed));
    localStorage.setItem('lunartide_data', JSON.stringify(appSeed));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.07.18');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
  }, { musicSeed, appSeed });
});

test.afterEach(async ({ page }) => {
  const unhandled = await page.evaluate(() => (window as any).__musicPhase2aUnhandled || []).catch(() => []);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(unhandled).toEqual([]);
});

async function dismissUpdateCenter(page: import('@playwright/test').Page) {
  await page.locator('#pre-splash').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
  await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 1500 }).catch(() => {});
}

async function readCalibrationProof(page: import('@playwright/test').Page) {
  return page.evaluate(async () => {
    const { selectAgentDisplayName, useAppStore } = await import('/src/store/useAppStore.ts');
    const canonicalRuneName = selectAgentDisplayName(useAppStore.getState().partner);
    const avatarRects = [...document.querySelectorAll('.rune-room__avatar > .capsule-avatar')].map((node) => {
      const rect = node.getBoundingClientRect(); return { width: rect.width, height: rect.height };
    });
    const controls = [...document.querySelectorAll('.rune-room__controls button')].map((node) => {
      const rect = node.getBoundingClientRect(); return { width: rect.width, height: rect.height };
    });
    const player = getComputedStyle(document.querySelector('.rune-room__player')!);
    const play = getComputedStyle(document.querySelector('.rune-room__play')!);
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      avatarRects,
      controls,
      hasCanonicalRuneAvatar: document.querySelector('.rune-room__avatar--rune .capsule-avatar')?.getAttribute('aria-label') === canonicalRuneName,
      hasLegacyRuneCrop: Boolean(document.querySelector('.rune-room__rune-crop')),
      playerBorder: player.borderTopWidth,
      playerBackdrop: player.backdropFilter || player.getPropertyValue('-webkit-backdrop-filter'),
      playBorder: play.borderTopWidth,
    };
  });
}

test('desktop /music is Rune Listening Room without duplicate player or global pet', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/music');
  await dismissUpdateCenter(page);
  await expect(page.getByRole('heading', { name: 'Rune 共聽室', exact: true })).toBeVisible();
  await expect(page.getByTestId('rune-listening-room')).toBeVisible();
  await expect(page.getByTestId('dual-avatar-stage')).toBeVisible();
  await expect(page.locator('.music-studio')).toHaveCount(0);
  await expect(page.getByText('月光緩流', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.music-desktop-player')).toHaveCount(0);
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
  await expect(page.locator('.lm-nav')).toBeHidden();
  const geometry = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  expect(geometry.scrollWidth).toBe(geometry.clientWidth);
  const proof = await readCalibrationProof(page);
  expect(proof.avatarRects).toHaveLength(2);
  expect(proof.avatarRects.every((avatar) => avatar.width >= 112 && avatar.width <= 136 && avatar.height === avatar.width)).toBe(true);
  expect(proof.controls.every((control) => control.width >= 44 && control.height >= 44)).toBe(true);
  expect(proof.hasCanonicalRuneAvatar).toBe(true);
  expect(proof.hasLegacyRuneCrop).toBe(false);
  expect(proof.playerBorder).toBe('1px');
  expect(proof.playerBackdrop).not.toBe('none');
  expect(proof.playBorder).toBe('1px');
  await page.screenshot({ path: 'artifacts/music-playlist-studio-desktop-light.png', fullPage: true });
});

test('390px keeps Listening Room and three-item music navigation without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/music');
  await dismissUpdateCenter(page);
  await expect(page.getByTestId('rune-listening-room')).toBeVisible();
  await expect(page.locator('.lm-mini')).toHaveCount(0);
  await expect(page.locator('.lm-nav')).toBeVisible();
  await expect(page.locator('.lm-nav__btn')).toHaveCount(3);
  await expect(page.locator('.mobile-tab-bar, .mobile-dock-reveal')).toHaveCount(0);
  await expect(page.locator('.music-desktop-player')).toBeHidden();
  const geometry = await page.evaluate(() => {
    const app = document.querySelector<HTMLElement>('#app')!.getBoundingClientRect();
    const dock = document.querySelector<HTMLElement>('.lm-nav')!.getBoundingClientRect();
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      dockBottomGap: app.bottom - dock.bottom,
    };
  });
  expect(geometry.scrollWidth).toBe(geometry.clientWidth);
  expect(geometry.dockBottomGap).toBeGreaterThanOrEqual(0);
  expect(geometry.dockBottomGap).toBeLessThanOrEqual(8);
  const proof = await readCalibrationProof(page);
  expect(proof.avatarRects.every((avatar) => avatar.width >= 96 && avatar.width <= 120 && avatar.height === avatar.width)).toBe(true);
  expect(proof.controls.every((control) => control.width >= 44 && control.height >= 44)).toBe(true);
  await page.screenshot({ path: 'artifacts/music-playlist-studio-mobile-390.png', fullPage: true });
});

test('library categories and deep routes resolve', async ({ page }) => {
  await page.goto('/music');
  await dismissUpdateCenter(page);
  await page.goto('/music/library');
  await dismissUpdateCenter(page);
  await expect(page.getByTestId('music-library')).toBeVisible();
  await expect(page.getByPlaceholder('搜尋歌曲或藝人')).toBeVisible();
  await expect(page.getByText('最近播放', { exact: true })).toBeVisible();
  await expect(page.getByText('收藏', { exact: true })).toBeVisible();
  await expect(page.getByText('最近加入', { exact: true })).toBeVisible();
  await page.goto('/music/recent');
  await expect(page.getByTestId('music-library')).toBeVisible();
  await page.goto('/music/search');
  await expect(page.getByPlaceholder('搜尋歌曲或藝人')).toBeVisible();
  await page.goto('/music/playlists');
  await expect(page.getByText('慢潮收藏', { exact: true })).toBeVisible();
});

for (const viewport of [{ width: 360, height: 800 }, { width: 430, height: 932 }]) {
  test(`${viewport.width}px Listening Room stays contained`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/music');
    await dismissUpdateCenter(page);
    const proof = await readCalibrationProof(page);
    expect(proof.overflow).toBe(0);
    expect(proof.avatarRects.every((avatar) => avatar.width >= 96 && avatar.width <= 120 && avatar.height === avatar.width)).toBe(true);
    expect(proof.controls.every((control) => control.width >= 44 && control.height >= 44)).toBe(true);
  });
}

test('reduced motion disables nuzzle and authenticated routes remain Companion-free', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/music');
  await dismissUpdateCenter(page);
  const animation = await page.locator('.rune-room__avatar--user').evaluate((node) => getComputedStyle(node).animationName);
  expect(animation).toBe('none');
  await page.goto('/');
  await dismissUpdateCenter(page);
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
});

test('opening rebuilt Music surfaces does not rewrite persisted domain data', async ({ page }) => {
  const project = (state: any) => ({ tracks: state.tracks, playlists: state.playlists, favorites: state.favorites, playHistory: state.playHistory, currentTrackId: state.currentTrackId, playbackSource: state.playbackSource, volume: state.volume, shuffle: state.shuffle, loopMode: state.loopMode });
  const spaNavigate = async (path: string) => {
    await page.evaluate((nextPath) => {
      history.pushState({}, '', nextPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, path);
    await expect(page).toHaveURL(new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
  };
  await page.goto('/music');
  await dismissUpdateCenter(page);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_music_store') || '{}').state);
  await spaNavigate('/music/library');
  await expect(page.getByTestId('music-library')).toBeVisible();
  await spaNavigate('/music/playlists');
  await expect(page.getByText('慢潮收藏', { exact: true })).toBeVisible();
  await spaNavigate('/music/recent');
  await expect(page.getByTestId('music-library')).toBeVisible();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_music_store') || '{}').state);
  expect(project(after)).toEqual(project(before));
});
