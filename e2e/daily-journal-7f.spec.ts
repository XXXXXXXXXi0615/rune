import { expect, type Page } from '@playwright/test';
import { test, seedHeader, openHeader, readyHeader } from './helpers/headerClosure';
const credential='header-regression-fixture';
const entry=(page:Page)=>page.getByTestId('daily-log-entry');
const editor=(page:Page)=>page.getByRole('dialog',{name:'札記編輯',exact:true});
const gate=(page:Page)=>page.getByRole('dialog',{name:'私人札記',exact:true});
async function store(page:Page) {
 await page.evaluate(async()=>{const text=await(await fetch('/src/App.tsx')).text();(window as any).__store=(await import(text.match(/from "([^"]*\/src\/store\/useAppStore\.ts[^"]*)"/)![1])).useAppStore;});
}
async function boot(page:Page,width=390,theme='light') {
 await page.setViewportSize({width,height:844});await seedHeader(page);await openHeader(page);await store(page);
 await page.evaluate(theme=>(window as any).__store.getState().setTheme(theme),theme);
 await page.getByRole('button',{name:'聊天',exact:true}).click();
 await expect(page.locator('[data-chat-landing-section="messages"]')).toBeVisible();
 await page.getByRole('link',{name:'私人札記',exact:true}).click();await expect(entry(page)).toBeVisible();
}
async function unlock(page:Page) {
 await entry(page).getByRole('button',{name:'解鎖札記'}).click();
 await page.getByLabel('Access Key',{exact:true}).fill(credential);await gate(page).getByRole('button',{name:'解鎖',exact:true}).click();
}
for(const width of [360,390,430,1024,1440])for(const theme of ['light','dark'])test(`${width} ${theme} relocation, privacy, save, guarded close and navigation`,async({page},info)=>{
 await boot(page,width,theme);
 const nav=page.locator('.chat-section-tabs');
 await expect(nav.getByRole('link')).toHaveCount(3);
 await expect(nav.getByRole('link',{name:'私人札記'})).toHaveAttribute('aria-current','page');
 expect(await page.locator('#app').getAttribute('class')).not.toContain('app--chat-detail');
 await page.evaluate(()=>{const s=(window as any).__store.getState(),d=new Date();s.addJournalWorkspaceEntry({purpose:'daily-log',kind:'diary',author:'user',origin:'user',source:'manual',access:'private',aiAccess:'private',occurredOn:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,title:'7F PRIVATE TITLE',content:'7F PRIVATE BODY',tags:[],attachments:[],archived:false,favorite:false,pinned:false});});
 await expect(page.locator('body')).not.toContainText('7F PRIVATE TITLE');await expect(page.locator('body')).not.toContainText('7F PRIVATE BODY');
 await entry(page).getByRole('button',{name:'解鎖札記'}).click();await expect(page.getByLabel('Access Key',{exact:true})).toBeFocused();
 await page.getByLabel('Access Key',{exact:true}).fill('wrong');await gate(page).getByRole('button',{name:'解鎖',exact:true}).click();await expect(gate(page).getByRole('alert')).toContainText('不正確');await expect(editor(page)).toHaveCount(0);
 await page.screenshot({path:info.outputPath('journal-gate.png')});
 await page.keyboard.press('Escape');await expect(entry(page).getByRole('button',{name:'解鎖札記'})).toBeFocused();
 await unlock(page);await expect(page.getByLabel('札記內容')).toHaveValue('7F PRIVATE BODY');
 await page.getByLabel('札記內容').fill('7F saved private content');await editor(page).getByRole('button',{name:'儲存',exact:true}).click();await expect(editor(page)).toHaveCount(0);
 await page.reload({waitUntil:'domcontentloaded'});await readyHeader(page);await store(page);await expect(entry(page)).toBeVisible();await expect(page.locator('body')).not.toContainText('7F saved private content');
 await unlock(page);await expect(page.getByLabel('札記內容')).toHaveValue('7F saved private content');await page.getByLabel('札記內容').fill('7F unsaved');
 // The existing modal makes all section navigation inert while editing.
 expect(await nav.evaluate(el=>Boolean(el.closest('[inert]')))).toBe(true);
 await page.keyboard.press('Escape');await expect(page.getByRole('alertdialog')).toBeVisible();await page.getByRole('button',{name:'繼續編輯',exact:true}).click();await expect(page.getByLabel('札記內容')).toHaveValue('7F unsaved');
 await editor(page).getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'捨棄變更',exact:true}).click();await expect(editor(page)).toHaveCount(0);
 await nav.getByRole('link',{name:'訊息',exact:true}).click();await expect(page.locator('[data-chat-landing-section="messages"]')).toBeVisible();await expect(entry(page)).toHaveCount(0);
 await nav.getByRole('link',{name:'朋友圈',exact:true}).click();await expect(page.locator('[data-chat-landing-section="moments"]')).toBeVisible();await expect(page.locator('body')).not.toContainText('7F saved private content');
 await nav.getByRole('link',{name:'私人札記',exact:true}).click();await expect(entry(page)).toBeVisible();await entry(page).getByRole('button',{name:'解鎖札記'}).click();await expect(gate(page)).toBeVisible();await page.keyboard.press('Escape');
 for(const control of await nav.getByRole('link').all()){const r=(await control.boundingBox())!;expect(r.width).toBeGreaterThanOrEqual(44);expect(r.height).toBeGreaterThanOrEqual(44);}
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const privacy=await page.evaluate(()=>{const s=(window as any).__store.getState();return {records:s.journalWorkspaceEntries.filter((e:any)=>e.purpose==='daily-log').map((e:any)=>({access:e.access,aiAccess:e.aiAccess})),messages:JSON.stringify(s.messages),memory:JSON.stringify(s.memoryEntries)};});
 expect(privacy.records).toEqual([{access:'private',aiAccess:'private'}]);expect(privacy.messages).not.toContain('7F saved');expect(privacy.memory).not.toContain('7F saved');
});
test('Browser Back protects dirty editor and discards only after confirmation',async({page})=>{
 await boot(page);await unlock(page);await page.getByLabel('札記內容').fill('7F Back draft');
 await page.goBack();await expect(page.getByRole('alertdialog')).toBeVisible();await page.getByRole('button',{name:'繼續編輯',exact:true}).click();await expect(page).toHaveURL(/\/chat\/journal$/);await expect(page.getByLabel('札記內容')).toHaveValue('7F Back draft');
 await page.goBack();await expect(page.getByRole('alertdialog')).toBeVisible();await page.getByRole('button',{name:'捨棄變更',exact:true}).click();await expect(page).toHaveURL(/\/chat$/);await expect(editor(page)).toHaveCount(0);
 await page.getByRole('link',{name:'私人札記'}).click();await entry(page).getByRole('button',{name:'解鎖札記'}).click();await expect(gate(page)).toBeVisible();
});
test('TIDEWATCH duplicate removed while its quest and rulebook remain',async({page})=>{
 await boot(page);await unlock(page);await page.getByLabel('札記內容').fill('7F preserved across relocation');await editor(page).getByRole('button',{name:'儲存',exact:true}).click();
 const before=await page.evaluate(()=>JSON.stringify((window as any).__store.getState().journalWorkspaceEntries.map((e:any)=>({id:e.id,purpose:e.purpose,kind:e.kind,author:e.author,origin:e.origin,source:e.source,content:e.content,title:e.title,occurredOn:e.occurredOn,access:e.access,aiAccess:e.aiAccess,createdAt:e.createdAt,updatedAt:e.updatedAt,archived:e.archived,favorite:e.favorite,pinned:e.pinned,tags:e.tags,attachments:e.attachments}))));
 await page.goto('/tidewatch',{waitUntil:'domcontentloaded'});const quest=page.getByTestId('tidewatch-today-quest');if(!await quest.isVisible())await page.locator('summary').filter({hasText:'今日任務與規則'}).click();await expect(quest).toBeVisible();await expect(page.getByTestId('tidewatch-rulebook-summary')).toBeVisible();await expect(entry(page)).toHaveCount(0);
 await expect(page.locator('body')).not.toContainText('7F preserved across relocation');
 await store(page);expect(await page.evaluate(()=>JSON.stringify((window as any).__store.getState().journalWorkspaceEntries.map((e:any)=>({id:e.id,purpose:e.purpose,kind:e.kind,author:e.author,origin:e.origin,source:e.source,content:e.content,title:e.title,occurredOn:e.occurredOn,access:e.access,aiAccess:e.aiAccess,createdAt:e.createdAt,updatedAt:e.updatedAt,archived:e.archived,favorite:e.favorite,pinned:e.pinned,tags:e.tags,attachments:e.attachments}))))).toBe(before);
 await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();await expect(entry(page)).toBeVisible();await unlock(page);await expect(page.getByLabel('札記內容')).toHaveValue('7F preserved across relocation');
});
test('current Moments menu create/edit/reload/delete works across Journal navigation',async({page})=>{
 await boot(page);await page.getByRole('link',{name:'朋友圈',exact:true}).click();
 await expect(page.getByTestId('moments-feed')).toHaveAttribute('aria-busy','false');
 await page.getByRole('button',{name:/發一條動態|發第一條/}).first().click();await page.getByLabel('動態內容').fill('7F public regression post');await page.getByRole('button',{name:'發佈',exact:true}).click();
 const post=page.locator('.moment-post').filter({hasText:'7F public regression post'});await expect(post).toHaveCount(1);
 await post.getByRole('button',{name:'動態選項'}).click();await post.getByRole('menuitem',{name:'編輯動態'}).click();await page.getByLabel('動態內容').fill('7F public regression post edited');await page.getByRole('button',{name:'儲存',exact:true}).click();
 await page.getByRole('link',{name:'私人札記',exact:true}).click();await expect(entry(page)).toBeVisible();await expect(page.locator('body')).not.toContainText('7F public regression post');
 await page.getByRole('link',{name:'朋友圈',exact:true}).click();await expect(post).toContainText('edited');
 await page.reload({waitUntil:'domcontentloaded'});await readyHeader(page);await expect(post).toContainText('edited');
 await post.getByRole('button',{name:'動態選項'}).click();await post.getByRole('menuitem',{name:'刪除動態'}).click();await page.getByRole('button',{name:'刪除',exact:true}).click();await expect(post).toHaveCount(0);
});
