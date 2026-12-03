import {expect,test,type Page} from '@playwright/test';
import {unlockWithDefaults,prepareInteractiveApp,collectErrors,expectClean} from './helpers/unlock';
const KEY='lunartide-daily-mood-v1';
test.use({timezoneId:'Asia/Shanghai'});
const errors=new WeakMap<Page,ReturnType<typeof collectErrors>>();
test.beforeEach(async({page})=>{errors.set(page,collectErrors(page));await page.addInitScript(()=>{(window as any).__moodErrors=0;(window as any).__moodWrites=0;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='lunartide-daily-mood-v1')(window as any).__moodWrites++;return original.call(this,key,value);};window.addEventListener('unhandledrejection',()=> (window as any).__moodErrors++);});});
test.afterEach(async({page})=>{const e=errors.get(page)!;expectClean(e.pageErrors,e.consoleErrors);expect(await page.evaluate(()=>(window as any).__moodErrors)).toBe(0);});
async function boot(page:Page,width=390,theme='dark',payload?:string,failure?:'read'|'write'){
 await page.clock.install({time:new Date('2026-09-20T10:00:00')});await unlockWithDefaults(page);
 await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'*'},body:': no activity\n\n'}));
 await page.addInitScript(({payload,failure})=>{
   if(payload!==undefined)localStorage.setItem('lunartide-daily-mood-v1',payload);
   if(failure==='write'){const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='lunartide-daily-mood-v1')throw new DOMException('quota','QuotaExceededError');return original.call(this,key,value);};}
   if(failure==='read'){const original=Storage.prototype.getItem;Storage.prototype.getItem=function(key){if(key==='lunartide-daily-mood-v1')throw new DOMException('denied','SecurityError');return original.call(this,key);};}
 },{payload,failure});
 await page.setViewportSize({width,height:width<768?width===360?800:width===430?932:844:900});await page.goto('/');await prepareInteractiveApp(page);
 await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
 await page.getByTestId('top-utility-main').click();await expect(page.getByRole('dialog',{name:'今日狀態',exact:true})).toHaveAttribute('data-motion','open');await page.getByRole('button',{name:'編輯心境',exact:true}).click();await expect(page.getByTestId('daily-mood')).toBeVisible();
}
for(const width of [360,390,430,1024,1440])for(const theme of ['light','dark'])test(`${width} ${theme}: missing, pointer, keyboard, clear and reload`,async({page})=>{
 await boot(page,width,theme);const mood=page.getByTestId('daily-mood');const slider=mood.getByRole('slider',{name:'今日心境'});
 await expect(mood).toContainText('尚未記錄');await expect(mood.locator('[data-mood-id]')).toHaveCount(0);
 expect(await page.evaluate(key=>localStorage.getItem(key),KEY)).toBeNull();await slider.focus();expect(await page.evaluate(key=>localStorage.getItem(key),KEY)).toBeNull();
 await expect(slider).toHaveAttribute('aria-valuetext','尚未記錄');expect(await page.evaluate(()=>(window as any).__moodWrites)).toBe(0);
 const box=await slider.boundingBox();expect(box!.height).toBeGreaterThanOrEqual(44);
 const before=await page.evaluate(()=>localStorage.getItem('lunartide-check-in'));
 await slider.press('End');await expect(slider).toHaveValue('10');await expect(slider).toHaveAttribute('aria-valuetext','極正向，10 / 10');
 await slider.press('Home');await expect(slider).toHaveValue('1');await slider.press('ArrowRight');await expect(slider).toHaveValue('2');await slider.press('ArrowUp');await expect(slider).toHaveValue('3');await slider.press('ArrowDown');await slider.press('ArrowLeft');await expect(slider).toHaveValue('1');
 const r=await slider.boundingBox();const x=r!.x+10+(r!.width-20)*7/9;await page.mouse.click(x,r!.y+r!.height/2);
 const clicked=Number(await slider.inputValue());expect(clicked).toBe(8);expect(Number.isInteger(clicked)).toBe(true);expect(clicked).toBeGreaterThanOrEqual(1);expect(clicked).toBeLessThanOrEqual(10);
 await page.mouse.move(x,r!.y+r!.height/2);await page.mouse.down();await page.mouse.move(r!.x+r!.width-10,r!.y+r!.height/2,{steps:8});await page.mouse.up();await expect(slider).toHaveValue('10');
 await slider.press('End');expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).moods['2026-09-20'],KEY)).toEqual({valence:10});
 expect(await page.evaluate(()=>localStorage.getItem('lunartide-check-in'))).toBe(before);
 const readout=await mood.locator('output').boundingBox();const dialog=await page.getByRole('dialog',{name:'今日狀態'}).boundingBox();expect(readout!.y+readout!.height).toBeLessThanOrEqual(dialog!.y+dialog!.height);
 await page.screenshot({path:`docs/reports/evidence/mood-spectrum-3c/${width}-${theme}-${test.info().project.name}.png`});
 await page.reload();await prepareInteractiveApp(page);await page.getByTestId('top-utility-main').click();await page.getByRole('button',{name:'編輯心境',exact:true}).click();await expect(slider).toHaveValue('10');expect(await page.evaluate(()=>(window as any).__moodWrites)).toBe(0);
 await mood.getByRole('button',{name:'清除紀錄'}).click();await expect(mood).toContainText('尚未記錄');expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),KEY)).toEqual({version:2,moods:{}});
 await page.keyboard.press('Escape');await expect(page.getByTestId('top-utility-main')).toBeFocused();
 const writesBeforeReturn=await page.evaluate(()=>(window as any).__moodWrites);await page.locator('[data-tab-id="calendar"]').click();await page.goBack();await page.getByTestId('top-utility-main').click();await page.getByRole('button',{name:'編輯心境',exact:true}).click();await slider.focus();expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),KEY)).toEqual({version:2,moods:{}});
 expect(await page.evaluate(()=>(window as any).__moodWrites)).toBe(writesBeforeReturn);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('legacy today stays unmapped; history is readonly and numeric history retains meaning',async({page})=>{
 const bytes=JSON.stringify({version:2,moods:{'2026-09-18':{legacyMood:'sad'},'2026-09-19':{valence:7},'2026-09-20':{legacyMood:'calm'}}});await boot(page,390,'light',bytes);
 const mood=page.getByTestId('daily-mood');const slider=mood.getByRole('slider');await expect(mood).toContainText('舊版紀錄');await expect(mood).toContainText('平靜');await expect(mood).toContainText('尚未選擇心境刻度');await slider.focus();expect(await page.evaluate(key=>localStorage.getItem(key),KEY)).toBe(bytes);
 await page.locator('[data-date-key="2026-09-18"]').click();await expect(mood.getByTestId('daily-mood-readonly')).toContainText('舊版紀錄');await expect(mood).toContainText('難過');await expect(slider).toHaveCount(0);
 await page.locator('[data-date-key="2026-09-19"]').click();await expect(mood).toContainText('7 / 10');await expect(mood).toContainText('偏正向');await expect(slider).toHaveCount(0);
 await page.locator('[data-date-key="2026-09-17"]').click();await expect(mood).toContainText('未記錄');await page.locator('[data-date-key="2026-09-22"]').click();await expect(mood).toContainText('尚未到來');await expect(slider).toHaveCount(0);
 await page.locator('[data-date-key="2026-09-20"]').click();await slider.press('End');expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).moods,KEY)).toEqual({'2026-09-18':{legacyMood:'sad'},'2026-09-19':{valence:7},'2026-09-20':{valence:10}});
});
for(const [name,bytes]of [['unsupported',JSON.stringify({version:3,moods:{}})],['corrupt','{bad']]as const)test(`${name} blocks all editing and preserves bytes`,async({page})=>{
 await boot(page,390,'dark',bytes);const mood=page.getByTestId('daily-mood');await expect(mood.getByRole('slider')).toBeDisabled();await expect(mood.getByRole('button',{name:'清除紀錄'})).toBeDisabled();await expect(mood).toContainText('心境資料暫時無法編輯');expect(await page.evaluate(key=>localStorage.getItem(key),KEY)).toBe(bytes);
});
test('unavailable read blocks editing',async({page})=>{await boot(page,390,'dark',undefined,'read');await expect(page.getByRole('slider',{name:'今日心境'})).toBeDisabled();await expect(page.getByTestId('daily-mood')).toContainText('心境資料暫時無法編輯');});
test('write failure is truthful and does not fake reload persistence',async({page})=>{
 await boot(page,390,'dark',undefined,'write');const slider=page.getByRole('slider',{name:'今日心境'});await slider.press('End');await expect(slider).toHaveValue('10');await expect(page.getByTestId('daily-mood')).toContainText('重新載入可能遺失');expect(await page.evaluate(key=>localStorage.getItem(key),KEY)).toBeNull();await page.reload();await prepareInteractiveApp(page);await page.getByTestId('top-utility-main').click();await page.getByRole('button',{name:'編輯心境',exact:true}).click();await expect(page.getByTestId('daily-mood')).toContainText('尚未記錄');
});

test.describe('touch input',()=>{test.use({hasTouch:true});test('track tap creates an integer without a recorded default',async({page})=>{
 await boot(page,360);const slider=page.getByRole('slider',{name:'今日心境'});await slider.scrollIntoViewIfNeeded();expect(await page.evaluate(key=>localStorage.getItem(key),KEY)).toBeNull();const r=await slider.boundingBox();await page.touchscreen.tap(r!.x+r!.width-10,r!.y+r!.height/2);await expect(slider).toHaveValue('10');expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).moods['2026-09-20'],KEY)).toEqual({valence:10});
});});
