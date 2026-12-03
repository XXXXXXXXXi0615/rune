import { expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
const evidence = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/journal-j1.1-p1-evidence/regression-convergence';
const editor = (page: Page) => page.getByRole('dialog', { name: '札記編輯', exact: true });
async function boot(page: Page, width = 390, theme = 'light') {
  await page.setViewportSize({ width, height: 844 });
  await seedHeader(page); await openHeader(page);
  await page.evaluate(theme => (window as any).__store.getState().setTheme(theme), theme);
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
}
async function verify(page: Page) {
  await page.getByLabel('Access Key', { exact: true }).fill('header-regression-fixture');
  await page.getByRole('button', { name: '解鎖', exact: true }).click();
}
async function unlock(page: Page) {
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click(); await verify(page);
}
async function openToday(page: Page) {
  await page.getByRole('button', { name: /撰寫今天|開啟今天的札記/ }).click();
}
for (const width of [390, 430, 1440]) for (const theme of ['light', 'dark']) test(`${width} ${theme}: cover and date transition retain access boundaries`, async ({ page }, info) => {
  await boot(page, width, theme);
  await mkdir(evidence, { recursive: true });
  const cover = page.getByTestId('daily-log-entry');
  await expect(cover.getByRole('button')).toHaveCount(1);
  await expect(cover.getByRole('button', { name: '札記日期' })).toHaveCount(0);
  await page.screenshot({ path: `${evidence}/${info.project.name}-${width}-${theme}-cover.png` });
  await unlock(page); await openToday(page);
  const original = await editor(page).locator('time').textContent();
  await page.getByLabel('札記內容', { exact: true }).fill('isolated unsaved date draft');
  const baseline = await page.evaluate(() => JSON.stringify((window as any).__store.getState().journalWorkspaceEntries));
  await editor(page).getByRole('button', { name: '札記日期' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await expect(page.getByLabel('札記內容')).toHaveValue('isolated unsaved date draft');
  await editor(page).getByRole('button', { name: '札記日期' }).click();
  await page.getByRole('button', { name: '捨棄變更', exact: true }).click();
  const picker = page.getByRole('dialog', { name: '選擇札記日期' });
  await expect(picker).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
  await picker.getByRole('listbox', { name: '年', exact: true }).focus(); await page.keyboard.press('End');
  await picker.getByRole('button', { name: '確認日期' }).click(); await expect(picker.getByRole('alert')).toBeVisible();
  await picker.getByRole('button', { name: '今天', exact: true }).click();
  await picker.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByLabel('札記內容')).toBeFocused();
  expect(await page.evaluate(() => JSON.stringify((window as any).__store.getState().journalWorkspaceEntries))).toBe(baseline);
  await expect(page.getByLabel('札記內容')).toHaveValue('');
  await expect(editor(page).locator('time')).toHaveText(original!);
  await editor(page).getByRole('button', { name: '札記日期' }).click();
  await picker.getByRole('button', { name: '確認日期' }).click();
  await expect(page.getByLabel('札記內容')).toBeFocused();
  await editor(page).evaluate(async node => { await Promise.all(node.getAnimations().map(animation => animation.finished)); });
  await page.screenshot({ path: `${evidence}/${info.project.name}-${width}-${theme}-editor.png` });
});
test('past date requires a fresh credential, edits only selected ID and retains missing/restore flows', async ({ page }) => {
  await boot(page);
  const fixture = await page.evaluate(() => {
    const s = (window as any).__store.getState(); const d = new Date(); d.setDate(d.getDate() - 1);
    const date = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const id = s.addJournalWorkspaceEntry({ purpose:'daily-log',kind:'diary',author:'user',origin:'user',source:'manual',access:'private',aiAccess:'private',occurredOn:date,title:'sentinel',content:'past private sentinel',tags:[],attachments:[],archived:false,favorite:false,pinned:false });
    return { date, id };
  });
  await unlock(page); await openToday(page); await page.getByLabel('札記內容').fill('today saved');
  await page.getByRole('button', { name:'儲存', exact:true }).click(); await openToday(page);
  await editor(page).getByRole('button', { name:'札記日期' }).click();
  const picker = page.getByRole('dialog', { name:'選擇札記日期' });
  for (const [name, value] of [['年',fixture.date.slice(0,4)],['月',fixture.date.slice(5,7)],['日',fixture.date.slice(8)]]) {
    await picker.getByRole('listbox',{name,exact:true}).getByRole('option',{name:value,exact:true}).click();
  }
  await picker.getByRole('button',{name:'確認日期'}).click();
  await expect(page.getByLabel('札記內容')).toHaveValue('past private sentinel');
  await page.getByLabel('札記內容').fill('past updated'); await page.getByRole('button',{name:'儲存',exact:true}).click();
  const records = await page.evaluate(() => (window as any).__store.getState().journalWorkspaceEntries);
  expect(records).toHaveLength(2); expect(records.find((e:any)=>e.id===fixture.id)).toMatchObject({content:'past updated',occurredOn:fixture.date,title:'sentinel'});
  expect(records.find((e:any)=>e.id!==fixture.id).content).toBe('today saved');
  await page.evaluate(id => (window as any).__store.getState().deleteJournalWorkspaceEntry(id), fixture.id);
  await page.getByRole('button', { name:'選擇日期', exact:true }).click();
  for (const [name, value] of [['年',fixture.date.slice(0,4)],['月',fixture.date.slice(5,7)],['日',fixture.date.slice(8)]]) {
    await picker.getByRole('listbox',{name,exact:true}).getByRole('option',{name:value,exact:true}).click();
  }
  await picker.getByRole('button',{name:'確認日期'}).click();
  const access = page.getByRole('dialog', { name:'札記存取', exact:true });
  await expect(page.getByLabel('札記內容')).toHaveCount(0);
  await access.getByRole('button', { name:'還原札記' }).click();
  await expect(page.getByLabel('札記內容')).toHaveValue('past updated');
  await editor(page).getByRole('button', { name:'札記日期' }).click();
  for (const [name, value] of [['年','2020'],['月','01'],['日','01']]) {
    await picker.getByRole('listbox',{name,exact:true}).getByRole('option',{name:value,exact:true}).click();
  }
  await picker.getByRole('button', { name:'確認日期' }).click();
  await expect(access).toContainText('不提供補寫');
  await expect(page.getByLabel('札記內容')).toHaveCount(0);
  await expect(access.getByRole('button', { name:'札記日期' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__store.getState().journalWorkspaceEntries.length)).toBe(2);
});
