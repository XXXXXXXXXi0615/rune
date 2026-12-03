import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';
const KEY = 'lunartide_inspiration_items';
const evidence = 'docs/reports/evidence/rune-stash-s2-toolbar-polish/';
const source = '\n# 原文\n\n  中文 日本語\t\n\n```text\n  keep  \n```\n\n';
async function boot(page: Page, width = 390, height = 844, theme = 'light', initialSource = source) {
  const errors = collectErrors(page);
  await page.setViewportSize({ width, height });
  await page.addInitScript(({ KEY, source, theme }) => {
    if (sessionStorage.getItem('s2-seed')) return;
    sessionStorage.setItem('s2-seed', '1');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, theme, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    localStorage.setItem(KEY, JSON.stringify([{ id: 's2', type: 'prompt', title: 'S2 Fixture', content: source, tags: ['keep'], source: 'local', pinned: true, promptCategory: 'study', createdAt: '2026-01-01', updatedAt: '2026-01-01' }]));
  }, { KEY, source: initialSource, theme });
  await page.goto('/stash');
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await page.locator('[data-prompt-id="s2"] .prompt-card-main').click();
  await page.locator('.prompt-detail').getByRole('button', { name: '编辑', exact: true }).click();
  await expect(page.locator('#prompt-content')).toBeFocused();
  return errors;
}
async function select(page: Page, start: number, end: number) {
  await page.locator('#prompt-content').evaluate((node: HTMLTextAreaElement, range) => { node.focus(); node.setSelectionRange(range[0], range[1]); node.dispatchEvent(new Event('select', { bubbles: true })); }, [start, end]);
}
test('format selection, line ranges, keyboard undo/redo, preview and exact save/reload', async ({ page }) => {
  const errors = await boot(page);
  const input = page.locator('#prompt-content');
  const cases = [
    ['H1', '# alpha\nbeta'], ['H2', '## alpha\nbeta'], ['H3', '### alpha\nbeta'],
    ['粗體', '**alpha**\nbeta'], ['斜體', '*alpha*\nbeta'], ['項目清單', '- alpha\nbeta'],
    ['編號清單', '1. alpha\nbeta'], ['引用', '> alpha\nbeta'], ['行內程式碼', '`alpha`\nbeta'], ['程式碼區塊', '```\nalpha\n```\nbeta'],
  ];
  for (const [name, expected] of cases) {
    await input.fill('alpha\nbeta'); await select(page, 0, 5);
    if (name.startsWith('H')) await page.getByRole('combobox', { name: '段落格式' }).selectOption(name.toLowerCase());
    else await page.getByRole('button', { name, exact: true }).click();
    await expect(input).toHaveValue(expected); await expect(input).toBeFocused();
    await input.press('ControlOrMeta+z'); await expect(input).toHaveValue('alpha\nbeta');
    await input.press('ControlOrMeta+Shift+z'); await expect(input).toHaveValue(expected);
  }
  await input.fill('甲\n乙\n丙'); await select(page, 0, 4);
  await page.getByRole('button', { name: '編號清單', exact: true }).click();
  await expect(input).toHaveValue('1. 甲\n2. 乙\n丙');
  await input.fill(source);
  await select(page, source.indexOf('中文'), source.indexOf('中文') + 2);
  await page.getByRole('button', { name: '粗體', exact: true }).click();
  const savedSource = source.replace('中文', '**中文**');
  await page.getByRole('tab', { name: '預覽', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Markdown 預覽' })).toContainText('中文 日本語');
  await expect(page.getByRole('button', { name: '粗體', exact: true })).toBeDisabled();
  await page.getByRole('tab', { name: '原文', exact: true }).click();
  await expect(input).toHaveValue(savedSource); await expect(input).toBeFocused();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.locator('.prompt-detail')).toBeVisible();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].content, KEY)).toBe(savedSource);
  await page.reload(); await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await page.locator('[data-prompt-id="s2"] .prompt-card-main').click();
  await page.locator('.prompt-detail').getByRole('button', { name: '编辑', exact: true }).click();
  await expect(input).toHaveValue(savedSource);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
test('composition is atomic and toolbar does not interrupt Chinese/Japanese IME', async ({ page }) => {
  await boot(page);
  const input = page.locator('#prompt-content');
  for (const text of ['中文輸入', '日本語入力']) {
    await input.fill('before');
    await input.dispatchEvent('compositionstart');
    await expect(page.getByRole('button', { name: '粗體', exact: true })).toBeDisabled();
    await input.evaluate((node: HTMLTextAreaElement, text) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(node, text);
      node.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertCompositionText', data: text, isComposing: true }));
      node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
      node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text }));
    }, text);
    await expect(input).toHaveValue(text);
    await input.press('ControlOrMeta+z'); await expect(input).toHaveValue('before');
    await input.press('ControlOrMeta+Shift+z'); await expect(input).toHaveValue(text);
  }
});
for (const [width, height] of [[360,800],[390,844],[430,932],[390,500],[1440,900]]) for (const theme of ['light','dark']) {
  test(`editor geometry ${width}x${height} ${theme}`, async ({ page }, info) => {
    const errors = await boot(page, width, height, theme);
    const input = page.locator('#prompt-content');
    const longMarkdown = '# 長篇 Prompt\n\n' + Array.from({ length: 20 }, (_, i) => `### 第 ${i} 節\n\n中文 日本語與 English prose for a long, readable paragraph. 重複閱讀內容。\n\n- 第一項\n- 第二項\n\n\`\`\`js\nconst example = ${i};\n\`\`\`\n\n`).join('');
    await input.fill(longMarkdown);
    const selectionStart = longMarkdown.indexOf('中文');
    await select(page, selectionStart, selectionStart + 2);
    await input.evaluate((node: HTMLTextAreaElement) => { node.scrollTop = 200; });
    await page.getByRole('button', { name: '粗體', exact: true }).click();
    await expect(input).toBeFocused();
    expect(await input.evaluate((node: HTMLTextAreaElement) => node.scrollTop)).toBeGreaterThan(0);
    const metrics = await page.locator('.prompt-editor').evaluate((node) => {
      const area = node.querySelector('textarea')!; const toolbar = node.querySelector('.prompt-md-toolbar')!;
      return { width: node.getBoundingClientRect().width, height: area.getBoundingClientRect().height, toolbarOverflow: toolbar.scrollWidth - toolbar.clientWidth, overflow: node.scrollWidth - node.clientWidth, bottom: node.getBoundingClientRect().bottom };
    });
    expect(metrics.width).toBeLessThanOrEqual(Math.min(width, 430));
    expect(metrics.height).toBeGreaterThan(70); expect(metrics.overflow).toBeLessThanOrEqual(1);
    expect(metrics.toolbarOverflow).toBeGreaterThan(0); expect(metrics.bottom).toBeLessThanOrEqual(height + 1);
    await input.press('Tab');
    await expect(page.getByRole('button', { name: '取消', exact: true })).toBeFocused();
    await page.getByRole('tab', { name: '預覽', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Markdown 預覽' })).toBeVisible();
    await expect(page.locator('.prompt-md-preview pre code').first()).toContainText('const example = 0;');
    expect(await page.locator('.prompt-md-preview pre code').first().evaluate((node) => getComputedStyle(node).fontFamily)).toContain('monospace');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    mkdirSync(evidence, { recursive: true });
    await page.mouse.move(1, 1);
    await page.screenshot({ path: `${evidence}${width}x${height}-${theme}-${info.project.name}-preview.png` });
    await page.getByRole('tab', { name: '預覽', exact: true }).click();
    await page.getByRole('tab', { name: '原文', exact: true }).click();
    expect(await input.evaluate((node: HTMLTextAreaElement) => ({ start: node.selectionStart, end: node.selectionEnd, scroll: node.scrollTop }))).toMatchObject({ start: selectionStart + 2, end: selectionStart + 4, scroll: 200 });
    mkdirSync(evidence, { recursive: true });
    const footer = await page.getByRole('button', { name: '儲存', exact: true }).evaluate((node) => { const r = node.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { bottom: r.bottom, height: r.height, reachable: node === hit || node.contains(hit) }; });
    expect(footer.height).toBeGreaterThanOrEqual(44); expect(footer.bottom).toBeLessThanOrEqual(height + 1); expect(footer.reachable).toBe(true);
    const toolbar = await page.locator('.prompt-md-toolbar').evaluate((node) => ({ scrollbar: getComputedStyle(node).scrollbarWidth, rows: node.scrollHeight - node.clientHeight }));
    expect(toolbar).toEqual({ scrollbar: 'none', rows: 0 });
    await page.mouse.move(1, 1);
    await page.screenshot({ path: `${evidence}${width}x${height}-${theme}-${info.project.name}.png` });
    writeFileSync(`${evidence}${width}x${height}-${theme}-${info.project.name}.json`, JSON.stringify({ metrics, footer, toolbar }, null, 2));
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('reduced motion, keyboard toolbar activation, redo branching and safe preview', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await boot(page);
  const input = page.locator('#prompt-content');
  await input.fill('選取'); await select(page, 0, 2);
  await page.getByRole('button', { name: '粗體', exact: true }).focus();
  await page.keyboard.press('Enter'); await expect(input).toHaveValue('**選取**');
  await page.getByRole('button', { name: '復原', exact: true }).click();
  await expect(input).toHaveValue('選取');
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect(input).toHaveValue('**選取**');
  await input.press('ControlOrMeta+z'); await input.press('End'); await input.press('x');
  await expect(page.getByRole('button', { name: '重做', exact: true })).toBeDisabled();
  await input.fill('<script>window.__s2Attack=1</script>\n\n![x](https://example.com/private.png)');
  await page.getByRole('tab', { name: '預覽', exact: true }).click();
  await expect(page.locator('.prompt-md-preview script, .prompt-md-preview img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { __s2Attack?: number }).__s2Attack)).toBeUndefined();
  await page.getByRole('tab', { name: '原文', exact: true }).click(); await input.fill('');
  await page.getByRole('tab', { name: '預覽', exact: true }).click();
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(input).toBeVisible(); await expect(input).toBeFocused();
  await expect(page.locator('#prompt-content-error')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('polish: named format menu, Normal, selected text and caret survive paragraph changes', async ({ page }) => {
  const errors = await boot(page);
  const menu = page.getByRole('combobox', { name: '段落格式' });
  await expect(menu.locator('option')).toHaveText(['文字樣式', '大標題（H1）', '小標題（H2）', '章節標題（H3）', '正文（Normal）']);
  await expect(page.getByRole('button', { name: /^H[123]$/ })).toHaveCount(0);
  const input = page.getByLabel('Markdown 原文');
  const text = 'outside\n## 中文 English\n尾\t ';
  await input.fill(text); const start = text.indexOf('中文'); await select(page, start, start + 2);
  await menu.selectOption('h3');
  await expect(input).toHaveValue('outside\n### 中文 English\n尾\t ');
  expect(await input.evaluate((node: HTMLTextAreaElement) => node.value.slice(node.selectionStart, node.selectionEnd))).toBe('中文');
  await menu.selectOption('normal');
  await expect(input).toHaveValue('outside\n中文 English\n尾\t ');
  await input.press('ControlOrMeta+z'); await expect(input).toHaveValue('outside\n### 中文 English\n尾\t ');
  await input.press('ControlOrMeta+Shift+z'); await expect(input).toHaveValue('outside\n中文 English\n尾\t ');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('polish: empty caret insertion, replacement divider and renderer-compatible format guards', async ({ page }) => {
  const errors = await boot(page); const input = page.locator('#prompt-content');
  await input.fill('甲乙'); await select(page, 1, 1);
  await page.getByRole('button', { name: '粗體', exact: true }).click();
  expect(await input.evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd])).toEqual([3, 3]);
  await page.keyboard.insertText('字'); await expect(input).toHaveValue('甲**字**乙');
  await input.press('ControlOrMeta+z'); await input.press('ControlOrMeta+z'); await expect(input).toHaveValue('甲乙');
  await input.fill('before replace after'); await select(page, 7, 14);
  await page.getByRole('button', { name: '分隔線', exact: true }).click();
  await expect(input).toHaveValue('before \n\n---\n\n after');
  const storedBefore = await page.evaluate((key) => localStorage.getItem(key), KEY);
  await page.getByRole('tab', { name: '預覽', exact: true }).click();
  await expect(page.locator('.prompt-md-preview hr')).toHaveCount(1);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(storedBefore);
  await page.getByRole('tab', { name: '原文', exact: true }).click();
  const code = '```js\nconst 中文 = 1;\n```\n尾';
  await input.fill(code); await select(page, code.indexOf('中文'), code.indexOf('中文') + 2);
  await page.getByRole('button', { name: '粗體', exact: true }).click();
  await expect(input).toHaveValue(code); await expect(page.locator('.prompt-md-notice')).toContainText('程式碼區塊');
  await input.fill('**Hello world**'); await select(page, 3, 5);
  await page.getByRole('button', { name: '斜體', exact: true }).click();
  await expect(input).toHaveValue('**Hello world**');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('polish: segmented keyboard navigation, single focus ring, Enter, Paste and dirty Escape', async ({ page }) => {
  const errors = await boot(page); const input = page.locator('#prompt-content');
  await input.fill('one'); await select(page, 3, 3); await input.press('Enter');
  await expect(input).toHaveValue('one\n');
  const allowed = await input.evaluate((node) => node.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true })));
  expect(allowed).toBe(true);
  await page.keyboard.insertText('貼上\n日本語'); await expect(input).toHaveValue('one\n貼上\n日本語');
  const sourceTab = page.getByRole('tab', { name: '原文', exact: true });
  await sourceTab.focus(); await sourceTab.press('ArrowRight');
  await expect(page.getByRole('tab', { name: '預覽', exact: true })).toBeFocused();
  const codeFont = await page.locator('.prompt-md-preview').evaluate((node) => getComputedStyle(node).fontFamily);
  expect(codeFont).not.toMatch(/^ui-monospace/);
  await page.keyboard.press('ArrowLeft'); await expect(sourceTab).toBeFocused();
  await page.keyboard.press('Tab'); await expect(input).toBeFocused();
  const focus = await input.evaluate((node) => { const style = getComputedStyle(node); return { outline: style.outlineWidth, shadow: style.boxShadow, lineHeight: style.lineHeight, font: style.fontSize }; });
  expect(focus).toMatchObject({ outline: '2px', shadow: 'none', font: '16px', lineHeight: '28px' });
  await input.press('Escape'); await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect(input).toHaveValue('one\n貼上\n日本語');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('polish: CRLF source selection, input, save/reload and failure recovery retain exact canonical bytes', async ({ page }) => {
  const original = '\r\n# 原文\r\n\r\n中文 English\t \r\n\r\n尾\n';
  const errors = await boot(page, 390, 844, 'light', original);
  const input = page.locator('#prompt-content'); const normalized = original.replace(/\r\n/g, '\n');
  await select(page, normalized.indexOf('中文'), normalized.indexOf('中文') + 2);
  await page.getByRole('button', { name: '粗體', exact: true }).click();
  await input.press('ArrowRight'); await page.keyboard.insertText('新增');
  const canonical = original.replace('中文', '**中文新增**');
  // ArrowRight collapses the inner selection before the closing delimiter.
  await expect(input).toHaveValue(canonical.replace(/\r\n/g, '\n'));
  await page.evaluate((key) => {
    const originalSet = Storage.prototype.setItem;
    (window as Window & { __polishRestore?: () => void }).__polishRestore = () => { Storage.prototype.setItem = originalSet; };
    Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('test full', 'QuotaExceededError'); return originalSet.call(this, name, value); };
  }, KEY);
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('草稿仍保留'); await expect(input).toHaveValue(canonical.replace(/\r\n/g, '\n'));
  await page.evaluate(() => (window as Window & { __polishRestore?: () => void }).__polishRestore?.());
  await page.getByRole('button', { name: '儲存', exact: true }).click(); await expect(page.locator('.prompt-detail')).toBeVisible();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].content, KEY)).toBe(canonical);
  await page.reload(); await prepareInteractiveApp(page); await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await page.locator('[data-prompt-id="s2"] .prompt-card-main').click(); await page.locator('.prompt-detail').getByRole('button', { name: '编辑', exact: true }).click();
  await expect(input).toHaveValue(canonical.replace(/\r\n/g, '\n'));
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0].content, KEY)).toBe(canonical);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
