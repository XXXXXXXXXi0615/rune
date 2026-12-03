import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { test } from './helpers/headerClosure';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

test.skip(true, 'Historical coverage: the Chat journal route now redirects to the inbox.');
const key = 'RUNE-AAAAA-BBBBB-CCCCC-DDDDD';
const gate = (p: Page) => p.getByRole('dialog', {name:'私人札記',exact:true});
const editor = (p: Page) => p.getByRole('dialog', {name:'札記編輯',exact:true});
const trigger = (p: Page) => p.getByRole('button',{name:'解鎖札記',exact:true});
test.use({timezoneId:'Asia/Shanghai',trace:'off',screenshot:'off',video:'off'});
async function boot(page: Page, width=390, theme='light', establish=true) {
  const errors:string[]=[];
  page.on('console',m=>{if(m.type()==='error'&&(m.location().url==='http://127.0.0.1:47832/events'||/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(m.location().url)))return;if(m.type()==='error'||m.text()==='__7e_rejection__')errors.push(m.text());});
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>addEventListener('unhandledrejection',()=>console.debug('__7e_rejection__')));
  await unlockWithDefaults(page); await page.setViewportSize({width,height:width<500?800:900});
  await page.goto('/chat/journal'); await prepareInteractiveApp(page);
  await page.evaluate(async ({key,theme,establish})=>{const s=(window as any).__store.getState();if(establish) await s.establishRuneLocalIdentity({username:'Journal acceptance',accessKey:key});s.setTheme(theme);},{key,theme,establish});
  return ()=>expect(errors).toEqual([]);
}
async function verify(page:Page) {await page.getByLabel('Access Key',{exact:true}).fill(key);await gate(page).getByRole('button',{name:'解鎖',exact:true}).click();}
for(const width of [360,390,430,1024,1440]) for(const theme of ['light','dark']) test(`${width} ${theme}: private gate, immutable auth, keyboard, revoke, reload`,async({page}, info)=>{
  const clean=await boot(page,width,theme); if(theme==='dark')await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>{const s=(window as any).__store.getState();const d=new Date();s.addJournalWorkspaceEntry({purpose:'daily-log',kind:'diary',author:'user',origin:'user',source:'manual',access:'private',aiAccess:'private',occurredOn:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,title:'SECRET TITLE',content:'SECRET BODY',tags:[],attachments:[],archived:false,favorite:false,pinned:false});});
  await expect(page.locator('body')).not.toContainText('SECRET BODY');await expect(page.locator('body')).not.toContainText('SECRET TITLE');
  const before=await page.evaluate(()=>({auth:JSON.stringify((window as any).__store.getState().auth),session:JSON.stringify(sessionStorage)}));
  await trigger(page).click();await expect(page.getByLabel('Access Key',{exact:true})).toBeFocused();
  if ([360,390,430,1024,1440].includes(width)) { await mkdir('docs/reports/evidence/daily-journal-7f/7e-regression',{recursive:true}); await page.screenshot({path:`docs/reports/evidence/daily-journal-7f/7e-regression/${info.project.name}-${width}-${theme}.png`}); }
  for(const c of await gate(page).locator('button,input').all()){const r=(await c.boundingBox())!;expect(r.width).toBeGreaterThanOrEqual(44);expect(r.height).toBeGreaterThanOrEqual(44);}
  // Mobile gate layout recheck: single-row credential control, no stray nodes, keyboard-safe scroll padding.
  const inputBox=await page.getByLabel('Access Key',{exact:true}).boundingBox();
  const showBox=await gate(page).getByRole('button',{name:'顯示憑證'}).boundingBox();
  expect(Math.abs(inputBox!.y-showBox!.y)).toBeLessThan(2);
  expect((await gate(page).locator('.daily-log-credential').boundingBox())!.height).toBeLessThanOrEqual(56);
  expect(await gate(page).locator('button,input').count()).toBe(4);
  expect(await gate(page).locator('svg').count()).toBe(1);
  expect(await gate(page).evaluate(node=>parseFloat(getComputedStyle(node).scrollPaddingBottom))).toBeGreaterThanOrEqual(24);
  await page.getByLabel('Access Key',{exact:true}).fill('wrong');await page.keyboard.press('Enter');await expect(gate(page).getByRole('alert')).toBeVisible();await expect(editor(page)).toHaveCount(0);
  await page.getByRole('button',{name:'顯示憑證'}).click();await expect(page.getByLabel('Access Key',{exact:true})).toHaveAttribute('type','text');
  await page.keyboard.press('Escape');await expect(trigger(page)).toBeFocused();await trigger(page).click();await expect(page.getByLabel('Access Key',{exact:true})).toHaveValue('');
  await verify(page);await expect(editor(page)).toBeVisible();await expect(gate(page)).toHaveCount(0);await expect(page.getByLabel('札記內容')).toHaveValue('SECRET BODY');
  expect(await page.evaluate(()=>({auth:JSON.stringify((window as any).__store.getState().auth),session:JSON.stringify(sessionStorage)}))).toEqual(before);
  await editor(page).getByRole('button',{name:'關閉札記'}).click();await trigger(page).click();await expect(gate(page)).toBeVisible();await page.keyboard.press('Escape');
  await page.reload();await prepareInteractiveApp(page);await expect(editor(page)).toHaveCount(0);await trigger(page).click();await expect(gate(page)).toBeVisible();
  await page.keyboard.press('Shift+Tab');await expect(gate(page).getByRole('button',{name:'取消',exact:true})).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.keyboard.press('Escape');clean();
});

test('cancelled and target-changed real crypto completions cannot grant; auth changes revoke',async({page})=>{
 const clean=await boot(page);
 // Hold actual PBKDF2 results, not a fabricated verifier success.
 await page.evaluate(()=>{const original=crypto.subtle.deriveBits.bind(crypto.subtle);(window as any).__cryptoRelease=[];crypto.subtle.deriveBits=(...args:any[])=>new Promise((resolve,reject)=>{(original as any)(...args).then((result:any)=>(window as any).__cryptoRelease.push(()=>resolve(result)),reject);});});
 await trigger(page).click();await verify(page);await expect.poll(()=>page.evaluate(()=>(window as any).__cryptoRelease.length)).toBe(1);await page.keyboard.press('Escape');await trigger(page).click();
 await page.evaluate(()=>(window as any).__cryptoRelease.shift()());await expect(editor(page)).toHaveCount(0);await expect(gate(page)).toBeVisible();
 await verify(page);await expect.poll(()=>page.evaluate(()=>(window as any).__cryptoRelease.length)).toBe(1);
 await page.evaluate(()=>{const store=(window as any).__store;store.setState({auth:{...store.getState().auth}});(window as any).__cryptoRelease.shift()();});
 await expect(gate(page)).toHaveCount(0);await expect(editor(page)).toHaveCount(0);
 await trigger(page).click();await verify(page);await expect.poll(()=>page.evaluate(()=>(window as any).__cryptoRelease.length)).toBe(1);await page.evaluate(()=>(window as any).__cryptoRelease.shift()());await expect(editor(page)).toBeVisible();
 await page.evaluate(()=>(window as any).__store.getState().lockAuth());await expect(editor(page)).toHaveCount(0);clean();
});

test('legacy without credential cannot bypass; gate Back cancels; Chat section departure revokes',async({page})=>{
 const clean=await boot(page,390,'light',false);await trigger(page).click();await expect(gate(page)).toContainText('沒有可用');await expect(gate(page).getByRole('button',{name:'解鎖',exact:true})).toBeDisabled();await page.keyboard.press('Escape');
 await page.evaluate(async key=>await (window as any).__store.getState().establishRuneLocalIdentity({username:'Test',accessKey:key}),key);
 await page.goto('/');await prepareInteractiveApp(page);await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();await trigger(page).click();await page.goBack();await expect(gate(page)).toHaveCount(0);await expect(page).toHaveURL(/chat\/journal/);
 await trigger(page).click();await verify(page);await editor(page).getByRole('button',{name:'關閉札記'}).click();await page.getByRole('link',{name:'訊息',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();await trigger(page).click();await expect(gate(page)).toBeVisible();clean();
});

test('pending target change fails closed; recovery revokes open editor',async({page})=>{
 const clean=await boot(page);
 await page.evaluate(()=>{const original=crypto.subtle.deriveBits.bind(crypto.subtle);(window as any).__release=[];crypto.subtle.deriveBits=(...args:any[])=>new Promise((resolve,reject)=>{(original as any)(...args).then((result:any)=>(window as any).__release.push(()=>resolve(result)),reject);});});
 await trigger(page).click();await verify(page);await expect.poll(()=>page.evaluate(()=>(window as any).__release.length)).toBe(1);
 await page.evaluate(()=>{const s=(window as any).__store.getState();const d=new Date();s.addJournalWorkspaceEntry({purpose:'daily-log',kind:'diary',author:'user',origin:'user',source:'manual',access:'private',aiAccess:'private',occurredOn:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,content:'TARGET CHANGED',tags:[],attachments:[],archived:false,favorite:false,pinned:false});(window as any).__release.shift()();});
 await expect(gate(page).getByRole('alert')).toContainText('已變更');await expect(editor(page)).toHaveCount(0);await expect(page.locator('body')).not.toContainText('TARGET CHANGED');
 await page.keyboard.press('Escape');await trigger(page).click();await verify(page);await expect.poll(()=>page.evaluate(()=>(window as any).__release.length)).toBe(1);await page.evaluate(()=>(window as any).__release.shift()());await expect(editor(page)).toBeVisible();
 // Canonical recovery is asynchronous; hold its genuine derivation to observe revocation.
 await page.evaluate(key=>{void (window as any).__store.getState().recoverRuneIdentity({accessKey:key,userConfirmed:true});},key);
 await expect(editor(page)).toHaveCount(0);await expect.poll(()=>page.evaluate(()=>(window as any).__store.getState().auth.recovering)).toBe(true);clean();
});
