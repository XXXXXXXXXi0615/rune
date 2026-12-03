import { expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test, seedHeader, openHeader, readyHeader } from './helpers/headerClosure';

const credential = 'header-regression-fixture';
const evidence = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/journal-j1.1-p1-final-acceptance-evidence';
const cover = (page: Page) => page.getByTestId('daily-log-entry');
const library = (page: Page) => page.locator('.daily-log-library');
const editor = (page: Page) => page.getByRole('dialog', { name: '札記編輯', exact: true });

function localDate(offset = 0): string {
  const value = new Date();
  value.setDate(value.getDate() + offset);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

async function boot(page: Page, width = 390, height = 844, theme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width, height });
  await seedHeader(page);
  await openHeader(page);
  await page.evaluate(next => (window as any).__store.getState().setTheme(next), theme);
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
  await expect(cover(page)).toBeVisible();
}

async function unlock(page: Page) {
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  await page.getByLabel('Access Key', { exact: true }).fill(credential);
  await page.getByRole('button', { name: '解鎖', exact: true }).click();
  await expect(library(page)).toBeVisible();
}

async function seedTwoDates(page: Page) {
  return page.evaluate(({ today, yesterday }) => {
    const state = (window as any).__store.getState();
    const base = { purpose:'daily-log', kind:'diary', author:'user', origin:'user', source:'manual', access:'private', aiAccess:'private', tags:['j1.1-fixture'], attachments:[], favorite:false, pinned:false, archived:false };
    const todayId = state.addJournalWorkspaceEntry({ ...base, occurredOn:today, title:'today sentinel', content:'今日原文・canonical' });
    const yesterdayId = state.addJournalWorkspaceEntry({ ...base, occurredOn:yesterday, title:'yesterday sentinel', content:'昨日内容・不可污染' });
    const ordinaryId = state.addJournalWorkspaceEntry({ ...base, purpose:undefined, occurredOn:today, title:'ordinary', content:'普通 Journal 不可混入索引' });
    return { todayId, yesterdayId, ordinaryId, storage:localStorage.getItem('lunartide_data'), auth:JSON.stringify(state.auth) };
  }, { today: localDate(), yesterday: localDate(-1) });
}

test('Cover → Library → Editor → durable Save → focused Library survives reload without date pollution', async ({ page }) => {
  await boot(page, 390, 844);
  const fixture = await seedTwoDates(page);
  await expect(cover(page)).not.toContainText('今日原文・canonical');
  await expect(cover(page)).not.toContainText('昨日内容・不可污染');
  await expect(cover(page).locator('time')).toHaveCount(0);

  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  await page.getByLabel('Access Key', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: '解鎖', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('不正確');
  await expect(library(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(fixture.storage);

  await page.getByLabel('Access Key', { exact: true }).fill(credential);
  await page.getByRole('button', { name: '解鎖', exact: true }).click();
  await expect(library(page).getByRole('listitem')).toHaveCount(2);
  await expect(library(page)).not.toContainText('普通 Journal 不可混入索引');
  expect(await page.evaluate(() => JSON.stringify((window as any).__store.getState().auth))).toBe(fixture.auth);

  await page.getByRole('button', { name: `閱讀或編輯 ${localDate(-1)} 札記`, exact: true }).click();
  await expect(page.getByLabel('札記內容', { exact: true })).toHaveValue('昨日内容・不可污染');
  await editor(page).getByRole('button', { name: '返回札記索引', exact: true }).click();
  await expect(library(page).getByRole('listitem')).toHaveCount(2);
  expect(await page.evaluate(() => (window as any).__store.getState().journalWorkspaceEntries.length)).toBe(3);

  await page.getByRole('button', { name: '選擇日期', exact: true }).click();
  await page.getByRole('listbox', { name: '年', exact: true }).focus();
  await page.keyboard.press('End');
  await page.getByRole('button', { name: '確認日期', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('今天或過去');
  expect(await page.evaluate(() => (window as any).__store.getState().journalWorkspaceEntries.length)).toBe(3);
  await page.getByRole('button', { name: '取消', exact: true }).click();

  await page.getByRole('button', { name: `閱讀或編輯 ${localDate()} 札記`, exact: true }).click();
  await expect(page.getByLabel('札記內容', { exact: true })).toHaveValue('今日原文・canonical');
  await page.getByLabel('札記內容', { exact: true }).fill('尚未保存 draft');
  await editor(page).getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await expect(page.getByLabel('札記內容', { exact: true })).toHaveValue('尚未保存 draft');
  await editor(page).getByRole('button', { name: '開啟札記索引', exact: true }).click();
  await page.getByRole('button', { name: '捨棄變更', exact: true }).click();
  await expect(library(page)).toBeVisible();
  expect(await page.evaluate((id) => (window as any).__store.getState().journalWorkspaceEntries.find((entry: any) => entry.id === id).content, fixture.todayId)).toBe('今日原文・canonical');

  await page.getByRole('button', { name: `閱讀或編輯 ${localDate()} 札記`, exact: true }).click();
  const savedText = '已保存 J1.1 内容\n第二行 mixed text';
  await page.getByLabel('札記內容', { exact: true }).fill(savedText);
  await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await expect(library(page)).toBeVisible();
  await expect(library(page).getByRole('status')).toContainText(`${localDate().replaceAll('-', '.')} 已儲存`);
  const savedAction = page.getByRole('button', { name: `閱讀或編輯 ${localDate()} 札記`, exact: true });
  await expect(savedAction).toBeFocused();
  await expect(savedAction.locator('xpath=..')).toContainText('已保存 J1.1 内容');

  const integrity = await page.evaluate(({ todayId, yesterdayId, ordinaryId }) => {
    const state = (window as any).__store.getState();
    const pick = (id: string) => state.journalWorkspaceEntries.find((entry: any) => entry.id === id);
    return {
      today:pick(todayId), yesterday:pick(yesterdayId), ordinary:pick(ordinaryId),
      count:state.journalWorkspaceEntries.length,
      raw:localStorage.getItem('lunartide_data'),
      messages:JSON.stringify(state.messages), memories:JSON.stringify(state.memoryEntries),
    };
  }, fixture);
  expect(integrity.count).toBe(3);
  expect(integrity.today).toMatchObject({ id:fixture.todayId, occurredOn:localDate(), title:'today sentinel', content:savedText, purpose:'daily-log' });
  expect(integrity.yesterday).toMatchObject({ id:fixture.yesterdayId, occurredOn:localDate(-1), title:'yesterday sentinel', content:'昨日内容・不可污染' });
  expect(integrity.ordinary).toMatchObject({ id:fixture.ordinaryId, content:'普通 Journal 不可混入索引', purpose:undefined });
  expect(integrity.raw).toContain('已保存 J1.1 内容');
  expect(integrity.messages).not.toContain('已保存 J1.1 内容');
  expect(integrity.memories).not.toContain('已保存 J1.1 内容');

  await page.reload({ waitUntil:'domcontentloaded' });
  await readyHeader(page);
  await page.getByRole('button', { name:'聊天', exact:true }).click();
  await page.getByRole('link', { name:'私人札記', exact:true }).click();
  await expect(page.getByRole('button', { name:'解鎖札記', exact:true })).toBeVisible();
  await expect(cover(page)).not.toContainText('已保存 J1.1 内容');
  await unlock(page);
  await page.getByRole('button', { name:`閱讀或編輯 ${localDate()} 札記`, exact:true }).click();
  await expect(page.getByLabel('札記內容', { exact:true })).toHaveValue(savedText);
  await editor(page).getByRole('button', { name:'返回札記索引', exact:true }).click();
  await page.getByRole('button', { name:'鎖定私人札記', exact:true }).click();
  await expect(page.getByRole('button', { name:'解鎖札記', exact:true })).toBeVisible();
  await expect(library(page)).toHaveCount(0);
  await expect(cover(page)).not.toContainText(savedText);
});

test('persistence failure leaves the exact draft and error mounted instead of returning to Library', async ({ page }) => {
  await boot(page);
  const fixture = await seedTwoDates(page);
  await unlock(page);
  await page.getByRole('button', { name:`閱讀或編輯 ${localDate()} 札記`, exact:true }).click();
  await page.getByLabel('札記內容', { exact:true }).fill('失败时必须保留的草稿');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as any).__restoreJournalSetItem = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function(key: string, value: string) {
      if (key === 'lunartide_data') throw new Error('isolated persistence fault');
      return original.call(this, key, value);
    };
  });
  await editor(page).getByRole('button', { name:'儲存', exact:true }).click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).getByRole('alert')).toContainText('儲存失敗');
  await expect(page.getByLabel('札記內容', { exact:true })).toHaveValue('失败时必须保留的草稿');
  await expect(library(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(fixture.storage);
  await page.evaluate(() => (window as any).__restoreJournalSetItem());
});

for (const config of [
  { name:'360-light', width:360, height:800, theme:'light' as const },
  { name:'390-light', width:390, height:844, theme:'light' as const },
  { name:'390-dark', width:390, height:844, theme:'dark' as const },
  { name:'430-dark', width:430, height:932, theme:'dark' as const },
  { name:'390x500-light', width:390, height:500, theme:'light' as const },
  { name:'1024-light', width:1024, height:768, theme:'light' as const },
  { name:'1440-dark', width:1440, height:900, theme:'dark' as const },
  { name:'1440-narrow-shell', width:1440, height:900, theme:'light' as const },
]) {
  test(`${config.name}: Library stays inside the real Rune shell with reachable touch controls`, async ({ page }, info) => {
    await boot(page, config.width, config.height, config.theme);
    await seedTwoDates(page);
    await unlock(page);
    const geometry = await library(page).evaluate(node => {
      const bounds = node.getBoundingClientRect();
      const app = document.getElementById('app')!;
      const appBounds = app.getBoundingClientRect();
      return {
        viewport:innerWidth,
        library:{ left:bounds.left, right:bounds.right, bottom:bounds.bottom, scrollWidth:(node as HTMLElement).scrollWidth, clientWidth:(node as HTMLElement).clientWidth },
        app:{ left:appBounds.left, right:appBounds.right, width:appBounds.width, scrollWidth:app.scrollWidth, clientWidth:app.clientWidth },
      };
    });
    expect(geometry.library.left).toBeGreaterThanOrEqual(geometry.app.left - 1);
    expect(geometry.library.right).toBeLessThanOrEqual(geometry.app.right + 1);
    expect(geometry.library.scrollWidth).toBeLessThanOrEqual(geometry.library.clientWidth + 1);
    expect(geometry.app.scrollWidth).toBeLessThanOrEqual(geometry.app.clientWidth + 1);
    if (config.width === 1440) expect(geometry.app.width).toBeLessThanOrEqual(431);
    for (const button of await library(page).getByRole('button').all()) {
      const bounds = await button.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
    }
    await mkdir(evidence, { recursive:true });
    await page.screenshot({ path:`${evidence}/${info.project.name}-${config.name}-library.png`, fullPage:false });
  });
}

test('compact visual-keyboard viewport keeps inline Access Key actions reachable', async ({ page }) => {
  await boot(page, 390, 844);
  await page.getByRole('button', { name:'解鎖札記', exact:true }).click();
  await page.getByLabel('Access Key', { exact:true }).focus();
  await page.setViewportSize({ width:390, height:320 });
  const submit = page.getByRole('button', { name:'解鎖', exact:true });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('reduced motion keeps focus and saved-state feedback without transition dependency', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await boot(page, 390, 844, 'dark');
  await seedTwoDates(page);
  await unlock(page);
  expect(await library(page).evaluate(node => getComputedStyle(node.querySelector('button')!).transitionDuration)).toBe('0s');
  await expect(page.getByRole('button', { name:`閱讀或編輯 ${localDate()} 札記`, exact:true })).toBeVisible();
});

test('Library actions expose keyboard focus and press feedback without hover dependency', async ({ page, browserName }) => {
  await boot(page, 390, 844);
  await seedTwoDates(page);
  await unlock(page);
  const action = page.getByRole('button', { name:`閱讀或編輯 ${localDate()} 札記`, exact:true });
  for (let index = 0; index < 8 && !await action.evaluate(node => document.activeElement === node); index += 1) {
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  }
  await expect(action).toBeFocused();
  expect(await action.evaluate(node => getComputedStyle(node).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(editor(page)).toBeVisible();
  await editor(page).getByRole('button', { name:'返回札記索引', exact:true }).click();

  const primary = page.getByRole('button', { name:'開啟今天的札記', exact:true });
  const box = await primary.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(120);
  expect(await primary.evaluate(node => getComputedStyle(node).transform)).not.toBe('none');
  await page.mouse.up();
});
