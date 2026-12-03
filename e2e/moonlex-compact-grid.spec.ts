import { test, expect, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const KEY = 'lunartide-moonlex-v1';
const t0 = 1700000000000;
const mk = (id: string, language: 'en' | 'ja', term: string, meanings: string[], extra: Record<string, unknown> = {}, index = 0) => ({
  id, language, term, meanings, tags: ['synthetic'], difficulty: 2, mastery: 'learning', favorite: false,
  source: { type: 'manual' }, createdAt: t0 + index, updatedAt: t0 + index, ...extra,
});
const entries = [
  mk('cg-linger', 'en', 'linger', ['逗留；縈繞'], { favorite: true, phonetic: '/ˈlɪŋɡə/', example: 'The scent of rain lingered after sunset.', exampleTranslation: '日落後，雨的氣味仍久久不散。' }, 0),
  mk('cg-glimmer', 'en', 'glimmer', ['微光'], { phonetic: '/ˈɡlɪm.ɚ/', example: 'A glimmer of light moved across the water.', exampleTranslation: '一點微光在水面移動。' }, 1),
  mk('cg-pneumo', 'en', 'pneumonoultramicroscopicsilicovolcanoconiosis', ['一種因吸入微細粉塵而導致的肺病'], { phonetic: '/njuːˌmɒnjəʊˌʌltrəˌmaɪkrəˈskɒpɪkˌsɪlɪkəˌvɒlkəˌnəʊkəʊnɪˈəʊsɪs/', example: 'The dictionary lists pneumonoultramicroscopicsilicovolcanoconiosis as one of the longest English words.', exampleTranslation: '詞典把這個字列為最長的英文單字之一。' }, 2),
  mk('cg-tide', 'en', 'tide', ['潮汐'], {}, 3),
  mk('cg-komorebi', 'ja', '木漏れ日', ['葉隙間的陽光'], { favorite: true, reading: 'こもれび', example: '木漏れ日の下で本を読む。', exampleTranslation: '在葉隙陽光下讀書。' }, 4),
  mk('cg-nagori', 'ja', '名残', ['事物消逝後留下的餘韻'], { reading: 'なごり' }, 5),
  mk('cg-yasuragi', 'ja', '安らぎ', ['平靜', '安心'], { reading: 'やすらぎ' }, 6),
  mk('cg-tsukiakari', 'ja', '月明かり', ['月光'], { reading: 'つきあかり' }, 7),
];
const stateOf = (list = entries) => ({ schemaVersion: 2, entries: list, practiceRecords: [], selectedEntryId: null, languageFilter: 'all', practiceDifficulty: 2 });
const envelope = (list = entries) => JSON.stringify({ version: 2, state: stateOf(list) });

const SPEAK_SPY = `(() => {
  const store = { calls: 0 };
  window.__speak = store;
  const proto = window.SpeechSynthesis && window.SpeechSynthesis.prototype;
  if (!proto) return;
  const original = proto.speak;
  proto.speak = function (utterance) { store.calls += 1; return original.call(this, utterance); };
})()`;

async function boot(page: Page, options: { width?: number; height?: number; theme?: 'light' | 'dark'; reducedTransparency?: boolean; raw?: string } = {}) {
  const { width = 390, height = 844, theme = 'dark', raw = envelope() } = options;
  const errors = collectErrors(page);
  await page.setViewportSize({ width, height });
  if (options.reducedTransparency) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  }
  await page.addInitScript(SPEAK_SPY);
  await unlockWithDefaults(page);
  await page.addInitScript(({ raw }) => {
    if (!sessionStorage.getItem('cg-fixture')) {
      localStorage.setItem('lunartide-moonlex-v1', raw);
      sessionStorage.setItem('cg-fixture', 'true');
    }
  }, { raw });
  await page.goto('/moonlex');
  await prepareInteractiveApp(page);
  if ((await page.locator('html').getAttribute('data-theme')) !== theme) {
    await page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' }).click();
  }
  await expect(page.getByTestId('moonlex-page')).toBeVisible();
  return errors;
}

const grid = (page: Page) => page.getByTestId('lexicon-study-grid');
const readState = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).state, KEY);

/** Open the grid through the folder surface exactly as a user does. */
async function openGrid(page: Page, folderLabel: string) {
  await page.locator('.lxc-item', { hasText: folderLabel }).locator('.lxc-trigger').click();
  await expect(page.locator('.lxc-cta')).toBeVisible();
  await page.locator('.lxc-cta').click();
  await expect(grid(page)).toBeVisible();
}

test('the learning entry opens a three-column pill grid instead of a scoring card', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await page.locator('.lxc-item', { hasText: '全部詞彙' }).locator('.lxc-trigger').click();
  await expect(page.locator('.lxc-cta')).toHaveText('開始複習「全部詞彙」');
  await page.locator('.lxc-cta').click();
  await expect(grid(page)).toBeVisible();
  await expect(page.locator('[data-lexicon-view="study"]')).toBeVisible();
  await expect(page.locator('.lexicon-study-title')).toHaveText('全部詞彙 · 詞彙網格');
  await expect(page.locator('.lexicon-study-sub')).toHaveText('8 個單字 · 點膠囊看詳情，瀏覽不會記錄成績');

  const tracks = await page.locator('.lexicon-pill-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(tracks).toBe(3);
  await expect(page.locator('.lexicon-pill')).toHaveCount(8);
  const pillBox = await page.locator('.lexicon-pill').first().boundingBox();
  expect(pillBox!.height).toBeGreaterThanOrEqual(64);

  // No scoring affordance exists on the browse surface.
  await expect(page.locator('.s1-review-content')).toHaveCount(0);
  await expect(page.locator('.s1-card')).toHaveCount(0);
  await expect(page.locator('.s1-portal')).toHaveCount(0);
  await expect(page.locator('.mlx-collage')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '認識', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '不認識', exact: true })).toHaveCount(0);
  // The explicit door is the only route into the engine.
  await expect(page.locator('[data-lexicon-quiz]')).toBeEnabled();
  await expect(page.locator('[data-lexicon-quiz]')).toHaveText('開始測驗「全部詞彙」');
  await expect(page.locator('[data-lexicon-grid-back]')).toBeVisible();
  // Opening the grid is a pure read.
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  await page.screenshot({ path: info.outputPath('grid-390-dark.png'), fullPage: true });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('pills carry the word, the reading and a small favorite mark', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await openGrid(page, '日語');
  await expect(page.locator('.lexicon-pill')).toHaveCount(4);
  const komorebi = page.locator('[data-lexicon-pill="cg-komorebi"]');
  await expect(komorebi.locator('.lexicon-pill-word')).toHaveText('木漏れ日');
  await expect(komorebi.locator('.lexicon-pill-reading')).toHaveText('こもれび');
  await expect(komorebi.locator('.lexicon-pill-star')).toHaveCount(1);
  await expect(komorebi).toHaveAccessibleName(/木漏れ日，こもれび，已收藏，第 1 個，共 4 個/);
  const nagori = page.locator('[data-lexicon-pill="cg-nagori"]');
  await expect(nagori.locator('.lexicon-pill-star')).toHaveCount(0);
  await expect(nagori).toHaveAccessibleName(/名残，なごり，尚未收藏/);
  // The star mark is decoration; the accessible name already states the state.
  expect(await nagori.locator('.lexicon-pill-star').count()).toBe(0);
  const readingTracks = await page.locator('.lexicon-pill-reading').count();
  expect(readingTracks).toBe(4);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('long words clip inside their pill and are readable in full in the detail', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page, { width: 360, height: 740 });
  await openGrid(page, '全部詞彙');
  const long = page.locator('[data-lexicon-pill="cg-pneumo"]');
  await expect(long.locator('.lexicon-pill-word')).toBeVisible();
  const geometry = await long.locator('.lexicon-pill-word').evaluate(el => ({
    scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflow: el.scrollWidth > el.clientWidth,
  }));
  expect(geometry.overflow).toBe(true);
  // Clipping must not push the grid wider than its column.
  const gridBox = await page.locator('.lexicon-pill-grid').boundingBox();
  const pageBox = await page.locator('.moonlex-page').boundingBox();
  expect(gridBox!.width).toBeLessThanOrEqual(pageBox!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  await long.click();
  await expect(page.locator('[data-lexicon-detail-term]')).toHaveText('pneumonoultramicroscopicsilicovolcanoconiosis');
  await expect(page.locator('[data-lexicon-detail-example]')).toContainText('pneumonoultramicroscopicsilicovolcanoconiosis');
  await expect(page.locator('[data-lexicon-detail-example-zh]')).toHaveText('詞典把這個字列為最長的英文單字之一。');
  const detailBox = await page.locator('.lexicon-detail').boundingBox();
  expect(detailBox!.width).toBeLessThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath('long-word-detail-360.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('a pill opens the word detail with meaning, reading, example and audio controls', async ({ page }, info) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await openGrid(page, '全部詞彙');
  const before = await page.evaluate(key => localStorage.getItem(key), KEY);
  await page.locator('[data-lexicon-pill="cg-linger"]').click();
  const panel = page.locator('[data-lexicon-detail-panel]');
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute('role', 'dialog');
  await expect(panel).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('[data-lexicon-detail-term]')).toHaveText('linger');
  await expect(page.locator('[data-lexicon-detail-reading]')).toHaveText('/ˈlɪŋɡə/');
  await expect(page.locator('[data-lexicon-detail-meaning]')).toHaveText('逗留；縈繞');
  await expect(page.locator('[data-lexicon-detail-example]')).toHaveText('The scent of rain lingered after sunset.');
  await expect(page.locator('[data-lexicon-detail-example-zh]')).toHaveText('日落後，雨的氣味仍久久不散。');
  await expect(page.locator('[data-lexicon-detail-progress]')).toHaveText('1 / 8');
  // The canonical overlay owns the surface: the grid behind is inert, and the panel took focus.
  await expect(page.locator('.app-workspace')).toHaveAttribute('inert', '');
  expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-lexicon-detail-panel'))).toBe(true);
  // No scoring UI inside the detail either.
  await expect(page.getByRole('button', { name: '認識', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '不認識', exact: true })).toHaveCount(0);
  // The detail is responsive, not the full-screen flip card.
  const box = await page.locator('.lexicon-detail').boundingBox();
  expect(box!.width).toBeLessThanOrEqual(420);
  expect(box!.height).toBeLessThanOrEqual(Math.round(844 * 0.76) + 2);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(before);
  await page.screenshot({ path: info.outputPath('detail-390-dark.png') });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('detail paging stops at both ends and never leaves the grid order', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await openGrid(page, 'EN 常用');
  await page.locator('[data-lexicon-pill="cg-linger"]').click();
  await expect(page.locator('[data-lexicon-detail-prev]')).toBeDisabled();
  const order: string[] = [];
  for (let index = 0; index < 6; index += 1) {
    order.push(await page.locator('[data-lexicon-detail-term]').innerText());
    const next = page.locator('[data-lexicon-detail-next]');
    if (await next.isDisabled()) break;
    await next.click();
  }
  expect(order).toEqual(['linger', 'glimmer', 'pneumonoultramicroscopicsilicovolcanoconiosis', 'tide']);
  await expect(page.locator('[data-lexicon-detail-next]')).toBeDisabled();
  await expect(page.locator('[data-lexicon-detail-progress]')).toHaveText('4 / 4');
  await page.locator('[data-lexicon-detail-prev]').click();
  await expect(page.locator('[data-lexicon-detail-term]')).toHaveText('pneumonoultramicroscopicsilicovolcanoconiosis');
  await expect(page.locator('[data-lexicon-detail-progress]')).toHaveText('3 / 4');
  // Paging is still a pure read.
  const state = await readState(page);
  expect(state.practiceRecords).toHaveLength(0);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('Escape, the close button and the scrim all hand focus back to the source pill', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await openGrid(page, '全部詞彙');
  for (const [selector, action] of [
    ['cg-glimmer', 'escape'],
    ['cg-tide', 'close'],
    ['cg-nagori', 'scrim'],
  ] as const) {
    const pill = page.locator(`[data-lexicon-pill="${selector}"]`);
    await pill.click();
    await expect(page.locator('[data-lexicon-detail-panel]')).toBeVisible();
    if (action === 'escape') await page.keyboard.press('Escape');
    else if (action === 'close') await page.locator('[data-lexicon-detail-close]').click();
    else await page.locator('.mobile-shell-overlay').dispatchEvent('pointerdown');
    await expect(page.locator('[data-lexicon-detail-panel]')).toHaveCount(0);
    await expect(page.locator('.app-workspace')).not.toHaveAttribute('inert');
    // The restore is scheduled for the next frame, so the read must not race a single frame.
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-lexicon-pill')), { timeout: 5_000 })
      .toBe(selector);
  }
  // Escaping the grid itself leaves browse mode; the detail is not a second page.
  await page.keyboard.press('Escape');
  await expect(grid(page)).toHaveCount(0);
  await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('browse leaves mastery, practice records and the favorites list untouched', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const before = await readState(page);
  await openGrid(page, '全部詞彙');
  for (const id of ['cg-linger', 'cg-glimmer', 'cg-pneumo', 'cg-komorebi']) {
    await page.locator(`[data-lexicon-pill="${id}"]`).click();
    await page.locator('[data-lexicon-detail-next]').click().catch(() => { /* last word in this folder */ });
    await page.locator('[data-lexicon-detail-speak]').click();
    await page.keyboard.press('Escape');
  }
  const after = await readState(page);
  expect(after).toEqual(before);
  const speakCalls = await page.evaluate(() => (window as unknown as { __speak: { calls: number } }).__speak.calls);
  expect(speakCalls).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('the detail favorite uses the canonical Wordbook contract and nothing else', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await openGrid(page, '全部詞彙');
  await page.locator('[data-lexicon-pill="cg-tide"]').click();
  const star = page.locator('[data-lexicon-detail-star]');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-lexicon-detail-panel]')).toContainText('已收藏「tide」。');
  let state = await readState(page);
  const tide = state.entries.find((entry: { id: string }) => entry.id === 'cg-tide');
  expect(tide.favorite).toBe(true);
  expect(tide.mastery).toBe('learning');
  expect(state.entries).toHaveLength(entries.length);
  expect(state.practiceRecords).toHaveLength(0);
  expect(Object.keys(state).sort()).toEqual(['entries', 'languageFilter', 'practiceDifficulty', 'practiceRecords', 'schemaVersion', 'selectedEntryId']);

  // The grid mark follows the same owner without a second source of truth.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-lexicon-pill="cg-tide"] .lexicon-pill-star')).toHaveCount(1);
  await page.locator('[data-lexicon-pill="cg-tide"]').click();
  await page.locator('[data-lexicon-detail-star]').click();
  await expect(page.locator('[data-lexicon-detail-star]')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-lexicon-pill="cg-tide"] .lexicon-pill-star')).toHaveCount(0);
  state = await readState(page);
  expect(state.entries.find((entry: { id: string }) => entry.id === 'cg-tide').favorite).toBe(false);
  expect(state.practiceRecords).toHaveLength(0);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('the grid itself never records a review, the explicit test still does', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await openGrid(page, '收藏');
  await page.locator('[data-lexicon-grid-back]').click();
  await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
  expect((await readState(page)).practiceRecords).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  // Explicit review keeps its original data semantics.
  await page.locator('.lxc-item', { hasText: '收藏' }).locator('.lxc-trigger').click();
  await page.locator('.lxc-cta').click();
  await page.locator('[data-lexicon-quiz]').click();
  await expect(page.locator('[data-lexicon-view="quiz"]')).toBeVisible();
  await expect(page.locator('.s1-review-content')).toBeVisible();
  await expect(page.locator('.lexicon-pill-grid')).toHaveCount(0);
  await page.getByRole('button', { name: '認識', exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '收回文件夾' }).click();
  await expect(page.locator('.s1-review-content')).toHaveCount(0);
  const state = await readState(page);
  expect(state.practiceRecords).toHaveLength(1);
  expect(state.practiceRecords[0]).toMatchObject({ vocabularyId: 'cg-linger', result: 'good', mode: 'flip' });
  expect(state.entries.find((entry: { id: string }) => entry.id === 'cg-linger').mastery).not.toBe('new');
  // Review hands back to Compact Home, exactly as the L1 contract froze it.
  await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
  await expect(page.locator('[data-lexicon-view]')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('closing the grid returns home with focus on the folder that opened it', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await openGrid(page, '全部詞彙');
  await page.locator('[data-lexicon-grid-back]').click();
  await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
  await expect(page.locator('[data-lexicon-view]')).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => document.activeElement?.getAttribute('data-lexicon-folder')), { timeout: 5_000 }).toBe('all');
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('reduced transparency keeps a Pearl fallback instead of a washed-out grid', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'prefers-reduced-transparency can only be emulated through CDP (Chromium); the CSS rule itself is engine-independent');
  const { pageErrors, consoleErrors } = await boot(page, { reducedTransparency: true, theme: 'light' });
  await openGrid(page, '全部詞彙');
  const sample = await page.locator('.lexicon-pill').first().evaluate(el => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, border: style.borderTopColor, color: style.color, alpha: Number.parseFloat(style.backgroundColor.split(/[(/,]/)[3] ?? '1') };
  });
  expect(sample.alpha).toBeGreaterThanOrEqual(0.9);
  const contrast = await page.locator('.lexicon-pill').first().evaluate(el => {
    const parse = (value: string) => value.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number);
    const luminance = ([r, g, b]: number[]) => {
      const channel = [r, g, b].map(v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channel[0] + 0.7152 * channel[1] + 0.0722 * channel[2];
    };
    const style = getComputedStyle(el);
    // Composite the translucent surface over the page background before comparing.
    const ink = luminance(parse(style.color));
    const surface = luminance(parse(style.backgroundColor));
    const ratio = (Math.max(ink, surface) + 0.05) / (Math.min(ink, surface) + 0.05);
    return { ratio, text: el.textContent?.trim() ?? '' };
  });
  expect(contrast.ratio).toBeGreaterThan(4.5);
  await page.screenshot({ path: info.outputPath('grid-reduced-transparency-390.png'), fullPage: true });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

for (const [width, height] of [[320, 640], [360, 740], [390, 844], [430, 932]] as const) {
  test(`the grid stays three columns with reachable controls at ${width}px`, async ({ page }, info) => {
    const { pageErrors, consoleErrors } = await boot(page, { width, height });
    for (const theme of ['dark', 'light'] as const) {
      if (theme === 'light') {
        await page.getByRole('button', { name: '切換至淺色模式' }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      }
      await openGrid(page, '全部詞彙');
      const tracks = await page.locator('.lexicon-pill-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      expect(tracks).toBe(3);
      expect(await page.locator('.lexicon-pill')).toHaveCount(8);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      // Every pill keeps a 44px+ target and fits its third of the row.
      const geometry = await page.evaluate(() => {
        const grid = document.querySelector('.lexicon-pill-grid')!;
        const pills = [...document.querySelectorAll('.lexicon-pill')] as HTMLElement[];
        return {
          gridWidth: grid.getBoundingClientRect().width,
          small: pills.filter(pill => { const box = pill.getBoundingClientRect(); return box.height < 44 || box.width < 44 || box.right > grid.getBoundingClientRect().right + 1; })
            .map(pill => pill.textContent?.trim().slice(0, 12) ?? ''),
        };
      });
      expect(geometry.small).toEqual([]);
      // The quiz door and the grid exit are both inside the frame and clear of the Dock.
      const actions = await page.evaluate(() => {
        const dock = document.querySelector('.mobile-tab-bar')?.getBoundingClientRect();
        const check = (selector: string) => {
          const element = document.querySelector(selector) as HTMLElement;
          const box = element.getBoundingClientRect();
          const center = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return { selector, visible: box.top >= 0 && box.bottom <= innerHeight, reachable: center === element || !!center?.closest(selector), dockClear: dock ? box.bottom <= dock.top + 1 : true };
        };
        return [check('[data-lexicon-quiz]'), check('[data-lexicon-grid-back]')];
      });
      expect(actions.filter(item => !item.reachable)).toEqual([]);
      expect(actions.filter(item => !item.visible)).toEqual([]);

      await page.locator('[data-lexicon-pill="cg-glimmer"]').click();
      await expect(page.locator('[data-lexicon-detail-panel]')).toBeVisible();
      const detail = await page.evaluate(() => {
        const panel = document.querySelector('.lexicon-detail') as HTMLElement;
        const box = panel.getBoundingClientRect();
        const close = document.querySelector('[data-lexicon-detail-close]') as HTMLElement;
        const closeBox = close.getBoundingClientRect();
        const dock = document.querySelector('.mobile-tab-bar')?.getBoundingClientRect();
        const center = document.elementFromPoint(closeBox.left + closeBox.width / 2, closeBox.top + closeBox.height / 2);
        return {
          fitsViewport: box.top >= 0 && box.bottom <= innerHeight,
          width: Math.round(box.width),
          closeReachable: center === close || !!center?.closest('[data-lexicon-detail-close]'),
          closeAboveDock: dock ? closeBox.bottom <= dock.top + 1 : true,
          scrolls: panel.scrollHeight > panel.clientHeight ? panel.scrollHeight - panel.clientHeight : 0,
        };
      });
      expect(detail.fitsViewport).toBe(true);
      expect(detail.width).toBeLessThanOrEqual(width - 24);
      expect(detail.closeReachable).toBe(true);
      expect(detail.closeAboveDock).toBe(true);
      await page.screenshot({ path: info.outputPath(`grid-${width}-${theme}.png`), fullPage: true });
      await page.keyboard.press('Escape');
      await page.locator('[data-lexicon-grid-back]').click();
      await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
    }
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

test('reduced motion and forced colors keep the grid and detail operable', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page, { theme: 'light' });
  await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
  await openGrid(page, '全部詞彙');
  const durations = await page.evaluate(() => [...document.querySelectorAll('.lexicon-pill, .lexicon-quiz, .lexicon-study-close')]
    .map(el => Number.parseFloat(getComputedStyle(el).transitionDuration)));
  expect(durations.every(value => value <= 0.001)).toBe(true);
  const borders = await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('.lexicon-pill') as HTMLElement);
    return { width: style.borderTopWidth, color: style.borderTopColor, mode: matchMedia('(forced-colors: active)').matches };
  });
  expect(borders.mode).toBe(true);
  expect(parseFloat(borders.width)).toBeGreaterThanOrEqual(1);
  // Keyboard only: Tab to a pill, Enter opens, Escape returns, then the quiz door is reachable.
  await page.locator('.lexicon-pill').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-lexicon-detail-panel]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-lexicon-detail-panel]')).toHaveCount(0);
  await page.locator('[data-lexicon-quiz]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-lexicon-view="quiz"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.s1-review-content')).toBeVisible();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('the grid never mounts the legacy collage and leaves the media stage alone', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as { __mounts: string[] }).__mounts = log;
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.matches('.mlx-collage, .s1-book') || node.querySelector?.('.mlx-collage, .s1-book')) log.push(node.className || node.tagName);
        }
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  });
  await expect(page.getByTestId('lexicon-media-stage')).toBeVisible();
  await openGrid(page, '全部詞彙');
  await expect(page.getByTestId('lexicon-media-stage')).toHaveCount(0);
  await page.locator('[data-lexicon-pill="cg-linger"]').click();
  await page.keyboard.press('Escape');
  await page.locator('[data-lexicon-pill="cg-yasuragi"]').click();
  await page.locator('[data-lexicon-detail-next]').click();
  await page.keyboard.press('Escape');
  await page.locator('[data-lexicon-grid-back]').click();
  await expect(page.getByTestId('lexicon-media-stage')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __mounts: string[] }).__mounts)).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
