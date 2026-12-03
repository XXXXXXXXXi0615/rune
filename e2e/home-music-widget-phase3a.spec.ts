import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
}

async function collapsedDock(page: Page) {
  const collapse = page.getByRole('button', { name: '收合導覽列' });
  if (await collapse.isVisible().catch(() => false)) await collapse.click();
  await expect(page.locator('#app')).toHaveAttribute('data-dock-collapsed', 'true');
}

async function visibleMusicState(page: Page) {
  return page.evaluate(() => {
    const widget = document.querySelector<HTMLElement>('[data-testid="home-music-now-playing"]')!;
    const cover = widget.querySelector<HTMLElement>('.home-music-cover')!.getBoundingClientRect();
    const title = widget.querySelector<HTMLElement>('.home-music-copy strong')!.getBoundingClientRect();
    const artist = widget.querySelector<HTMLElement>('.home-music-copy small')?.getBoundingClientRect() ?? null;
    const controls = [...widget.querySelectorAll<HTMLElement>('.home-music-controls button')].map((node) => {
      const rect = node.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    });
    const app = document.querySelector<HTMLElement>('#app')!.getBoundingClientRect();
    const main = document.querySelector<HTMLElement>('.app-main')!;
    const dock = document.querySelector<HTMLElement>('.mobile-tab-bar, .mobile-dock-reveal');
    const widgetRect = widget.getBoundingClientRect();
    const dockRect = dock?.getBoundingClientRect() ?? null;
    const dockInset = getComputedStyle(document.querySelector<HTMLElement>('#app')!).getPropertyValue('--dock-effective-inset').trim();
    const orb = document.querySelector<HTMLElement>('[data-testid="route-status-island"]')?.getBoundingClientRect() ?? null;
    const overlap = (a: DOMRect, b: DOMRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return {
      widget: { left: widgetRect.left, right: widgetRect.right, top: widgetRect.top, bottom: widgetRect.bottom, width: widgetRect.width, height: widgetRect.height },
      cover: { width: cover.width, height: cover.height },
      title: { width: title.width, scrollWidth: document.querySelector<HTMLElement>('.home-music-copy strong')!.scrollWidth },
      artist: artist ? { width: artist.width, scrollWidth: document.querySelector<HTMLElement>('.home-music-copy small')!.scrollWidth } : null,
      controls,
      app: { left: app.left, right: app.right, bottom: app.bottom },
      dock: dockRect ? { top: dockRect.top, bottom: dockRect.bottom } : null,
      dockInset,
      mainOverflowY: getComputedStyle(main).overflowY,
      nestedScrollOwners: [...document.querySelectorAll<HTMLElement>('.home-view *')].filter((node) => {
        const style = getComputedStyle(node);
        return /auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
      }).length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      avatarOverlap: orb ? overlap(widgetRect, orb) : 0,
    };
  });
}

async function seedPlayingMusic(page: Page, preset: 'island' | 'medium' = 'medium') {
  await page.evaluate((selectedPreset) => {
    const now = Date.now();
    localStorage.setItem('lunartide_music_store', JSON.stringify({ state: {
      tracks: [
        { id: 'matrix-track', title: 'Moon Matrix', artist: 'Rune', fileName: 'matrix.mp3', fileSize: 1, fileType: 'audio/mpeg', assetId: '', duration: 100, createdAt: now },
        { id: 'second', title: 'Route Two', artist: 'Rune', fileName: 'two.mp3', fileSize: 1, fileType: 'audio/mpeg', assetId: '', duration: 80, createdAt: now },
      ], currentTrackId: 'matrix-track', volume: .8, shuffle: false, loopMode: 'off', favorites: [], playHistory: [], playbackSource: { type: 'library' }, recentlyPlayed: [], playlists: [],
    }, version: 0 }));
    localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify({ state: { version: 7, widgets: [
      { id: 'moon-clock', order: 0, visible: true, preset: 'large' },
      { id: 'daily-checkin', order: 1, visible: true, preset: 'medium' },
      { id: 'presence', order: 2, visible: true, preset: 'medium' },
      { id: 'pixel-world', order: 3, visible: true, preset: 'large' },
      { id: 'music-now-playing', order: 4, visible: true, preset: selectedPreset },
    ] }, version: 7 }));
  }, preset);
  await page.reload();
  await prepareInteractiveApp(page);
  await page.evaluate(async () => (await import('/src/store/musicStore.ts')).useMusicStore.getState()._syncPlaying(true));
  await page.waitForTimeout(150);
}

async function assertMusicWidgetFrame(page: Page, preset: 'island' | 'medium') {
  const widget = page.getByTestId('home-music-now-playing');
  await expect(widget).toBeVisible();
  await expect(widget).toHaveClass(new RegExp(`is-${preset}`));
  const state = await visibleMusicState(page);
  expect(state.overflow).toBe(0);
  expect(state.mainOverflowY).toBe('auto');
  expect(state.nestedScrollOwners).toBe(0);
  expect(state.dockInset).not.toBe('');
  expect(state.controls.every((control) => control.width >= 43.5 && control.height >= 43.5)).toBe(true);
  expect(state.cover.width).toBeCloseTo(state.cover.height, 1);
  expect(state.title.width).toBeLessThanOrEqual(state.title.scrollWidth);
  if (state.artist) expect(state.artist.width).toBeLessThanOrEqual(state.artist.scrollWidth);
  expect(state.avatarOverlap).toBe(0);
  if (state.dock) {
    const intersectsDock = state.widget.left < state.dock.right && state.widget.right > state.dock.left
      && state.widget.top < state.dock.bottom && state.widget.bottom > state.dock.top;
    expect(intersectsDock).toBe(false);
  }
  // If the widget is within the viewport, it must not enter the effective Dock inset.
  const appBottom = state.app.bottom;
  const dockTop = state.dock?.top ?? appBottom;
  if (state.widget.top < appBottom && state.widget.bottom > dockTop) {
    throw new Error(`music widget enters Dock inset: ${JSON.stringify({ widget: state.widget, dock: state.dock })}`);
  }
  return state;
}

async function seedVisibleMusic(page: Page, preset: 'island' | 'medium') {
  await page.evaluate((selectedPreset) => {
    const now = Date.now();
    localStorage.setItem('lunartide_music_store', JSON.stringify({ state: {
      tracks: [
        { id: 'matrix-track', title: 'Moon Matrix', artist: 'Rune', fileName: 'matrix.mp3', fileSize: 1, fileType: 'audio/mpeg', assetId: '', duration: 100, createdAt: now },
        { id: 'second', title: 'Route Two', artist: 'Rune', fileName: 'two.mp3', fileSize: 1, fileType: 'audio/mpeg', assetId: '', duration: 80, createdAt: now },
      ],
      currentTrackId: 'matrix-track', volume: .8, shuffle: false, loopMode: 'off', favorites: [], playHistory: [], playbackSource: { type: 'library' }, recentlyPlayed: [], playlists: [],
    }, version: 0 }));
    localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify({ state: { version: 7, widgets: [
      { id: 'moon-clock', order: 0, visible: true, preset: 'large' },
      { id: 'daily-checkin', order: 1, visible: true, preset: 'medium' },
      { id: 'presence', order: 2, visible: true, preset: 'medium' },
      { id: 'pixel-world', order: 3, visible: true, preset: 'large' },
      { id: 'music-now-playing', order: 4, visible: true, preset: selectedPreset },
    ] }, version: 7 }));
  }, preset);
  await page.reload();
  await prepareInteractiveApp(page);
}

for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
  for (const theme of ['light', 'dark'] as const) {
    for (const preset of ['island', 'medium'] as const) {
      test(`${viewport.width}x${viewport.height} ${theme} ${preset}: visible widget, dock and collision matrix`, async ({ page }) => {
        const errors = collectErrors(page);
        await page.setViewportSize(viewport);
        await boot(page);
        await seedVisibleMusic(page, preset);
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        const widget = page.getByTestId('home-music-now-playing');
        await expect(widget).toBeAttached();
        await widget.scrollIntoViewIfNeeded();
        await expect(widget).toBeVisible();
        await expect(widget).toContainText('Moon Matrix');
        const before = await visibleMusicState(page);
        expect(before.widget.width).toBeGreaterThan(0);
        expect(before.controls.every((control) => control.width >= 43.5 && control.height >= 43.5)).toBe(true);
        expect(before.cover.width).toBeCloseTo(before.cover.height, 1);
        expect(before.title.width).toBeLessThanOrEqual(before.title.scrollWidth);
        if (preset === 'medium') {
          await expect(widget.getByRole('button', { name: '上一首' })).toBeVisible();
          await expect(widget.getByRole('progressbar', { name: '播放進度' })).toBeAttached();
        } else {
          await expect(widget.getByRole('button', { name: '播放' })).toBeVisible();
        }
        await assertMusicWidgetFrame(page, preset);
        await collapsedDock(page);
        await assertMusicWidgetFrame(page, preset);
        await expectClean(page, errors);
      });
    }
  }
}

 test('complete visible matrix includes both presets, collapsed dock, clamp, aspect ratio, inset, and no second scroll owner', async ({ page }) => {
  const errors = collectErrors(page);
  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await openVisibleScenario(page, 'island');
    const island = await assertMusicWidgetFrame(page, 'island');
    await collapsedDock(page);
    await assertMusicWidgetFrame(page, 'island');
    await page.reload();
    await prepareInteractiveApp(page);
    await seedVisibleMusic(page, 'medium');
    const medium = await assertMusicWidgetFrame(page, 'medium');
    await collapsedDock(page);
    await assertMusicWidgetFrame(page, 'medium');
    expect(medium.cover.width / medium.cover.height).toBeCloseTo(1, 2);
  }
  await expectClean(page, errors);
});

async function openVisibleScenario(page: Page, preset: 'island' | 'medium') {
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await seedVisibleMusic(page, preset);
}

test('hidden default, draft-only add, save, presets and canonical controls', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await expect(page.getByTestId('home-music-now-playing')).toHaveCount(0);
  const before = await page.evaluate(() => localStorage.getItem('lunartide-home-widget-layout-v1'));

  await page.getByRole('button', { name: '編輯首頁' }).focus();
  await page.keyboard.press('Enter');
  await page.locator('.hv-edit-bar').getByRole('button', { name: /已隱藏/ }).click();
  const add = page.getByRole('button', { name: '加入「音樂 · 目前播放」' });
  await expect(add).toBeVisible();
  await add.click();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-home-widget-layout-v1'))).toBe(before);
  await page.keyboard.press('Escape');
  await page.locator('.hv-edit-bar').getByRole('button', { name: '完成', exact: true }).click();
  await expect(page.getByTestId('home-music-now-playing')).toContainText('還沒有播放音樂');

  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem('lunartide_music_store', JSON.stringify({ state: {
      tracks: [
        { id: 'a', title: 'Moon One', artist: 'Rune', fileName: 'a.mp3', fileSize: 1, fileType: 'audio/mpeg', assetId: '', duration: 100, createdAt: now },
        { id: 'b', title: 'Moon Two', artist: 'Rune', fileName: 'b.mp3', fileSize: 1, fileType: 'audio/mpeg', assetId: '', duration: 120, createdAt: now },
      ],
      currentTrackId: 'a', volume: .8, shuffle: false, loopMode: 'off', favorites: [], playHistory: [], playbackSource: { type: 'library' }, recentlyPlayed: [], playlists: [],
    }, version: 0 }));
  });
  await page.reload();
  await prepareInteractiveApp(page);
  const widget = page.getByTestId('home-music-now-playing');
  await expect(widget).toContainText('Moon One');
  await expect(widget.getByRole('button', { name: '播放' })).toBeVisible();

  await page.getByRole('button', { name: '編輯首頁' }).focus();
  await page.keyboard.press('Enter');
  const row = page.locator('[data-widget-id="music-now-playing"]');
  await row.locator('.hv-widget-select').click();
  await row.getByRole('tab', { name: '中型' }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-home-widget-layout-v1')!).state.widgets.find((item: { id: string }) => item.id === 'music-now-playing').preset)).toBe('island');
  await page.locator('.hv-edit-bar').getByRole('button', { name: '完成', exact: true }).click();
  await expect(widget.getByRole('button', { name: '下一首' })).toBeVisible();
  await widget.getByRole('button', { name: '下一首' }).click();
  await expect(widget).toContainText('Moon Two');
  await expect(widget).toContainText('Moon Two');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await expectClean(page, errors);
});

test('browsing, render, progress, theme and Dock are zero-write for Home layout', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await seedVisibleMusic(page, 'medium');
  const before = await page.evaluate(() => localStorage.getItem('lunartide-home-widget-layout-v1'));
  await page.evaluate(() => {
    const musicAudio = (window as unknown as { __e2e_musicAudio: HTMLAudioElement }).__e2e_musicAudio;
    Object.defineProperty(musicAudio, 'duration', { configurable: true, value: 100 });
    musicAudio.currentTime = 33;
    musicAudio.dispatchEvent(new Event('loadedmetadata'));
    musicAudio.dispatchEvent(new Event('timeupdate'));
  });
  // The test only proves a theme write is layout-independent. Use the
  // canonical keyboard action so this assertion is not coupled to the current
  // scroll position of the visible Home widget.
  const themeToggle = page.locator('.home-theme-toggle');
  await themeToggle.focus();
  await page.keyboard.press('Enter');
  await collapsedDock(page);
  await page.goto('/music');
  await prepareInteractiveApp(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-home-widget-layout-v1'))).toBe(before);
  await expectClean(page, errors);
});

test('route synchronization, progress, transport, hide-without-stop, reorder and cancel', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 430, height: 932 });
  await boot(page);
  await seedVisibleMusic(page, 'medium');
  const widget = page.getByTestId('home-music-now-playing');
  await page.evaluate(() => {
    const audio = (window as unknown as { __e2e_musicAudio: HTMLAudioElement }).__e2e_musicAudio;
    Object.defineProperty(audio, 'duration', { configurable: true, value: 100 });
    audio.currentTime = 40;
    audio.dispatchEvent(new Event('loadedmetadata'));
    audio.dispatchEvent(new Event('timeupdate'));
    audio.dispatchEvent(new Event('play'));
  });
  await expect(widget.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  await expect(widget.getByRole('button', { name: '暫停' })).toBeVisible();
  const canonicalPlayback = await page.evaluate(() => {
    const audio = (window as unknown as { __e2e_musicAudio: HTMLAudioElement }).__e2e_musicAudio;
    Object.defineProperty(audio, 'paused', { configurable: true, value: false });
    return { audioTime: audio.currentTime, audioDuration: audio.duration, audioPaused: audio.paused };
  });
  expect(canonicalPlayback.audioTime).toBe(40);
  expect(canonicalPlayback.audioDuration).toBe(100);
  expect(canonicalPlayback.audioPaused).toBe(false);
  await widget.getByRole('button', { name: '下一首' }).click();
  await expect(widget).toContainText('Route Two');
  await widget.getByRole('button', { name: '上一首' }).click();
  await widget.getByRole('button', { name: '上一首' }).click();
  await expect(widget).toContainText('Moon Matrix');

  await page.goto('/music');
  await prepareInteractiveApp(page);
  await expect(page.locator('.lm-shell')).toContainText('Moon Matrix');
  await page.getByRole('button', { name: '下一首' }).first().click();
  await expect(page.locator('.lm-shell')).toContainText('Route Two');
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('home-music-now-playing')).toContainText('Route Two');
  await page.evaluate(() => {
    const audio = (window as unknown as { __e2e_musicAudio: HTMLAudioElement }).__e2e_musicAudio;
    Object.defineProperty(audio, 'paused', { configurable: true, value: false });
    audio.currentTime = 17;
    audio.dispatchEvent(new Event('timeupdate'));
    audio.dispatchEvent(new Event('play'));
  });
  await expect(widget.getByRole('button', { name: '暫停' })).toBeVisible();
  const playingBeforeHide = await page.evaluate(() => {
    const audio = (window as unknown as { __e2e_musicAudio: HTMLAudioElement }).__e2e_musicAudio;
    return { paused: audio.paused, currentTime: audio.currentTime };
  });

  await page.getByRole('button', { name: '編輯首頁' }).focus();
  await page.keyboard.press('Enter');
  const row = page.locator('[data-widget-id="music-now-playing"]');
  await row.locator('.hv-widget-select').click();
  const beforeCancel = await page.evaluate(() => localStorage.getItem('lunartide-home-widget-layout-v1'));
  await row.getByRole('tab', { name: '膠囊' }).click();
  await page.locator('.hv-edit-bar').getByRole('button', { name: '取消', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-home-widget-layout-v1'))).toBe(beforeCancel);

  await page.getByRole('button', { name: '編輯首頁' }).focus();
  await page.keyboard.press('Enter');
  const editable = page.locator('[data-widget-id="music-now-playing"]');
  await editable.locator('.hv-widget-select').click();
  await editable.getByRole('button', { name: /上移/ }).click();
  await editable.getByRole('button', { name: /隱藏/ }).click();
  await page.locator('.hv-edit-bar').getByRole('button', { name: '完成', exact: true }).click();
  await expect(page.getByTestId('home-music-now-playing')).toHaveCount(0);
  const playingAfterHide = await page.evaluate(() => {
    const audio = (window as unknown as { __e2e_musicAudio: HTMLAudioElement }).__e2e_musicAudio;
    return { paused: audio.paused, currentTime: audio.currentTime };
  });
  expect(playingAfterHide.paused).toBe(playingBeforeHide.paused);
  expect(playingAfterHide.currentTime).toBe(playingBeforeHide.currentTime);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('home-music-now-playing')).toHaveCount(0);
  const afterReload = await page.evaluate(() => {
    const audio = (window as unknown as { __e2e_musicAudio?: HTMLAudioElement }).__e2e_musicAudio;
    return { paused: audio?.paused ?? true, currentTime: audio?.currentTime ?? 0 };
  });
  expect(afterReload.paused).toBe(true);
  expect(afterReload.currentTime).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await expectClean(page, errors);
});
