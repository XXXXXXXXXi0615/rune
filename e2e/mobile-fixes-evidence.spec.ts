import { test, expect } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import { mkdirSync, writeFileSync } from 'node:fs';
const stage = process.env.MOBILE_FIX_STAGE || 'before';
const out = `docs/reports/evidence/mobile-fixes/${stage}`;
for (const [width,height] of [[390,844],[430,932],[1440,900]]) test(`evidence ${width}x${height}`,async({browser})=>{
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:width===430?3:1,timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
 const page=await context.newPage();await unlockWithDefaults(page);
 await page.clock.install({time:new Date('2026-11-05T15:17:00+08:00')});
 mkdirSync(out,{recursive:true});
 await page.goto('/calendar?range=day&date=2026-11-05');await prepareInteractiveApp(page);
 await page.screenshot({animations:'disabled',path:`${out}/${width}-calendar.png`});
 writeFileSync(`${out}/${width}-metrics.json`,JSON.stringify(await page.evaluate(()=>({viewport:innerHeight,timeline:document.querySelector('.ct-scroll')?.getBoundingClientRect().toJSON(),overflow:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>20&&r.left< -10&&r.right>0}).map(e=>({tag:e.tagName,cls:e.className,rect:e.getBoundingClientRect().toJSON(),text:e.textContent?.slice(0,80)}))})),null,2));
 await page.locator('.ct-month-grid button,.ct-week-days button').first().click({button:'right'});await page.getByRole('button',{name:'建立日程',exact:true}).click();
 await expect(page.locator('.ct-editor')).toBeVisible();await page.screenshot({animations:'disabled',path:`${out}/${width}-editor.png`});
 await page.goto('/period');await prepareInteractiveApp(page);await page.screenshot({animations:'disabled',path:`${out}/${width}-period.png`});
 await page.locator('.pb-cycle').scrollIntoViewIfNeeded();await page.screenshot({animations:'disabled',path:`${out}/${width}-period-bottom.png`});
 await context.close();
});
