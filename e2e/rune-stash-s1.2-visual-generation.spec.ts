import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/rune-stash-s1.2-visual-generation/', import.meta.url));
const KEY = 'lunartide_inspiration_items';
const STASH_KEY = 'lunartide-rune-stash-v1';
const CURSOR_KEY = 'lunartide-rune-cursor-v1';

type SeedItem = {
  id: string;
  title: string;
  type: 'prompt';
  content: string;
  tags: string[];
  source?: string;
  pinned: boolean;
  promptCategory?: string;
  createdAt: string;
  updatedAt: string;
};

const SEED: SeedItem[] = [
  {
    id: 's12-airp', title: 'AIRP Prompt', type: 'prompt',
    content: '# AIRP Prompt\n\nlegacy airp body', tags: ['airp'], source: 'local',
    pinned: false, promptCategory: 'airp',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 's12-work', title: 'Work Prompt', type: 'prompt',
    content: '# Work Prompt\n\nlegacy work body', tags: ['work'], source: 'local',
    pinned: false, promptCategory: 'work',
    createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
  },
  {
    id: 's12-study', title: 'Study Prompt', type: 'prompt',
    content: '# Study Prompt\n\nlegacy study body', tags: ['study'], source: 'local',
    pinned: false, promptCategory: 'study',
    createdAt: '2026-01-03T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z',
  },
  {
    id: 's12-visual', title: 'Visual Prompt', type: 'prompt',
    content: '# Visual Prompt\n\nimage composition guidance only', tags: ['visual'], source: 'local',
    pinned: false, promptCategory: 'visual_generation',
    createdAt: '2026-01-04T00:00:00.000Z', updatedAt: '2026-01-04T00:00:00.000Z',
  },
  {
    id: 's12-other', title: 'Other Prompt', type: 'prompt',
    content: '# Other Prompt\n\nother body', tags: ['other'], source: 'local',
    pinned: false, promptCategory: 'other',
    createdAt: '2026-01-05T00:00:00.000Z', updatedAt: '2026-01-05T00:00:00.000Z',
  },
  {
    id: 's12-legacy', title: 'Legacy Prompt', type: 'prompt',
    content: '# Legacy Prompt\n\nno category field', tags: ['legacy'], source: 'legacy source',
    pinned: false,
    createdAt: '2026-01-06T00:00:00.000Z', updatedAt: '2026-01-06T00:00:00.000Z',
  },
];

const NEW_CONTENT = '\n# Visual Asset\n\ncanonical body\twith tab\n\n```text\n  keep  \n```\n\n';
const EDITED_CONTENT = `${NEW_CONTENT}edited line\n`;

async function boot(
  page: Page,
  viewport: { width: number; height: number },
  theme: 'light' | 'dark' = 'light',
) {
  const errors = collectErrors(page);
  await page.setViewportSize(viewport);
  await page.addInitScript(({ items, selectedTheme }) => {
    if (sessionStorage.getItem('s12-visual-generation-seeded') === 'true') return;
    sessionStorage.setItem('s12-visual-generation-seeded', 'true');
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
  }, { items: SEED, selectedTheme: theme });
  await page.goto('/stash');
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prompt Library' })).toBeVisible();
  await expectComponentStyleApplied(page);
  return errors;
}

/**
 * WebKit intermittently renders the Prompt Library before the component stylesheet has
 * entered the cascade: the `<style>` element exists and `sheet.cssRules` is populated
 * (155 rules), yet computed values fall back to UA defaults (`min-height` 15px instead
 * of 44px, `overflow-y: visible`) and it does not self-heal inside Playwright's 5s
 * assertion window. This gate waits for a rule only PromptLibrary.css can produce and
 * reloads once if the cascade is still missing it — a genuinely unstyled page still
 * fails; only the harness race is absorbed.
 */
async function expectComponentStyleApplied(page: Page) {
  const railStyled = () => page.waitForFunction(() => {
    const rail = document.querySelector('.prompt-filters');
    if (!rail) return false;
    const cs = getComputedStyle(rail);
    return cs.display === 'flex' && cs.overflowX === 'auto';
  }, null, { timeout: 1500 }).then(() => true).catch(() => false);
  if (await railStyled()) return;
  await page.reload();
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prompt Library' })).toBeVisible();
  await page.waitForFunction(() => {
    const rail = document.querySelector('.prompt-filters');
    if (!rail) return false;
    const cs = getComputedStyle(rail);
    return cs.display === 'flex' && cs.overflowX === 'auto';
  }, null, { timeout: 8000 });
}

async function reloadToPromptLibrary(page: Page) {
  await page.reload();
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prompt Library' })).toBeVisible();
  await expectComponentStyleApplied(page);
}

async function addVisualPrompt(page: Page) {
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  await expect(editor).toBeVisible();
  await editor.locator('.prompt-category-picker').getByRole('button', { name: '圖像／影片', exact: true }).click();
  await editor.getByLabel('Markdown 原文').fill(NEW_CONTENT);
  await editor.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Visual Asset' })).toBeVisible();
}

async function readInspiration(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]') as Array<Record<string, unknown>>, KEY);
}

/**
 * Cards and the filter selection pill are driven by framer-motion `layout`, which
 * animates with JS transforms; `animations: 'disabled'` does not stop them. Without
 * this wait a screenshot can capture a card still travelling from its pre-filter
 * position (measured: translateY(174px) mid-flight vs a settled 8px gap).
 */
async function settleLayout(page: Page) {
  await page.waitForFunction(() => {
    const target = (document.querySelector('.prompt-card') ?? document.querySelector('.prompt-grid')) as HTMLElement | null;
    if (!target) return true;
    if (getComputedStyle(target).transform !== 'none') return false;
    const rect = target.getBoundingClientRect();
    const sample = `${rect.top.toFixed(1)}x${rect.height.toFixed(1)}`;
    const previous = (window as unknown as { __s12SettledSample?: string }).__s12SettledSample;
    (window as unknown as { __s12SettledSample?: string }).__s12SettledSample = sample;
    return previous === sample;
  }, null, { timeout: 5000 }).catch(() => undefined);
}

test.beforeAll(() => mkdirSync(evidenceDir, { recursive: true }));

test('six filters, label search, and the editor picker expose visual_generation', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'light');
  const rail = page.locator('.prompt-filters');
  const cards = page.locator('.prompt-card');

  await expect(rail.getByRole('button')).toHaveCount(6);
  for (const [name, count] of [
    ['全部', 6],
    ['AIRP／人機戀', 1],
    ['工作', 1],
    ['學習', 1],
    ['圖像／影片', 1],
    ['其他', 2],
  ] as const) {
    await rail.getByRole('button', { name, exact: true }).click();
    await expect(rail.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(cards).toHaveCount(count);
  }

  await rail.getByRole('button', { name: '全部', exact: true }).click();
  const search = page.locator('.prompt-search input');
  for (const query of ['圖像', '影片']) {
    await search.fill(query);
    await expect(cards).toHaveCount(1);
    await expect(page.locator('[data-prompt-id="s12-visual"]')).toBeVisible();
  }
  await settleLayout(page);
  await page.screenshot({ path: `${evidenceDir}s12-search-visual-390x844-light-${info.project.name}.png`, fullPage: true, animations: 'disabled' });
  await search.fill('visual');
  await expect(cards).toHaveCount(1);
  await search.fill('');
  await expect(cards).toHaveCount(6);

  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  const picker = editor.locator('.prompt-category-picker');
  await expect(picker.getByRole('button')).toHaveCount(5);
  await picker.getByRole('button', { name: '圖像／影片', exact: true }).click();
  await expect(picker.getByRole('button', { name: '圖像／影片', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(picker.getByRole('button', { name: '其他', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: '關閉 Prompt 編輯器' }).click();
  await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await page.getByRole('button', { name: '舍弃' }).click();
  await expect(editor).toHaveCount(0);

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('visual_generation survives create, reload and edit with exact markdown and a stable id', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'light');
  await addVisualPrompt(page);

  const detail = page.getByRole('dialog', { name: 'Visual Asset' });
  await expect(detail.locator(':scope > header span')).toHaveText('圖像／影片');
  await expect(detail.locator('.prompt-markdown')).toContainText('canonical body');
  await settleLayout(page);
  await page.screenshot({ path: `${evidenceDir}s12-detail-visual-390x844-light-${info.project.name}.png`, fullPage: true, animations: 'disabled' });
  await detail.getByRole('button', { name: '关闭 Prompt 详情' }).click();

  const created = (await readInspiration(page)).find((item) => item.title === 'Visual Asset')!;
  expect(created.promptCategory).toBe('visual_generation');
  expect(created.content).toBe(NEW_CONTENT);
  const createdId = created.id as string;

  await reloadToPromptLibrary(page);
  const card = page.locator('.prompt-card').filter({ hasText: 'Visual Asset' });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('圖像／影片');
  await card.getByRole('button', { name: /^開啟 Prompt：/ }).click();

  const reloaded = page.getByRole('dialog', { name: 'Visual Asset' });
  await expect(reloaded).toBeVisible();
  await reloaded.getByRole('button', { name: '编辑', exact: true }).click();
  const edit = page.getByRole('dialog', { name: '編輯 Prompt' });
  const editPicker = edit.locator('.prompt-category-picker');
  await expect(editPicker.getByRole('button', { name: '圖像／影片', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const textarea = edit.getByLabel('Markdown 原文');
  await expect(textarea).toHaveValue(NEW_CONTENT);
  await textarea.fill(EDITED_CONTENT);
  await edit.getByRole('button', { name: '儲存', exact: true }).click();

  await expect(page.getByRole('dialog', { name: 'Visual Asset' })).toBeVisible();
  const edited = (await readInspiration(page)).find((item) => item.id === createdId)!;
  expect(edited.promptCategory).toBe('visual_generation');
  expect(edited.content).toBe(EDITED_CONTENT);

  await reloadToPromptLibrary(page);
  const afterReload = (await readInspiration(page)).find((item) => item.id === createdId)!;
  expect(afterReload.promptCategory).toBe('visual_generation');
  expect(afterReload.content).toBe(EDITED_CONTENT);
  expect(afterReload.id).toBe(createdId);

  writeFileSync(`${evidenceDir}s12-create-reload-edit-390x844-light-${info.project.name}.json`, JSON.stringify({
    createdId,
    category: afterReload.promptCategory,
    content: afterReload.content,
    byteIdentical: afterReload.content === EDITED_CONTENT,
    canonicalKey: KEY,
  }, null, 2));

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('legacy bytes, all four legacy categories and unrelated stores are preserved', async ({ page }, info) => {
  const errors = await boot(page, { width: 390, height: 844 }, 'light');
  const rawBefore = await page.evaluate((key) => localStorage.getItem(key), KEY);
  expect(rawBefore).toBe(JSON.stringify(SEED));

  await reloadToPromptLibrary(page);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(rawBefore);

  const baseline = await page.evaluate(({ stash, cursor }) => ({
    stash: localStorage.getItem(stash),
    cursor: localStorage.getItem(cursor),
    app: localStorage.getItem('lunartide_data'),
  }), { stash: STASH_KEY, cursor: CURSOR_KEY });

  await addVisualPrompt(page);
  await page.getByRole('button', { name: '关闭 Prompt 详情' }).click();

  const stored = await readInspiration(page);
  for (const seed of SEED) {
    const current = stored.find((item) => item.id === seed.id)!;
    expect(current).toMatchObject({
      id: seed.id, title: seed.title, type: seed.type, content: seed.content,
      tags: seed.tags, pinned: seed.pinned, createdAt: seed.createdAt, updatedAt: seed.updatedAt,
    });
    if (seed.source) expect(current.source).toBe(seed.source);
    if (seed.promptCategory) expect(current.promptCategory).toBe(seed.promptCategory);
    else expect(current.promptCategory).toBeUndefined();
  }
  expect(stored.some((item) => item.promptCategory === 'visual_generation' && item.title === 'Visual Asset')).toBe(true);

  const after = await page.evaluate(({ stash, cursor }) => ({
    stash: localStorage.getItem(stash),
    cursor: localStorage.getItem(cursor),
    app: localStorage.getItem('lunartide_data'),
  }), { stash: STASH_KEY, cursor: CURSOR_KEY });
  expect(after.stash).toBe(baseline.stash);
  expect(after.cursor).toBe(baseline.cursor);
  expect(after.app).toBe(baseline.app);

  const promptKeys = await page.evaluate(() => Object.keys(localStorage).filter((key) => /inspiration|prompt/i.test(key)));
  expect(promptKeys).toEqual([KEY]);

  writeFileSync(`${evidenceDir}s12-storage-integrity-390x844-light-${info.project.name}.json`, JSON.stringify({
    rawBefore,
    legacyBytesUnchangedOnLoad: true,
    legacyCategories: SEED.map((seed) => ({ id: seed.id, category: seed.promptCategory ?? null })),
    promptKeys,
    stashUnchanged: after.stash === baseline.stash,
    cursorUnchanged: after.cursor === baseline.cursor,
    appUnchanged: after.app === baseline.app,
  }, null, 2));

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('360px editor picker selects the new category without horizontal page overflow', async ({ page }, info) => {
  const errors = await boot(page, { width: 360, height: 800 }, 'light');
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  const picker = editor.locator('.prompt-category-picker');
  await expect(picker.getByRole('button')).toHaveCount(5);

  const visual = picker.getByRole('button', { name: '圖像／影片', exact: true });
  await visual.click();
  await expect(visual).toHaveAttribute('aria-pressed', 'true');
  await expect(visual).toHaveCSS('min-height', '44px');
  const height = (await visual.boundingBox())!.height;
  expect(height).toBeGreaterThanOrEqual(43.9);
  await picker.getByRole('button', { name: '其他', exact: true }).click();
  await expect(visual).toHaveAttribute('aria-pressed', 'false');
  await visual.click();
  await expect(visual).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${evidenceDir}s12-editor-picker-360x800-light-${info.project.name}.png`, fullPage: true, animations: 'disabled' });

  await editor.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('alertdialog', { name: '尚未保存变更' })).toBeVisible();
  await page.getByRole('button', { name: '舍弃' }).click();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const viewport of [
  { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 },
  { width: 390, height: 500 }, { width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`responsive ${viewport.width}x${viewport.height} ${theme}`, async ({ page }, info) => {
      const errors = await boot(page, viewport, theme);
      const rail = page.locator('.prompt-filters');
      await expect(rail.getByRole('button')).toHaveCount(6);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

      if (viewport.width === 1440) {
        expect(await page.evaluate(() => window.innerWidth)).toBe(1440);
        const shell = await page.getByTestId('app-shell-ready').boundingBox();
        expect(shell).not.toBeNull();
        expect(shell!.width).toBeLessThanOrEqual(431);
      }

      if (viewport.width === 390 && viewport.height === 844 && theme === 'light') {
        await settleLayout(page);
        await page.screenshot({ path: `${evidenceDir}s12-filter-all-390x844-light-${info.project.name}.png`, fullPage: true, animations: 'disabled' });
      }

      await rail.getByRole('button', { name: '圖像／影片', exact: true }).click();
      await expect(page.locator('.prompt-card')).toHaveCount(1);
      await expect(page.locator('[data-prompt-id="s12-visual"]')).toBeVisible();

      const last = rail.getByRole('button', { name: '其他', exact: true });
      await expect(last).toHaveCSS('min-height', '44px');
      await last.scrollIntoViewIfNeeded();
      const [railBox, lastBox] = await Promise.all([rail.boundingBox(), last.boundingBox()]);
      expect(railBox).not.toBeNull();
      expect(lastBox).not.toBeNull();
      expect(lastBox!.x).toBeGreaterThanOrEqual(railBox!.x - 1);
      expect(lastBox!.x + lastBox!.width).toBeLessThanOrEqual(railBox!.x + railBox!.width + 1);
      expect(lastBox!.height).toBeGreaterThanOrEqual(43.9);

      const railMetrics = await rail.evaluate((node) => {
        const style = getComputedStyle(node);
        return {
          clientWidth: node.clientWidth, scrollWidth: node.scrollWidth,
          scrollLeft: node.scrollLeft, overflowX: style.overflowX,
        };
      });
      expect(railMetrics.scrollWidth).toBeGreaterThanOrEqual(railMetrics.clientWidth);
      expect(['auto', 'scroll']).toContain(railMetrics.overflowX);

      const shell = await page.getByTestId('app-shell-ready').boundingBox();
      await settleLayout(page);
      const [settledRail, settledCard] = await Promise.all([rail.boundingBox(), page.locator('.prompt-card').first().boundingBox()]);
      await page.screenshot({
        path: `${evidenceDir}s12-filter-visual-${viewport.width}x${viewport.height}-${theme}-${info.project.name}.png`,
        fullPage: true, animations: 'disabled',
      });
      writeFileSync(`${evidenceDir}s12-matrix-${viewport.width}x${viewport.height}-${theme}-${info.project.name}.json`, JSON.stringify({
        viewport, theme,
        filterCount: 6,
        visualCardCount: 1,
        documentOverflow: await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        rail: railMetrics,
        lastCategoryInsideRail: true,
        lastCategoryHeight: lastBox!.height,
        shellWidth: shell?.width ?? null,
        settledCardGap: settledRail && settledCard ? Number((settledCard.y - settledRail.y - settledRail.height).toFixed(1)) : null,
      }, null, 2));

      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}
