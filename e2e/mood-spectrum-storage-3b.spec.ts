import {test,expect} from '@playwright/test';
import {unlockWithDefaults,prepareInteractiveApp,collectErrors,expectClean} from './helpers/unlock';
test.use({timezoneId:'Asia/Shanghai'});
test('v2 numeric history and legacy Emoji compatibility share the canonical owner',async({page})=>{
 const errors=collectErrors(page);
 await page.clock.install({time:new Date('2026-09-20T10:00:00')});await unlockWithDefaults(page);
 await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:5173'},body:': no activity\n\n'}));
 await page.addInitScript(()=>{
  localStorage.setItem('lunartide-daily-mood-v1',JSON.stringify({version:2,moods:{'2026-09-18':{valence:7},'2026-09-19':{legacyMood:'sad'},'2026-09-20':{legacyMood:'calm'}}}));
  (window as any).__moodRejections=0;window.addEventListener('unhandledrejection',()=> (window as any).__moodRejections++);
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/');await prepareInteractiveApp(page);
 await page.getByTestId('top-utility-main').click();await page.getByRole('button',{name:'編輯心境',exact:true}).click();const mood=page.getByTestId('daily-mood');
 await expect(mood).toContainText('平靜');
 await page.locator('[data-date-key="2026-09-18"]').click();await expect(mood.getByTestId('daily-mood-readonly')).toContainText('7 / 10');await expect(mood.locator('button')).toHaveCount(0);
 await page.locator('[data-date-key="2026-09-19"]').click();await expect(mood.getByTestId('daily-mood-readonly')).toContainText('難過');
 await page.locator('[data-date-key="2026-09-20"]').click();await mood.getByRole('slider',{name:'今日心境',exact:true}).press('End');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('lunartide-daily-mood-v1')!))).toEqual({version:2,moods:{'2026-09-18':{valence:7},'2026-09-19':{legacyMood:'sad'},'2026-09-20':{valence:10}}});
 expectClean(errors.pageErrors,errors.consoleErrors);expect(await page.evaluate(()=>(window as any).__moodRejections)).toBe(0);
});
