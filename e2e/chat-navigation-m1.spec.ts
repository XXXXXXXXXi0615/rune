import { test,expect } from '@playwright/test';
import { unlockWithDefaults,prepareInteractiveApp } from './helpers/unlock';
import { mkdirSync,writeFileSync } from 'node:fs';
const out='docs/reports/evidence/chat-navigation-m1';
for(const width of [360,390,430,1440]) for(const theme of ['light','dark']) test(`${width} ${theme}`,async({browser},info)=>{
 const context=await browser.newContext({viewport:{width,height:932},deviceScaleFactor:width===430?3:1,reducedMotion:'reduce'});const page=await context.newPage();const errors:string[]=[];const consoleErrors:{text:string;url:string}[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')consoleErrors.push({text:m.text(),url:m.location().url});});await unlockWithDefaults(page);await page.goto('/chat');await prepareInteractiveApp(page);await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);mkdirSync(out,{recursive:true});
 const menu=page.getByRole('button',{name:'開啟聊天導航',exact:true});const drawer=page.getByRole('dialog',{name:'聊天導航',exact:true});
 await expect(menu).toBeVisible();await expect(page.locator('.chat-desktop-nav')).toBeHidden();expect((await page.locator('#app').boundingBox())!.width).toBeLessThanOrEqual(430);
 await page.screenshot({timeout:30000,animations:'disabled',path:`${out}/${width}-${theme}-${info.project.name}-collapsed.png`});
 const before=await page.locator('.chat-landing-page').boundingBox();const scroll=await page.locator('.app-main').evaluate(e=>e.scrollTop);
 await menu.click();await expect(drawer).toBeVisible();await expect(drawer.getByRole('link',{name:'訊息',exact:true})).toHaveAttribute('aria-current','page');await expect(drawer.getByRole('button',{name:'關閉聊天導航'})).toBeFocused();
 expect(await page.locator('.app-main').evaluate(e=>(e as HTMLElement).inert)).toBe(true);expect(await page.locator('.app-main').evaluate(e=>getComputedStyle(e).overflow)).toBe('hidden');
 const box=(await drawer.boundingBox())!,app=(await page.locator('#app').boundingBox())!;expect(box.y).toBeGreaterThanOrEqual((await page.locator('.system-top-bar').boundingBox())!.y+(await page.locator('.system-top-bar').boundingBox())!.height-1);expect(box.width).toBeLessThanOrEqual(340);expect(box.width).toBeGreaterThanOrEqual(app.width*.78);expect(await page.locator('.chat-landing-page').boundingBox()).toEqual(before);
 await page.screenshot({timeout:30000,animations:'disabled',path:`${out}/${width}-${theme}-${info.project.name}-expanded.png`});
 await page.keyboard.press('Shift+Tab');await expect(drawer.getByRole('link',{name:'朋友圈',exact:true})).toBeFocused();await page.keyboard.press('Escape');await expect(drawer).toHaveCount(0);await expect(menu).toBeFocused();expect(await page.locator('.app-main').evaluate(e=>e.scrollTop)).toBe(scroll);
 await menu.click();await drawer.getByRole('button',{name:'關閉聊天導航'}).click();await expect(drawer).toHaveCount(0);
 await menu.click();const overlay=(await page.getByTestId('chat-nav-overlay').boundingBox())!;await page.mouse.click(overlay.x+overlay.width-4,overlay.y+30);await expect(drawer).toHaveCount(0);
 for(const [label,path] of [['朋友圈','/chat/moments'],['訊息','/chat']]){
  await menu.click();await drawer.getByRole('link',{name:label,exact:true}).click();await expect(page).toHaveURL(new RegExp(path+'$'));await expect(drawer).toHaveCount(0);await expect(page.locator('.chat-mobile-nav-header h1')).toHaveText(label);
  await page.reload();await prepareInteractiveApp(page);await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);await menu.click();await expect(drawer.getByRole('link',{name:label,exact:true})).toHaveAttribute('aria-current','page');
  await page.screenshot({timeout:30000,animations:'disabled',path:`${out}/${width}-${theme}-${info.project.name}-${label==='朋友圈'?'moments':'messages'}-selected.png`});await page.keyboard.press('Escape');
 }
 await page.goto('/chat/journal');await expect(page).toHaveURL(/\/chat$/);await expect(page.getByTestId('daily-log-entry')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);writeFileSync(`${out}/${width}-${theme}-${info.project.name}-errors.json`,JSON.stringify({pageErrors:errors,consoleErrors},null,2));expect(errors).toEqual([]);expect(consoleErrors.filter(e=>!/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(e.url)&&!e.url.startsWith('http://127.0.0.1:47832/'))).toEqual([]);await context.close();
});

test('short content region scrolls only drawer navigation; genuinely wide panel retains tabs',async({page})=>{
 await page.setViewportSize({width:1440,height:600});await unlockWithDefaults(page);await page.goto('/chat');await prepareInteractiveApp(page);const menu=page.getByRole('button',{name:'開啟聊天導航'});await menu.click();
 await page.setViewportSize({width:1440,height:400});const nav=page.locator('.chat-nav-scroll');const main=await page.locator('.app-main').evaluate(e=>e.scrollTop);await nav.evaluate(e=>e.scrollTop=e.scrollHeight);expect(await nav.evaluate(e=>e.scrollHeight)).toBeGreaterThan(await nav.evaluate(e=>e.clientHeight));expect(await page.locator('.app-main').evaluate(e=>e.scrollTop)).toBe(main);await page.keyboard.press('Escape');
 await page.addStyleTag({content:'#app {width:800px!important;max-width:800px!important;}'});await expect(page.locator('.chat-desktop-nav')).toBeVisible();await expect(menu).toBeHidden();await expect(page.locator('.chat-desktop-nav .chat-section-tab')).toHaveCount(3);
});

test('drawer route preserves the existing Access Key verifier and back navigation',async({page})=>{
 const { seedHeader,openHeader,readyHeader }=await import('./helpers/headerClosure');await seedHeader(page);await openHeader(page);await page.goto('/chat');await readyHeader(page);
 await page.getByRole('button',{name:'開啟聊天導航'}).click();await page.getByRole('dialog',{name:'聊天導航'}).getByRole('link',{name:'私人札記'}).click();
 await page.getByRole('button',{name:'解鎖札記'}).click();const gate=page.getByRole('dialog',{name:'私人札記',exact:true});await expect(page.getByLabel('Access Key',{exact:true})).toBeFocused();await page.getByLabel('Access Key',{exact:true}).fill('incorrect');await gate.getByRole('button',{name:'解鎖',exact:true}).click();await expect(gate.getByRole('alert')).toContainText('不正確');await expect(page.locator('.daily-log-workspace')).toHaveCount(0);await gate.getByRole('button',{name:'取消',exact:true}).click();await page.goBack();await expect(page).toHaveURL(/\/chat$/);await expect(page.locator('.chat-mobile-nav-header h1')).toHaveText('訊息');
});
