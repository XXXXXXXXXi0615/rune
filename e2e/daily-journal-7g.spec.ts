import { expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
const E='docs/reports/evidence/daily-journal-7g';
const entry=(page:any)=>page.getByTestId('daily-log-entry');
const gate=(page:any)=>page.getByRole('dialog',{name:'私人札記',exact:true});
for(const width of [360,390,430,1024,1440])for(const theme of ['light','dark'])test(`${width} ${theme}: moonlit landing and existing credential dialog`,async({page},info)=>{
 await mkdir(E,{recursive:true});await page.setViewportSize({width,height:844});await seedHeader(page);await openHeader(page);
 await page.evaluate(async theme=>{const text=await(await fetch('/src/App.tsx')).text();const store=(await import(text.match(/from "([^"]*\/src\/store\/useAppStore\.ts[^"]*)"/)![1])).useAppStore;store.getState().setTheme(theme);},theme);
 await page.getByRole('button',{name:'聊天',exact:true}).click();await page.getByRole('link',{name:'私人札記',exact:true}).click();await expect(entry(page)).toBeVisible();
 const phase=process.env.JOURNAL7G_BEFORE?'before':'after';const name=`${phase}-${info.project.name}-${width}-${theme}`;
 const landing=await entry(page).boundingBox();await page.screenshot({path:`${E}/${name}-landing.png`});
 await entry(page).getByRole('button',{name:'解鎖札記'}).click();await expect(page.getByLabel('Access Key',{exact:true})).toBeFocused();
 const modal=await gate(page).boundingBox();const frame=await page.locator('#app').boundingBox();await page.screenshot({path:`${E}/${name}-gate.png`});
 await writeFile(`${E}/${name}-geometry.json`,JSON.stringify({landing,modal,frame},null,2));
 if(process.env.JOURNAL7G_BEFORE)return;
 expect(modal!.width).toBeLessThanOrEqual(Math.min(380,frame!.width-24)+1);expect(Math.abs(modal!.x+modal!.width/2-frame!.x-frame!.width/2)).toBeLessThan(2);
 expect(Math.abs(modal!.y+modal!.height/2-frame!.y-frame!.height/2)).toBeLessThan(2);
 await expect(page.locator('.daily-log-gate')).toHaveCount(1);await expect(page.locator('#app .app-workspace')).toHaveAttribute('inert','');await expect(page.locator('.mobile-dock-host')).not.toBeVisible();
 for(const c of await gate(page).locator('button,input').all()){const b=(await c.boundingBox())!;expect(b.width).toBeGreaterThanOrEqual(44);expect(b.height).toBeGreaterThanOrEqual(44);}
 for(let i=0;i<6;i++){await page.keyboard.press('Tab');expect(await gate(page).evaluate((e:HTMLElement)=>e.contains(document.activeElement))).toBe(true);}
 await page.getByLabel('Access Key',{exact:true}).fill('incorrect');await gate(page).getByRole('button',{name:'解鎖',exact:true}).click();await expect(gate(page).getByRole('alert')).toContainText('不正確');
 await page.screenshot({path:`${E}/${name}-error.png`});await gate(page).getByRole('button',{name:'取消',exact:true}).click();await expect(entry(page).getByRole('button',{name:'解鎖札記'})).toBeFocused();
 await entry(page).getByRole('button',{name:'解鎖札記'}).click();await page.keyboard.press('Escape');await expect(entry(page).getByRole('button',{name:'解鎖札記'})).toBeFocused();
 await expect(page.getByLabel('札記內容')).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.emulateMedia({reducedMotion:'reduce'});await entry(page).getByRole('button',{name:'解鎖札記'}).click();expect(await gate(page).evaluate((e:HTMLElement)=>getComputedStyle(e).animationName)).toBe('none');
 await page.setViewportSize({width,height:400});await expect(gate(page)).toBeVisible();
 await expect.poll(async()=>{const short=(await gate(page).boundingBox())!;return short.y>=0&&short.y+short.height<=400;},'dialog follows resized Rune frame').toBe(true);
 await gate(page).getByRole('button',{name:'取消',exact:true}).click();await expect(entry(page).getByRole('button',{name:'解鎖札記'})).toBeFocused();
});
