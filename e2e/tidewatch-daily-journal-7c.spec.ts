import { expect, type Page } from '@playwright/test';
import { test } from './helpers/headerClosure';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

test.skip(true, 'Historical coverage: the Chat journal route now redirects to the inbox.');
test.use({ timezoneId: 'Asia/Shanghai', trace: 'off', screenshot: 'off', video: 'off' });
async function chooseDate(page: Page, date: string) {
  await page.getByRole('button', {name:'札記日期',exact:true}).click();
  for (const [label, value] of [['年',date.slice(0,4)],['月',date.slice(5,7)],['日',date.slice(8,10)]]) {
    const column=page.getByRole('listbox',{name:label,exact:true});
    await column.getByRole('option',{name:value,exact:true}).click();
  }
  await page.getByRole('button',{name:'確認日期',exact:true}).click();
}
async function boot(page: Page, width = 390, theme = 'light') {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error' && (message.location().url === 'http://127.0.0.1:47832/events' || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(message.location().url))) return; if (message.type() === 'error' || message.text() === '__7c_rejection__') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => addEventListener('unhandledrejection', () => console.debug('__7c_rejection__')));
  await unlockWithDefaults(page); await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
  await page.goto('/chat/journal'); await prepareInteractiveApp(page);
  await page.evaluate(async () => { const s = (window as any).__store.getState(); if (!s.auth.passwordHash) await s.establishRuneLocalIdentity({ username: 'Journal test', accessKey: 'RUNE-AAAAA-BBBBB-CCCCC-DDDDD' }); });
  await page.evaluate(theme => (window as any).__store.getState().setTheme(theme), theme);
  return () => expect(errors).toEqual([]);
}
const summary = (page: Page) => page.getByTestId('daily-log-entry');
const editor = (page: Page) => page.getByRole('dialog', { name: '札記編輯', exact: true });
async function openJournal(page: Page) {
  await summary(page).getByRole('button', {name:'解鎖札記'}).click();
  await page.getByLabel('Access Key', {exact:true}).fill('RUNE-AAAAA-BBBBB-CCCCC-DDDDD');
  await page.getByRole('button', {name:'解鎖', exact:true}).click();
}
for (const width of [360, 390, 430, 1024, 1440]) for (const theme of ['light', 'dark']) test(`${width} ${theme}: create/edit/save/reopen/reload and keyboard discard`, async ({ page }) => {
  if (width === 360 && theme === 'dark') await page.emulateMedia({ reducedMotion: 'reduce' });
  const clean = await boot(page, width, theme);
  await expect(summary(page)).toContainText('私人札記');
  await openJournal(page);
  await expect(page.getByLabel('札記內容')).toBeFocused();
  await page.keyboard.press('Tab'); await expect(editor(page).getByRole('button', {name:'取消',exact:true})).toBeFocused();
  expect(await editor(page).getByRole('button', {name:'取消',exact:true}).evaluate(el=>getComputedStyle(el).outlineWidth)).toBe('2px');
  for (const control of await editor(page).getByRole('button').all()) { const rect = (await control.boundingBox())!; expect(rect.width).toBeGreaterThanOrEqual(44); expect(rect.height).toBeGreaterThanOrEqual(44); }
  await page.getByLabel('札記內容').fill('私密札記\n第二行'); await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await expect(editor(page)).toHaveCount(0); await expect(summary(page)).not.toContainText('私密札記');
  await openJournal(page); await expect(page.getByLabel('札記內容')).toHaveValue('私密札記\n第二行');
  await page.getByLabel('札記內容').fill('更新札記'); await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await page.reload(); await prepareInteractiveApp(page); await expect(summary(page)).not.toContainText('更新札記');
  await openJournal(page); await editor(page).getByRole('button', { name: '取消', exact: true }).click(); await expect(editor(page)).toHaveCount(0);
  await expect(summary(page).getByRole('button', { name: '解鎖札記' })).toBeFocused();
  await openJournal(page); await page.getByLabel('札記內容').fill('不要儲存'); await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toBeVisible(); await page.getByRole('button', { name: '繼續編輯', exact: true }).last().click(); await expect(page.getByLabel('札記內容')).toHaveValue('不要儲存');
  await editor(page).getByRole('button', { name: '關閉札記' }).click(); await page.getByRole('button', { name: '捨棄變更' }).click(); await expect(summary(page)).not.toContainText('更新札記');
  const privacy = await page.evaluate(() => { const s = (window as any).__store.getState(); const e = s.journalWorkspaceEntries.filter((e: any) => e.purpose === 'daily-log'); return { count: e.length, private: e.every((e: any) => e.access === 'private' && e.aiAccess === 'private'), memory: s.memoryEntries.length }; });
  expect(privacy).toEqual({ count: 1, private: true, memory: 0 });
  await summary(page).scrollIntoViewIfNeeded();
  const safe = await summary(page).evaluate(el => { const dock=document.querySelector('.mobile-tab-bar')?.getBoundingClientRect(); return !dock || el.getBoundingClientRect().bottom <= dock.top; }); expect(safe).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); clean();
});
test('past/future, explicit restore and deterministic duplicate primary', async ({ page }) => {
  const clean = await boot(page);
  const dates = await page.evaluate(() => {
    const s = (window as any).__store; const now = new Date(); const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const yesterday = new Date(now); yesterday.setDate(now.getDate()-1); const tomorrow = new Date(now); tomorrow.setDate(now.getDate()+1);
    const past = key(yesterday), future = key(tomorrow);
    const id = s.getState().addJournalWorkspaceEntry({ purpose:'daily-log',kind:'diary',author:'user',origin:'user',source:'manual',access:'private',aiAccess:'private',occurredOn:past,content:'舊札記',tags:[],attachments:[],archived:false,favorite:false,pinned:false });
    s.setState({ journalWorkspaceEntries: s.getState().journalWorkspaceEntries.map((e:any)=>({...e,deletedAt:Date.now(),purgeAt:Date.now()+10000000})) }); return { past, future, id };
  });
  await chooseDate(page, dates.past); await openJournal(page); await page.getByRole('button', {name:'還原札記'}).click(); await page.getByLabel('札記內容').fill('歷史更新'); await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await page.evaluate(({id}) => { const s=(window as any).__store; const e=s.getState().journalWorkspaceEntries.find((e:any)=>e.id===id); s.setState({journalWorkspaceEntries:[{...e,id:'later-duplicate',createdAt:'2099-01-01T00:00:00Z',content:'不能覆蓋 primary'},...s.getState().journalWorkspaceEntries]}); }, dates);
  await expect(summary(page)).not.toContainText('歷史更新'); await expect(summary(page)).not.toContainText('多份紀錄'); await openJournal(page); await expect(page.getByLabel('札記內容')).toHaveValue('歷史更新'); await editor(page).getByRole('button',{name:'關閉札記'}).click();
  await chooseDate(page, dates.future); await expect(page.getByRole('dialog',{name:'選擇札記日期'}).getByRole('alert')).toContainText('今天或過去'); await page.getByRole('button',{name:'取消',exact:true}).click();
  await chooseDate(page, '2020-01-01'); await openJournal(page); await expect(page.getByRole('dialog', {name:'札記存取'})).toContainText('不提供補寫'); await page.getByRole('button',{name:'關閉',exact:true}).click();
  expect(await page.evaluate(id => (window as any).__store.getState().journalWorkspaceEntries.find((e:any)=>e.id===id).occurredOn, dates.id)).toBe(dates.past); clean();
});
test('persistence failure retains draft and retry writes the same canonical record', async ({ page }) => {
  const clean = await boot(page); await openJournal(page); await page.getByLabel('札記內容').fill('不能遺失');
  await page.evaluate(() => { const original=Storage.prototype.setItem; (window as any).__7cSet=original; Storage.prototype.setItem=function(key,value){if(key==='lunartide_data')throw Error('storage unavailable');return original.call(this,key,value);}; });
  await editor(page).getByRole('button',{name:'儲存',exact:true}).click(); await expect(editor(page).getByRole('alert')).toContainText('儲存失敗'); await expect(page.getByLabel('札記內容')).toHaveValue('不能遺失');
  await page.evaluate(() => {Storage.prototype.setItem=(window as any).__7cSet;}); await editor(page).getByRole('button',{name:'儲存',exact:true}).click(); await expect(editor(page)).toHaveCount(0); await page.reload(); await prepareInteractiveApp(page); await expect(summary(page)).not.toContainText('不能遺失'); await openJournal(page); await expect(page.getByLabel('札記內容')).toHaveValue('不能遺失'); clean();
});
test('midnight keeps draft date identity; browser route leave requires discard', async ({ page }) => {
  const clean = await boot(page); await page.goto('/'); await prepareInteractiveApp(page); await page.getByRole('button',{name:'聊天',exact:true}).click(); await page.getByRole('link',{name:'私人札記',exact:true}).click(); await expect(summary(page)).toBeVisible();
  await openJournal(page); await page.getByLabel('札記內容').fill('跨午夜草稿');
  const next = await page.evaluate(() => {const d=new Date(); d.setDate(d.getDate()+1); d.setHours(0,1,0,0);return d.getTime();}); await page.clock.setFixedTime(next); await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await editor(page).getByRole('button',{name:'儲存',exact:true}).click(); await expect(editor(page).getByRole('alert')).toBeVisible();
  await page.goBack(); await expect(page.getByRole('alertdialog')).toBeVisible(); await page.getByRole('button',{name:'繼續編輯',exact:true}).last().click(); await expect(page).toHaveURL(/chat\/journal/); await expect(page.getByLabel('札記內容')).toHaveValue('跨午夜草稿');
  await page.goBack(); await expect(page.getByRole('alertdialog')).toBeVisible(); await page.getByRole('button',{name:'捨棄變更'}).click(); await expect(editor(page)).toHaveCount(0); await expect(page).not.toHaveURL(/chat\/journal/); clean();
});
