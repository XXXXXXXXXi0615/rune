import { test, expect } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import { mkdirSync } from 'node:fs';
for(const [width,height] of [[390,844],[430,932],[1440,900]]) test(`mobile calendar entry ${width}`,async({browser},info)=>{
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:width===430?3:1,reducedMotion:'reduce'});const page=await context.newPage();await unlockWithDefaults(page);
 await page.goto('/calendar');await prepareInteractiveApp(page);
 await expect(page.locator('#calendar-view')).toHaveAttribute('data-range','month');await expect(page.locator('.ct-month-grid button')).toHaveCount(42);
 expect((await page.locator('#app').boundingBox())!.width).toBeLessThanOrEqual(430);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const month=(await page.locator('.ct-month').boundingBox())!,last=(await page.locator('.ct-month-grid button').last().boundingBox())!;expect(last.y+last.height).toBeLessThanOrEqual(month.y+month.height);
 mkdirSync('docs/reports/evidence/calendar-mobile-entry',{recursive:true});
 await page.screenshot({animations:'disabled',path:`docs/reports/evidence/calendar-mobile-entry/${width}-${info.project.name}-month.png`});
 await page.locator('.ct-month-grid button').nth(12).click();await expect(page.locator('#calendar-view')).toHaveAttribute('data-range','day');
 await page.locator('.ct-month-grid button,.ct-week-days button').first().click({button:'right'});await page.getByRole('button',{name:'建立日程',exact:true}).click();await expect(page.getByRole('textbox',{name:'標題',exact:true})).toBeVisible();
 const app=(await page.locator('#app').boundingBox())!,editor=(await page.locator('.ct-editor').boundingBox())!;expect(editor.width).toBeLessThanOrEqual(app.width);expect(editor.x).toBeGreaterThanOrEqual(app.x);
 await page.goto('/calendar?date=2026-11-05&range=week');await prepareInteractiveApp(page);await expect(page.locator('#calendar-view')).toHaveAttribute('data-range','week');await expect(page.locator('.ct-day')).toHaveCount(7);
 await context.close();
});
