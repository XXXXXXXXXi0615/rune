import { expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
for (const width of [360,390,430,1024,1440]) for (const theme of ['light','dark']) test(`${width} ${theme} date draft lifecycle`, async ({page}, info) => {
 await page.setViewportSize({width,height:844}); await seedHeader(page); await openHeader(page);
 await page.evaluate(async theme => {const text=await(await fetch('/src/App.tsx')).text();const store=(await import(text.match(/from "([^"]*\/src\/store\/useAppStore\.ts[^"]*)"/)![1])).useAppStore;store.getState().setTheme(theme);},theme);
 await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();
 const trigger=page.getByRole('button',{name:'札記日期',exact:true,includeHidden:true});const original=(await trigger.innerText()).slice(0,10);
 const dialog=page.getByRole('dialog',{name:'選擇札記日期'});const draft=page.getByLabel('暫存日期');
 const repetitions=info.project.name==='chromium'&&theme==='dark'&&[360,1024].includes(width)?5:1;
 for(let i=0;i<repetitions;i++){
  await trigger.click();await expect(draft).toHaveText(original);await page.getByRole('listbox',{name:'日',exact:true}).focus();await page.keyboard.press('Home');await expect(draft).toHaveText(original.slice(0,8)+'01');await expect(trigger).toContainText(original);
  await page.keyboard.press('Escape');await expect(trigger).toBeFocused();await expect(trigger).toContainText(original);
 }
 await trigger.click();await expect(draft).toHaveText(original);
 for(let i=0;i<8;i++){await page.keyboard.press('Tab');expect(await dialog.evaluate(e=>e.contains(document.activeElement))).toBe(true);}
 await page.getByRole('listbox',{name:'年',exact:true}).focus();await page.keyboard.press('End');await dialog.getByRole('button',{name:'確認日期'}).click();await expect(dialog.getByRole('alert')).toBeVisible();await expect(trigger).toContainText(original);
 await dialog.getByRole('button',{name:'今天',exact:true}).click();await expect(draft).toHaveText(original);
 await page.getByRole('listbox',{name:'日',exact:true}).focus();await page.keyboard.press('Home');await dialog.getByRole('button',{name:'確認日期'}).click();await expect(trigger).toContainText(original.slice(0,8)+'01');await expect(trigger).toBeFocused();
 await trigger.click();const b=(await dialog.boundingBox())!,app=(await page.locator('#app').boundingBox())!;expect(b.x).toBeGreaterThanOrEqual(app.x);expect(b.x+b.width).toBeLessThanOrEqual(app.x+app.width+1);
 for(const node of await dialog.locator('button,[role=listbox]').all()){const bounds=(await node.boundingBox())!;expect(bounds.width).toBeGreaterThanOrEqual(44);expect(bounds.height).toBeGreaterThanOrEqual(44);}
 await expect(page.getByLabel('札記內容')).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.emulateMedia({reducedMotion:'reduce'});await mkdir('docs/reports/evidence/daily-journal-7ha',{recursive:true});await page.screenshot({path:`docs/reports/evidence/daily-journal-7ha/${info.project.name}-${width}-${theme}.png`});await dialog.getByRole('button',{name:'取消',exact:true}).click();
});
test('month length, mouse wheel and midnight snapshot',async({page})=>{
 await seedHeader(page);await openHeader(page);await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();
 const trigger=page.getByRole('button',{name:'札記日期',exact:true});await trigger.click();const draft=page.getByLabel('暫存日期');
 for(const [name,value] of [['年','2024'],['月','01'],['日','31']])await page.getByRole('listbox',{name,exact:true}).getByRole('option',{name:value,exact:true}).click();
 await expect(draft).toHaveText('2024-01-31');const month=page.getByRole('listbox',{name:'月',exact:true});await month.hover();await month.evaluate(e=>{(window as any).__dateScrollEnd=new Promise(resolve=>e.addEventListener('scrollend',resolve,{once:true}));});await page.mouse.wheel(0,44);await page.evaluate(()=>(window as any).__dateScrollEnd);await expect(draft).not.toHaveText('2024-01-31');await month.focus();await page.keyboard.press('Home');await page.keyboard.press('ArrowDown');await expect(draft).toHaveText('2024-02-29');
 await page.getByRole('listbox',{name:'年',exact:true}).focus();await page.keyboard.press('ArrowDown');await expect(draft).toHaveText('2025-02-28');
 const next=await page.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+1);return d.getTime();});await page.clock.setFixedTime(next);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(draft).toHaveText('2025-02-28');
 await page.getByRole('button',{name:'確認日期',exact:true}).click();await expect(trigger).toContainText('2025-02-28');
});
test.describe('touch input',()=>{
 test.use({hasTouch:true});
 test('touch selects draft only and cancel restores committed date',async({page})=>{
  await seedHeader(page);await openHeader(page);await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();
  const trigger=page.getByRole('button',{name:'札記日期',exact:true});const original=(await trigger.innerText()).slice(0,10);await trigger.tap();
  const day=page.getByRole('listbox',{name:'日',exact:true});await day.getByRole('option',{name:original.slice(8),exact:true}).tap();await expect(page.getByLabel('暫存日期')).toHaveText(original);
  await day.focus();await page.keyboard.press('Home');await page.getByRole('button',{name:'取消',exact:true}).tap();await expect(trigger).toContainText(original);
 });
});
test('rapid wheel gestures settle to the actual committed draft',async({page})=>{
 await seedHeader(page);await openHeader(page);await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();await page.getByRole('button',{name:'札記日期',exact:true}).click();
 const month=page.getByRole('listbox',{name:'月',exact:true});await month.focus();await page.keyboard.press('Home');await month.hover();await month.evaluate(e=>{(window as any).__rapidEnd=new Promise(resolve=>e.addEventListener('scrollend',resolve,{once:true}));});
 await page.mouse.wheel(0,44);await page.mouse.wheel(0,88);await page.mouse.wheel(0,-44);await page.evaluate(()=>(window as any).__rapidEnd);
 const confirm=page.getByRole('button',{name:'確認日期',exact:true});await confirm.evaluate(e=>e.addEventListener('click',()=>{(window as any).__confirmedDraft=document.querySelector('.journal-date-picker output')!.textContent;},{capture:true,once:true}));await confirm.click();const value=await page.evaluate(()=>(window as any).__confirmedDraft);expect(value).toMatch(/^\d{4}-\d{2}-\d{2}$/);await expect(page.getByRole('button',{name:'札記日期',exact:true})).toContainText(value);
});
