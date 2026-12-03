import {test,expect} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
import {unlockWithDefaults,prepareInteractiveApp} from './helpers/unlock';
const dir='reports/rune-activity-console-2026-10-18/';
for(const width of [360,390,430,1200])test(`Activity console ${width}`,async({page},info)=>{
 await unlockWithDefaults(page);await page.setViewportSize({width,height:850});
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/tidewatch');await prepareInteractiveApp(page);await expect(page.getByTestId('user-trace')).toBeVisible();
 const disclosure=page.locator('.tw-activity-records');await disclosure.locator('summary').focus();await page.keyboard.press('Enter');await expect(disclosure).toHaveAttribute('open','');
 await disclosure.scrollIntoViewIfNeeded();mkdirSync(dir,{recursive:true});
 const prefix=`${process.env.CONSOLE_BEFORE?'before':'after'}-${info.project.name}-${width}`;
 await page.screenshot({path:`${dir}${prefix}-user.png`});
 if(!process.env.CONSOLE_BEFORE){
 await expect(disclosure).toContainText('Rune Activity Console');await expect(disclosure).toContainText('Not Recorded');
 await disclosure.locator('footer').scrollIntoViewIfNeeded();const f=(await disclosure.locator('footer').boundingBox())!,d=(await page.locator('.mobile-tab-bar').boundingBox())!;expect(f.y+f.height).toBeLessThanOrEqual(d.y+2);
 }
 await page.getByRole('tab',{name:'USER',exact:true}).focus();await page.keyboard.press('ArrowRight');await expect(page.getByRole('tab',{name:'AGENT',exact:true})).toHaveAttribute('aria-selected','true');
 await expect(page.getByTestId('tidewatch-codex-bridge')).toHaveAttribute('data-state','disconnected');
 if(!process.env.CONSOLE_BEFORE){
 await expect(page.getByTestId('tidewatch-agent-view')).toContainText('即時來源目前未驗證接通');
 const h=page.locator('.tw-agent-history-disclosure');await h.locator('summary').focus();await page.keyboard.press('Enter');await expect(h).toHaveAttribute('open','');await expect(h).toContainText('Not Recorded');
 await page.emulateMedia({reducedMotion:'reduce'});await h.locator('summary').press('Enter');await expect(h).not.toHaveAttribute('open','');await h.locator('summary').press('Enter');
 }
 if(!process.env.CONSOLE_BEFORE){
 const history=page.locator('.tw-console-history');await history.scrollIntoViewIfNeeded();const last=(await history.boundingBox())!,dock=(await page.locator('.mobile-tab-bar').boundingBox())!;expect(last.y+last.height).toBeLessThanOrEqual(dock.y+2);
 }
 await page.screenshot({path:`${dir}${prefix}-agent.png`});
 const geometry=await page.evaluate(()=>['#app','.tidewatch-shell','.tw-agent-panel',...(document.querySelector('.tw-activity-console')?['.tw-activity-console']:[])].map(selector=>{const e=document.querySelector(selector)!;return {selector,clientWidth:e.clientWidth,scrollWidth:e.scrollWidth,rect:e.getBoundingClientRect().toJSON()};}));
 for(const n of geometry)expect(n.scrollWidth,n.selector).toBeLessThanOrEqual(n.clientWidth+1);expect(geometry[0].rect.width).toBe(Math.min(width,430));
 await page.getByRole('tab',{name:'AGENT',exact:true}).press('ArrowLeft');await expect(page.getByTestId('user-trace')).toBeVisible();
 writeFileSync(`${dir}${prefix}.json`,JSON.stringify({geometry,errors,source:'actual disconnected SSE; no injected live events'},null,2));expect(errors).toEqual([]);
});

test('Console projects retained records without rewriting them',async({page},info)=>{
 await unlockWithDefaults(page);await page.goto('/tidewatch');await prepareInteractiveApp(page);
 const before=await page.evaluate(async()=>{
 const fixture='/e2e/helpers/activityLedgerFixture.ts';const {repo}=await import(/* @vite-ignore */fixture);
 // Isolated persisted regression records; no live telemetry is generated.
 await repo.saveSemanticActivity({actor:'user',surface:'chat',kind:'text_committed',sourceId:'console-zero',occurredAt:Date.now(),counts:{committedGraphemes:0}});
 await repo.saveSemanticActivity({actor:'agent',surface:'agent',kind:'agent_completed',sourceId:'console-record',occurredAt:Date.now(),durationMs:60000,counts:{commandCount:3,changedFileCount:2}});
 const read='/src/features/tidewatch/repository.ts';const {loadActivityTraceSnapshot}=await import(/* @vite-ignore */read);
 return await loadActivityTraceSnapshot();
 });
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 const records=page.locator('.tw-activity-records');await records.locator('summary').click();await expect(records).toContainText('0 字');await expect(records).toContainText('0h 1m');await expect(records).toContainText('3 commands · 2 files');
 await page.getByRole('tab',{name:'AGENT',exact:true}).click();await expect(page.getByTestId('tidewatch-codex-bridge')).toHaveAttribute('data-state','disconnected');await expect(page.getByTestId('tidewatch-agent-history')).toContainText('Not Recorded');
 const after=await page.evaluate(async()=>{const read='/src/features/tidewatch/repository.ts';return await(await import(/* @vite-ignore */read)).loadActivityTraceSnapshot();});
 expect(after).toEqual(before);writeFileSync(`${dir}${info.project.name}-data-integrity.json`,JSON.stringify({source:'Disposable browser persisted fixture, not user library or live events',before,after,unchanged:true},null,2));
});
