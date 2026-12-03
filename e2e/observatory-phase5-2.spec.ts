import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
const evidence = fileURLToPath(new URL('../reports/rune-observatory-phase5-2-2026-10-18/', import.meta.url));
for (const width of [360,390,430,1200]) test(`Observatory IA ${width}`, async ({ page }, info) => {
 test.setTimeout(90000); mkdirSync(evidence,{recursive:true}); const errors:string[]=[];
 page.on('pageerror', e=>errors.push(e.message));
 page.on('console',e=>{if(e.type()==='error'&&!e.location().url.startsWith('http://127.0.0.1:47832/'))errors.push(e.text());});
 await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'*'},body:': no activity\n\n'}));
 await unlockWithDefaults(page); await page.setViewportSize({width,height:800}); await page.goto('/'); await prepareInteractiveApp(page);
 await page.evaluate(async()=>{
  const fixture='/e2e/helpers/activityLedgerFixture.ts';const {repo}=await import(/* @vite-ignore */fixture);
  await repo.saveSemanticActivity({actor:'user',surface:'chat',kind:'text_committed',sourceId:'ia-input',occurredAt:Date.now(),counts:{committedGraphemes:123}});
  await repo.saveSemanticActivity({actor:'agent',surface:'agent',kind:'agent_completed',sourceId:'ia-agent',occurredAt:Date.now(),durationMs:60000,counts:{commandCount:3,changedFileCount:2}});
  const u=(await(await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1];const {useUsageStore}=await import(/* @vite-ignore */u);(window as any).__iaUsage=useUsageStore;
  const date=(offset:number)=>{const d=new Date();d.setDate(d.getDate()+offset);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
  useUsageStore.getState().pauseSession();const b=useUsageStore.getState().boundary;
  useUsageStore.setState({isTracking:false,currentSession:null,dailyRecords:[{dateKey:date(0),totalDurationMs:300000,moduleDurationsMs:{chat:240000,other:60000}},{dateKey:date(-1),totalDurationMs:1200000,moduleDurationsMs:{chat:1200000}},{dateKey:date(-3),totalDurationMs:0,moduleDurationsMs:{}}],boundary:{...b,rules:{...b.rules,continuousLimitMinutes:null},episode:{...b.episode,accruedMs:10560000,activeSince:null}}});
  (window as any).__iaBefore=JSON.stringify(useUsageStore.getState().dailyRecords);
 });
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 const prefix=`${process.env.OBS_BASELINE?'before':'after'}-${info.project.name}-${width}`;
 if(process.env.OBS_BASELINE){await page.screenshot({path:`${evidence}${prefix}-home.png`});await page.goto('/tidewatch');await prepareInteractiveApp(page);await page.screenshot({path:`${evidence}${prefix}-observatory.png`});return;}
 // Read-only fixture remains in this disposable SPA; presentation cannot rewrite it.
 await expect(page.getByRole('button',{name:/今日活動，5 分，展開/})).toBeVisible();
 await expect(page.getByTestId('activity-preview-usage')).toHaveText('5 分');
 await page.screenshot({path:`${evidence}${prefix}-home.png`});
 await page.goto('/tidewatch');await prepareInteractiveApp(page);
 await expect(page.getByRole('heading',{name:'今日概覽',exact:true})).toBeVisible();await expect(page.getByTestId('trace-text')).toContainText('123');
 await expect(page.getByTestId('trace-usage')).toContainText('0h 5m');await expect(page.getByTestId('trace-episode')).toContainText('176');
 await expect(page.getByRole('heading',{name:'歷史趨勢',exact:true})).toBeVisible();
 await expect(page.getByRole('list',{name:'最近 7 天活躍使用時間'}).getByRole('listitem')).toHaveCount(7);
 await expect(page.getByRole('list',{name:'最近 7 天活躍使用時間'}).locator('[data-state="missing"]')).toHaveCount(4);
 await expect(page.getByRole('list',{name:'最近 7 天活躍使用時間'}).locator('[data-state="zero"]')).toHaveCount(1);
 const distribution=page.locator('.tw-data-disclosure').filter({has:page.getByText('功能使用分佈',{exact:true})});await distribution.locator('summary').click();await expect(page.getByLabel('功能使用分佈',{exact:true})).toBeVisible();await page.getByRole('button',{name:'30 日',exact:true}).click();await distribution.locator('summary').click();await page.locator('.tw-data-disclosure').filter({has:page.getByText('文字輸入趨勢',{exact:true})}).locator('summary').click();await expect(page.locator('.tw-trace-day')).toHaveCount(30);await page.getByRole('button',{name:'7 日',exact:true}).click();
 const records=page.locator('.tw-activity-records');await expect(records).not.toHaveAttribute('open','');await records.locator('summary').focus();await page.keyboard.press('Enter');await expect(records).toHaveAttribute('open','');
 await records.scrollIntoViewIfNeeded();await page.screenshot({path:`${evidence}${prefix}-records.png`});
 await expect(records).toContainText('USER');await expect(records).toContainText('AGENT');await expect(records).toContainText('123');await expect(records).toContainText('3 commands · 2 files');await expect(records).toContainText('部分資料涵蓋');
 await records.locator('footer').scrollIntoViewIfNeeded();const foot=(await records.locator('footer').boundingBox())!, dock=(await page.locator('.mobile-tab-bar').boundingBox())!;expect(foot.y+foot.height).toBeLessThanOrEqual(dock.y+2);
 await page.locator('#tw-history').scrollIntoViewIfNeeded();await page.screenshot({path:`${evidence}${prefix}-history.png`});
 await page.locator('.app-main').evaluate(e=>e.scrollTop=0);await page.screenshot({path:`${evidence}${prefix}-observatory.png`});
 await page.locator('.tw-quest-disclosure summary').click();await expect(page.getByRole('button',{name:'前往 TIDEQUEST',exact:true})).toBeVisible();
 await page.getByRole('tab',{name:'AGENT',exact:true}).click();await expect(page.getByTestId('tidewatch-agent-view')).toBeVisible();await page.screenshot({path:`${evidence}${prefix}-agent.png`});await page.getByRole('tab',{name:'USER',exact:true}).click();await expect(page.getByTestId('user-trace')).toBeVisible();
 const measurement=await page.evaluate(()=>{const selectors=['#app','.tidewatch-page','.tidewatch-shell','.tw-trace'];return {viewport:innerWidth,nodes:selectors.map(selector=>{const e=document.querySelector(selector)!;return {selector,rect:e.getBoundingClientRect().toJSON(),clientWidth:e.clientWidth,scrollWidth:e.scrollWidth};})};});for(const n of measurement.nodes)expect(n.scrollWidth,n.selector).toBeLessThanOrEqual(n.clientWidth+1);expect(measurement.nodes[0].rect.width).toBe(Math.min(width,430));
 await expect(page.getByTestId('trace-text')).toContainText('123');
 expect(await page.evaluate(()=>JSON.stringify((window as any).__iaUsage.getState().dailyRecords)===(window as any).__iaBefore)).toBe(true);
 writeFileSync(`${evidence}${prefix}.json`,JSON.stringify({measurement,errors},null,2));expect(errors).toEqual([]);
});

test('Unrecorded preview remains distinct from an explicit zero', async ({ page }) => {
 await unlockWithDefaults(page);await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'*'},body:': no activity\n\n'}));
 await page.goto('/');await prepareInteractiveApp(page);
 await page.evaluate(async()=>{const u=(await(await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1];const {useUsageStore}=await import(/* @vite-ignore */u);(window as any).__emptyUsage=useUsageStore;useUsageStore.getState().pauseSession();useUsageStore.setState({dailyRecords:[],currentSession:null,isTracking:false});document.dispatchEvent(new Event('visibilitychange'));});
 await page.getByTestId('activity-micro-island').click();await expect(page.getByTestId('activity-preview-usage')).toHaveText('未記錄');
 await page.evaluate(()=>{const d=new Date(),date=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;(window as any).__emptyUsage.setState({dailyRecords:[{dateKey:date,totalDurationMs:0,moduleDurationsMs:{}}]});});
 await expect(page.getByTestId('activity-preview-usage')).toHaveText('0 分');
 await page.evaluate(()=>(window as any).__emptyUsage.setState({durability:'failed'}));await expect(page.getByTestId('activity-preview-usage')).toHaveText('暫無法確認');
});

test('AGENT retains the current validated telemetry presentation', async ({ page }) => {
 await unlockWithDefaults(page);const now=Date.now();
 const frame={source:'codex-app-server',ownership:'relay-owned',historical:false,connection:'running',threadId:'isolated-thread',turnId:'isolated-turn',startedAt:now-5000,updatedAt:now,activity:{commandCount:3,changedFileCount:2}};
 // A finite HTTP fulfill closes SSE immediately; keep an isolated EventSource fixture alive.
 await page.addInitScript(frame=>{
  class FixtureEventSource extends EventTarget {
   timer=window.setTimeout(()=>this.dispatchEvent(new MessageEvent('telemetry',{data:JSON.stringify(frame)})),30);
   close(){window.clearTimeout(this.timer);}
  }
  Object.defineProperty(window,'EventSource',{value:FixtureEventSource,configurable:true});
 },frame);
 await page.goto('/tidewatch?view=agent');await prepareInteractiveApp(page);await expect(page.getByTestId('tidewatch-codex-bridge')).toHaveAttribute('data-state','running');
 await expect(page.getByTestId('tidewatch-current-run')).toContainText('isolated-turn');await expect(page.getByTestId('tidewatch-current-run')).toContainText('3');await expect(page.getByTestId('tidewatch-current-run')).toContainText('2');
 await page.getByRole('tab',{name:'AGENT',exact:true}).focus();await page.keyboard.press('ArrowLeft');await expect(page.getByRole('tab',{name:'USER',exact:true})).toHaveAttribute('aria-selected','true');await expect(page.getByTestId('user-trace')).toBeVisible();
});
