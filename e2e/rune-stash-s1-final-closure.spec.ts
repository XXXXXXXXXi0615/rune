import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/rune-stash-s1-final-closure/', import.meta.url));
const KEY = 'lunartide_inspiration_items';
const STASH_KEY = 'lunartide-rune-stash-v1';
const CURSOR_KEY = 'lunartide-rune-cursor-v1';

const compact = (value: string) => Array.from(value.replace(/\s+/g, ' ').trim()).slice(0, 72).join('').trim();

const EN_CONTENT = `Masterpiece, best quality, character design sheet, front and side view,
off-white background, detailed facial features, soft cinematic lighting,
fabric folds, 4k reference art.`;
const EN_TITLE = compact(EN_CONTENT.split(/\r?\n/).join(' '));

const ZH_TITLE = '仔細觀察並解讀參考圖像，進行「深度分析」。';
const ZH_CONTENT = `# ${ZH_TITLE}

- **外貌錨點**：髮色及光澤 / 挑染的顏色及左右位置 / 頭髮長度及飄逸度 / 瀏海形狀 / 眼睛顏色及形狀 / 眼神 / 膚色 / 身高比例 / 服裝款式及配色 / 獨特配飾的類型及左右位置 / 感知年齡
- **內在自我**：公眾形象與私人形象 / 內心矛盾 / 勇敢與羞澀 / 虛榮心 / 執念 / 喜歡和不喜歡的食物 / 常見錯誤 / 第一印象與現實的差異
- **確定的第一人稱代詞**：選擇一個第一人稱代詞、句末句式和常用語
- **世界線與基礎**：外貌基礎與內在自我一一對應
- **獨特點**：識別出該人物的三個獨特特徵，並選擇重疊最少的一個特徵。

《設定圖》

${Array.from({ length: 30 }, (_, index) => `第 ${index + 1} 段：這是一段用於測試閱讀密度與長文捲動的中文內容，必須保持可選取、可複製，且不被頁尾遮蔽。`).join('\n\n')}`;

const LONG_TITLE = '這是一個非常長的 Prompt 標題，用來確認標題不會撐大 Header，也不會把正文與頁尾擠出可視範圍。'.repeat(3);
const LONG_CONTENT = `# 長標題段落

${Array.from({ length: 20 }, (_, index) => `段落 ${index + 1}：長標題下的正文必須完整可讀，頁尾永遠固定於視窗內。`).join('\n\n')}`;

const EXACT_START = '\n# 保留原文\n\n第一行\t有 Tab\n\n> 引用\n\n```text\n  code  \n```\n\n\n';
const EXACT_NEXT = '\n# 更新後\n\n  前後空白必須保留  \n\n- 一\n\n```\n<tag>\n```\n\n';

type SeedItem = {
  id: string;
  type: 'prompt';
  title: string;
  content: string;
  tags: string[];
  source?: string;
  pinned: boolean;
  promptCategory: string;
  createdAt: string;
  updatedAt: string;
};

const SEED: SeedItem[] = [
  {
    id: 's1-en-blank-repro', type: 'prompt', title: EN_TITLE, content: EN_CONTENT,
    tags: [], pinned: false, promptCategory: 'other',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 's1-zh-long', type: 'prompt', title: ZH_TITLE, content: ZH_CONTENT,
    tags: ['分析', '角色'], source: '內部視覺分析', pinned: false, promptCategory: 'work',
    createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    id: 's1-long-title', type: 'prompt', title: LONG_TITLE, content: LONG_CONTENT,
    tags: ['長標題'], source: '來源', pinned: false, promptCategory: 'study',
    createdAt: '2026-01-03T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z',
  },
  {
    id: 's1-exact', type: 'prompt', title: '保留原文', content: EXACT_START,
    tags: ['原文'], source: '精確來源', pinned: true, promptCategory: 'airp',
    createdAt: '2026-01-04T00:00:00.000Z', updatedAt: '2026-01-04T00:00:00.000Z',
  },
];

async function boot(page: Page, viewport: { width: number; height: number }, theme: 'light' | 'dark' = 'light') {
  const errors = collectErrors(page);
  await page.setViewportSize(viewport);
  await page.addInitScript(({ items, selectedTheme }) => {
    if (sessionStorage.getItem('s1-final-closure-seeded') === 'true') return;
    sessionStorage.setItem('s1-final-closure-seeded', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, isUnlocked: true },
        theme: selectedTheme, conversations: [], providers: [], aiRoles: {},
      },
      version: 2,
    }));
    localStorage.setItem('lunartide_inspiration_items', JSON.stringify(items));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [] }, version: 1 }));
    localStorage.setItem('lunartide-rune-cursor-v1', JSON.stringify({ state: { installedPacks: {}, activePackId: 'builtin:rune-default' }, version: 1 }));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => { (window as Window & { __s1Clipboard?: string }).__s1Clipboard = value; } },
    });
  }, { items: SEED, selectedTheme: theme });
  await page.goto('/stash');
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prompt Library' })).toBeVisible();
  return errors;
}

async function openPrompt(page: Page, id: string) {
  await page.locator(`[data-prompt-id="${id}"]`).getByRole('button', { name: /^開啟 Prompt：/ }).click();
  const dialog = page.locator('.prompt-detail');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function detailMetrics(page: Page) {
  return page.locator('.prompt-detail').evaluate((dialog) => {
    const body = dialog.querySelector<HTMLElement>('.prompt-markdown')!;
    const footer = dialog.querySelector<HTMLElement>(':scope > footer')!;
    const header = dialog.querySelector<HTMLElement>(':scope > header')!;
    const title = header.querySelector<HTMLElement>('h2')!;
    const bodyStyle = getComputedStyle(body);
    const titleStyle = getComputedStyle(title);
    const bodyRect = body.getBoundingClientRect();
    const footerRect = footer.getBoundingClientRect();
    const dialogRect = dialog.getBoundingClientRect();
    return {
      dialog: { x: dialogRect.x, y: dialogRect.y, width: dialogRect.width, height: dialogRect.height, bottom: dialogRect.bottom },
      header: { height: header.getBoundingClientRect().height, bottom: header.getBoundingClientRect().bottom },
      title: {
        height: title.getBoundingClientRect().height,
        fontSize: titleStyle.fontSize,
        fontWeight: titleStyle.fontWeight,
        lineHeight: titleStyle.lineHeight,
        lineClamp: titleStyle.webkitLineClamp,
        overflow: titleStyle.overflow,
      },
      body: {
        top: bodyRect.top, bottom: bodyRect.bottom, height: bodyRect.height,
        clientHeight: body.clientHeight, scrollHeight: body.scrollHeight, scrollTop: body.scrollTop,
        fontSize: bodyStyle.fontSize, fontWeight: bodyStyle.fontWeight, lineHeight: bodyStyle.lineHeight,
        overflowY: bodyStyle.overflowY, overflowX: bodyStyle.overflowX,
        userSelect: bodyStyle.getPropertyValue('user-select') || bodyStyle.getPropertyValue('-webkit-user-select'),
        horizontalOverflow: body.scrollWidth - body.clientWidth,
      },
      footer: { top: footerRect.top, bottom: footerRect.bottom, height: footerRect.height },
      textLength: (body.textContent ?? '').length,
      childTags: [...body.children].map((element) => element.tagName),
    };
  });
}

test.beforeAll(() => mkdirSync(evidenceDir, { recursive: true }));

test('A. same-ID single-paragraph prompt keeps its full Detail body', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'light');
  const dialog = await openPrompt(page, 's1-en-blank-repro');
  const markdown = dialog.locator('.prompt-markdown');
  await expect(markdown).toContainText('Masterpiece, best quality, character design sheet');
  await expect(markdown).toContainText('4k reference art.');
  const metrics = await detailMetrics(page);
  expect(metrics.textLength).toBeGreaterThan(EN_TITLE.length);
  expect(metrics.body.clientHeight).toBeGreaterThan(80);
  expect(metrics.childTags).toEqual(['P']);
  expect(metrics.body.bottom).toBeLessThanOrEqual(metrics.footer.top + 1);
  expect(metrics.footer.bottom).toBeLessThanOrEqual(844 + 1);
  await page.screenshot({ path: `${evidenceDir}A-en-long-body-390x844-light-${info.project.name}.png` });
  writeFileSync(`${evidenceDir}A-en-long-body-390x844-light-${info.project.name}.json`, JSON.stringify({ title: EN_TITLE, content: EN_CONTENT, metrics }, null, 2));
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('B. Chinese long Markdown density, selection, scrolling and exact copy', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'light');
  const dialog = await openPrompt(page, 's1-zh-long');
  const markdown = dialog.locator('.prompt-markdown');
  const metrics = await detailMetrics(page);
  expect(metrics.title).toMatchObject({ fontSize: '19px', fontWeight: '650', lineClamp: '2', overflow: 'hidden' });
  expect(metrics.title.height).toBeLessThanOrEqual(Number.parseFloat(metrics.title.lineHeight) * 2 + 1);
  expect(metrics.header.height).toBeLessThanOrEqual(130);
  expect(metrics.body).toMatchObject({ fontSize: '14px', fontWeight: '400', lineHeight: '22.4px', overflowY: 'auto', userSelect: 'text' });
  expect(metrics.body.horizontalOverflow).toBeLessThanOrEqual(1);
  expect(metrics.body.bottom).toBeLessThanOrEqual(metrics.footer.top + 1);
  expect(metrics.footer.bottom).toBeLessThanOrEqual(844 + 1);

  const paragraph = await markdown.locator('li').first().evaluate((node) => {
    const style = getComputedStyle(node);
    const strong = node.querySelector('strong')!;
    return {
      fontSize: style.fontSize, lineHeight: style.lineHeight,
      marginTop: style.marginTop, marginBottom: style.marginBottom,
      strongWeight: getComputedStyle(strong).fontWeight,
    };
  });
  expect(paragraph.fontSize).toBe('14px');
  expect(Number.parseFloat(paragraph.lineHeight)).toBeCloseTo(22.4, 1);
  expect(Number.parseFloat(paragraph.marginTop)).toBeCloseTo(3.08, 1);
  expect(Number.parseFloat(paragraph.marginBottom)).toBeCloseTo(3.08, 1);
  expect(paragraph.strongWeight).toBe('600');

  const bodyText = await markdown.evaluate((node) => node.textContent ?? '');
  expect(bodyText).not.toContain(ZH_TITLE);
  expect(bodyText).toContain('外貌錨點');

  await markdown.evaluate((node) => {
    const target = node.querySelector('li')!;
    const range = document.createRange();
    range.selectNodeContents(target);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toContain('外貌錨點');

  await dialog.getByRole('button', { name: '复制原文', exact: true }).click();
  expect(await page.evaluate(() => (window as Window & { __s1Clipboard?: string }).__s1Clipboard)).toBe(ZH_CONTENT);

  await markdown.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const scrolled = await markdown.evaluate((node) => ({
    scrollTop: node.scrollTop,
    lastBottom: node.lastElementChild!.getBoundingClientRect().bottom,
    bodyBottom: node.getBoundingClientRect().bottom,
  }));
  expect(scrolled.scrollTop).toBeGreaterThan(0);
  expect(scrolled.lastBottom).toBeLessThanOrEqual(scrolled.bodyBottom + 1);

  await page.screenshot({ path: `${evidenceDir}B-zh-detail-390x844-light-${info.project.name}.png` });
  writeFileSync(`${evidenceDir}B-zh-detail-390x844-light-${info.project.name}.json`, JSON.stringify({ paragraph, metrics, scrolled }, null, 2));
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('C. long title stays clamped and the footer never covers the body', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'dark');
  const dialog = await openPrompt(page, 's1-long-title');
  const metrics = await detailMetrics(page);
  expect(metrics.title.lineClamp).toBe('2');
  expect(metrics.title.height).toBeLessThanOrEqual(Number.parseFloat(metrics.title.lineHeight) * 2 + 1);
  expect(metrics.header.height).toBeLessThanOrEqual(130);
  expect(metrics.body.top).toBeGreaterThanOrEqual(metrics.header.bottom);
  expect(metrics.footer.top).toBeGreaterThanOrEqual(metrics.body.bottom - 1);
  expect(metrics.footer.bottom).toBeLessThanOrEqual(844 + 1);
  expect(await dialog.getByText('来源：來源', { exact: true })).toBeVisible();
  expect(await dialog.getByText('#長標題', { exact: true })).toBeVisible();

  const markdown = dialog.locator('.prompt-markdown');
  await markdown.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const scrolled = await markdown.evaluate((node) => ({
    scrollTop: node.scrollTop,
    lastBottom: node.lastElementChild!.getBoundingClientRect().bottom,
    bodyBottom: node.getBoundingClientRect().bottom,
  }));
  expect(scrolled.scrollTop).toBeGreaterThan(0);
  expect(scrolled.lastBottom).toBeLessThanOrEqual(scrolled.bodyBottom + 1);

  for (const name of ['加入收藏', '复制原文', '编辑']) {
    const button = dialog.getByRole('button', { name, exact: true });
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.y + box!.height).toBeLessThanOrEqual(844 + 1);
    const hit = await button.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const hitNode = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return hitNode === node || node.contains(hitNode);
    });
    expect(hit).toBe(true);
  }

  await page.screenshot({ path: `${evidenceDir}C-long-title-390x844-dark-${info.project.name}.png` });
  writeFileSync(`${evidenceDir}C-long-title-390x844-dark-${info.project.name}.json`, JSON.stringify({ titleLength: LONG_TITLE.length, metrics, scrolled }, null, 2));
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('D. edit save reload keeps the same ID and byte-identical canonical Markdown', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'light');
  const before = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((item: { id: string }) => item.id === 's1-exact'), KEY);

  await openPrompt(page, 's1-exact');
  await page.locator('.prompt-detail').getByRole('button', { name: '编辑', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '編輯 Prompt' });
  await editor.getByLabel('Markdown 原文').fill(EXACT_NEXT);
  await editor.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.locator('.prompt-detail')).toBeVisible();

  const afterSave = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((item: { id: string }) => item.id === 's1-exact'), KEY);
  expect(afterSave.id).toBe('s1-exact');
  expect(afterSave.content).toBe(EXACT_NEXT);
  expect(afterSave.title).toBe(before.title);
  expect(afterSave.tags).toEqual(before.tags);
  expect(afterSave.source).toBe(before.source);
  expect(afterSave.pinned).toBe(before.pinned);

  await page.locator('.prompt-detail').getByRole('button', { name: '复制原文', exact: true }).click();
  expect(await page.evaluate(() => (window as Window & { __s1Clipboard?: string }).__s1Clipboard)).toBe(EXACT_NEXT);

  await page.reload();
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await openPrompt(page, 's1-exact');
  await page.locator('.prompt-detail').getByRole('button', { name: '编辑', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '編輯 Prompt' }).getByLabel('Markdown 原文')).toHaveValue(EXACT_NEXT);
  const afterReload = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((item: { id: string }) => item.id === 's1-exact'), KEY);
  expect(afterReload.content).toBe(EXACT_NEXT);
  expect(afterReload.updatedAt).toBe(afterSave.updatedAt);

  await page.screenshot({ path: `${evidenceDir}D-reload-exact-editor-390x844-light-${info.project.name}.png` });
  writeFileSync(`${evidenceDir}D-reload-exact-390x844-light-${info.project.name}.json`, JSON.stringify({
    id: afterReload.id, beforeContent: before.content, savedContent: afterSave.content, reloadedContent: afterReload.content,
    byteIdentical: afterReload.content === EXACT_NEXT && afterSave.content === EXACT_NEXT,
  }, null, 2));
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('E. favorite, dirty guard, delete and save failure recovery do not regress', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'light');
  const zhCard = page.locator('[data-prompt-id="s1-zh-long"]');
  await zhCard.getByRole('button', { name: '加入收藏', exact: true }).click();
  await expect(zhCard.getByRole('button', { name: '取消收藏', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((item: { id: string }) => item.id === 's1-zh-long').pinned, KEY)).toBe(true);

  await zhCard.getByRole('button', { name: '更多：' + ZH_TITLE }).click();
  await page.getByRole('menuitem', { name: '编辑', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '編輯 Prompt' });
  await editor.getByLabel('Markdown 原文').fill(`${ZH_CONTENT}\nchanged`);
  await editor.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect(editor).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await page.getByRole('button', { name: '舍弃' }).click();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((item: { id: string }) => item.id === 's1-zh-long').content, KEY)).toBe(ZH_CONTENT);

  await page.locator('[data-prompt-id="s1-exact"]').getByRole('button', { name: '更多：保留原文' }).click();
  await page.getByRole('menuitem', { name: '编辑', exact: true }).click();
  const failureEditor = page.getByRole('dialog', { name: '編輯 Prompt' });
  await failureEditor.getByLabel('Markdown 原文').fill('# Failure Draft\n\nmust remain');
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    (window as Window & { __restoreStorage?: () => void }).__restoreStorage = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, name, value);
    };
  }, KEY);
  await failureEditor.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(failureEditor.getByRole('alert')).toContainText('草稿仍保留');
  await expect(failureEditor.getByLabel('Markdown 原文')).toHaveValue('# Failure Draft\n\nmust remain');
  await page.evaluate(() => (window as Window & { __restoreStorage?: () => void }).__restoreStorage?.());
  await failureEditor.getByRole('button', { name: '取消' }).click();
  await page.getByRole('button', { name: '舍弃' }).click();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((item: { id: string }) => item.id === 's1-exact').content, KEY)).toBe(EXACT_START);

  await page.locator('[data-prompt-id="s1-long-title"]').getByRole('button', { name: `更多：${LONG_TITLE}` }).click();
  await page.getByRole('menuitem', { name: '删除', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: '删除 Prompt？' })).toBeVisible();
  await page.getByRole('button', { name: '确认删除' }).click();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').some((item: { id: string }) => item.id === 's1-long-title'), KEY)).toBe(false);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').length, KEY)).toBe(3);
  expect(await page.evaluate((stash) => localStorage.getItem(stash), STASH_KEY)).toBe(JSON.stringify({ state: { items: [] }, version: 1 }));
  expect(await page.evaluate((cursor) => JSON.parse(localStorage.getItem(cursor) || '{}').state.activePackId, CURSOR_KEY)).toBe('builtin:rune-default');

  await page.screenshot({ path: `${evidenceDir}E-regression-favorite-delete-390x844-light-${info.project.name}.png` });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('F. Cursor Wait PNG runtime record (read-only, no Cursor changes)', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'light');
  await page.getByRole('tab', { name: '指針' }).click();
  await expect(page.locator('.stash-cursor-library')).toBeVisible();
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('img')].every((image) => image.complete), null, { timeout: 5000 }).catch(() => undefined);
  const images = await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.stash-cursor-library img')].map((image) => ({
    src: image.getAttribute('src'), alt: image.alt,
    naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, complete: image.complete,
  })));
  expect(images.length).toBeGreaterThanOrEqual(3);
  await page.screenshot({ path: `${evidenceDir}F-cursor-wait-record-390x844-light-${info.project.name}.png` });
  writeFileSync(`${evidenceDir}F-cursor-wait-record-390x844-light-${info.project.name}.json`, JSON.stringify({ images, note: 'Recorded only. Cursor module was not modified in S1.' }, null, 2));
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const viewport of [
  { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 },
  { width: 390, height: 500 }, { width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`G. detail matrix ${viewport.width}x${viewport.height} ${theme}`, async ({ page }, info) => {
      const errors = await boot(page, viewport, theme);
      const shell = await page.getByTestId('app-shell-ready').boundingBox();
      const dialog = await openPrompt(page, 's1-zh-long');
      const metrics = await detailMetrics(page);

      expect(metrics.body).toMatchObject({ fontSize: '14px', lineHeight: '22.4px', overflowY: 'auto' });
      expect(metrics.title.lineClamp).toBe('2');
      expect(metrics.title.height).toBeLessThanOrEqual(Number.parseFloat(metrics.title.lineHeight) * 2 + 1);
      expect(metrics.body.horizontalOverflow).toBeLessThanOrEqual(1);
      expect(metrics.body.bottom).toBeLessThanOrEqual(metrics.footer.top + 1);
      expect(metrics.footer.bottom).toBeLessThanOrEqual(viewport.height + 1);
      expect(metrics.dialog.x).toBeGreaterThanOrEqual(-1);
      expect(metrics.dialog.x + metrics.dialog.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(shell).not.toBeNull();
      expect(metrics.dialog.width).toBeLessThanOrEqual(shell!.width + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

      const markdown = dialog.locator('.prompt-markdown');
      await markdown.evaluate((node) => { node.scrollTop = node.scrollHeight; });
      const scrolled = await markdown.evaluate((node) => ({
        scrollTop: node.scrollTop,
        lastBottom: node.lastElementChild!.getBoundingClientRect().bottom,
        bodyBottom: node.getBoundingClientRect().bottom,
      }));
      expect(scrolled.scrollTop).toBeGreaterThan(0);
      expect(scrolled.lastBottom).toBeLessThanOrEqual(scrolled.bodyBottom + 1);

      for (const name of ['加入收藏', '复制原文', '编辑']) {
        const box = await dialog.getByRole('button', { name, exact: true }).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
      }

      if ((viewport.width === 390 && viewport.height === 844) || (viewport.width === 1440 && theme === 'light')) {
        await page.screenshot({ path: `${evidenceDir}G-${viewport.width}x${viewport.height}-${theme}-${info.project.name}.png` });
      }
      writeFileSync(`${evidenceDir}G-${viewport.width}x${viewport.height}-${theme}-${info.project.name}.json`, JSON.stringify({
        viewport, theme, shell, metrics, scrolled,
      }, null, 2));
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}
