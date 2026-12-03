import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const evidenceDir = fileURLToPath(new URL('../reports/rune-stash-s1-2026-10-19/', import.meta.url));
const cursorPng = readFileSync('src/assets/rune-cursor/rune-cursor-default.png');
const stashKey = 'lunartide-rune-stash-v1';
const cursorKey = 'lunartide-rune-cursor-v1';
const companionKey = 'lunartide-rune-cursor-companion-v1';

const items = [
  { id:'face-happy', type:'kaomoji', title:'Happy', value:'( ˶ˆᗜˆ˵ )', tags:['Happy'], favorite:true, createdAt:1, updatedAt:1 },
  { id:'face-sad', type:'kaomoji', title:'Sad', value:'(｡•́︿•̀｡)', tags:['Sad'], favorite:false, createdAt:2, updatedAt:2 },
  { id:'color-blue', type:'color', title:'Moon Blue', value:'#5B717C', tags:['cool'], favorite:true, createdAt:3, updatedAt:3 },
  { id:'palette-moon', type:'palette', title:'Moon Set', value:'Moon Set', tags:[], favorite:false, colorIds:['color-blue'], createdAt:4, updatedAt:4 },
  { id:'collection-moon', type:'color_collection', title:'Moon Board', value:'Moon Board', tags:[], favorite:false, swatches:[{id:'swatch-blue',name:'Moon',hex:'#5B717C'}], createdAt:5, updatedAt:5 },
  { id:'symbol-star', type:'symbol', title:'Star', value:'✦', tags:[], favorite:true, createdAt:6, updatedAt:6 },
  { id:'text-note', type:'text', title:'Note', value:'legacy note', tags:[], favorite:false, createdAt:7, updatedAt:7 },
];

function hiddenSnapshot(page: Page) {
  return page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) || '{"state":{"items":[]}}');
    return JSON.stringify(raw.state.items.filter((item: { type: string }) => item.type !== 'kaomoji'));
  }, stashKey);
}

async function boot(page: Page, width: number, height = 900) {
  const errors = collectErrors(page);
  await page.addInitScript(({ records, stashStorageKey }) => {
    localStorage.setItem(stashStorageKey, JSON.stringify({ state:{ items:records }, version:1 }));
    Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ writeText:async (value:string) => { (window as Window & { __s1CopiedText?: string }).__s1CopiedText = value; } } });
    const nativeMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const result = nativeMatchMedia(query);
      if (query !== '(pointer: fine)' && query !== '(hover: none)') return result;
      return new Proxy(result, { get(target, key) {
        if (key === 'matches') return query === '(pointer: fine)';
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      } });
    };
  }, { records:items, stashStorageKey:stashKey });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height });
  await page.goto('/stash', { waitUntil:'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-stash-page')).toBeVisible();
  return errors;
}

test.beforeAll(() => mkdirSync(evidenceDir, { recursive:true }));

for (const width of [360, 390, 430, 1200]) {
  test(`two-category geometry ${width}`, async ({ page }, testInfo) => {
    const errors = await boot(page, width);
    const hiddenBefore = await hiddenSnapshot(page);
    const tabs = page.getByRole('tablist', { name:'素材類型' });
    await expect(tabs.getByRole('tab')).toHaveText(['顏文字', '指針']);
    await expect(tabs.getByRole('tab', { name:'顏文字' })).toHaveAttribute('aria-selected', 'true');

    await tabs.getByRole('tab', { name:'顏文字' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { name:'指針' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(tabs.getByRole('tab', { name:'顏文字' })).toHaveAttribute('aria-selected', 'true');

    const filters = page.getByRole('group', { name:'顏文字顯示範圍' });
    await expect(filters.getByRole('button')).toHaveText(['全部', '收藏']);
    await expect(page.getByLabel('顏文字分類')).toBeVisible();

    const geometry = await page.evaluate(() => {
      const read = (selector: string) => {
        const node = document.querySelector<HTMLElement>(selector)!;
        const rect = node.getBoundingClientRect();
        return { selector, width:rect.width, clientWidth:node.clientWidth, scrollWidth:node.scrollWidth };
      };
      return {
        viewport:innerWidth,
        app:read('#app'),
        page:read('.stash-page'),
        tabs:read('.stash-tabs'),
        collection:read('.stash-collection'),
        documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      };
    });
    expect(geometry.app.width).toBe(Math.min(width, 430));
    for (const entry of [geometry.app, geometry.page, geometry.tabs, geometry.collection]) {
      expect(entry.scrollWidth, entry.selector).toBeLessThanOrEqual(entry.clientWidth + 1);
    }
    expect(geometry.documentOverflow).toBeLessThanOrEqual(1);
    expect(await hiddenSnapshot(page)).toBe(hiddenBefore);

    await page.screenshot({ path:`${evidenceDir}${testInfo.project.name}-${width}-kaomoji.png`, fullPage:false });
    await tabs.getByRole('tab', { name:'指針' }).click();
    await expect(page.getByRole('heading', { name:'目前使用' })).toBeVisible();
    await page.locator('.stash-cursor-companion').scrollIntoViewIfNeeded();
    const last = await page.locator('.stash-cursor-companion').boundingBox();
    const dock = await page.locator('.mobile-tab-bar').boundingBox();
    expect(last).not.toBeNull(); expect(dock).not.toBeNull();
    expect(last!.y + last!.height).toBeLessThanOrEqual(dock!.y + 2);
    await page.screenshot({ path:`${evidenceDir}${testInfo.project.name}-${width}-cursor.png`, fullPage:false });
    expect(await hiddenSnapshot(page)).toBe(hiddenBefore);
    writeFileSync(`${evidenceDir}${testInfo.project.name}-${width}-geometry.json`, JSON.stringify(geometry, null, 2));
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('Kaomoji workspace preserves create, edit, copy, search and favorite behavior', async ({ page }) => {
  const errors = await boot(page, 390, 844);
  const hiddenBefore = await hiddenSnapshot(page);
  const filters = page.getByRole('group', { name:'顏文字顯示範圍' });

  await filters.getByRole('button', { name:'收藏' }).click();
  await expect(page.locator('[data-stash-id="face-happy"]')).toBeVisible();
  await expect(page.locator('[data-stash-id="face-sad"]')).toHaveCount(0);
  await filters.getByRole('button', { name:'全部' }).click();

  await page.getByRole('textbox', { name:'搜尋' }).fill('Sad');
  await expect(page.locator('[data-stash-id="face-sad"]')).toBeVisible();
  await expect(page.locator('[data-stash-id="face-happy"]')).toHaveCount(0);
  await page.getByRole('textbox', { name:'搜尋' }).fill('');

  await page.locator('[data-stash-id="face-happy"]').click();
  await expect(page.locator('[data-stash-id="face-happy"] .stash-copy-state')).toHaveText('✓ 已複製');
  expect(await page.evaluate(() => (window as Window & { __s1CopiedText?: string }).__s1CopiedText)).toBe('( ˶ˆᗜˆ˵ )');
  await page.locator('[data-stash-id="face-sad"]').getByRole('button', { name:'更多操作' }).click();
  await page.getByRole('menuitem', { name:'加入收藏' }).click();
  await filters.getByRole('button', { name:'收藏' }).click();
  await expect(page.locator('[data-stash-id]')).toHaveCount(2);

  await page.locator('[data-stash-id="face-sad"]').getByRole('button', { name:'更多操作' }).click();
  await page.getByRole('menuitem', { name:'編輯' }).click();
  const editDialog = page.getByRole('dialog', { name:'編輯素材' });
  await editDialog.getByLabel('內容').fill('(｡•́‿•̀｡)');
  await editDialog.getByRole('button', { name:'儲存' }).click();
  await expect(page.getByText('(｡•́‿•̀｡)', { exact:true })).toBeVisible();

  await filters.getByRole('button', { name:'全部' }).click();
  await page.getByRole('button', { name:'新增顏文字' }).click();
  const addDialog = page.getByRole('dialog', { name:'快速新增' });
  await expect(addDialog.getByLabel('類型')).toHaveCount(0);
  await addDialog.getByLabel('內容').fill('ʕ•ᴥ•ʔ');
  await addDialog.getByRole('button', { name:'儲存' }).click();
  await expect(page.getByText('ʕ•ᴥ•ʔ', { exact:true })).toBeVisible();

  expect(await hiddenSnapshot(page)).toBe(hiddenBefore);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('real PNG cursor import, persistence, reset and companion independence', async ({ page }) => {
  const errors = await boot(page, 430, 900);
  const hiddenBefore = await hiddenSnapshot(page);
  await page.getByRole('tab', { name:'指針' }).click();
  await page.getByRole('button', { name:'匯入指針' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('名稱').fill('S1 Test Cursor');
  await dialog.getByLabel('DEFAULT PNG').setInputFiles({ name:'s1-cursor.png', mimeType:'image/png', buffer:cursorPng });
  await dialog.getByRole('button', { name:'預覽' }).click();
  await expect(page.getByRole('heading', { name:'預覽指針' })).toBeVisible();
  await page.getByRole('button', { name:'儲存到素材庫' }).click();
  const pack = page.locator('.stash-cursor-card').filter({ has:page.getByRole('heading', { name:'S1 Test Cursor' }) });
  await expect(pack).toBeVisible();
  await pack.getByRole('button', { name:'套用' }).click();
  const activePackId = await page.evaluate(() => (window as any).__runeCursorStore.getState().activePackId);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', activePackId);
  const cursorBeforeCompanion = await page.evaluate(() => localStorage.getItem('lunartide-rune-cursor-v1'));
  await page.locator('.stash-cursor-companion').getByRole('button', { name:'開啟' }).click();
  const confirmCompanion = page.getByRole('button', { name:'仍要開啟' });
  if (await confirmCompanion.isVisible().catch(() => false)) await confirmCompanion.click();
  expect(await page.evaluate(() => (window as any).__runeCursorStore.getState().activePackId)).toBe(activePackId);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-cursor-companion-v1')!).state.enabled)).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.body).cursor)).not.toBe('none');

  await page.reload(); await prepareInteractiveApp(page);
  await page.getByRole('tab', { name:'指針' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', activePackId);
  await expect(page.locator('.stash-cursor-companion')).toHaveAttribute('data-cursor-companion', 'on');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-cursor-v1'))).toBe(cursorBeforeCompanion);
  await page.getByRole('button', { name:'使用 Rune Default' }).click();
  await expect(page.locator('.stash-cursor-library > .stash-cursor-card')).toContainText('Rune Default');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-cursor-companion-v1')!).state.enabled)).toBe(true);
  expect(await hiddenSnapshot(page)).toBe(hiddenBefore);
  expect(await page.evaluate(([cursorStorageKey, companionStorageKey]) => [localStorage.getItem(cursorStorageKey), localStorage.getItem(companionStorageKey)].every(Boolean), [cursorKey, companionKey])).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('hidden legacy state falls back while explicit Color return remains compatible', async ({ page }) => {
  const errors = await boot(page, 390, 844);
  const hiddenBefore = await hiddenSnapshot(page);
  await page.evaluate(() => history.replaceState({ ...history.state, usr:{ stashContext:{ filter:'symbol', workspaceTab:'library', scrollY:0 } } }, '', '/stash'));
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.getByRole('tab', { name:'顏文字' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.stash-collection--kaomoji')).toBeVisible();

  await page.evaluate(() => history.replaceState({ ...history.state, usr:{ stashContext:{ filter:'color', workspaceTab:'palettes', scrollY:0 } } }, '', '/stash'));
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.getByRole('status')).toContainText('色彩相容工作區');
  await expect(page.getByRole('tablist', { name:'素材類型' }).getByRole('tab')).toHaveText(['顏文字', '指針']);
  await expect(page.getByRole('region', { name:'色彩工作區' })).toBeVisible();
  await expect(page.getByText('Moon Set', { exact:true })).toBeVisible();
  expect(await hiddenSnapshot(page)).toBe(hiddenBefore);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

