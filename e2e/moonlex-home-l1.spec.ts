import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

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
  mk('l1-komorebi', 'ja', '木漏れ日', ['葉隙間的陽光'], { favorite: true, reading: 'こもれび' }, 5),
  mk('l1-shiokaze', 'ja', '潮風', ['海風'], { reading: 'しおかぜ' }, 6),
  mk('l1-tsukiakari', 'ja', '月明かり', ['月光'], { reading: 'つきあかり' }, 7),
];
const state = (list = entries) => ({ schemaVersion: 2, entries: list, practiceRecords: [], selectedEntryId: null, languageFilter: 'all', practiceDifficulty: 2 });
const envelope = (list = entries) => JSON.stringify({ version: 2, state: state(list) });
const noJa = entries.filter(entry => entry.language !== 'ja');

async function boot(page: Page, options: { width?: number; height?: number; theme?: 'light' | 'dark'; raw?: string } = {}) {
  const { width = 390, height = 844, theme = 'dark', raw = envelope() } = options;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.addInitScript(({ raw }) => {
    if (!sessionStorage.getItem('l1-fixture')) {
      localStorage.setItem('lunartide-moonlex-v1', raw);
      sessionStorage.setItem('l1-fixture', 'true');
    }
  }, { raw });
  await page.goto('/moonlex');
  await prepareInteractiveApp(page);
  if ((await page.locator('html').getAttribute('data-theme')) !== theme) {
    await page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' }).click();
  }
  await expect(page.getByTestId('moonlex-page')).toBeVisible();
  await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
  return errors;
}

const countOf = (page: Page, label: string) => page.locator('.lxc-item', { hasText: label }).locator('.lxc-count').innerText();

/** The canvas height comes from the ResizeObserver-measured page height, so it can lag a frame after mount. Wait for two identical frames, then assert the same numeric value as before. */
async function settledCanvasHeight(page: Page) {
  await expect.poll(async () => {
    const [a, b] = await page.evaluate(() => new Promise<number[]>(resolve => {
      const read = () => (document.querySelector('.mlx-collage') as HTMLElement)?.clientHeight ?? 0;
      requestAnimationFrame(() => { const first = read(); requestAnimationFrame(() => resolve([first, read()])); });
    }));
    return a === b && a > 0 ? a : -1;
  }, { timeout: 15000 }).toBeGreaterThan(0);
  return page.locator('.mlx-collage').first().evaluate(el => (el as HTMLElement).clientHeight);
}

for (const [width, height] of [[360, 740], [390, 844], [430, 932], [1440, 900]] as const) {
  test(`compact home matrix at ${width}px`, async ({ page }, info) => {
    const errors = await boot(page, { width, height, theme: 'dark' });
    for (const theme of ['dark', 'light'] as const) {
      if (theme === 'light') {
        await page.getByRole('button', { name: '切換至淺色模式' }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      }
      await expect(page.locator('.lxc-trigger')).toHaveCount(6);
      await expect(page.locator('.mlx-collage')).toHaveCount(0);
      await expect(page.locator('.lxc-eyebrow')).toHaveCount(0);
      await expect(page.locator('.lxc-sub')).toHaveCount(0);
      await expect(page.locator('.lxc-chips')).toHaveCount(0);
      await expect(page.locator('.lxc-head')).toHaveCount(0);
      await expect(page.getByTestId('lexicon-home-compact').getByRole('heading', { level: 1 })).toHaveCount(0);
      await expect(page.locator('.lxc-sec-title')).toHaveText('我的詞夾');
      await expect(page.getByTestId('lexicon-home-compact')).not.toContainText('月潮');
      await expect(page.getByRole('button', { name: '進入詞夾學習' })).toHaveCount(0);
      const artTokens = await page.locator('.lxc-art').first().evaluate(el => {
        const cs = getComputedStyle(el as HTMLElement);
        return { rear: cs.getPropertyValue('--gf-rear1').trim(), glass: cs.getPropertyValue('--gf-glass2').trim(), base: cs.getPropertyValue('--gf-base').trim() };
      });
      expect(artTokens.rear.length).toBeGreaterThan(0);
      expect(artTokens.glass.length).toBeGreaterThan(0);
      expect(artTokens.base.length).toBeGreaterThan(0);
      const headerType = await page.locator('.lxc-sec-title').evaluate(el => Math.round(Number.parseFloat(getComputedStyle(el).fontSize)));
      expect(headerType).toBeLessThanOrEqual(16);
      const heroHeight = await page.locator('.lxc-sec-head').evaluate(el => Math.round(el.getBoundingClientRect().height));
      expect(heroHeight).toBeLessThanOrEqual(44);
      const entry = await page.getByRole('button', { name: '編輯排列' }).evaluate(el => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
      expect(entry[1]).toBeGreaterThanOrEqual(44);
      // One folder surface only: no separate organize entry, no second-layer nav, no collage on the daily page.
      await expect(page.getByRole('button', { name: '整理詞夾' })).toHaveCount(0);
      await expect(page.locator('[data-lexicon-organize-entry]')).toHaveCount(0);
      await expect(page.locator('.moonlex-organize-back')).toHaveCount(0);
      await expect(page.locator('[data-lexicon-view]')).toHaveCount(0);
      await expect(page.getByRole('button', { name: '返回詞夾首頁' })).toHaveCount(0);
      await expect(page.locator('.lxc-move')).toHaveCount(0);
      await expect(page.locator('.lxc-edit-note')).toHaveCount(0);
      const art = await page.evaluate(() => document.querySelector('.lxc-art')!.getBoundingClientRect().width);
      expect(art).toBeGreaterThanOrEqual(75.5);
      expect(art).toBeLessThanOrEqual(92.5);
      expect(await countOf(page, '收藏')).toBe('2 詞');
      expect(await countOf(page, '全部詞彙')).toBe('8 詞');
      expect(await countOf(page, 'EN 常用')).toBe('5 詞');
      expect(await countOf(page, '日語')).toBe('3 詞');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      for (const name of ['今日新詞', '收藏', '待複習', '全部詞彙', 'EN 常用', '日語']) await expect(page.locator('.lxc-name', { hasText: name })).toBeVisible();
      await page.screenshot({ path: info.outputPath(`matrix-${width}-${theme}.png`), fullPage: true });
    }
    expect(errors).toEqual([]);
  });
}

test('compact home interaction contract at 390', async ({ page }, info) => {
  await boot(page);
  const starred = page.locator('.lxc-item', { hasText: '收藏' }).locator('.lxc-trigger');
  await starred.scrollIntoViewIfNeeded();
  await starred.click();
  const slot = page.locator('#lxc-slot');
  await expect(slot).toBeVisible();
  await expect(slot).toHaveClass(/is-settled/);
  await expect(page.locator('.lxc-card strong')).toHaveText('linger');
  await expect(page.locator('.lxc-item', { hasText: '收藏' }).locator('.lxc-trigger')).toHaveAttribute('aria-expanded', 'true');
  const geometry = await page.evaluate(() => {
    const card = document.querySelector('.lxc-card')!.getBoundingClientRect();
    let nameCovered = 0;
    document.querySelectorAll('.lxc-name,.lxc-count').forEach(node => {
      const rect = node.getBoundingClientRect();
      const ix = Math.min(card.right, rect.right) - Math.max(card.left, rect.left);
      const iy = Math.min(card.bottom, rect.bottom) - Math.max(card.top, rect.top);
      if (ix > 0 && iy > 0) nameCovered += ix * iy;
    });
    const button = document.querySelector('.lxc-card .lxc-close')!.getBoundingClientRect();
    return { nameCovered: Math.round(nameCovered), close: [Math.round(button.width), Math.round(button.height)], inViewport: card.left >= 0 && card.right <= innerWidth + 0.5 };
  });
  expect(geometry.nameCovered).toBe(0);
  expect(geometry.close).toEqual([44, 44]);
  expect(geometry.inViewport).toBe(true);
  await page.screenshot({ path: info.outputPath('open-card-390.png'), fullPage: false });

  // same-folder re-click closes + focus returns
  await starred.click();
  await expect(slot).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.className)).toContain('lxc-trigger');

  // Escape closes + focus returns
  await starred.click();
  await expect(slot).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(slot).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.className)).toContain('lxc-trigger');

  // outside pointerdown closes
  await starred.click();
  await expect(slot).toBeVisible();
  const outside = await page.evaluate(() => {
    const r = document.querySelector('.lxc-home')!.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.max(2, Math.round(r.top) - 10) };
  });
  await page.mouse.click(outside.x, outside.y);
  await expect(slot).toHaveCount(0);

  // double-trigger guard: second click during animation does not close
  await starred.click();
  await page.waitForTimeout(70);
  await starred.click().catch(() => {});
  await page.waitForTimeout(420);
  await expect(slot).toBeVisible();
  await page.locator('.lxc-close').click();
  await expect(slot).toHaveCount(0);

  // keyboard Enter open / Space close
  await page.locator('.lxc-item', { hasText: '日語' }).locator('.lxc-trigger').focus();
  await page.keyboard.press('Enter');
  await expect(slot).toBeVisible();
  await expect(slot).toHaveClass(/is-settled/);
  await page.keyboard.press('Space');
  await expect(slot).toHaveCount(0);
});

test('empty folder shows the real empty state', async ({ page }, info) => {
  await boot(page, { raw: envelope(noJa) });
  await page.locator('.lxc-item', { hasText: '日語' }).locator('.lxc-trigger').click();
  await expect(page.locator('.lxc-empty')).toContainText('目前沒有詞彙');
  await expect(page.locator('.lxc-cta')).toHaveCount(0);
  await expect(page.locator('.lxc-tool')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('empty-folder-390.png'), fullPage: false });
});

test('the daily card is a reading surface, never a scoring surface', async ({ page }, info) => {
  await page.addInitScript(() => {
    const synthesis = (window as unknown as { SpeechSynthesis?: { prototype: { speak: (u: unknown) => void } } }).SpeechSynthesis;
    if (!synthesis) return;
    const original = synthesis.prototype.speak;
    (window as unknown as { __speakCalls: number }).__speakCalls = 0;
    synthesis.prototype.speak = function (this: unknown, utterance: unknown) {
      (window as unknown as { __speakCalls: number }).__speakCalls += 1;
      return (original as (this: unknown, u: unknown) => void).call(this, utterance);
    };
  });
  const errors = await boot(page);
  const bytesBefore = await page.evaluate(key => localStorage.getItem(key), KEY);
  await page.locator('.lxc-item', { hasText: '全部詞彙' }).locator('.lxc-trigger').click();
  await expect(page.locator('#lxc-slot')).toHaveClass(/is-settled/);
  await expect(page.locator('.lxc-card')).toHaveClass(/lxc-read/);

  // Reading content comes from the real Wordbook, with progress.
  await expect(page.locator('.lxc-card strong')).toHaveText('linger');
  await expect(page.locator('.lxc-reading')).toHaveText('/ˈlɪŋɡə/');
  await expect(page.locator('.lxc-meaning')).toContainText('逗留');
  await expect(page.locator('.lxc-example')).toBeVisible();
  await expect(page.locator('.lxc-progress')).toHaveText('1 / 8');

  // No cognitive scoring affordance on the daily path.
  await expect(page.getByRole('button', { name: '認識', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '不認識', exact: true })).toHaveCount(0);
  await expect(page.locator('.s1-rating,.s1-review-content,.s1-portal')).toHaveCount(0);

  // Paging is real and stays inside the folder.
  await page.locator('[data-lxc-next]').click();
  await expect(page.locator('.lxc-card strong')).toHaveText('glimmer');
  await expect(page.locator('.lxc-progress')).toHaveText('2 / 8');
  await expect(page.locator('[data-lxc-prev]')).toBeEnabled();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.lxc-card strong')).toHaveText('linger');
  await expect(page.locator('[data-lxc-prev]')).toBeDisabled();
  await page.locator('.lxc-card').focus();
  await page.keyboard.press('End');
  await expect(page.locator('.lxc-card strong')).toHaveText('月明かり');
  await expect(page.locator('[data-lxc-next]')).toBeDisabled();
  await expect(page.locator('.lxc-progress')).toHaveText('8 / 8');
  await page.keyboard.press('Home');
  await expect(page.locator('.lxc-card strong')).toHaveText('linger');

  // Every reading tool is a real 44px target.
  const tools = await page.locator('.lxc-tool').evaluateAll(nodes => nodes.map(n => Math.round(n.getBoundingClientRect().height)));
  expect(tools).toHaveLength(4);
  for (const height of tools) expect(height).toBeGreaterThanOrEqual(44);

  // Pronunciation either reaches the canonical speech API or degrades with a visible note.
  await page.locator('[data-lxc-speak]').click();
  const speech = await page.evaluate(() => ({
    calls: (window as unknown as { __speakCalls?: number }).__speakCalls ?? 0,
    active: !!(window as unknown as { speechSynthesis?: { speaking: boolean; pending: boolean } }).speechSynthesis &&
      ((window as unknown as { speechSynthesis: { speaking: boolean; pending: boolean } }).speechSynthesis.speaking ||
        (window as unknown as { speechSynthesis: { speaking: boolean; pending: boolean } }).speechSynthesis.pending),
    notice: document.querySelector('.lxc-notice')?.textContent ?? '',
  }));
  expect(speech.calls > 0 || speech.active || speech.notice.length > 0, JSON.stringify(speech)).toBe(true);
  await page.screenshot({ path: info.outputPath('reading-390.png'), fullPage: true });

  // Reading alone must not fabricate learning progress.
  const bytesAfterReading = await page.evaluate(key => localStorage.getItem(key), KEY);
  expect(bytesAfterReading, '翻頁／朗讀不得寫入學習紀錄').toBe(bytesBefore);

  // Starring goes through the canonical Wordbook owner and nothing else.
  await page.locator('[data-lxc-star]').click();
  await expect(page.locator('[data-lxc-star]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.lxc-notice')).toContainText('已取消收藏');
  const afterStar = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), KEY);
  expect(afterStar.state.entries.find((entry: { id: string }) => entry.id === 'l1-linger').favorite).toBe(false);
  expect(afterStar.state.practiceRecords).toHaveLength(0);
  await page.locator('[data-lxc-star]').click();
  await expect.poll(async () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).state.entries.find((entry: { id: string }) => entry.id === 'l1-linger').favorite, KEY)).toBe(true);

  // The explicit review entry is the only door to scoring.
  await expect(page.locator('.lxc-cta')).toHaveText('開始複習「全部詞彙」');
  expect(errors).toEqual([]);
});

test('the legacy collage never mounts in the home or reading flow', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __collage: number[] }).__collage = [];
    const install = () => {
      const log = (window as unknown as { __collage: number[] }).__collage;
      new MutationObserver(records => {
        for (const record of records) {
          const hit = (nodes: NodeListOf<Node>) => [...nodes].some(node => node instanceof Element && (node.matches('.mlx-collage, .moonlex-word-folders-root') || node.querySelector('.mlx-collage, .moonlex-word-folders-root')));
          if (hit(record.addedNodes)) log.push(Math.round(performance.now()));
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.documentElement) install();
    else document.addEventListener('readystatechange', install, { once: true });
  });
  await boot(page);
  await page.locator('.lxc-item', { hasText: '收藏' }).locator('.lxc-trigger').click();
  await expect(page.locator('#lxc-slot')).toHaveClass(/is-settled/);
  await page.locator('[data-lxc-next]').click();
  await page.locator('.lxc-close').click();
  await page.locator('.lxc-item', { hasText: '日語' }).locator('.lxc-trigger').click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '編輯排列' }).click();
  await page.getByRole('button', { name: '完成' }).click();
  await page.reload();
  await prepareInteractiveApp(page);
  expect(await page.evaluate(() => (window as unknown as { __collage: number[] }).__collage), 'Home／Read 全流程零拼貼掛載').toEqual([]);
  expect(await page.locator('.mlx-collage').count()).toBe(0);
});

test('search filters the compact folders without breaking them', async ({ page }) => {
  await boot(page);
  await page.getByLabel('在文件夾內搜尋單詞、讀音或詞義').fill('linger');
  await expect.poll(async () => countOf(page, '全部詞彙')).toBe('1 詞');
  expect(await countOf(page, 'EN 常用')).toBe('1 詞');
  expect(await countOf(page, '日語')).toBe('0 詞');
  expect(await countOf(page, '收藏')).toBe('1 詞');
  await page.getByLabel('在文件夾內搜尋單詞、讀音或詞義').fill('');
  await expect.poll(async () => countOf(page, '全部詞彙')).toBe('8 詞');
});

test('explicit review scores, then hands back without ever flashing the legacy collage', async ({ page }) => {
  const errors = await boot(page);
  await page.locator('.lxc-item', { hasText: '收藏' }).locator('.lxc-trigger').click();
  await expect(page.locator('.lxc-cta')).toHaveText('開始複習「收藏」');
  await page.locator('.lxc-cta').click();
  await expect(page.getByTestId('lexicon-home-compact')).toHaveCount(0);
  await expect(page.locator('[data-lexicon-view="study"]')).toBeVisible();
  // Daily browsing is now the compact grid; scoring starts only on an explicit choice.
  await expect(page.getByTestId('lexicon-study-grid')).toBeVisible();
  await expect(page.locator('.s1-review-content')).toHaveCount(0);
  await expect(page.locator('[data-lexicon-quiz]')).toBeEnabled();
  await page.locator('[data-lexicon-quiz]').click();
  // The quiz seam never becomes a second folder page: no extra back nav exists there.
  await expect(page.getByRole('button', { name: '返回詞夾首頁' })).toHaveCount(0);
  await expect(page.locator('[data-lexicon-view="quiz"]')).toBeVisible();
  await expect(page.locator('.s1-review-content')).toBeVisible();
  await expect(page.locator('.s1-card')).toBeVisible();
  // favoriting is already true for linger; toggle off then on to prove the real action path
  const star = page.locator('.mlx-star');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '認識', exact: true }).click();
  await page.waitForTimeout(500);
  // Frame recorder: the legacy book may only exist while the review portal owns the screen.
  await page.evaluate(() => {
    const frames: Array<{ book: boolean; portal: boolean }> = [];
    (window as unknown as { __frames: typeof frames }).__frames = frames;
    const tick = () => {
      frames.push({ book: !!document.querySelector('.s1-book'), portal: !!document.querySelector('.s1-portal') });
      if (frames.length < 60) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByRole('button', { name: '收回文件夾' }).click();
  await expect(page.locator('.s1-review-content')).toHaveCount(0);
  await page.waitForTimeout(600);
  const flashFrames = await page.evaluate(() => (window as unknown as { __frames: { book: boolean; portal: boolean }[] }).__frames.filter(f => f.book && !f.portal).length);
  expect(flashFrames, '舊拼貼不得在复习 portal 之後仍留在頁面上').toBe(0);
  // Closing the review returns to Compact Home by itself — no organize page, no second nav.
  await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
  await expect(page.locator('[data-lexicon-view]')).toHaveCount(0);
  await expect(page.locator('.mlx-collage')).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-lexicon-folder'))).toBe('starred');
  await expect.poll(async () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).state.practiceRecords.length, KEY)).toBeGreaterThan(0);
  const favorite = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).state.entries.find((entry: { id: string }) => entry.id === 'l1-linger').favorite, KEY);
  expect(favorite).toBe(true);
  expect(errors).toEqual([]);
});

test('reload keeps derivation and the storage contract intact', async ({ page }) => {
  await boot(page);
  const before = { all: await countOf(page, '全部詞彙'), starred: await countOf(page, '收藏') };
  const bytesBefore = await page.evaluate(key => localStorage.getItem(key), KEY);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
  expect(await countOf(page, '全部詞彙')).toBe(before.all);
  expect(await countOf(page, '收藏')).toBe(before.starred);
  const bytesAfter = await page.evaluate(key => localStorage.getItem(key), KEY);
  const parsed = JSON.parse(bytesAfter!);
  expect(parsed.version).toBe(2);
  expect(parsed.state.entries).toHaveLength(entries.length);
  expect(bytesAfter).toBe(bytesBefore);
});

test('compat collage deep link is preserved and compact tokens meet contrast at 1440', async ({ page }, info) => {
  await boot(page, { width: 1440, height: 900, theme: 'light' });
  // The legacy collage has no daily entry any more; it stays reachable only through its compat deep link.
  await page.goto('/moonlex?view=collage');
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-lexicon-view="collage"]')).toBeVisible();
  await expect(page.locator('.s1-book')).toBeVisible();
  await expect(page.locator('.mlx-folder')).toHaveCount(6);
  const canvasHeight = await settledCanvasHeight(page);
  expect(Math.abs(canvasHeight - 615)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath('compat-collage-1440.png'), fullPage: false });
  await page.getByRole('button', { name: '返回詞夾首頁' }).click();
  await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
  await expect(page.locator('[data-lexicon-view]')).toHaveCount(0);
  const contrast = await page.evaluate(() => {
    const parse = (str: string) => {
      let m = str.match(/rgba?\(([^)]+)\)/);
      if (m) { const p = m[1].split(/[,\s\/]+/).filter(Boolean).map(Number); return { rgb: p.slice(0, 3), a: p[3] === undefined ? 1 : p[3] }; }
      m = str.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
      if (m) return { rgb: [+m[1] * 255, +m[2] * 255, +m[3] * 255], a: m[4] === undefined ? 1 : +m[4] };
      return { rgb: [255, 255, 255], a: 1 };
    };
    const lum = (rgb: number[]) => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratioL = (a: number, b: number) => { const x = a + 0.05, y = b + 0.05; return +(x > y ? x / y : y / x).toFixed(2); };
    const bgLum = (el: Element) => {
      const stack: { rgb: number[]; a: number }[] = [];
      let node: Element | null = el;
      while (node && node !== document.documentElement) {
        const p = parse(getComputedStyle(node).backgroundColor);
        stack.push(p);
        if (p.a >= 0.99) break;
        node = node.parentElement;
      }
      if (!stack.length || stack[stack.length - 1].a < 0.99) stack.push(parse(getComputedStyle(document.body).backgroundColor));
      let base = stack[stack.length - 1].rgb;
      for (let i = stack.length - 2; i >= 0; i--) base = [0, 1, 2].map(k => stack[i].a * stack[i].rgb[k] + (1 - stack[i].a) * base[k]);
      return lum(base);
    };
    const measure = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return -1;
      return ratioL(lum(parse(getComputedStyle(el).color).rgb), bgLum(el));
    };
    const probe = document.createElement('span');
    probe.style.outline = '2px solid var(--accent)';
    document.body.append(probe);
    const focusLum = lum(parse(getComputedStyle(probe).outlineColor).rgb);
    probe.remove();
    return {
      title: measure('.lxc-sec-title'), name: measure('.lxc-name'), edit: measure('.lxc-edit'),
      count: measure('.lxc-count'), recent: measure('.lxc-recent-row span'),
      focus: ratioL(focusLum, bgLum(document.querySelector('.lxc-home')!)),
    };
  });
  for (const [key, value] of Object.entries(contrast)) {
    if (key === 'focus') expect(value, key).toBeGreaterThanOrEqual(3);
    else expect(value, key).toBeGreaterThanOrEqual(4.5);
  }
});

test('compat collage keeps canvas geometry, single region, focus return and no outer drift', async ({ page }) => {
  const expected: Record<number, number> = { 360: 523, 390: 559, 430: 647, 1280: 615 };
  for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1280, 900]] as const) {
    await boot(page, { width, height, theme: 'light' });
    const home = await page.evaluate(() => ({
      canvas: document.querySelectorAll('.mlx-collage').length,
      home: document.querySelectorAll('[data-testid="lexicon-home-compact"]').length,
      docScrollTop: document.documentElement.scrollTop,
    }));
    expect(home).toEqual({ canvas: 0, home: 1, docScrollTop: 0 });
    await page.goto('/moonlex?view=collage');
    await prepareInteractiveApp(page);
    await expect(page.locator('.mlx-collage .mlx-folder')).toHaveCount(6);
    await expect(page.getByTestId('lexicon-home-compact')).toHaveCount(0);
    const canvasHeight = await settledCanvasHeight(page);
    const organize = await page.evaluate(settledHeight => {
      const main = document.querySelector('.app-main') as HTMLElement;
      const bar = document.querySelector('.moonlex-command-bar')!.getBoundingClientRect();
      const back = document.querySelector('.moonlex-organize-back')!.getBoundingClientRect();
      const folders = [...document.querySelectorAll<HTMLElement>('.mlx-folder')].map(el => el.getBoundingClientRect());
      main.scrollTop = 120;
      return {
        canvasHeight: settledHeight,
        toolbarBottom: bar.bottom,
        firstFolderTop: Math.min(...folders.map(r => r.top)),
        back: [Math.round(back.width), Math.round(back.height)],
        docScrollTop: document.documentElement.scrollTop,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    }, canvasHeight);
    expect(Math.abs(organize.canvasHeight - expected[width]), `${width}px canvas height`).toBeLessThanOrEqual(1);
    expect(organize.firstFolderTop).toBeGreaterThan(organize.toolbarBottom);
    expect(organize.back[1]).toBeGreaterThanOrEqual(44);
    expect(organize.docScrollTop, 'outer document must not scroll').toBe(0);
    expect(organize.overflowX).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('lexicon-home-compact')).toBeVisible();
    await expect(page.locator('.mlx-collage')).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-lexicon-edit-entry'))).toBe(true);
  }
});

test('edit mode reorders the same six folders in place without opening cards', async ({ page }, info) => {
  await boot(page);
  const names = async () => page.locator('.lxc-name').allInnerTexts();
  const baseline = await names();
  expect(baseline).toEqual(['今日新詞', '收藏', '待複習', '全部詞彙', 'EN 常用', '日語']);

  await page.getByRole('button', { name: '編輯排列' }).click();
  await expect(page.getByTestId('lexicon-home-compact')).toHaveCount(1);
  await expect(page.locator('.lxc-grid')).toHaveAttribute('data-lxc-edit', 'on');
  await expect(page.getByRole('button', { name: '完成' })).toBeVisible();
  await expect(page.locator('.lxc-move')).toHaveCount(12);
  await expect(page.locator('.lxc-edit-note')).toBeVisible();
  // bounds: the first cell cannot move earlier and the last cannot move later
  await expect(page.locator('.lxc-item').first().locator('[data-lxc-move="prev"]')).toBeDisabled();
  await expect(page.locator('.lxc-item').last().locator('[data-lxc-move="next"]')).toBeDisabled();

  // organizing must not trigger the card reveal
  await page.locator('.lxc-item').first().locator('.lxc-trigger').click();
  await expect(page.locator('#lxc-slot')).toHaveCount(0);

  await page.locator('.lxc-item').nth(2).locator('[data-lxc-move="prev"]').click();
  await expect.poll(async () => (await names()).join(',')).toBe('今日新詞,待複習,收藏,全部詞彙,EN 常用,日語');
  await page.locator('.lxc-item').nth(0).locator('[data-lxc-move="next"]').click();
  await expect.poll(async () => (await names()).join(',')).toBe('待複習,今日新詞,收藏,全部詞彙,EN 常用,日語');
  await page.screenshot({ path: info.outputPath('edit-mode-390.png'), fullPage: true });

  // keyboard move on the focused cell
  await page.locator('.lxc-item').nth(1).locator('.lxc-trigger').focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await names()).join(',')).toBe('今日新詞,待複習,收藏,全部詞彙,EN 常用,日語');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-lexicon-folder'))).toBe('today');

  // Escape exits edit mode and normal opening works again
  await page.keyboard.press('Escape');
  await expect(page.locator('.lxc-grid')).not.toHaveAttribute('data-lxc-edit', 'on');
  await expect(page.locator('.lxc-move')).toHaveCount(0);
  await page.locator('.lxc-item', { hasText: '收藏' }).locator('.lxc-trigger').click();
  await expect(page.locator('#lxc-slot')).toHaveClass(/is-settled/);
  await expect(page.locator('.lxc-card strong')).toHaveText('linger');
  await page.locator('.lxc-close').click();
  await expect(page.locator('#lxc-slot')).toHaveCount(0);

  // 完成 exits too, and the reordered order keeps real counts and the study seam
  await page.getByRole('button', { name: '編輯排列' }).click();
  await page.locator('.lxc-item').nth(0).locator('[data-lxc-move="next"]').click();
  await page.getByRole('button', { name: '完成' }).click();
  await expect(page.locator('.lxc-grid')).not.toHaveAttribute('data-lxc-edit', 'on');
  expect(await countOf(page, '收藏')).toBe('2 詞');
  expect(await countOf(page, '全部詞彙')).toBe('8 詞');
  await page.locator('.lxc-item', { hasText: '日語' }).locator('.lxc-trigger').click();
  await expect(page.locator('.lxc-cta')).toBeVisible();
});

test('unified home keeps the Phase 1.2 outer-scroll contract on the current surface', async ({ page }) => {
  for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
    await boot(page, { width, height, theme: 'light' });
    const headerTop = () => page.evaluate(() => Math.round(document.querySelector('.system-top-bar')!.getBoundingClientRect().top));
    const baseline = { top: await headerTop(), overflow: await page.evaluate(() => getComputedStyle(document.body).overflowY) };
    expect(baseline.overflow, `${width}px body overflow`).toBe('clip');
    expect(baseline.top, `${width}px header must not drift`).toBe(0);

    // Opening a card grows the page; the outer document must still refuse to scroll.
    await page.locator('.lxc-item', { hasText: '收藏' }).locator('.lxc-trigger').click();
    await expect(page.locator('#lxc-slot')).toHaveClass(/is-settled/);
    await page.locator('.app-main').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.locator('.lxc-card .lxc-cta').scrollIntoViewIfNeeded();
    await page.locator('.moonlex-search input').focus();
    await page.keyboard.press('Tab');
    await page.evaluate(() => { document.documentElement.scrollTop = 40; document.body.scrollTop = 40; document.documentElement.scrollTo(0, 40); });
    await expect.poll(() => page.evaluate(() => [document.documentElement.scrollTop, document.body.scrollTop, Math.round(document.querySelector('.system-top-bar')!.getBoundingClientRect().top)]), { timeout: 3000 }).toEqual([0, 0, 0]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
  // Route scoping: leaving /moonlex releases the clip, so this is not a global lock.
  await page.goto('/');
  await prepareInteractiveApp(page);
  expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).not.toBe('clip');
});

test('reduced transparency / forced-colors fallback keeps the reading surface usable', async ({ page }, info) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await boot(page);
  await page.locator('.lxc-item', { hasText: '收藏' }).locator('.lxc-trigger').click();
  await expect(page.locator('#lxc-slot')).toHaveClass(/is-settled/);
  await expect(page.locator('.lxc-card strong')).toHaveText('linger');
  // The reading affordances stay reachable and bordered in forced-colors mode.
  await expect(page.locator('[data-lxc-star]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-lxc-next]').click();
  await expect(page.locator('.lxc-card strong')).toHaveText('木漏れ日');
  const borders = await page.evaluate(() => [...document.querySelectorAll('.lxc-tool,.lxc-example,.lxc-card')].map(el => getComputedStyle(el).borderTopWidth));
  for (const width of borders) expect(parseFloat(width)).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath('forced-colors-390.png'), fullPage: false });
  await page.locator('.lxc-close').click();
  await expect(page.locator('#lxc-slot')).toHaveCount(0);
});

test('reduced motion keeps the reading surface instant but fully functional', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page);
  await page.locator('.lxc-item', { hasText: '全部詞彙' }).locator('.lxc-trigger').click();
  await expect(page.locator('#lxc-slot')).toHaveClass(/is-settled/);
  const motion = await page.evaluate(() => ({
    slot: Number.parseFloat(getComputedStyle(document.querySelector('.lxc-slot')!).transitionDuration),
    tool: Number.parseFloat(getComputedStyle(document.querySelector('.lxc-tool')!).transitionDuration),
    inner: getComputedStyle(document.querySelector('.lxc-inner')!).getPropertyValue('--lxc-motion').trim(),
  }));
  // The project's reduced-motion convention is `.01ms !important`, and the slot's own
  // duration variable collapses to 0ms; assert both instead of a literal '0s'.
  expect(motion.inner, '--lxc-motion').toBe('0ms');
  expect(motion.slot, 'slot transition').toBeLessThanOrEqual(0.001);
  expect(motion.tool, 'tool transition').toBeLessThanOrEqual(0.001);
  await expect(page.locator('.lxc-card strong')).toHaveText('linger');
  await page.locator('[data-lxc-next]').click();
  await expect(page.locator('.lxc-card strong')).toHaveText('glimmer');
  await page.keyboard.press('Escape');
  await expect(page.locator('#lxc-slot')).toHaveCount(0);
});