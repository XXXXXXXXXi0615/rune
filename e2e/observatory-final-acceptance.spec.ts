import { test, expect } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
const dir=fileURLToPath(new URL('../reports/rune-observatory-phase5-2-closure-2026-10-18/',import.meta.url));
const base='/reports/rune-observatory-phase5-2-closure-2026-10-18/baseline/';
for(const width of [360,390,430,1200]) test(`Final navigation closure ${width}`,async({page},info)=>{
 await unlockWithDefaults(page);await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'*'},body:': no activity\n\n'}));
 await page.setViewportSize({width,height:800});await page.goto('/');await prepareInteractiveApp(page);
 const entry=page.getByRole('link',{name:'查看今日活動詳情'});await entry.focus();await page.keyboard.press('Enter');await expect(page).toHaveURL(/\/tidewatch$/);await expect(page.getByTestId('user-trace')).toBeVisible();
 const records:any[]=[];
 for(const [name,id] of [['今日概覽','tw-overview'],['歷史趨勢','tw-history'],['活動記錄','tw-records']]){
  await page.getByRole('link',{name,exact:true}).click();await expect(page).toHaveURL(new RegExp(`#${id}$`));await expect(page.locator(`#${id}`)).toBeVisible();
  if(id==='tw-records'){await page.locator('.tw-activity-records summary').focus();await page.keyboard.press('Enter');await expect(page.locator('.tw-activity-records')).toHaveAttribute('open','');await page.keyboard.press('Enter');await expect(page.locator('.tw-activity-records')).not.toHaveAttribute('open','');}
  await page.goBack();await expect(page).toHaveURL(/\/tidewatch$/);await expect(page.getByRole('heading',{name:'觀測站',exact:true})).toBeVisible();records.push({region:name,anchor:id,return:true});
 }
 await page.locator('.tidewatch-header .view-back').click();await expect(page).toHaveURL(/\/$/);await expect(entry).toBeVisible();
 mkdirSync(dir,{recursive:true});await page.screenshot({path:`${dir}${info.project.name}-${width}-home.png`});writeFileSync(`${dir}${info.project.name}-${width}-navigation.json`,JSON.stringify(records,null,2));
});
for(const scenario of [{label:'ledger-reload',width:1280,height:800},{label:'360x800',width:360,height:800},{label:'390x844',width:390,height:844},{label:'430x932',width:430,height:932},{label:'1440x900',width:1440,height:900}])test(`Legacy relay counterfactual ${scenario.label}`,async({browser},info)=>{
 test.setTimeout(60000);const observations:any[]=[];
 for(const version of ['before-phase5.2','current']){
  const context=await browser.newContext({viewport:{width:scenario.width,height:scenario.height}});const page=await context.newPage();const errors:string[]=[],overridden:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await unlockWithDefaults(page);
  if(version==='before-phase5.2'){
   for(const [path,name,exportName] of [['/src/pages/HomePage.tsx','HomePage.tsx','HomePage'],['/src/pages/TidewatchPage.tsx','TidewatchPage.tsx','TidewatchPage'],['/src/components/tidewatch/UserTrace.tsx','UserTrace.tsx','UserTrace']])await page.route(`**${path}*`,r=>{overridden.push(path);return r.fulfill({contentType:'application/javascript',body:`export { ${exportName} } from '${base}${name}';`});});
  }
  await page.addInitScript(()=>{
   performance.setResourceTimingBufferSize(10000);
   class FixtureEventSource extends EventTarget {
    constructor(){super();(window as any).__closureStream=this;}
    close(){}
   }
   Object.defineProperty(window,'EventSource',{value:FixtureEventSource,configurable:true});
  });
  await page.goto('/tidewatch?view=agent');await prepareInteractiveApp(page);const state=page.getByTestId('tidewatch-codex-bridge');
  await expect(state).toHaveAttribute('data-state','disconnected');const offline=await state.getAttribute('data-state');
  const modules=await page.evaluate(()=>performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('/baseline/')));
  if(version==='before-phase5.2')expect(overridden).toContain('/src/pages/TidewatchPage.tsx');else expect(modules).toEqual([]);
  await page.getByRole('tab',{name:'USER',exact:true}).click();
  await expect(page.getByRole('tab',{name:'軌跡 TRACE',exact:true})).toHaveCount(version==='before-phase5.2'?1:0);
  if(version==='current')await expect(page.getByRole('heading',{name:'今日概覽',exact:true})).toBeVisible();
  await page.getByRole('tab',{name:'AGENT',exact:true}).click();await expect(state).toHaveAttribute('data-state','disconnected');
  await page.evaluate(()=>{const now=Date.now();const frame={source:'codex-app-server',ownership:'relay-owned',historical:false,connection:'running',threadId:'closure-isolated',turnId:'closure-turn',startedAt:now-1000,updatedAt:now,activity:{commandCount:1,changedFileCount:0}};(window as any).__closureStream.dispatchEvent(new MessageEvent('telemetry',{data:JSON.stringify(frame)}));});
  await expect(state).toHaveAttribute('data-state','running');await expect(page.getByTestId('tidewatch-current-run')).toContainText('closure-turn');const running=await state.getAttribute('data-state');
  observations.push({version,scenario:scenario.label,offline,running,legacyExpected:'live',legacyMatchesOffline:offline==='live',legacyMatchesRunning:running==='live',baselineModules:modules,overridden,errors});expect(errors).toEqual([]);await context.close();
 }
 expect(observations[0].offline).toBe(observations[1].offline);expect(observations[0].running).toBe(observations[1].running);
 mkdirSync(dir,{recursive:true});writeFileSync(`${dir}${info.project.name}-${scenario.label}-counterfactual.json`,JSON.stringify(observations,null,2));
});
