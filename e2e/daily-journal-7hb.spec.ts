import { expect } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
async function open(page:any){await seedHeader(page);await openHeader(page);await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();await unlock(page);}
async function unlock(page:any){await page.getByRole('button',{name:'解鎖札記',exact:true}).click();await page.getByLabel('Access Key',{exact:true}).fill('header-regression-fixture');await page.getByRole('button',{name:'解鎖',exact:true}).click();await expect(body(page)).toBeFocused();}
const body=(p:any)=>p.getByLabel('札記內容',{exact:true});
for(const width of [360,390,430,1024,1440])for(const theme of ['light','dark'])test(`${width} ${theme}: native editing, dirty continuation and discard`,async({page})=>{
 await page.setViewportSize({width,height:844});await open(page);
 await page.evaluate(async theme=>{const t=await(await fetch('/src/App.tsx')).text();const store=(await import(t.match(/from "([^"]*\/src\/store\/useAppStore\.ts[^"]*)"/)![1])).useAppStore;store.getState().setTheme(theme);},theme);
 await expect(page.getByRole('button',{name:'時光倒流',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'重返此刻',exact:true})).toHaveCount(0);
 await body(page).pressSequentially('a');await body(page).press('Meta+z');await expect(body(page)).toHaveValue('');await body(page).press('Meta+Shift+z');await expect(body(page)).toHaveValue('a');await body(page).pressSequentially('lpha beta');
 await body(page).evaluate((e:HTMLTextAreaElement)=>e.setSelectionRange(6,10));await body(page).pressSequentially('gamma');await expect(body(page)).toHaveValue('alpha gamma');
 await page.getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('alertdialog')).toBeVisible();await page.getByRole('button',{name:'繼續編輯',exact:true}).click();await expect(body(page)).toHaveValue('alpha gamma');await expect(body(page)).toBeFocused();
 await page.emulateMedia({reducedMotion:'reduce'});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'捨棄變更',exact:true}).click();await expect(body(page)).toHaveCount(0);await unlock(page);await expect(body(page)).toHaveValue('');
 await body(page).pressSequentially('x');await body(page).press('Meta+z');await expect(body(page)).toHaveValue('');await page.getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);await expect(body(page)).toHaveCount(0);
});
test('native cut/paste and browser editing commands remain available',async({page})=>{
 await open(page);await body(page).pressSequentially('alpha beta');await body(page).evaluate((e:HTMLTextAreaElement)=>e.setSelectionRange(6,10));await body(page).press('Meta+x');await expect(body(page)).toHaveValue('alpha ');await body(page).press('Meta+v');await expect(body(page)).toHaveValue('alpha beta');
 await page.getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'捨棄變更',exact:true}).click();await unlock(page);await body(page).pressSequentially('x');
 await body(page).evaluate(()=>document.execCommand('undo'));await expect(body(page)).toHaveValue('');await body(page).evaluate(()=>document.execCommand('redo'));await expect(body(page)).toHaveValue('x');
});
test('synthetic composition does not intercept Escape or native history commands',async({page})=>{
 await open(page);await body(page).evaluate((e:HTMLTextAreaElement)=>{
 const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!;
 e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));set.call(e,'日本語中文');e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',isComposing:true}));
 for(const key of ['Escape','z']){const v=new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key,metaKey:key==='z',isComposing:true});e.dispatchEvent(v);if(v.defaultPrevented)throw Error('composition key intercepted');}
 const v=new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'historyUndo',isComposing:true});e.dispatchEvent(v);if(v.defaultPrevented)throw Error('native history intercepted');
 e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'日本語中文'}));e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromComposition',data:'日本語中文'}));
 });await expect(body(page)).toHaveValue('日本語中文');await expect(page.getByRole('alertdialog')).toHaveCount(0);await body(page).press('Escape');await expect(page.getByRole('alertdialog')).toBeVisible();
});
test('save failure retains draft, continue preserves it, durable save persists',async({page})=>{
 await open(page);await body(page).pressSequentially('unsaved fixture');await page.evaluate(()=>{const original=Storage.prototype.setItem;(window as any).__7hbSet=original;Storage.prototype.setItem=function(key,value){if(key==='lunartide_data')throw Error('storage unavailable');return original.call(this,key,value);};});
 await page.getByRole('button',{name:'儲存',exact:true}).click();await expect(page.locator('.daily-log-editor [role=alert]')).toBeVisible();await expect(body(page)).toHaveValue('unsaved fixture');await page.getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'繼續編輯',exact:true}).click();await expect(body(page)).toHaveValue('unsaved fixture');
 await page.evaluate(()=>{Storage.prototype.setItem=(window as any).__7hbSet;});await page.getByRole('button',{name:'儲存',exact:true}).click();await expect(body(page)).toHaveCount(0);await unlock(page);await expect(body(page)).toHaveValue('unsaved fixture');await body(page).press('Meta+z');await expect(body(page)).toHaveValue('unsaved fixture');
});
test('Browser Back preserves draft on Continue; auth revocation unmounts Editor',async({page})=>{
 await open(page);await body(page).pressSequentially('private_draft_fixture');await page.goBack();await expect(page.getByRole('alertdialog')).toBeVisible();await page.getByRole('button',{name:'繼續編輯',exact:true}).click();await expect(body(page)).toHaveValue('private_draft_fixture');
 await page.evaluate(async()=>{if(JSON.stringify({...localStorage}).includes('private_draft_fixture'))throw Error('private draft persisted');const t=await(await fetch('/src/App.tsx')).text();const store=(await import(t.match(/from "([^"]*\/src\/store\/useAppStore\.ts[^"]*)"/)![1])).useAppStore;store.getState().lockAuth();});await expect(body(page)).toHaveCount(0);
});
