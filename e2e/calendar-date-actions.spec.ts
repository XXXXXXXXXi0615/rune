import { test,expect } from '@playwright/test';
import { unlockWithDefaults,prepareInteractiveApp } from './helpers/unlock';
import { mkdirSync } from 'node:fs';
for(const [width,height] of [[390,844],[430,932],[1440,900]])test(`date actions ${width}`,async({browser},info)=>{
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:width===430?3:1,hasTouch:width<600,reducedMotion:'reduce'});const page=await context.newPage();const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await unlockWithDefaults(page);await page.goto('/calendar');await prepareInteractiveApp(page);
 const home=page.getByRole('button',{name:'開啟月視圖',exact:true});await expect(home.locator('svg')).toHaveCount(1);expect((await home.textContent())?.trim()).toBe('');
 await expect(page.locator('.ct-more-menu')).toHaveCount(0);await expect(page.getByRole('button',{name:'更多日曆操作',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'新增日程',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'搜尋日程',exact:true}).click();await expect(page.getByRole('dialog',{name:'搜尋日程',exact:true})).toBeVisible();await page.getByRole('button',{name:'關閉搜尋日程',exact:true}).click();
 const cell=page.locator('.ct-month-grid button').nth(12);const target=(await cell.getAttribute('data-date'))!;
 await cell.click({button:'right'});await expect(page.getByRole('dialog',{name:`${target} · 日期操作`,exact:true})).toBeVisible();await page.getByRole('button',{name:'建立全天日程',exact:true}).click();await expect(page.getByRole('switch',{name:'全天',exact:true})).toHaveAttribute('aria-checked','true');await page.getByRole('textbox',{name:'標題',exact:true}).fill('日期操作驗收');await page.getByRole('button',{name:'儲存日程',exact:true}).click();
 await cell.focus();await page.keyboard.press('Shift+F10');await expect(page.getByRole('dialog',{name:`${target} · 日期操作`,exact:true})).toBeVisible();await page.keyboard.press('Escape');await expect(cell).toBeFocused();
 // Simulate touch hold and cancellation separately from a normal tap.
 await cell.dispatchEvent('pointerdown',{pointerType:'touch',pointerId:7,clientX:100,clientY:300});await page.waitForTimeout(550);await expect(page.getByRole('dialog',{name:`${target} · 日期操作`,exact:true})).toBeVisible();await cell.dispatchEvent('pointerup',{pointerType:'touch',pointerId:7});await page.keyboard.press('Escape');
 await cell.dispatchEvent('pointerdown',{pointerType:'touch',pointerId:8,clientX:100,clientY:300});await cell.dispatchEvent('pointermove',{pointerType:'touch',pointerId:8,clientX:100,clientY:330});await page.waitForTimeout(550);await expect(page.getByRole('dialog')).toHaveCount(0);await cell.dispatchEvent('pointerup',{pointerType:'touch',pointerId:8});
 mkdirSync('docs/reports/evidence/calendar-date-actions',{recursive:true});await page.screenshot({animations:'disabled',path:`docs/reports/evidence/calendar-date-actions/${width}-${info.project.name}-month.png`});
 await cell.click({button:'right'});await page.screenshot({animations:'disabled',path:`docs/reports/evidence/calendar-date-actions/${width}-${info.project.name}-actions.png`});await page.keyboard.press('Escape');await cell.click();await expect(page.locator('#calendar-view')).toHaveAttribute('data-range','day');await home.click();await expect(page.locator('#calendar-view')).toHaveAttribute('data-range','month');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);await context.close();
});
