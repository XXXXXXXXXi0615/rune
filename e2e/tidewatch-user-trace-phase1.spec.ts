import {test,expect,type Page} from '@playwright/test';
async function showTrace(page:Page){await page.getByRole('tab',{name:'AGENT',exact:true}).click();await page.getByRole('tab',{name:'USER',exact:true}).click();await expect(page.getByTestId('user-trace')).toBeVisible();}
async function showToday(page:Page){const d=page.locator('.tw-quest-disclosure');if(await d.getAttribute('open')===null)await d.locator('summary').click();}
async function showRecords(page:Page){const d=page.locator('.tw-activity-records');if(await d.getAttribute('open')===null)await d.locator('summary').click();}
import {unlockWithDefaults,prepareInteractiveApp,collectErrors,expectClean} from './helpers/unlock';
test.use({timezoneId:'Asia/Shanghai'});
const runtimeErrors = new WeakMap<object, ReturnType<typeof collectErrors>>();
test.beforeEach(async ({page})=>{
 await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'*'},body:': no activity\n\n'}));
 runtimeErrors.set(page,collectErrors(page));
 await page.addInitScript(()=>{(window as any).__traceRejections=0;window.addEventListener('unhandledrejection',()=> (window as any).__traceRejections++);});
});
test.afterEach(async ({page})=>{const errors=runtimeErrors.get(page)!;expectClean(errors.pageErrors,errors.consoleErrors);expect(await page.evaluate(()=>(window as any).__traceRejections)).toBe(0);});

for(const width of [360,390,430,1024,1440]) test(`${width} TRACE truthful metrics and read-only transitions`,async({page})=>{
 const errors=collectErrors(page);await unlockWithDefaults(page);
 await page.route('http://127.0.0.1:47832/events',route=>route.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:5173'},body:': empty transport fixture\n\n'}));
 await page.addInitScript(()=>{(window as any).__unhandled=0;window.addEventListener('unhandledrejection',()=> (window as any).__unhandled++);});
 await page.setViewportSize({width,height:width<768?844:900});await page.goto('/tidewatch');await prepareInteractiveApp(page);
 await showToday(page);await expect(page.getByRole('button',{name:'前往 TIDEQUEST',exact:true})).toBeVisible();
 await page.evaluate(async()=>{
 const fixtureUrl='/e2e/helpers/activityLedgerFixture.ts';const {repo}=await import(/* @vite-ignore */fixtureUrl);
 const now=new Date(); const date=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
 await repo.saveSemanticActivity({actor:'user',surface:'chat',kind:'text_committed',sourceId:'trace-chat',occurredAt:now.getTime(),counts:{committedGraphemes:123}});
 await repo.saveSemanticActivity({actor:'agent',surface:'agent',kind:'agent_completed',sourceId:'trace-agent',occurredAt:now.getTime(),durationMs:60000,counts:{commandCount:3,changedFileCount:2}});
 // Match the exact loaded Vite module; a bare path creates a second store after HMR.
 const usageUrl=(await (await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1];const {useUsageStore}=await import(/* @vite-ignore */usageUrl);
 useUsageStore.setState({dailyRecords:[{dateKey:date,totalDurationMs:3600000,moduleDurationsMs:{chat:2400000,other:1200000}}]});
 });
 await showTrace(page);const trace=page.getByTestId('user-trace');await expect(trace).toBeVisible();
 await expect(page.getByTestId('trace-text')).toContainText('123');await expect(page.locator('#tw-overview')).not.toContainText('Agent 執行');await expect(page.locator('#tw-overview')).not.toContainText('commands');
 await expect(page.getByTestId('trace-usage')).toContainText('1h 0m');
 const textTrend=page.locator('.tw-data-disclosure').filter({has:page.getByText('文字輸入趨勢',{exact:true})});await textTrend.locator('summary').click();await expect(trace.locator('.tw-trace-day')).toHaveCount(7);await page.getByRole('button',{name:'30 日',exact:true}).click();await expect(trace.locator('.tw-trace-day')).toHaveCount(30);
 await showRecords(page);await expect(trace).toContainText('部分資料涵蓋');await expect(trace.locator('[data-state=missing]')).not.toHaveCount(0);await expect(page.locator('.tw-activity-records')).toContainText('0h 1m');await expect(page.locator('.tw-activity-records')).toContainText('3 commands · 2 files');
 const distribution=page.locator('.tw-data-disclosure').filter({has:page.getByText('功能使用分佈',{exact:true})});await distribution.locator('summary').click();await expect(trace.getByLabel('功能使用分佈',{exact:true})).toBeVisible();expect(await trace.textContent()).not.toMatch(/trace-chat|trace-agent|password|raw diff/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await trace.locator('footer').scrollIntoViewIfNeeded();
 const footer=await trace.locator('footer').boundingBox();const dock=await page.locator('.mobile-tab-bar').boundingBox();expect(footer!.y+footer!.height).toBeLessThanOrEqual(dock!.y+2);
 await page.locator('.app-main').evaluate(el=>el.scrollTop=0);
 await page.screenshot({path:`docs/reports/evidence/tidewatch-user-trace-phase1/${width}-${test.info().project.name}.png`});
 await page.reload();await prepareInteractiveApp(page);await showTrace(page);await expect(page.getByTestId('trace-text')).toContainText('123');
 await showToday(page);await expect(page.getByRole('button',{name:'查看規則簿',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'查看規則簿',exact:true}).click();await page.keyboard.press('Escape');
 await page.getByRole('tab',{name:'AGENT',exact:true}).click();await expect(page.getByTestId('user-trace')).toHaveCount(0);await page.getByRole('tab',{name:'USER',exact:true}).click();
 expectClean(errors.pageErrors,errors.consoleErrors);expect(await page.evaluate(()=>(window as any).__unhandled)).toBe(0);
});

test('empty and legacy coverage never masquerade as zero; explicit zero remains distinct',async({page})=>{
 const errors=collectErrors(page);await unlockWithDefaults(page);
 await page.route('http://127.0.0.1:47832/events',route=>route.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:5173'},body:': no activity\n\n'}));
 await page.goto('/tidewatch');await prepareInteractiveApp(page);await showTrace(page);
 await expect(page.getByTestId('trace-text')).toContainText('未記錄');await page.locator('.tw-data-disclosure').filter({has:page.getByText('資料說明',{exact:true})}).locator('summary').click();await expect(page.getByTestId('user-trace')).toContainText('尚無已保留語義歷史');
 await page.evaluate(async()=>{const url='/e2e/helpers/activityLedgerFixture.ts';const {repo}=await import(/* @vite-ignore */url);await repo.saveActivityEvents([{id:'legacy-private',timestamp:Date.now(),type:'writing',title:'PRIVATE CONTENT NEVER DISPLAY',metadata:{surface:'chat',chars:999}}]);});
 await showToday(page);await showTrace(page);await page.locator('.tw-data-disclosure').filter({has:page.getByText('資料說明',{exact:true})}).locator('summary').click();await expect(page.getByTestId('user-trace')).toContainText('另有舊版活動紀錄');await expect(page.getByTestId('trace-text')).toContainText('未記錄');await expect(page.getByTestId('user-trace')).not.toContainText('PRIVATE CONTENT');
 await page.evaluate(async()=>{const url='/e2e/helpers/activityLedgerFixture.ts';const {repo}=await import(/* @vite-ignore */url);await repo.saveSemanticActivity({actor:'user',surface:'chat',kind:'text_committed',sourceId:'explicit-zero',occurredAt:Date.now(),counts:{committedGraphemes:0}});});
 await showToday(page);await showTrace(page);await expect(page.getByTestId('trace-text')).toContainText('0');await expect(page.locator('[data-state=zero]')).toHaveCount(1);await showRecords(page);await expect(page.locator('.tw-activity-records')).toContainText('Not Recorded commands · Not Recorded files');expectClean(errors.pageErrors,errors.consoleErrors);
});

test('readonly TRACE snapshot survives raw-to-aggregate compaction without double counting',async({page})=>{
 await page.route('**/trace-repository-test',route=>route.fulfill({contentType:'text/html',body:'<title>TRACE readonly repository test</title>'}));await page.goto('/trace-repository-test');
 const values=await page.evaluate(async()=>{
  const url='/e2e/helpers/activityLedgerFixture.ts';const {repo}=await import(/* @vite-ignore */url);const projectionUrl='/src/features/tidewatch/traceProjection.ts';const {projectTrace}=await import(/* @vite-ignore */projectionUrl);
  const now=new Date();const old=new Date(now);old.setDate(old.getDate()-100);
  await repo.saveSemanticActivity({actor:'user',surface:'stash',kind:'text_committed',sourceId:'compacted-trace',occurredAt:old.getTime(),counts:{committedGraphemes:17}});
  const before=await repo.loadActivityTraceSnapshot();await repo.compactSemanticActivities(now.getTime());const after=await repo.loadActivityTraceSnapshot();
  const total=(s:any)=>projectTrace(s,[],null,now).range(365).reduce((sum:any,d:any)=>sum+(d.metrics.userCommittedGraphemes??0),0);
  return {before:total(before),after:total(after),raw:after.events.length,aggregates:after.aggregates.length};
 });expect(values).toEqual({before:17,after:17,raw:0,aggregates:1});
});

test('Today quest return and browser return preserve USER dashboard',async({page})=>{
 const errors=collectErrors(page);await unlockWithDefaults(page);await page.route('http://127.0.0.1:47832/events',route=>route.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:5173'},body:': no activity\n\n'}));await page.goto('/tidewatch');await prepareInteractiveApp(page);
 await page.locator('.tw-quest-disclosure summary').focus();await page.keyboard.press('Enter');await expect(page.locator('.tw-quest-disclosure')).toHaveAttribute('open','');
 await page.getByRole('button',{name:'前往 TIDEQUEST',exact:true}).click();await expect(page).toHaveURL(/\/quests$/);await page.locator('.quest-header .view-back').click();await expect(page).toHaveURL(/\/tidewatch$/);await expect(page.getByRole('tab',{name:'USER',exact:true})).toHaveAttribute('aria-selected','true');await showToday(page);
 await page.getByRole('button',{name:'前往 TIDEQUEST',exact:true}).click();await page.goBack();await expect(page).toHaveURL(/\/tidewatch$/);await showToday(page);await expect(page.getByRole('button',{name:'查看規則簿',exact:true})).toBeVisible();expectClean(errors.pageErrors,errors.consoleErrors);
});
