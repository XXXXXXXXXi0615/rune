import { expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test, seedHeader, openHeader, readyHeader } from './helpers/headerClosure';
test.use({ hasTouch: true });
async function owner(page:Page) {
 await page.evaluate(async()=>{const source=await(await fetch('/src/hooks/useUsageTracker.ts')).text();(window as any).__routineUsage=(await import(source.match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1])).useUsageStore;});
}
async function open(page:Page) {
 await page.getByTestId('top-utility-main').click();await page.getByRole('button',{name:'作息',exact:true}).click();await page.getByRole('button',{name:'編輯規則',exact:true}).click();
}
async function pick(page:Page, label:string, hour:number, minute:number) {
 await page.getByRole('button',{name:label,exact:true}).click(); const d=page.getByRole('dialog',{name:label,exact:true});
 const h=d.getByRole('listbox',{name:'時',exact:true}), m=d.getByRole('listbox',{name:'分',exact:true});
 await h.press('Home');for(let i=0;i<hour;i++)await h.press('ArrowDown');await m.press('Home');for(let i=0;i<minute;i++)await m.press('ArrowDown');
 await expect(d.getByLabel('暫存時間')).toHaveText(`${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`);await d.getByRole('button',{name:'確認時間',exact:true}).click();
}
for(const width of [360,390,430,1024,1440])for(const theme of ['light','dark'])test(`${width} ${theme}: opt-in, draft wheel, canonical Save, pending disable and reload`,async({page},info)=>{
 await page.setViewportSize({width,height:932});await seedHeader(page);await openHeader(page);await owner(page);await page.evaluate(theme=>(window as any).__store.getState().setTheme(theme),theme);
 expect(await page.evaluate(()=>(window as any).__routineUsage.getState().boundary.rules.lateNightBoundary)).toBeNull();await open(page);
 const toggle=page.getByRole('switch',{name:'安靜時段',exact:true});await expect(toggle).toHaveAttribute('aria-checked','false');await toggle.click();
 const start=page.getByRole('button',{name:'開始時間',exact:true});await expect(start).toContainText('23:00');await start.click();const d=page.getByRole('dialog',{name:'開始時間',exact:true});await expect(d.getByLabel('暫存時間')).toHaveText('23:00');
 await expect.poll(()=>d.getByRole('listbox',{name:'時',exact:true}).evaluate(e=>Math.round(e.scrollTop/44))).toBe(23);
 await d.getByRole('listbox',{name:'時',exact:true}).press('ArrowUp');await expect(d.getByLabel('暫存時間')).toHaveText('22:00');await d.getByRole('button',{name:'取消',exact:true}).click();await expect(start).toContainText('23:00');await expect(start).toBeFocused();
 await start.click();await expect(d.getByLabel('暫存時間')).toHaveText('23:00');await page.keyboard.press('Escape');await expect(d).toHaveCount(0);await expect(start).toBeFocused();await expect(page.locator('#daily-status-surface')).toBeVisible();
 await pick(page,'開始時間',22,30);await pick(page,'結束時間',6,45);expect(await page.evaluate(()=>(window as any).__routineUsage.getState().boundary.rules.lateNightBoundary)).toBeNull();
 // Turning the draft off/on preserves its existing custom range in this editor.
 await toggle.click();await toggle.click();await expect(start).toContainText('22:30');
 await start.click();await page.emulateMedia({reducedMotion:'reduce'});await expect(d).toHaveCSS('animation-name','none');
 const geometry=await d.evaluate(el=>{const r=el.getBoundingClientRect(),f=document.getElementById('app')!.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,frameTop:f.top,frameBottom:f.bottom,frameLeft:f.left,frameRight:f.right,overflow:el.scrollWidth>el.clientWidth+1,controls:[...el.querySelectorAll('button')].map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))};});
 expect(geometry.left).toBeGreaterThanOrEqual(geometry.frameLeft-1);expect(geometry.right).toBeLessThanOrEqual(geometry.frameRight+1);expect(geometry.top).toBeGreaterThanOrEqual(geometry.frameTop-1);expect(geometry.bottom).toBeLessThanOrEqual(geometry.frameBottom+1);expect(geometry.overflow).toBe(false);for(const c of geometry.controls){expect(c.w).toBeGreaterThanOrEqual(44);expect(c.h).toBeGreaterThanOrEqual(44);}
 for(let i=0;i<6;i++){await page.keyboard.press('Tab');expect(await d.evaluate(e=>e.contains(document.activeElement))).toBe(true);}
 await mkdir('docs/reports/evidence/routine-night-watch-schedule',{recursive:true});await page.screenshot({path:`docs/reports/evidence/routine-night-watch-schedule/${info.project.name}-${width}-${theme}-wheel.png`});await d.getByRole('button',{name:'取消',exact:true}).click();
 await page.locator('.boundary-editor').getByRole('button',{name:'儲存',exact:true}).click();expect(await page.evaluate(()=>(window as any).__routineUsage.getState().boundary.rules.lateNightBoundary)).toEqual({startMinute:1350,endMinute:405});
 await page.reload();await readyHeader(page);await owner(page);await open(page);await expect(start).toContainText('22:30');await expect(page.getByRole('button',{name:'結束時間',exact:true})).toContainText('06:45');
 await pick(page,'結束時間',22,30);await page.locator('.boundary-editor').getByRole('button',{name:'儲存',exact:true}).click();await expect(page.locator('.boundary-editor')).toContainText('開始與結束時間不可相同');expect(await page.evaluate(()=>(window as any).__routineUsage.getState().boundary.rules.lateNightBoundary)).toEqual({startMinute:1350,endMinute:405});
 await toggle.click();await page.locator('.boundary-editor').getByRole('button',{name:'儲存',exact:true}).click();await expect(page.locator('.boundary-pending')).toBeVisible();
 await page.reload();await readyHeader(page);await owner(page);await open(page);await expect(toggle).toHaveAttribute('aria-checked','false');expect(await page.evaluate(()=>(window as any).__routineUsage.getState().boundary.pendingRuleChange.rules.lateNightBoundary)).toBeNull();expect(await page.evaluate(()=>(window as any).__routineUsage.getState().boundary.rules.lateNightBoundary)).toEqual({startMinute:1350,endMinute:405});
});
test('English labels, genuine mouse wheel and touch selection stay transient under active restriction',async({page},info)=>{
 await seedHeader(page);await openHeader(page);await owner(page);await page.evaluate(()=>{(window as any).__store.getState().setLanguage('en');const u=(window as any).__routineUsage,b=u.getState().boundary;u.setState({boundary:{...b,rules:{...b.rules,lateNightBoundary:{startMinute:0,endMinute:1439}}}});u.getState().reconcileUsage();});
 await page.getByTestId('top-utility-main').click();await page.getByRole('button',{name:'Routine',exact:true}).click();await expect(page.getByText('Last 7 Days',{exact:true})).toBeVisible();await page.getByRole('button',{name:'編輯規則',exact:true}).click();await expect(page.locator('.boundary-editor')).toContainText('Quick Break');await expect(page.getByRole('switch',{name:'Emergency Override',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Start time',exact:true}).click();const d=page.getByRole('dialog',{name:'Start time',exact:true}),h=d.getByRole('listbox',{name:'Hour',exact:true});await expect.poll(()=>h.evaluate(e=>Math.round(e.scrollTop/44))).toBe(0);await h.hover();await page.mouse.wheel(0,88);await expect(d.getByLabel('Draft time')).not.toHaveText('00:00');
 await h.press('Home');const bounds=(await h.boundingBox())!;await page.touchscreen.tap(bounds.x+bounds.width/2,bounds.y+154);await expect(d.getByLabel('Draft time')).toHaveText('01:00');
 await expect.poll(()=>h.evaluate(e=>Math.round(e.scrollTop/44))).toBe(1);
 if(info.project.name==='chromium') {
  const session=await page.context().newCDPSession(page);const b=(await h.boundingBox())!;const x=b.x+b.width/2,y=b.y+170;
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(const dy of [12,24,36,48,60,72])await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-dy}]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await session.detach();
 } else {
  // Playwright WebKit exposes native tap but no swipe protocol. Exercise the
  // touch-intent/scroll callback contract explicitly; do not call this physical certification.
  await h.evaluate(el=>{el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true}));el.scrollTop+=88;});
 }
 await expect(d.getByLabel('Draft time')).not.toHaveText('01:00');await d.getByRole('button',{name:'Cancel',exact:true}).click();expect(await page.evaluate(()=>(window as any).__routineUsage.getState().allowsBoundaryAction('new-work'))).toBe(false);expect(await page.evaluate(()=>(window as any).__routineUsage.getState().boundary.rules.lateNightBoundary)).toEqual({startMinute:0,endMinute:1439});
});
