import { test, expect } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
// Audit runtime is isolated from product dependencies.
const { default: AxeBuilder } = require('/tmp/rune-mobile-axe/node_modules/@axe-core/playwright');
const out = 'docs/reports/evidence/mobile-fixes/final';
for (const [width,height] of [[390,844],[430,932],[1440,900]]) for (const theme of ['light','dark']) {
 test(`${width}x${height} ${theme}`,async({browser},info)=>{
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:width===430?3:1,timezoneId:'Asia/Shanghai',reducedMotion:'reduce',hasTouch:width<600});
 const page=await context.newPage(); const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await unlockWithDefaults(page);await page.clock.install({time:new Date('2026-11-05T15:17:00+08:00')});
 mkdirSync(out,{recursive:true});
 const audit=async(name:string,selector:string)=>{
  const result=await new AxeBuilder({page}).include(selector).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  writeFileSync(`${out}/${width}-${theme}-${info.project.name}-${name}-axe.json`,JSON.stringify({violations:result.violations,incomplete:result.incomplete},null,2));
  return result.violations;
 };
 const themeSet=async()=>{await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);};
 await page.goto('/calendar?date=2026-11-05&range=day');await prepareInteractiveApp(page);await themeSet();
 await expect(page.locator('.ct-bottom')).toHaveCount(0);
 await expect(page.locator('.ct-all-day')).toBeHidden();
 const timeline=page.locator('.ct-scroll'), box=(await timeline.boundingBox())!;
 if(width===390)expect(box.height).toBeGreaterThanOrEqual(height*.5);
 const line=(await page.locator('.ct-now.is-today').boundingBox())!;expect(line.y).toBeGreaterThan(box.y);expect(line.y).toBeLessThan(box.y+box.height);
 await page.screenshot({animations:'disabled',path:`${out}/${width}-${theme}-${info.project.name}-calendar.png`});
 const calendarAxe=await audit('calendar','#calendar-view');
 await page.locator('.ct-month-grid button,.ct-week-days button').first().click({button:'right'});await page.getByRole('button',{name:'建立日程',exact:true}).click();
 const title=page.getByRole('textbox',{name:'標題',exact:true});await expect(title).toBeVisible();await expect(title).toBeFocused();
 expect(await page.locator('.ct-editor-body').evaluate(e=>e.scrollTop)).toBe(0);
 const sw=page.getByRole('switch',{name:'全天',exact:true}), swbox=(await sw.boundingBox())!;expect(swbox.width).toBe(44);expect(swbox.height).toBe(26);
 await sw.click();await expect(sw).toHaveAttribute('aria-checked','true');await sw.click();
 const active=page.getByRole('tab',{name:'日程',exact:true}),inactive=page.getByRole('tab',{name:'待辦',exact:true});
 expect(await active.evaluate(e=>getComputedStyle(e).backgroundColor)).not.toBe(await inactive.evaluate(e=>getComputedStyle(e).backgroundColor));
 await title.fill('手機排版驗收');
 await page.screenshot({animations:'disabled',path:`${out}/${width}-${theme}-${info.project.name}-editor.png`});
 const editorAxe=await audit('editor','.ct-editor');
 await page.getByRole('button',{name:'儲存日程',exact:true}).click();await expect(page.locator('.ct-editor')).toHaveCount(0);
 await page.getByRole('tab',{name:'週',exact:true}).click();await expect(page.locator('.ct-day')).toHaveCount(7);
 await page.locator('.ct-week-days button').nth(3).click();await expect(page.locator('#calendar-view')).toHaveAttribute('data-range','day');
 await page.goto('/period');await prepareInteractiveApp(page);await themeSet();
 await expect(page.getByRole('button',{name:'記錄經期開始',exact:true})).toBeVisible();
 await expect(page.locator('.pb-action')).toHaveCount(3);await expect(page.locator('.pb-quad>.pb-mini')).toHaveCount(2);
 const order=await page.locator('.period-bento').evaluate(e=>[...e.children].map(e=>e.className));
 expect(order.indexOf('pb-card pb-actions')).toBeLessThan(order.indexOf('pb-quad'));
 await page.screenshot({animations:'disabled',path:`${out}/${width}-${theme}-${info.project.name}-period.png`});
 const before=await page.evaluate(()=>localStorage.getItem('lunartide_period_actions_'+new Date().toLocaleDateString('en-CA')));
 await page.getByRole('button',{name:'略過',exact:true}).first().click();await expect(page.locator('.pb-action')).toHaveCount(2);
 expect(await page.evaluate(()=>localStorage.getItem('lunartide_period_actions_'+new Date().toLocaleDateString('en-CA')))).toBe(before);
 await page.locator('.pb-action-check').last().click();await expect(page.locator('.pb-action.is-done')).toHaveCount(1);
 await page.locator('.pb-privacy').scrollIntoViewIfNeeded();
 const disclosure=page.getByRole('switch',{name:'允許參考週期資料',exact:true});await expect(disclosure).toHaveAttribute('aria-checked','false');await disclosure.click();await expect(disclosure).toHaveAttribute('aria-checked','true');
 await page.reload();await prepareInteractiveApp(page);await themeSet();await expect(page.getByRole('switch',{name:'允許參考週期資料',exact:true})).toHaveAttribute('aria-checked','true');
 const periodAxe=await audit('period','#period-view');
 await page.locator('.pb-privacy').scrollIntoViewIfNeeded();await page.screenshot({animations:'disabled',path:`${out}/${width}-${theme}-${info.project.name}-period-bottom.png`});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
 writeFileSync(`${out}/${width}-${theme}-${info.project.name}-metrics.json`,JSON.stringify({timelineHeight:box.height,ratio:box.height/height,errors,violations:{calendar:calendarAxe.map((v:any)=>v.id),editor:editorAxe.map((v:any)=>v.id),period:periodAxe.map((v:any)=>v.id)}},null,2));
 expect(errors).toEqual([]);expect([...calendarAxe,...editorAxe,...periodAxe].map((v:any)=>({id:v.id,nodes:v.nodes.map((n:any)=>n.target)}))).toEqual([]);
 await context.close();
 });
}

test('320px active cycle: at most three optional actions, readable titles and chart tab',async({page})=>{
 await page.setViewportSize({width:320,height:844});await unlockWithDefaults(page);
 const date=new Date();const day=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
 await page.addInitScript(day=>localStorage.setItem('lunartide_period_records_v1',JSON.stringify([{id:'active-cycle-test',startDate:day,endDate:day,symptoms:['疲勞'],notes:'',createdAt:Date.now(),flowLevel:'中'}])),day);
 await page.goto('/period');await prepareInteractiveApp(page);await expect(page.locator('.pb-action')).toHaveCount(3);
 await page.locator('.pb-cycle').scrollIntoViewIfNeeded();
 const metrics=await page.locator('.pb-action-label').evaluateAll(nodes=>nodes.map(n=>({width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height,font:parseFloat(getComputedStyle(n).fontSize)})));
 for(const m of metrics){expect(m.width).toBeGreaterThan(75);expect(m.height).toBeLessThan(m.font*3);}
 const title=(await page.locator('.pb-cycle h3').boundingBox())!,tabs=(await page.locator('.pb-seg').boundingBox())!;
 expect(title.x+title.width).toBeLessThanOrEqual(tabs.x);expect(Math.abs(title.y-tabs.y)).toBeLessThan(30);
 await expect(page.getByRole('tab',{name:'趨勢',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('English uses the shared locale owner for new controls',async({page})=>{
 await unlockWithDefaults(page);await page.addInitScript(()=>{const d=JSON.parse(localStorage.getItem('lunartide_data')!);d.state.language='en';localStorage.setItem('lunartide_data',JSON.stringify(d));});
 await page.goto('/calendar?range=day');await prepareInteractiveApp(page);await expect(page.getByRole('button',{name:'Search events',exact:true})).toBeVisible();
 await page.goto('/period');await prepareInteractiveApp(page);await expect(page.getByRole('button',{name:'Log period start',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Skip',exact:true})).toHaveCount(3);
});
