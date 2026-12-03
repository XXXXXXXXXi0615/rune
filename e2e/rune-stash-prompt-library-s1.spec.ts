import { expect, test, type Page } from '@playwright/test';

const KEY = 'lunartide_inspiration_items';
const STASH_KEY = 'lunartide-rune-stash-v1';
const CURSOR_KEY = 'lunartide-rune-cursor-v1';

const legacy = {
  id: 'legacy-prompt', title: 'Legacy Prompt', type: 'prompt',
  content: '# Legacy\n\nkeep old', tags: ['legacy'], source: 'legacy source', pinned: false,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};

async function boot(page: Page, theme: 'light' | 'dark' = 'light') {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error' && !message.text().includes('ERR_')) errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(({ seed, selectedTheme }) => {
    if (sessionStorage.getItem('prompt-s1-seeded') === 'true') return;
    sessionStorage.setItem('prompt-s1-seeded', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, theme: selectedTheme, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    localStorage.setItem('lunartide_inspiration_items', JSON.stringify([seed]));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [] }, version: 1 }));
    localStorage.setItem('lunartide-rune-cursor-v1', JSON.stringify({ state: { installedPacks: {}, activePackId: 'builtin:rune-default' }, version: 1 }));
  }, { seed: legacy, selectedTheme: theme });
  await page.goto('/stash');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prompt Library' })).toBeVisible();
  return () => expect(errors).toEqual([]);
}

test('canonical CRUD, exact markdown, legacy compatibility, dirty guard and store isolation', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const clean = await boot(page);
  const baseline = await page.evaluate(({ stash, cursor }) => ({
    stash: localStorage.getItem(stash), cursor: localStorage.getItem(cursor), app: localStorage.getItem('lunartide_data'),
  }), { stash: STASH_KEY, cursor: CURSOR_KEY });

  await expect(page.getByText('Legacy Prompt', { exact: true })).toBeVisible();
  await expect(page.locator('[data-prompt-id="legacy-prompt"]')).toContainText('其他');
  await expect(page.locator('[data-prompt-id="legacy-prompt"] .prompt-card-main p')).toHaveCount(0);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]')[0].promptCategory, KEY)).toBeUndefined();

  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  await expect(editor.getByLabel('標題')).toHaveCount(0);
  await expect(editor.getByLabel(/標籤/)).toHaveCount(0);
  await expect(editor.getByLabel(/來源/)).toHaveCount(0);
  await editor.getByRole('button', { name: '學習' }).click();
  const exact = '\n# Exact Prompt\n\n- 一\n- 二\n\n```html\n<script>window.__pwned=1</script>\n```\n';
  await editor.getByLabel('Markdown 原文').fill(exact);

  await editor.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect(editor).toBeVisible();
  expect(JSON.parse(await page.evaluate((key) => localStorage.getItem(key) || '[]', KEY))).toHaveLength(1);

  await editor.getByRole('button', { name: '儲存' }).click();
  const exactDetail = page.getByRole('dialog', { name: 'Exact Prompt' });
  await expect(exactDetail).toBeVisible();
  await expect(exactDetail.getByRole('heading', { name: 'Exact Prompt', exact: true })).toHaveCount(1);
  await expect(exactDetail.locator('.prompt-markdown').getByRole('heading', { name: 'Exact Prompt', exact: true })).toHaveCount(0);
  await expect(page.locator('.prompt-markdown pre code')).toContainText('<script>window.__pwned=1</script>');
  expect(await page.evaluate(() => (window as typeof window & { __pwned?: number }).__pwned)).toBeUndefined();
  await page.getByRole('dialog', { name: 'Exact Prompt' }).getByRole('button', { name: '复制原文' }).click();
  await expect(page.getByText('已複製 Prompt 原文')).toBeVisible();
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(exact);
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), KEY);
  const saved = stored.find((item: { title: string }) => item.title === 'Exact Prompt');
  expect(saved.content).toBe(exact);
  expect(saved.promptCategory).toBe('study');
  expect(saved.tags).toEqual([]);
  expect(saved.source).toBeUndefined();

  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await page.getByText('Exact Prompt', { exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Exact Prompt' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Exact Prompt' }).getByRole('button', { name: '编辑', exact: true }).click();
  await expect(page.getByLabel('Markdown 原文')).toHaveValue(exact);
  await page.getByLabel('Markdown 原文').fill(`${exact}changed`);
  await page.getByRole('tab', { name: '顏文字', exact: true }).dispatchEvent('click');
  await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await page.getByRole('button', { name: '舍弃' }).click();
  await expect(page.getByLabel('顏文字分類')).toBeVisible();
  const unchanged = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((item: { title: string }) => item.title === 'Exact Prompt').content, KEY);
  expect(unchanged).toBe(exact);

  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await page.locator('[data-prompt-id="legacy-prompt"]').getByRole('button', { name: '加入收藏' }).click();
  await page.getByText('Legacy Prompt', { exact: true }).click();
  await page.getByRole('dialog', { name: 'Legacy Prompt' }).getByRole('button', { name: '编辑', exact: true }).click();
  await page.getByLabel('Markdown 原文').fill('# Legacy updated\n\nkeep metadata');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  const preserved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((entry: { id: string }) => entry.id === 'legacy-prompt'), KEY);
  expect(preserved.title).toBe('Legacy Prompt');
  expect(preserved.tags).toEqual(['legacy']);
  expect(preserved.source).toBe('legacy source');
  expect(preserved.pinned).toBe(true);

  await page.getByRole('button', { name: '关闭 Prompt 详情' }).click();
  await page.getByRole('button', { name: '更多：Exact Prompt' }).click();
  await page.getByRole('menu', { name: 'Exact Prompt 操作' }).getByRole('menuitem', { name: '删除' }).click();
  await expect(page.getByRole('alertdialog', { name: '删除 Prompt？' })).toBeVisible();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByText('Exact Prompt', { exact: true })).toHaveCount(0);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').some((entry: { title: string }) => entry.title === 'Exact Prompt'), KEY)).toBe(false);

  const after = await page.evaluate(({ stash, cursor }) => ({
    stash: localStorage.getItem(stash), cursor: localStorage.getItem(cursor), app: localStorage.getItem('lunartide_data'),
  }), { stash: STASH_KEY, cursor: CURSOR_KEY });
  expect(after.stash).toBe(baseline.stash);
  expect(after.cursor).toBe(baseline.cursor);
  expect(after.app).toBe(baseline.app);
  await clean();
});

test('save and clipboard failures preserve data and report errors', async ({ page }) => {
  const clean = await boot(page);
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  await editor.getByLabel('Markdown 原文').fill('# Failure Draft\n\nmust remain');
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    (window as typeof window & { __restoreStorage?: () => void }).__restoreStorage = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, name, value);
    };
  }, KEY);
  await editor.getByRole('button', { name: '儲存' }).click();
  await expect(editor.getByRole('alert')).toContainText('草稿仍保留');
  await expect(editor.getByLabel('Markdown 原文')).toHaveValue('# Failure Draft\n\nmust remain');
  await page.evaluate(() => (window as typeof window & { __restoreStorage?: () => void }).__restoreStorage?.());
  await editor.getByRole('button', { name: '取消' }).click();
  await page.getByRole('button', { name: '舍弃' }).click();

  const beforeCopyFailure = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]')[0], KEY);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } }));
  await page.locator('[data-prompt-id="legacy-prompt"]').getByRole('button', { name: '複製 Prompt 原文' }).click();
  await expect(page.getByText('複製失敗')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Legacy Prompt' })).toHaveCount(0);
  const afterCopyFailure = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]')[0], KEY);
  expect(afterCopyFailure.content).toBe(legacy.content);
  expect(afterCopyFailure.updatedAt).toBe(beforeCopyFailure.updatedAt);
  await clean();
});

test('new prompts derive a deterministic title from the first body paragraph without rewriting markdown', async ({ page }) => {
  const clean = await boot(page);
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  const raw = '\n```text\nignored code title\n```\n\n**First paragraph** keeps its source.\nsecond line\n';
  await editor.getByLabel('Markdown 原文').fill(raw);
  await editor.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'First paragraph keeps its source. second line' })).toBeVisible();
  await expect(page.locator('.prompt-markdown')).not.toContainText('First paragraph keeps its source.');
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((entry: { title: string }) => entry.title.startsWith('First paragraph')), KEY);
  expect(stored.title).toBe('First paragraph keeps its source. second line');
  expect(stored.content).toBe(raw);
  await clean();
});

test('detail de-duplicates generated title, preserves Markdown semantics and keeps long content readable', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 500 });
  const clean = await boot(page, 'light');
  const generatedTitle = 'A generated Prompt title that is deliberately long enough to wrap safely';
  const raw = [
    `# ${generatedTitle}`,
    '',
    'Opening paragraph remains selectable and readable.',
    '',
    '## Semantic section',
    '',
    '- first item',
    '- second item',
    '',
    '> quoted guidance remains a blockquote',
    '',
    '```ts',
    'const exact = "canonical";',
    '```',
    '',
    ...Array.from({ length: 36 }, (_, index) => `Long paragraph ${index + 1} remains available for reading.`),
    '',
    'Final paragraph must remain above the footer.',
  ].join('\n');

  await page.getByRole('button', { name: '新增 Prompt', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  await editor.getByLabel('Markdown 原文').fill(raw);
  await editor.getByRole('button', { name: '儲存', exact: true }).click();

  const detail = page.getByRole('dialog', { name: generatedTitle });
  const markdown = detail.locator('.prompt-markdown');
  await expect(detail).toBeVisible();
  await expect(detail.getByRole('heading', { name: generatedTitle, exact: true })).toHaveCount(1);
  await expect(markdown.getByRole('heading', { name: generatedTitle, exact: true })).toHaveCount(0);
  await expect(markdown.getByRole('heading', { name: 'Semantic section', exact: true })).toBeVisible();
  await expect(markdown.locator('ul li')).toHaveCount(2);
  await expect(markdown.locator('blockquote')).toContainText('quoted guidance');
  await expect(markdown.locator('pre code')).toContainText('const exact = "canonical";');
  await page.screenshot({ path: info.outputPath('prompt-detail-generated-title-after-top-light.png'), fullPage: true, animations: 'disabled' });

  const headerMetrics = await detail.locator('header h2').evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      height: node.getBoundingClientRect().height,
      lineHeight: Number.parseFloat(style.lineHeight),
      lineClamp: style.webkitLineClamp,
      overflow: style.overflow,
    };
  });
  expect(headerMetrics.lineClamp).toBe('2');
  expect(headerMetrics.overflow).toBe('hidden');
  expect(headerMetrics.height).toBeLessThanOrEqual(headerMetrics.lineHeight * 2 + 1);

  const bodyMetrics = await markdown.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      fontSize: style.fontSize, fontWeight: style.fontWeight, lineHeight: style.lineHeight,
      overflowY: style.overflowY,
    };
  });
  expect(bodyMetrics).toMatchObject({ fontSize: '14px', fontWeight: '400', overflowY: 'auto' });
  expect(Number.parseFloat(bodyMetrics.lineHeight)).toBeCloseTo(22.4, 2);

  const firstParagraph = markdown.locator('p').first();
  const selected = await firstParagraph.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return selection?.toString() ?? '';
  });
  expect(selected).toContain('Opening paragraph remains selectable');

  const baselineSize = await firstParagraph.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));
  await page.evaluate(() => document.documentElement.style.setProperty('--font-scale', '1.25'));
  await expect.poll(() => firstParagraph.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize))).toBeCloseTo(baselineSize * 1.25, 1);

  await markdown.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const footerSeparation = await detail.evaluate((node) => {
    const body = node.querySelector('.prompt-markdown')!.getBoundingClientRect();
    const footer = node.querySelector(':scope > footer')!.getBoundingClientRect();
    const last = node.querySelector('.prompt-markdown > :last-child')!.getBoundingClientRect();
    return { bodyBottom: body.bottom, footerTop: footer.top, lastBottom: last.bottom };
  });
  expect(footerSeparation.bodyBottom).toBeLessThanOrEqual(footerSeparation.footerTop + 1);
  expect(footerSeparation.lastBottom).toBeLessThanOrEqual(footerSeparation.bodyBottom + 1);

  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').find((item: { title: string }) => item.title.startsWith('A generated Prompt title')), KEY);
  expect(stored.title).toBe(generatedTitle);
  expect(stored.content).toBe(raw);
  await page.screenshot({ path: info.outputPath('prompt-detail-generated-title-after-light.png'), fullPage: true, animations: 'disabled' });
  await clean();
});

test('native textarea keeps composition, selection and Escape semantics', async ({ page }) => {
  const clean = await boot(page);
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  const textarea = editor.getByLabel('Markdown 原文');
  await textarea.pressSequentially('undo');
  await expect(textarea).toHaveValue('undo');
  await textarea.press('ControlOrMeta+z');
  expect(await textarea.inputValue()).not.toBe('undo');
  await textarea.press('ControlOrMeta+Shift+z');
  await expect(textarea).toHaveValue('undo');
  await textarea.press('ControlOrMeta+z');
  await textarea.fill('第一行\n第二行');
  await textarea.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(0, 3));
  expect(await textarea.evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd])).toEqual([0, 3]);
  await textarea.dispatchEvent('compositionstart', { data: '中' });
  await textarea.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
  await expect(editor).toBeVisible();
  await textarea.dispatchEvent('compositionend', { data: '中文' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect(textarea).toHaveValue('第一行\n第二行');
  await clean();
});

test('390x500 and keyboard-shortened editor keep one scroll owner with reachable footer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  const clean = await boot(page);
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  const body = editor.locator('.prompt-editor-body');
  const textarea = editor.getByLabel('Markdown 原文');
  const longMarkdown = ['# Long Prompt', ...Array.from({ length: 80 }, (_, index) => `line ${index + 1}`)].join('\n');
  await textarea.fill(longMarkdown);
  const typography = await textarea.evaluate((node: HTMLTextAreaElement) => {
    const style = getComputedStyle(node);
    return {
      fontSize: style.fontSize, fontWeight: style.fontWeight, lineHeight: style.lineHeight,
      overflowX: style.overflowX, overflowY: style.overflowY,
      rootFontSize: getComputedStyle(document.documentElement).fontSize,
      clientWidth: node.clientWidth, scrollWidth: node.scrollWidth,
    };
  });
  expect(typography).toMatchObject({
    fontSize: '16px', fontWeight: '400',
    overflowX: 'hidden', overflowY: 'auto', rootFontSize: '16px',
  });
  expect(Number.parseFloat(typography.lineHeight)).toBeCloseTo(28, 3);
  expect(typography.scrollWidth).toBeLessThanOrEqual(typography.clientWidth + 1);
  await textarea.evaluate((node: HTMLTextAreaElement) => { node.scrollTop = node.scrollHeight; });
  expect(await textarea.evaluate((node: HTMLTextAreaElement) => node.scrollTop)).toBeGreaterThan(0);
  expect(await body.evaluate((node) => getComputedStyle(node).overflowY)).toBe('hidden');
  expect(await body.evaluate((node) => node.scrollTop)).toBe(0);

  await page.setViewportSize({ width: 390, height: 360 });
  await expect.poll(async () => {
    const box = await editor.locator(':scope > footer').boundingBox();
    return box ? box.y + box.height : Number.POSITIVE_INFINITY;
  }).toBeLessThanOrEqual(361);
  await textarea.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(2, 13));
  expect(await textarea.evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd])).toEqual([2, 13]);
  await clean();
});

test('visual evidence: library, categories, new and edit surfaces', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const clean = await boot(page, 'light');
  await page.screenshot({ path: info.outputPath('prompt-library-categories-light.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  await expect.poll(async () => {
    const footer = await page.getByRole('dialog', { name: '新增 Prompt' }).locator(':scope > footer').boundingBox();
    return footer ? footer.y + footer.height : Number.POSITIVE_INFINITY;
  }).toBeLessThanOrEqual(845);
  await page.screenshot({ path: info.outputPath('prompt-new-editor-light.png'), fullPage: true });
  await page.getByRole('button', { name: '關閉 Prompt 編輯器' }).click();
  await page.getByText('Legacy Prompt', { exact: true }).click();
  await page.getByRole('dialog', { name: 'Legacy Prompt' }).getByRole('button', { name: '编辑', exact: true }).click();
  await expect.poll(async () => {
    const footer = await page.getByRole('dialog', { name: '編輯 Prompt' }).locator(':scope > footer').boundingBox();
    return footer ? footer.y + footer.height : Number.POSITIVE_INFINITY;
  }).toBeLessThanOrEqual(845);
  await page.screenshot({ path: info.outputPath('prompt-edit-editor-light.png'), fullPage: true });
  await clean();
});

test('high-detail wallpaper keeps card and preview surfaces opaque enough for text', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('lunartide-wallpaper-settings-v1', JSON.stringify({
      state: { applied: {
        backgroundKind: 'builtin', builtinId: 'quiet-dawn', wallpaperId: null,
        solidColor: '#151a1e', gradientFrom: '#17272a', gradientTo: '#34283a', gradientAngle: 145,
        imageOpacity: 1, blur: 0, brightness: 1, saturation: 1, scale: 1, fit: 'cover',
        positionX: 50, positionY: 50, tintColor: '#ffffff', tintOpacity: 0,
        interfaceClarity: 0, readabilityMode: 'low',
      } }, version: 0,
    }));
  });
  const clean = await boot(page, 'light');
  await expect(page.getByTestId('global-wallpaper-layer')).toBeVisible();
  const surface = await page.locator('[data-prompt-id="legacy-prompt"]').evaluate((node) => ({
    card: getComputedStyle(node).backgroundColor,
    title: getComputedStyle(node.querySelector('.prompt-card-main h3')!).color,
  }));
  expect(surface.card).not.toMatch(/\/\s*0\./);
  expect(surface.title).not.toMatch(/\/\s*0\./);
  await page.getByText('Legacy Prompt', { exact: true }).click();
  const detailSurface = await page.getByRole('dialog', { name: 'Legacy Prompt' }).evaluate((node) => ({
    background: getComputedStyle(node).backgroundColor,
    bodyColor: getComputedStyle(node.querySelector('.prompt-markdown')!).color,
  }));
  const detailAlpha = Number.parseFloat(detailSurface.background.match(/\/\s*([\d.]+)\)/)?.[1] ?? '1');
  expect(detailAlpha).toBeGreaterThanOrEqual(.8);
  expect(detailSurface.bodyColor).not.toMatch(/\/\s*0\./);
  await page.screenshot({ path: info.outputPath('prompt-library-high-detail-wallpaper-light.png'), fullPage: true, animations: 'disabled' });
  await clean();
});

test('visual P1 keeps 76px pill rows, compact actions and hidden native scrollbar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const clean = await boot(page, 'light');
  const add = page.getByRole('button', { name: '新增 Prompt', exact: true });
  const addBox = await add.boundingBox();
  expect(addBox?.width).toBeGreaterThanOrEqual(44);
  expect(addBox?.height).toBeGreaterThanOrEqual(44);
  await expect(add).toHaveText('＋ 新增');
  const card = page.locator('[data-prompt-id="legacy-prompt"]');
  const cardHeight = (await card.boundingBox())!.height;
  expect(cardHeight).toBeGreaterThanOrEqual(68);
  expect(cardHeight).toBeLessThanOrEqual(84);
  await expect(card.locator('.prompt-card-main p, .prompt-card-main small')).toHaveCount(0);
  await expect(card.locator('button button')).toHaveCount(0);
  await expect(card.getByRole('button')).toHaveCount(4);
  await expect(card.getByRole('button', { name: '更多：Legacy Prompt' })).toBeVisible();
  await expect(card.getByRole('button', { name: '编辑' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: '删除' })).toHaveCount(0);
  for (const name of ['加入收藏', '複製 Prompt 原文', '更多：Legacy Prompt']) {
    const target = card.getByRole('button', { name, exact: true });
    await expect(target).toHaveCSS('height', '44px');
    expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(43.9);
  }
  const more = card.getByRole('button', { name: '更多：Legacy Prompt' });
  await more.click();
  await expect(page.getByRole('menu', { name: 'Legacy Prompt 操作' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: 'Legacy Prompt 操作' })).toHaveCount(0);
  await expect(more).toBeFocused();

  const main = card.getByRole('button', { name: '開啟 Prompt：Legacy Prompt' });
  await main.focus();
  await main.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Legacy Prompt' })).toBeVisible();
  await page.getByRole('button', { name: '关闭 Prompt 详情' }).click();

  const filters = page.locator('.prompt-filters');
  await expect(filters.getByRole('button', { name: '收藏', exact: true })).toHaveCount(0);
  await expect(filters.getByRole('button')).toHaveCount(6);
  await expect(page.getByRole('button', { name: '向右捲動分類' })).toBeVisible();
  await page.getByRole('button', { name: '向右捲動分類' }).click();
  const lastCategory = filters.getByRole('button', { name: '其他', exact: true });
  await lastCategory.scrollIntoViewIfNeeded();
  const [filterBox, lastCategoryBox] = await Promise.all([filters.boundingBox(), lastCategory.boundingBox()]);
  expect(filterBox).not.toBeNull();
  expect(lastCategoryBox).not.toBeNull();
  expect(lastCategoryBox!.x).toBeGreaterThanOrEqual(filterBox!.x - 1);
  expect(lastCategoryBox!.x + lastCategoryBox!.width).toBeLessThanOrEqual(filterBox!.x + filterBox!.width + 1);
  expect(lastCategoryBox!.height).toBeGreaterThanOrEqual(44);
  expect(await filters.evaluate((node) => getComputedStyle(node).scrollbarWidth)).toBe('none');
  await clean();
});

test('multiple pill rows truncate long titles without expanding the shell', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const clean = await boot(page, 'light');
  const longTitle = 'A deliberately very long English prompt title that must truncate without widening the Rune shell';
  await page.evaluate(({ key, seed, title }) => {
    const items = [
      { ...seed, id: 'long-prompt', title, content: '# Long\n\ncanonical body', updatedAt: '2026-01-02T00:00:00.000Z' },
      { ...seed, id: 'short-prompt', title: 'Short prompt', content: 'short', updatedAt: '2026-01-03T00:00:00.000Z' },
      { ...seed, id: 'work-prompt', title: 'Another prompt', content: 'work', promptCategory: 'work', updatedAt: '2026-01-04T00:00:00.000Z' },
    ];
    localStorage.setItem(key, JSON.stringify(items));
  }, { key: KEY, seed: legacy, title: longTitle });
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();

  const rows = page.locator('.prompt-card');
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    const height = (await row.boundingBox())!.height;
    expect(height).toBeGreaterThanOrEqual(68);
    expect(height).toBeLessThanOrEqual(84);
  }
  const title = page.getByRole('heading', { name: longTitle });
  const titleGeometry = await title.evaluate((node) => ({
    clientWidth: node.clientWidth, scrollWidth: node.scrollWidth,
    overflow: getComputedStyle(node).overflow,
    textOverflow: getComputedStyle(node).textOverflow,
    whiteSpace: getComputedStyle(node).whiteSpace,
  }));
  expect(titleGeometry.scrollWidth).toBeGreaterThan(titleGeometry.clientWidth);
  expect(titleGeometry).toMatchObject({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath('prompt-pill-list-multiple-light.png'), fullPage: true, animations: 'disabled' });
  await clean();
});

test('list Copy icon copies canonical markdown, shows Check and leaves data untouched', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const clean = await boot(page);
  const card = page.locator('[data-prompt-id="legacy-prompt"]');
  const copy = card.getByRole('button', { name: '複製 Prompt 原文' });
  const before = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]')[0], KEY);

  await copy.click();
  await expect(copy).toHaveAttribute('data-copy-state', 'copied');
  await expect(page.getByText('已複製 Prompt 原文')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Legacy Prompt' })).toHaveCount(0);
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(legacy.content);

  const after = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]')[0], KEY);
  expect(after).toEqual(before);
  expect(after.content).toBe(before.content);
  expect(after.updatedAt).toBe(before.updatedAt);
  await expect(copy).toHaveAttribute('data-copy-state', 'idle', { timeout: 2500 });
  await clean();
});

test('empty and populated libraries expose exactly one contextual create action', async ({ page }) => {
  const clean = await boot(page, 'light');
  await expect(page.getByRole('button', { name: /新增 Prompt$/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '新增 Prompt', exact: true })).toHaveText('＋ 新增');
  await expect(page.locator('.prompt-empty')).toHaveCount(0);

  await page.evaluate((key) => localStorage.setItem(key, '[]'), KEY);
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('button', { name: /新增 Prompt$/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '新增 Prompt', exact: true })).toBeVisible();
  await expect(page.locator('.prompt-add')).toHaveCount(0);
  await clean();
});

test('editor handle drags independently, springs between detents and keeps the footer visible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const clean = await boot(page, 'light');
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  const handle = editor.getByRole('button', { name: /拖動調整 Prompt 編輯器高度/ });
  const body = editor.locator('.prompt-editor-body');
  const textarea = editor.getByLabel('Markdown 原文');
  const footer = editor.locator(':scope > footer');

  await handle.press('ArrowDown');
  await expect(editor).toHaveAttribute('data-snap', 'peek');
  await handle.press('ArrowUp');
  await expect(editor).toHaveAttribute('data-snap', 'expanded');
  await page.waitForTimeout(450);

  const handleBox = await handle.boundingBox();
  expect(handleBox).not.toBeNull();
  await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + 170, { steps: 8 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await expect(editor).toHaveAttribute('data-snap', 'peek');
  await handle.press('ArrowUp');
  await expect(editor).toHaveAttribute('data-snap', 'expanded');
  await page.waitForTimeout(450);

  await textarea.fill(Array.from({ length: 60 }, (_, index) => `line ${index + 1}`).join('\n'));
  await textarea.evaluate((node: HTMLTextAreaElement) => { node.scrollTop = node.scrollHeight; });
  expect(await textarea.evaluate((node: HTMLTextAreaElement) => node.scrollTop)).toBeGreaterThan(0);
  expect(await body.evaluate((node) => getComputedStyle(node).overflowY)).toBe('hidden');
  const beforeBodyDrag = await editor.evaluate((node) => getComputedStyle(node).transform);
  const bodyBox = await body.boundingBox();
  expect(bodyBox).not.toBeNull();
  await page.mouse.move(bodyBox!.x + 30, bodyBox!.y + 80);
  await page.mouse.down();
  await page.mouse.move(bodyBox!.x + 30, bodyBox!.y + 160, { steps: 6 });
  await page.mouse.up();
  expect(await editor.evaluate((node) => getComputedStyle(node).transform)).toBe(beforeBodyDrag);
  const footerBox = await footer.boundingBox();
  expect(footerBox).not.toBeNull();
  expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(844 + 1);

  await textarea.fill('# 未保存拖拽測試');
  await page.waitForTimeout(80);
  const closeHandleBox = await handle.boundingBox();
  expect(closeHandleBox).not.toBeNull();
  await page.mouse.move(closeHandleBox!.x + closeHandleBox!.width / 2, closeHandleBox!.y + closeHandleBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(closeHandleBox!.x + closeHandleBox!.width / 2, closeHandleBox!.y + 640, { steps: 10 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await expect(editor).toHaveAttribute('data-snap', 'expanded');
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect(textarea).toHaveValue('# 未保存拖拽測試');
  await clean();
});

test('editor validation is recoverable and reports the missing canonical content', async ({ page }) => {
  const clean = await boot(page, 'light');
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  await editor.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(editor.getByText('請填寫 Markdown 原文')).toBeVisible();
  await expect(editor.getByLabel('Markdown 原文')).toBeFocused();
  await expect(editor).toBeVisible();
  await clean();
});

for (const entry of [
  { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 },
  { width: 390, height: 500 }, { width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
  test(`responsive ${entry.width}x${entry.height} ${theme}`, async ({ page }, info) => {
      await page.setViewportSize(entry);
      const clean = await boot(page, theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      if (entry.width === 1440) {
        expect(await page.evaluate(() => window.innerWidth)).toBe(1440);
        const constrainedShell = await page.getByTestId('app-shell-ready').boundingBox();
        expect(constrainedShell).not.toBeNull();
        expect(constrainedShell!.width).toBeLessThanOrEqual(431);
        if (theme === 'light') await page.screenshot({ path: info.outputPath('prompt-1440x900-shell-light.png'), fullPage: true, animations: 'disabled' });
      }
      await page.getByText('Legacy Prompt', { exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Legacy Prompt' });
      const box = await dialog.boundingBox();
      const shell = await page.getByTestId('app-shell-ready').boundingBox();
      expect(box).not.toBeNull();
      expect(shell).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(entry.width + 1);
      expect(box!.width).toBeLessThanOrEqual(shell!.width + 1);
      for (const name of ['加入收藏', '复制原文', '编辑']) {
        const target = await dialog.getByRole('button', { name, exact: true }).boundingBox();
        expect(target!.height).toBeGreaterThanOrEqual(44);
      }
      if ((entry.width === 390 && entry.height === 844) || (entry.width === 1440 && theme === 'light')) {
        await page.screenshot({ path: info.outputPath(`prompt-${entry.width}x${entry.height}-${theme}.png`), fullPage: true, animations: 'disabled' });
      }
      await dialog.getByRole('button', { name: '编辑', exact: true }).click();
      const editor = page.getByRole('dialog', { name: '編輯 Prompt' });
      const footer = editor.locator(':scope > footer');
      await expect.poll(async () => {
        const current = await footer.boundingBox();
        return current ? current.y + current.height : Number.POSITIVE_INFINITY;
      }, { message: 'editor spring settles with footer inside viewport' }).toBeLessThanOrEqual(entry.height + 1);
      const footerBox = await footer.boundingBox();
      expect(footerBox).not.toBeNull();
      expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(entry.height + 1);
      await expect(editor.getByLabel('Markdown 原文')).toHaveCSS('overflow-y', 'auto');
      await clean();
  });
  }
}
