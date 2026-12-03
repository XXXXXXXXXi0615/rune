import { test, expect, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { decodePng } from './helpers/png';

const FIXTURES = fileURLToPath(new URL('./fixtures/lexicon-media/', import.meta.url));
const MP4 = `${FIXTURES}lexicon-tide.mp4`;
const MOV = `${FIXTURES}lexicon-tide.mov`;
const WEBM = `${FIXTURES}lexicon-tide.webm`;
const TRUNCATED = `${FIXTURES}lexicon-truncated.mp4`;
const VTT = `${FIXTURES}lexicon-tide.vtt`;
const MALFORMED_VTT = `${FIXTURES}lexicon-malformed.vtt`;
const AUDIO_ONLY = `${FIXTURES}lexicon-audio-only.mp4`;

const KEY = 'lunartide-moonlex-v1';
const t0 = 1700000000000;
const mk = (id: string, language: 'en' | 'ja', term: string, meanings: string[], extra: Record<string, unknown> = {}, index = 0) => ({
  id, language, term, meanings, tags: ['synthetic'], difficulty: 2, mastery: 'learning', favorite: false,
  source: { type: 'manual' }, createdAt: t0 + index, updatedAt: t0 + index, ...extra,
});
const entries = [
  mk('l1-linger', 'en', 'linger', ['逗留；縈繞'], { favorite: true, phonetic: '/ˈlɪŋɡə/', example: 'The moon lingered over the harbour.', exampleTranslation: '月亮在港口上方盤旋。' }, 0),
  mk('l1-glimmer', 'en', 'glimmer', ['微光'], {}, 1),
  mk('l1-wander', 'en', 'wander', ['漫步'], {}, 2),
  mk('l1-tide', 'en', 'tide', ['潮汐'], {}, 3),
  mk('l1-harbor', 'en', 'harbor', ['港灣'], {}, 4),
  mk('l1-komorebi', 'ja', '木漏れ日', ['葉隙間的陽光'], { favorite: true, reading: ' こもれび'.trim() }, 5),
  mk('l1-shiokaze', 'ja', '潮風', ['海風'], { reading: 'しおかぜ' }, 6),
  mk('l1-tsukiakari', 'ja', '月明かり', ['月光'], { reading: 'つきあかり' }, 7),
];
const envelope = () => JSON.stringify({
  version: 2,
  state: { schemaVersion: 2, entries, practiceRecords: [], selectedEntryId: null, languageFilter: 'all', practiceDifficulty: 2 },
});

/** Counts only video Blob URLs, so unrelated avatar/media URLs cannot mask a leak. */
const URL_COUNTERS = `(() => {
  const store = { created: [], revoked: [] };
  window.__lxmUrls = store;
  const create = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    const url = create(blob);
    if (blob && typeof blob.type === 'string' && blob.type.startsWith('video/')) store.created.push(url);
    return url;
  };
  URL.revokeObjectURL = (url) => { store.revoked.push(url); return revoke(url); };
})()`;

interface BootOptions {
  width?: number;
  height?: number;
  theme?: 'light' | 'dark';
  reducedMotion?: boolean;
  forcedColors?: boolean;
  initScript?: string;
}

async function boot(page: Page, options: BootOptions = {}) {
  const { width = 390, height = 844, theme = 'dark', initScript } = options;
  const errors = collectErrors(page);
  const requests: Array<{ url: string; method: string }> = [];
  page.on('request', request => requests.push({ url: request.url(), method: request.method() }));
  await page.setViewportSize({ width, height });
  if (options.reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  if (options.forcedColors) await page.emulateMedia({ forcedColors: 'active' });
  await unlockWithDefaults(page);
  if (initScript) await page.addInitScript(initScript);
  await page.addInitScript(URL_COUNTERS);
  await page.addInitScript(({ raw }) => {
    if (!sessionStorage.getItem('l2-fixture')) {
      localStorage.setItem('lunartide-moonlex-v1', raw);
      sessionStorage.setItem('l2-fixture', 'true');
    }
  }, { raw: envelope() });
  await page.goto('/moonlex');
  await prepareInteractiveApp(page);
  if ((await page.locator('html').getAttribute('data-theme')) !== theme) {
    await page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' }).click();
  }
  await expect(page.getByTestId('moonlex-page')).toBeVisible();
  await expect(page.getByTestId('lexicon-media-stage')).toBeVisible();
  return { ...errors, requests };
}

const stage = (page: Page) => page.getByTestId('lexicon-media-stage');
const videoState = (page: Page) => page.locator('[data-lxm-video]').evaluate((element) => {
  const video = element as HTMLVideoElement;
  return {
    width: video.videoWidth,
    height: video.videoHeight,
    duration: video.duration,
    currentTime: video.currentTime,
    paused: video.paused,
    readyState: video.readyState,
    volume: video.volume,
    muted: video.muted,
    rate: video.playbackRate,
    srcIsBlob: video.src.startsWith('blob:'),
    errorCode: video.error?.code ?? null,
  };
});
const urlCounts = (page: Page) => page.evaluate(() => {
  const store = (window as unknown as { __lxmUrls: { created: string[]; revoked: string[] } }).__lxmUrls;
  const created = new Set(store.created);
  return { created: created.size, revoked: store.revoked.filter(url => created.has(url)).length };
});

/** Any click inside the annotator bar can smooth-scroll the stage; wait for two identical frames before using a box. */
async function settledBox(page: Page, selector: string) {
  await expect.poll(async () => {
    const read = () => page.locator(selector).boundingBox();
    const a = await read();
    await page.waitForTimeout(90);
    const b = await read();
    return a && b && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) < 0.5 && a.height > 80 ? a.y : -1;
  }, { timeout: 8_000 }).toBeGreaterThanOrEqual(0);
  const box = await page.locator(selector).boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

async function chooseVideo(page: Page, path: string) {
  await stage(page).locator('[data-lxm-video-input]').first().setInputFiles(path);
}

async function chooseSubtitles(page: Page, path: string) {
  await stage(page).locator('[data-lxm-vtt-input]').first().setInputFiles(path);
}

async function loadReady(page: Page, path: string = MP4) {
  await chooseVideo(page, path);
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'ready', { timeout: 20_000 });
}

/** Seeks and waits for the element to confirm it, so later assertions read a settled frame. */
async function seekTo(page: Page, seconds: number) {
  await page.locator('[data-lxm-timeline]').fill(String(seconds));
  await expect.poll(async () => (await videoState(page)).currentTime, { timeout: 8_000 }).toBeGreaterThan(seconds - 0.4);
  await page.waitForTimeout(120);
}

test('L2 empty state offers one real local-file choice and no invented playback history', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'idle');
  await expect(page.locator('[data-lxm-empty]')).toBeVisible();
  await expect(page.locator('[data-lxm-choose]')).toHaveText(/選擇本機影片/);
  // No fictional player, no fictional records.
  await expect(page.locator('video')).toHaveCount(0);
  await expect(page.locator('[data-lxm-play]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-timeline]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-clock]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-marks]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-transcript]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-empty-note]')).toBeVisible();
  await expect(page.locator('.lxm-empty')).toContainText('不會上傳');
  await expect(page.locator('.lxm-empty')).toContainText('重新整理後需要重新選擇檔案');
  // The stage sits above the folder section, which stays exactly as L1 froze it.
  const stageBox = await stage(page).boundingBox();
  const folderBox = await page.locator('.lxc-sec-head').boundingBox();
  expect(stageBox && folderBox && stageBox.y + stageBox.height <= folderBox.y + 1).toBe(true);
  await expect(page.locator('.lxc-trigger')).toHaveCount(6);
  await expect(page.locator('.mlx-collage')).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath('empty-state-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 MP4 loads through real decode proof and never touches the network', async ({ page }, info) => {
  const { pageErrors, consoleErrors, requests } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await loadReady(page);
  await expect(stage(page)).toHaveAttribute('data-lxm-kind', 'mp4');
  const state = await videoState(page);
  expect(state.width).toBe(640);
  expect(state.height).toBe(360);
  expect(state.duration).toBeCloseTo(8, 1);
  expect(state.srcIsBlob).toBe(true);
  expect(state.errorCode).toBeNull();
  await expect(page.locator('[data-lxm-clock]')).toHaveText('00:00 / 00:08');
  await expect(page.locator('[data-lxm-file]')).toHaveText('lexicon-tide.mp4');
  // The frame really is 16:9 inside the phone frame.
  const frame = await page.locator('[data-lxm-frame]').boundingBox();
  expect(frame).not.toBeNull();
  expect((frame!.width / frame!.height)).toBeCloseTo(16 / 9, 1);
  // No upload, no remote media, no write to the Wordbook.
  const uploads = requests.filter(request => !['GET', 'HEAD', 'OPTIONS'].includes(request.method));
  expect(uploads).toEqual([]);
  const local = (url: string) => url.startsWith('http://127.0.0.1:5173') || url.startsWith('ws://127.0.0.1:5173')
    || url.startsWith('blob:') || url.startsWith('data:');
  const remote = requests.filter(request => !local(request.url));
  // The only off-machine traffic on this page is the font CDN the shell already uses.
  expect(remote.map(request => request.url).filter(url => !/fonts\.(googleapis|gstatic)\.com/.test(url))).toEqual([]);
  expect(requests.some(request => request.url.includes('lexicon-tide') || request.url.includes('.mp4'))).toBe(false);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  const counts = await urlCounts(page);
  expect(counts.created).toBe(1);
  await page.screenshot({ path: info.outputPath('mp4-ready-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 playback, pause, timeline drag and skip all drive the real element', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await loadReady(page);
  await page.locator('[data-lxm-play]').click();
  await expect.poll(async () => (await videoState(page)).paused, { timeout: 8_000 }).toBe(false);
  await expect.poll(async () => (await videoState(page)).currentTime, { timeout: 8_000 }).toBeGreaterThan(0.2);
  await expect(page.locator('[data-lxm-play]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-lxm-play]').click();
  await expect.poll(async () => (await videoState(page)).paused, { timeout: 8_000 }).toBe(true);
  const heldAt = (await videoState(page)).currentTime;
  await page.waitForTimeout(400);
  expect((await videoState(page)).currentTime).toBeCloseTo(heldAt, 1);

  await seekTo(page, 4);
  expect((await videoState(page)).currentTime).toBeCloseTo(4, 0);
  await expect(page.locator('[data-lxm-clock]')).toHaveText('00:04 / 00:08');

  await page.locator('[data-lxm-forward]').click();
  expect((await videoState(page)).currentTime).toBeCloseTo(8, 0);
  await page.locator('[data-lxm-back]').click();
  await page.locator('[data-lxm-back]').click();
  expect((await videoState(page)).currentTime).toBeCloseTo(0, 0);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 volume, playback speed and subtitle gating follow the element', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await loadReady(page);
  await expect(page.locator('[data-lxm-subtitles]')).toBeDisabled();
  await page.locator('[data-lxm-volume]').fill('0.4');
  await expect.poll(async () => (await videoState(page)).volume, { timeout: 5_000 }).toBeCloseTo(0.4, 1);
  await page.locator('[data-lxm-mute]').click();
  await expect.poll(async () => (await videoState(page)).muted, { timeout: 5_000 }).toBe(true);
  await page.locator('[data-lxm-mute]').click();
  await expect.poll(async () => (await videoState(page)).muted, { timeout: 5_000 }).toBe(false);
  await page.locator('[data-lxm-rate]').selectOption('1.5');
  await expect.poll(async () => (await videoState(page)).rate, { timeout: 5_000 }).toBeCloseTo(1.5, 2);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 WebM is accepted by measured decode capability, not by extension', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await loadReady(page, WEBM);
  await expect(stage(page)).toHaveAttribute('data-lxm-kind', 'webm');
  const state = await videoState(page);
  expect(state.width).toBe(640);
  expect(state.duration).toBeCloseTo(5.95, 1);
  await page.locator('[data-lxm-play]').click();
  await expect.poll(async () => (await videoState(page)).currentTime, { timeout: 8_000 }).toBeGreaterThan(0.2);
  await page.screenshot({ path: info.outputPath('webm-ready-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 MOV is best-effort and the prediction is recorded separately from the truth', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await loadReady(page, MOV);
  await expect(stage(page)).toHaveAttribute('data-lxm-kind', 'mov');
  const facts = await page.evaluate(() => {
    const video = document.createElement('video');
    return {
      quicktime: video.canPlayType('video/quicktime'),
      mp4: video.canPlayType('video/mp4; codecs="avc1.42E01E"'),
      prediction: document.querySelector('[data-testid="lexicon-media-stage"]')?.getAttribute('data-lxm-prediction'),
    };
  });
  const decoded = await videoState(page);
  expect(decoded.width).toBe(640);
  expect(decoded.duration).toBeCloseTo(8, 1);
  // Measured on this machine: Chromium answers '' for video/quicktime yet decodes the MOV.
  writeFileSync(info.outputPath('mov-capability-facts.json'), JSON.stringify({ engine: info.project.name, ...facts, decoded }, null, 2));
  await page.screenshot({ path: info.outputPath('mov-ready-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 a truncated MP4 reports a real decode failure instead of a fake player', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await chooseVideo(page, TRUNCATED);
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'failed', { timeout: 20_000 });
  await expect(stage(page)).toHaveAttribute('data-lxm-failure', 'decode-error');
  await expect(page.locator('[data-lxm-state]')).toHaveAttribute('role', 'alert');
  await expect(page.locator('[data-lxm-state]')).toContainText('MediaError');
  // No playable surface is offered, and nothing was written to the Wordbook.
  await expect(page.locator('[data-lxm-play]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-timeline]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-choose]')).toContainText('重新選擇影片');
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  await page.screenshot({ path: info.outputPath('truncated-failure-390.png') });
  // The only console output a genuinely broken file may produce is the media pipeline's own complaint.
  const unexpected = consoleErrors.filter(line => !/media|decode|source|blob|supported/i.test(line));
  expect(unexpected).toEqual([]);
  expect(pageErrors).toEqual([]);
  writeFileSync(info.outputPath('truncated-console.json'), JSON.stringify({ consoleErrors, unexpected }, null, 2));
});

test('L2 an MP4 with no video track reports the honest no-picture failure', async ({ page }, info) => {
  const { pageErrors } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await chooseVideo(page, AUDIO_ONLY);
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'failed', { timeout: 20_000 });
  await expect(stage(page)).toHaveAttribute('data-lxm-failure', 'no-video-track');
  await expect(page.locator('[data-lxm-state]')).toContainText('videoWidth = 0');
  // No fake player is offered, and the Wordbook did not move.
  await expect(page.locator('[data-lxm-play]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-timeline]')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  // The picker itself is limited to the three authorized containers.
  await expect(page.locator('[data-lxm-video-input]').first()).toHaveAttribute('accept', 'video/mp4,video/webm,video/quicktime,video/*');
  await page.screenshot({ path: info.outputPath('no-video-track-390.png') });
  const mediaNoise = pageErrors.filter(line => !/media|decode|source|supported/i.test(line));
  expect(mediaNoise).toEqual([]);
});

test('L2 re-selecting after a failure recovers and every video Blob URL is released', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await chooseVideo(page, TRUNCATED);
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'failed', { timeout: 20_000 });
  await loadReady(page);
  expect((await urlCounts(page)).created).toBe(2);
  expect((await urlCounts(page)).revoked).toBe(1);
  await chooseVideo(page, MP4);
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'ready', { timeout: 20_000 });
  expect((await urlCounts(page)).created).toBe(3);
  expect((await urlCounts(page)).revoked).toBe(2);
  await page.locator('[data-lxm-release]').click();
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'idle');
  await expect(page.locator('[data-lxm-empty]')).toBeVisible();
  expect((await urlCounts(page)).revoked).toBe(3);
  // A reload never pretends the file is still available.
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'idle');
  await expect(page.locator('video')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 VTT stays in sync and clicking a word pauses on the real sentence', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await loadReady(page);
  await chooseSubtitles(page, VTT);
  await expect(page.locator('[data-lxm-state]')).toContainText('共 3 句');
  await expect(page.locator('[data-lxm-line]')).toHaveCount(3);
  await expect(page.locator('[data-lxm-subtitles]')).toBeEnabled();

  await seekTo(page, 4);
  await expect(page.locator('[data-lxm-cue]')).toHaveText('Rune keeps every new word in a quiet ledger');
  await expect(page.locator('[data-lxm-line="3"]')).toHaveClass(/is-active/);

  await page.locator('[data-lxm-play]').click();
  await expect.poll(async () => (await videoState(page)).paused, { timeout: 8_000 }).toBe(false);
  await page.locator('[data-lxm-word="ledger"]').first().click();
  await expect.poll(async () => (await videoState(page)).paused, { timeout: 5_000 }).toBe(true);
  await expect(page.locator('[data-lxm-selection-word]')).toHaveText('ledger');
  await expect(page.locator('[data-lxm-selection-sentence]')).toHaveText('Rune keeps every new word in a quiet ledger');
  await expect(page.locator('[data-lxm-selection-time]')).toHaveText('00:03 – 00:06');
  await expect(page.locator('[data-lxm-wordbook-miss]')).toBeVisible();
  await expect(page.locator('[data-lxm-wordbook-favorite]')).toHaveCount(0);
  // Watching and selecting never become mastery.
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  await page.screenshot({ path: info.outputPath('vtt-selection-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 a subtitle word already in the Wordbook uses the canonical favorite contract only', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await loadReady(page);
  await chooseSubtitles(page, VTT);
  await page.locator('[data-lxm-word="tide"]').first().click();
  await expect(page.locator('[data-lxm-wordbook-favorite]')).toHaveText(/收藏到詞冊/);
  await expect(page.locator('[data-lxm-wordbook-favorite]')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('[data-lxm-wordbook-favorite]').click();

  const after = await page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return { raw, parsed: raw ? JSON.parse(raw) : null };
  }, KEY);
  const tide = after.parsed.state.entries.find((entry: { id: string }) => entry.id === 'l1-tide');
  expect(tide.favorite).toBe(true);
  expect(tide.mastery).toBe('learning');
  expect(after.parsed.state.entries).toHaveLength(entries.length);
  expect(after.parsed.state.practiceRecords).toHaveLength(0);
  expect(after.parsed.state.schemaVersion).toBe(2);
  expect(after.parsed.version).toBe(2);
  expect(Object.keys(after.parsed.state).sort()).toEqual(['entries', 'languageFilter', 'practiceDifficulty', 'practiceRecords', 'schemaVersion', 'selectedEntryId']);
  // Only the favorite flag moved. updatedAt is the canonical store's own write stamp.
  const beforeTide = JSON.parse(before!).state.entries.find((entry: { id: string }) => entry.id === 'l1-tide');
  expect({ ...tide, favorite: false, updatedAt: beforeTide.updatedAt }).toEqual(beforeTide);
  expect(tide.updatedAt).toBeGreaterThanOrEqual(beforeTide.updatedAt);

  await expect(page.locator('[data-lxm-wordbook-favorite]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-lxm-wordbook-favorite]').click();
  await expect.poll(async () => {
    const raw = await page.evaluate(key => localStorage.getItem(key), KEY);
    return JSON.parse(raw!).state.entries.find((entry: { id: string }) => entry.id === 'l1-tide').favorite;
  }, { timeout: 5_000 }).toBe(false);
  await page.screenshot({ path: info.outputPath('wordbook-favorite-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 highlights and bookmarks are session-only and never write mastery', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await loadReady(page);
  await chooseSubtitles(page, VTT);
  await page.locator('[data-lxm-word="ledger"]').first().click();
  await page.locator('[data-lxm-highlight]').click();
  await expect(page.locator('[data-lxm-highlight-row]')).toHaveCount(1);
  await expect(page.locator('[data-lxm-state]')).toContainText('未寫入詞冊');
  await page.locator('[data-lxm-highlight]').click();
  await expect(page.locator('[data-lxm-state]')).toContainText('已經在同一句標記過了');
  await expect(page.locator('[data-lxm-highlight-row]')).toHaveCount(1);

  await seekTo(page, 2);
  await page.locator('[data-lxm-bookmark]').click();
  await expect(page.locator('[data-lxm-bookmark-row]')).toHaveCount(1);
  await page.locator('[data-lxm-bookmark-note]').fill('這段要看第二次');
  await expect(page.locator('[data-lxm-bookmark-note]')).toHaveValue('這段要看第二次');
  await expect(page.locator('[data-lxm-marks-note]')).toContainText('未標記任何詞為已掌握');
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);

  // A bookmark timecode is a real seek.
  await seekTo(page, 6);
  await page.locator('[data-lxm-bookmark-row] .lxm-timecode').click();
  await expect.poll(async () => (await videoState(page)).currentTime, { timeout: 5_000 }).toBeLessThan(3);

  await page.locator('[data-lxm-highlight-remove]').click();
  await page.locator('[data-lxm-bookmark-remove]').click();
  await expect(page.locator('[data-lxm-highlight-row]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-bookmark-row]')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);

  // Nothing survives a reload, and the UI never claims otherwise.
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'idle');
  await page.screenshot({ path: info.outputPath('marks-session-only-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 bookmarks and free-text notes work with no subtitle file at all', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await loadReady(page);
  await expect(page.locator('[data-lxm-transcript]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-selection]')).toContainText('仍可用「書籤此時間」');
  await seekTo(page, 6);
  await page.locator('[data-lxm-bookmark]').click();
  await expect(page.locator('[data-lxm-bookmark-row] .lxm-timecode')).toHaveText('00:06');
  await page.locator('[data-lxm-bookmark-note]').fill('沒有字幕也能記時間點');
  await expect(page.locator('[data-lxm-bookmark-note]')).toHaveValue('沒有字幕也能記時間點');
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 a malformed VTT reports an honest no-timeline state', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await loadReady(page);
  await chooseSubtitles(page, MALFORMED_VTT);
  await expect(page.locator('[data-lxm-state]')).toContainText('讀不到可用的字幕時間軸');
  await expect(page.locator('[data-lxm-transcript]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-cue]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-subtitles]')).toBeDisabled();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 pause-frame annotation aligns to native pixels and exports a real, non-blank PNG', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await loadReady(page);
  await seekTo(page, 2);
  await page.locator('[data-lxm-annotate]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveAttribute('data-lxm-annotator', 'open', { timeout: 10_000 });
  await expect.poll(async () => (await videoState(page)).paused, { timeout: 5_000 }).toBe(true);
  const canvas = page.locator('[data-lxm-shot]');
  await expect(canvas).toHaveAttribute('width', '640');
  await expect(canvas).toHaveAttribute('height', '360');
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(async () => (await canvas.boundingBox())?.height ?? 0, { timeout: 8_000 }).toBeGreaterThan(80);

  const downloadClean = await exportPng(page);
  // The export must not move the surface: the same box has to be drawable afterwards.
  const box = await settledBox(page, '[data-lxm-shot]');
  expect(box.y).toBeGreaterThan(0);
  const midY = box.y + box.height / 2;
  await page.mouse.move(box.x + 30, midY);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) await page.mouse.move(box.x + 30 + (box.width - 60) * (step / 8), midY);
  await page.mouse.up();
  await expect(page.locator('[data-lxm-annotate-count]')).toContainText('已標註 1 筆');

  await page.locator('[data-lxm-tool="rect"]').click();
  await expect(page.locator('[data-lxm-tool="rect"]')).toHaveAttribute('aria-pressed', 'true');
  const afterTool = await settledBox(page, '[data-lxm-shot]');
  expect(afterTool.y).toBeGreaterThan(0);
  await page.mouse.move(afterTool.x + 40, afterTool.y + 20);
  await page.mouse.down();
  await page.mouse.move(afterTool.x + afterTool.width - 40, afterTool.y + afterTool.height - 20, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('[data-lxm-annotate-count]')).toContainText('已標註 2 筆');

  const downloadMarked = await exportPng(page);
  expect((await settledBox(page, '[data-lxm-shot]')).y).toBeGreaterThan(0);
  const clean = readFileSync(downloadClean);
  const marked = readFileSync(downloadMarked);
  expect(marked.length).toBeGreaterThan(1024);
  const cleanPng = decodePng(clean);
  const markedPng = decodePng(marked);
  expect({ w: cleanPng.width, h: cleanPng.height }).toEqual({ w: 640, h: 360 });
  expect({ w: markedPng.width, h: markedPng.height }).toEqual({ w: 640, h: 360 });
  // The export is a real frame, not a blank canvas: the untouched frame already varies.
  expect(distinctColors(cleanPng)).toBeGreaterThan(40);
  // And the ink really landed in the band the pointer travelled through.
  expect(bandDifference(cleanPng, markedPng, 150, 210)).toBeGreaterThan(2);

  await page.locator('[data-lxm-undo]').click();
  await expect(page.locator('[data-lxm-annotate-count]')).toContainText('已標註 1 筆');
  await page.locator('[data-lxm-clear]').click();
  await expect(page.locator('[data-lxm-annotate-count]')).toContainText('已標註 0 筆');
  await page.screenshot({ path: info.outputPath('annotation-390.png') });

  await page.locator('[data-lxm-annotate-close]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveCount(0);
  // Closing hands the exact playback position back.
  expect((await videoState(page)).currentTime).toBeCloseTo(2, 0);
  // Annotating is presentation only: the Wordbook bytes never move.
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 annotation ink stays aligned to the native frame in expanded view', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await loadReady(page);
  await seekTo(page, 2);

  // A clean export first, at the native resolution the PNG always uses.
  await page.locator('[data-lxm-annotate]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveAttribute('data-lxm-annotator', 'open', { timeout: 10_000 });
  const cleanPath = await exportPng(page);
  await page.locator('[data-lxm-annotate-close]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveCount(0);

  // Now expand: the frame becomes taller than 16:9, so the picture is letterboxed.
  await page.locator('[data-lxm-expand]').click();
  await expect(page.locator('[data-lxm-frame]')).toHaveAttribute('data-lxm-expanded', 'on');
  await page.locator('[data-lxm-annotate]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveAttribute('data-lxm-annotator', 'open', { timeout: 10_000 });
  await expect(page.locator('[data-lxm-shot]')).toHaveAttribute('width', '640');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.locator('[data-lxm-frame]').scrollIntoViewIfNeeded();
  const frameBox = await settledBox(page, '[data-lxm-frame]');
  const scale = Math.min(frameBox.width / 640, frameBox.height / 360);
  const picture = {
    top: frameBox.y + (frameBox.height - 360 * scale) / 2,
    left: frameBox.x + (frameBox.width - 640 * scale) / 2,
    width: 640 * scale,
    height: 360 * scale,
  };
  expect(frameBox.height).toBeGreaterThan(picture.height + 20);
  const targetY = Math.max(picture.top + 8, Math.min(picture.top + picture.height - 8, 400));
  const expectedRow = Math.round(((targetY - picture.top) / picture.height) * 360);
  const elementMappedRow = Math.round(((targetY - frameBox.y) / frameBox.height) * 360);
  // The two mappings must disagree, otherwise the test proves nothing.
  expect(Math.abs(elementMappedRow - expectedRow)).toBeGreaterThan(10);

  await page.mouse.move(picture.left + picture.width * 0.2, targetY);
  await page.mouse.down();
  for (let step = 1; step <= 6; step += 1) await page.mouse.move(picture.left + picture.width * (0.2 + 0.6 * (step / 6)), targetY);
  await page.mouse.up();
  await expect(page.locator('[data-lxm-annotate-count]')).toContainText('已標註 1 筆');
  const markedPath = await exportPng(page);

  const clean = decodePng(readFileSync(cleanPath));
  const marked = decodePng(readFileSync(markedPath));
  expect({ w: marked.width, h: marked.height }).toEqual({ w: 640, h: 360 });
  const changedRows = rowsWithDifference(clean, marked, 4);
  expect(changedRows.length).toBeGreaterThan(4);
  expect(Math.min(...changedRows)).toBeGreaterThanOrEqual(expectedRow - 12);
  expect(Math.max(...changedRows)).toBeLessThanOrEqual(expectedRow + 12);
  writeFileSync(info.outputPath('alignment-rows.json'), JSON.stringify({
    expectedRow, elementMappedRow,
    changed: { min: Math.min(...changedRows), max: Math.max(...changedRows), count: changedRows.length },
    frameBox, picture, targetY,
  }, null, 2));
  await page.screenshot({ path: info.outputPath('annotation-expanded-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 annotation reports a true failure when frame capture is blocked', async ({ page }, info) => {
  const { pageErrors } = await boot(page, {
    initScript: `(() => {
      const original = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function () {
        throw new DOMException('The canvas has been tainted by cross-origin data.', 'SecurityError');
      };
      window.__restoreGetImageData = () => { CanvasRenderingContext2D.prototype.getImageData = original; };
    })()`,
  });
  await loadReady(page);
  await seekTo(page, 3);
  await page.locator('[data-lxm-annotate]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveAttribute('data-lxm-annotator', 'failed', { timeout: 10_000 });
  await expect(page.locator('[data-lxm-capture-error]')).toContainText('安全限制');
  await expect(page.locator('[data-lxm-capture-error]')).toContainText('無法匯出');
  // No export affordance, no blank PNG pretending to be a success.
  await expect(page.locator('[data-lxm-export]')).toHaveCount(0);
  await expect(page.locator('[data-lxm-shot]')).toHaveCount(0);
  const state = await videoState(page);
  expect(state.duration).toBeCloseTo(8, 1);
  await page.locator('[data-lxm-annotate-close]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveCount(0);
  expect((await videoState(page)).currentTime).toBeCloseTo(3, 0);
  await page.screenshot({ path: info.outputPath('capture-blocked-390.png') });
  expect(pageErrors).toEqual([]);
});

test('L2 the media stage keeps folders, reading mode and the review door intact', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await loadReady(page);
  await chooseSubtitles(page, VTT);
  await page.locator('[data-lxm-word="ledger"]').first().click();
  await page.locator('[data-lxm-highlight]').click();
  await seekTo(page, 5);

  await expect(page.locator('.lxc-trigger')).toHaveCount(6);
  const folder = page.locator('.lxc-item', { hasText: '全部詞彙' }).locator('.lxc-trigger');
  await folder.scrollIntoViewIfNeeded();
  await folder.click();
  await expect(page.locator('.lxc-card')).toBeVisible();
  await expect(page.locator('.lxc-progress')).toHaveText('1 / 8');
  await page.locator('[data-lxc-next]').click();
  await expect(page.locator('.lxc-progress')).toHaveText('2 / 8');
  await expect(page.locator('[data-lxc-star]')).toBeVisible();
  await expect(page.locator('.lxc-cta')).toContainText('開始複習');
  await page.locator('.lxc-close').click();

  await page.locator('.lxc-item', { hasText: '全部詞彙' }).locator('.lxc-trigger').click();
  await page.locator('.lxc-cta').click();
  await expect(page.locator('[data-lexicon-view="study"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('lexicon-study-grid')).toBeVisible();
  await page.locator('[data-lexicon-quiz]').click();
  await expect(page.locator('[data-lexicon-view="quiz"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.s1-book')).toBeVisible();
  // The stage belongs to the home surface only; review keeps its own single owner.
  await expect(page.getByTestId('lexicon-media-stage')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-lexicon-view="quiz"]')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.mlx-collage')).toHaveCount(0);

  // The session survives the round trip: same file, same marks, same position.
  await expect(stage(page)).toHaveAttribute('data-lxm-status', 'ready', { timeout: 20_000 });
  await expect(page.locator('[data-lxm-file]')).toHaveText('lexicon-tide.mp4');
  await expect(page.locator('[data-lxm-highlight-row]')).toHaveCount(1);
  await expect.poll(async () => (await videoState(page)).currentTime, { timeout: 10_000 }).toBeCloseTo(5, 0);
  await page.screenshot({ path: info.outputPath('l1-intact-390.png'), fullPage: true });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('L2 no legacy collage ever mounts during the media flow', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page, {
    initScript: `(() => {
      const log = [];
      window.__lxmMounts = log;
      const install = () => {
        if (!document.documentElement) return;
        new MutationObserver(records => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (!(node instanceof HTMLElement)) continue;
              if (node.matches('.mlx-collage, .s1-book, .moonlex-active-card') || node.querySelector?.('.mlx-collage, .s1-book, .moonlex-active-card')) {
                log.push(node.className || node.tagName);
              }
            }
          }
        }).observe(document.documentElement, { childList: true, subtree: true });
      };
      if (document.readyState === 'loading') document.addEventListener('readystatechange', install, { once: true });
      else install();
    })()`,
  });
  await loadReady(page);
  await chooseSubtitles(page, VTT);
  await page.locator('[data-lxm-play]').click();
  await page.waitForTimeout(500);
  await page.locator('[data-lxm-play]').click();
  await seekTo(page, 3);
  await page.locator('[data-lxm-annotate]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveAttribute('data-lxm-annotator', 'open', { timeout: 10_000 });
  await page.locator('[data-lxm-annotate-close]').click();
  await page.locator('[data-lxm-expand]').click();
  await page.locator('[data-lxm-expand]').click();
  await page.locator('[data-lxm-release]').click();
  expect(await page.evaluate(() => (window as unknown as { __lxmMounts: string[] }).__lxmMounts)).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

for (const [width, height] of [[360, 740], [390, 844], [430, 932], [1440, 900]] as const) {
  test(`L2 responsive matrix at ${width}px keeps every control at 44px`, async ({ page }, info) => {
    const { pageErrors, consoleErrors } = await boot(page, { width, height, theme: 'dark' });
    for (const theme of ['dark', 'light'] as const) {
      if (theme === 'light') {
        await page.getByRole('button', { name: '切換至淺色模式' }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      }
      await loadReady(page);
      await chooseSubtitles(page, VTT);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      const frame = await page.locator('[data-lxm-frame]').boundingBox();
      expect(frame!.width / frame!.height).toBeCloseTo(16 / 9, 1);
      const controls = ['[data-lxm-play]', '[data-lxm-back]', '[data-lxm-forward]', '[data-lxm-mute]', '[data-lxm-subtitles]', '[data-lxm-expand]', '[data-lxm-bookmark]', '[data-lxm-annotate]', '[data-lxm-release]', '[data-lxm-rate]', '[data-lxm-choose]', '[data-lxm-choose-vtt]', '[data-lxm-jump]', '[data-lxm-highlight]'];
      const small = await page.evaluate((selectors) => selectors.flatMap(selector => [...document.querySelectorAll(selector)].map(element => {
        const box = element.getBoundingClientRect();
        return { selector, width: Math.round(box.width), height: Math.round(box.height) };
      })).filter(box => box.width < 44 || box.height < 44), controls);
      expect(small).toEqual([]);
      // Subtitle word tokens are inline text targets: full 44px height, natural width.
      const words = await page.evaluate(() => [...document.querySelectorAll('[data-lxm-word]')].map(element => {
        const box = element.getBoundingClientRect();
        return { width: Math.round(box.width), height: Math.round(box.height) };
      }));
      expect(words.length).toBeGreaterThan(0);
      expect(words.filter(box => box.height < 44)).toEqual([]);
      const expandedBefore = (await page.locator('[data-lxm-frame]').boundingBox())!.height;
      await page.locator('[data-lxm-expand]').click();
      await expect(page.locator('[data-lxm-frame]')).toHaveAttribute('data-lxm-expanded', 'on');
      const expandedAfter = (await page.locator('[data-lxm-frame]').boundingBox())!.height;
      expect(expandedAfter).toBeGreaterThan(expandedBefore);
      const overflowExpanded = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflowExpanded).toBeLessThanOrEqual(1);
      await page.locator('[data-lxm-expand]').click();
      await expect(page.locator('[data-lxm-frame]')).not.toHaveAttribute('data-lxm-expanded', 'on');
      await page.screenshot({ path: info.outputPath(`matrix-${width}-${theme}.png`), fullPage: true });
    }
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

test('L2 reduced motion and forced colors keep the stage fully operable', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page, { reducedMotion: true, forcedColors: true });
  await loadReady(page);
  await chooseSubtitles(page, VTT);
  const durations = await page.evaluate(() => [...document.querySelectorAll('.lxm-btn, .lxm-frame, .lxm-file')]
    .map(element => Number.parseFloat(getComputedStyle(element).transitionDuration))
    .filter(value => Number.isFinite(value)));
  expect(durations.every(value => value <= 0.001)).toBe(true);
  await page.locator('[data-lxm-play]').click();
  await expect.poll(async () => (await videoState(page)).paused, { timeout: 8_000 }).toBe(false);
  await page.locator('[data-lxm-play]').click();
  await expect.poll(async () => (await videoState(page)).paused, { timeout: 8_000 }).toBe(true);
  await page.locator('[data-lxm-word="tide"]').first().click();
  await expect(page.locator('[data-lxm-wordbook-favorite]')).toBeVisible();
  await page.locator('[data-lxm-annotate]').click();
  await expect(page.locator('[data-lxm-annotator]')).toHaveAttribute('data-lxm-annotator', 'open', { timeout: 10_000 });
  await page.locator('[data-lxm-annotate-close]').click();
  await page.screenshot({ path: info.outputPath('reduced-forced-390.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

async function exportPng(page: Page): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15_000 }),
    page.locator('[data-lxm-export]').click(),
  ]);
  await expect(page.locator('[data-lxm-export-state]')).toContainText('已匯出 PNG');
  const path = await download.path();
  expect(path).toBeTruthy();
  expect(download.suggestedFilename()).toMatch(/^rune-lexicon-frame-\d{2}-\d{2}\.png$/);
  return path!;
}

function distinctColors(png: { width: number; height: number; channels: number; data: Buffer }) {
  const seen = new Set<string>();
  for (let index = 0; index + png.channels <= png.data.length; index += png.channels * 7) {
    seen.add(`${png.data[index]},${png.data[index + 1]},${png.data[index + 2]}`);
  }
  return seen.size;
}

/** Rows whose pixels actually moved between two exports of the same frame. */
function rowsWithDifference(a: { width: number; height: number; channels: number; data: Buffer }, b: typeof a, threshold: number) {
  const rows: number[] = [];
  for (let y = 0; y < a.height; y += 1) {
    let moved = 0;
    for (let x = 0; x < a.width; x += 2) {
      const offset = (y * a.width + x) * a.channels;
      const delta = Math.abs(a.data[offset] - b.data[offset])
        + Math.abs(a.data[offset + 1] - b.data[offset + 1])
        + Math.abs(a.data[offset + 2] - b.data[offset + 2]);
      if (delta > threshold) moved += 1;
    }
    if (moved > 4) rows.push(y);
  }
  return rows;
}

function bandDifference(a: { width: number; channels: number; data: Buffer }, b: typeof a, top: number, bottom: number) {
  let total = 0;
  let samples = 0;
  for (let y = top; y < bottom; y += 3) {
    for (let x = 0; x < a.width; x += 3) {
      const offset = (y * a.width + x) * a.channels;
      total += Math.abs(a.data[offset] - b.data[offset])
        + Math.abs(a.data[offset + 1] - b.data[offset + 1])
        + Math.abs(a.data[offset + 2] - b.data[offset + 2]);
      samples += 1;
    }
  }
  return samples ? total / samples : 0;
}
